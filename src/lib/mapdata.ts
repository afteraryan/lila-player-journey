/**
 * The Map page's layers from the database API (docs/API.md), turned into the shapes the page draws.
 *
 * Every layer is asked for on its own and only while it is on: spawns and last positions from
 * /api/journeys, routes from /api/paths (in pages), kills, deaths, storm deaths and loot from
 * /api/events (one request per layer), spawn areas from /api/spawns, the inferred layer from
 * /api/inferences, and the count of every layer from /api/counts (one row per match, so the counts
 * follow the filters without asking again). The answers point at matches by an index into their own
 * `matchIds`; here that becomes `m`, the match's place in its map's list (Match.k), which is what the
 * picker's filters and the rest of the website use.
 *
 * No React here; the hooks are in src/components/useMapLayers.ts.
 */
import { GROUPS, type Ev, type Group, type Meta } from "./data";
import type { Confidence, Inferred, Item, ItemType, Rule, Zone } from "./inferred";
import { ITEM_TYPES } from "./inferred";

/* ---------- caps, and the testing knob that lowers them ---------- */

/** the caps the Map page sends; empty means the API's own defaults */
export interface Caps {
  events?: number;
  paths?: number;
  journeys?: number;
  box?: number;
}
/**
 * Lower caps for testing the cut-short answers, which the sample data never needs: the Map page's own
 * URL takes `?caps=low` (events 1,000, routes 300, journeys 300, box 50) or `?cap=N` (every cap N).
 * See DECISIONS.md, stage B2.
 */
export const LOW_CAPS: Caps = { events: 1000, paths: 300, journeys: 300, box: 50 };
let capsMemo: { search: string; caps: Caps } | null = null;
export function testCaps(): Caps {
  if (typeof window === "undefined") return {};
  const search = window.location.search;
  if (capsMemo?.search === search) return capsMemo.caps;
  const q = new URLSearchParams(search);
  const n = Number(q.get("cap"));
  const caps: Caps = Number.isInteger(n) && n >= 1 ? { events: n, paths: n, journeys: n, box: n } : q.get("caps") === "low" ? LOW_CAPS : {};
  capsMemo = { search, caps };
  return caps;
}

/* ---------- answers ---------- */

interface Listed {
  map: string;
  total: number;
  cap: number;
  complete: boolean;
  columns: string[];
  rows: unknown[][];
  matchIds: string[];
}
export type ApiJourneys = Listed & { counts: { human: { journeys: number; alive: number }; bot: { journeys: number; alive: number } } };
export type ApiPaths = Listed & { offset: number; limit: number; next: number | null };
export interface ApiEvents {
  map: string;
  total: number;
  cap: number;
  complete: boolean;
  columns?: string[];
  rows?: number[][];
  matchIds?: string[];
  cell?: number;
  cellColumns?: string[];
  cells?: number[][];
}
export interface ApiCounts {
  map: string;
  zones: number;
  areaH: number;
  areaB: number;
  columns: string[];
  rows: number[][];
  matchIds: string[];
}
export interface ApiInferences extends Listed {
  rules: Record<string, Rule>;
  zones: { id: string; confidence: Confidence; name: string; u: number; v: number; journeys: number; medianMinute: number; days: number; spread: number }[];
}
export type ApiBox = Listed;

/** the match index of each of an answer's match ids (-1 for a match the match tables do not have) */
const ksOf = (meta: Meta, ids: readonly string[] | undefined) => (ids || []).map((id) => meta.byId.get(id)?.k ?? -1);
const colsOf = (columns: readonly string[]) => Object.fromEntries(columns.map((n, i) => [n, i])) as Record<string, number>;

/** where a player was first seen and where their journey ends: what spawn and last-seen markers need */
export interface End {
  m: number;
  j: number;
  bot: boolean;
  died: 0 | 1 | 2;
  firstT: number;
  lastT: number;
  /** the first movement sample */
  fu: number;
  fv: number;
  endU: number;
  endV: number;
  samples: number;
}
export function endsOf(meta: Meta, a: ApiJourneys): End[] {
  const ks = ksOf(meta, a.matchIds);
  const c = colsOf(a.columns);
  const out: End[] = [];
  for (const r of a.rows as number[][]) {
    const m = ks[r[c.m]];
    if (m < 0) continue;
    out.push({
      m,
      j: r[c.j],
      bot: !!r[c.bot],
      died: r[c.died] as 0 | 1 | 2,
      firstT: r[c.firstT],
      lastT: r[c.lastT],
      fu: r[c.firstU],
      fv: r[c.firstV],
      endU: r[c.endU],
      endV: r[c.endV],
      samples: r[c.samples],
    });
  }
  return out;
}

/** one route: its segments (flat u, v lists split at gaps over 60 s) and the time of every sample */
export interface Route {
  m: number;
  j: number;
  bot: boolean;
  segs: number[][];
  times: number[][];
  firstT: number;
}
export function routesOf(meta: Meta, a: ApiPaths): Route[] {
  const ks = ksOf(meta, a.matchIds);
  const c = colsOf(a.columns);
  const out: Route[] = [];
  for (const r of a.rows) {
    const m = ks[r[c.m] as number];
    if (m < 0) continue;
    const times = r[c.times] as number[][];
    out.push({ m, j: r[c.j] as number, bot: !!r[c.bot], segs: r[c.segs] as number[][], times, firstT: times[0]?.[0] ?? 0 });
  }
  return out;
}

/** single events of a complete /api/events answer, in the website's shape (kills and deaths are not paired here) */
export function eventsOf(meta: Meta, a: ApiEvents): Ev[] {
  if (!a.rows || !a.columns) return [];
  const ks = ksOf(meta, a.matchIds);
  const c = colsOf(a.columns);
  const out: Ev[] = [];
  for (const r of a.rows) {
    const m = ks[r[c.m]];
    if (m < 0) continue;
    out.push({ m, t: r[c.t], g: GROUPS[r[c.g]], otherHuman: !!r[c.otherHuman], bot: !!r[c.bot], u: r[c.u], v: r[c.v], j: r[c.j], n: r[c.n] || 1, other: null });
  }
  return out;
}

/** one cell of a grouped (cut short) /api/events answer: how many events, drawn at their mean position */
export interface EvCell {
  u: number;
  v: number;
  /** the events' summed weight, what the bubble's number says */
  n: number;
  rows: number;
  g: Group;
  bot: boolean;
  /** marks a cell, so a bubble of one event is never read as a single event with a match and time */
  cell: true;
}
export function cellsOf(a: ApiEvents): EvCell[] {
  if (!a.cells || !a.cellColumns) return [];
  const c = colsOf(a.cellColumns);
  return a.cells.map((r) => ({ u: r[c.u], v: r[c.v], n: r[c.n], rows: r[c.rows], g: GROUPS[r[c.g]], bot: !!r[c.bot], cell: true as const }));
}

/** the players a box selects, as /api/box gives them, in the order the card steps through them */
export function boxListOf(meta: Meta, a: ApiBox): { m: number; j: number; t: number }[] {
  const ks = ksOf(meta, a.matchIds);
  const c = colsOf(a.columns);
  const out: { m: number; j: number; t: number }[] = [];
  for (const r of a.rows as number[][]) {
    const m = ks[r[c.m]];
    if (m >= 0) out.push({ m, j: r[c.j], t: r[c.t] });
  }
  return out;
}

/* ---------- counts ---------- */

/** the count columns of /api/counts: the Map page's layers and the inferred marker types */
export type CountName = string;
export interface Counts {
  /** per column, the count of each match by its index in the map's list */
  byMatch: Record<CountName, Int32Array>;
  /** map-wide: exit zones and spawn areas */
  zones: number;
  areaH: number;
  areaB: number;
}
export function countsOf(meta: Meta, a: ApiCounts, matches: number): Counts {
  const ks = ksOf(meta, a.matchIds);
  const byMatch: Record<string, Int32Array> = {};
  a.columns.forEach((name, i) => {
    if (i === 0) return;
    const col = new Int32Array(matches);
    for (const r of a.rows) {
      const k = ks[r[0]];
      if (k >= 0 && k < matches) col[k] = r[i];
    }
    byMatch[name] = col;
  });
  return { byMatch, zones: a.zones, areaH: a.areaH, areaB: a.areaB };
}
/** every count summed over the chosen matches */
export function sumCounts(c: Counts, chosenK: readonly number[]): Record<CountName, number> {
  const out: Record<string, number> = {};
  for (const [name, col] of Object.entries(c.byMatch)) {
    let n = 0;
    for (const k of chosenK) n += col[k];
    out[name] = n;
  }
  out.zones = c.zones;
  out.areaH = c.areaH;
  out.areaB = c.areaB;
  return out;
}

/* ---------- the inferred layer ---------- */

function newInferred(map: string, rules: Inferred["rules"], zones: Zone[]): Inferred {
  return { map: map as Inferred["map"], rules, zones, items: [], byType: Object.fromEntries(ITEM_TYPES.map((t) => [t, [] as Item[]])) as Inferred["byType"], byJourney: new Map() };
}
function addItem(inf: Inferred, it: Item) {
  inf.items.push(it);
  inf.byType[it.type]?.push(it);
  const key = `${it.m}:${it.j}`;
  const list = inf.byJourney.get(key);
  if (list) list.push(it);
  else inf.byJourney.set(key, [it]);
}
/** the inferred layer of a map from /api/inferences: rules, exit zones and the items, pointing at matches by m */
export function inferredOf(meta: Meta, a: ApiInferences): Inferred {
  const zones: Zone[] = a.zones.map((z) => ({ id: z.id, confidence: z.confidence, name: z.name, u: z.u, v: z.v, journeys: z.journeys, median_minute: z.medianMinute, days: z.days, spread: z.spread }));
  const inf = newInferred(a.map, a.rules as Inferred["rules"], zones);
  const ks = ksOf(meta, a.matchIds);
  const c = colsOf(a.columns);
  for (const r of a.rows) {
    const m = ks[r[c.m] as number];
    if (m < 0) continue;
    addItem(inf, itemOf(r, c, a.matchIds[r[c.m] as number], m));
  }
  return inf;
}
function itemOf(r: unknown[], c: Record<string, number>, matchId: string, m: number): Item {
  return {
    type: r[c.type] as ItemType,
    match_id: matchId,
    user_id: r[c.user] as string,
    j: r[c.j] as number,
    t: r[c.t] as number,
    u: r[c.u] as number,
    v: r[c.v] as number,
    confidence: r[c.confidence] as Confidence,
    evidence: (r[c.evidence] as Item["evidence"]) || {},
    text: r[c.text] as string,
    m,
  };
}
/** the inferred items of one match from /api/matches/<id>, untracked_opponent included (the player card's notes) */
export function matchInferredOf(map: string, matchId: string, m: number, inferred: { columns: string[]; rows: unknown[][] }, rules: Inferred["rules"] | null): Inferred {
  const inf = newInferred(map, rules || ({} as Inferred["rules"]), []);
  const c = colsOf(inferred.columns);
  for (const r of inferred.rows) addItem(inf, itemOf(r, c, matchId, m));
  return inf;
}

/* ---------- rectangles ---------- */

/**
 * The rectangle to ask events for when the map is zoomed in: the visible part of the map, widened to
 * whole tiles of a grid that halves with every doubling of the zoom, so small pans ask nothing new and
 * equal views give equal URLs. Null when the tile covers the whole map (the map-wide answer is it).
 */
export function tileRect(vis: { u0: number; v0: number; u1: number; v1: number }, zoom: number): { u0: number; v0: number; u1: number; v1: number } | null {
  const level = Math.floor(Math.log2(Math.max(1, zoom)));
  if (level < 1) return null;
  // tiles a quarter of the view's width or less, so the rectangle is at most about twice the view
  const s = 10000 / 2 ** (level + 1);
  const u0 = Math.max(0, Math.floor(vis.u0 / s) * s),
    v0 = Math.max(0, Math.floor(vis.v0 / s) * s),
    u1 = Math.min(10000, Math.ceil(vis.u1 / s) * s),
    v1 = Math.min(10000, Math.ceil(vis.v1 / s) * s);
  if (u0 <= 0 && v0 <= 0 && u1 >= 10000 && v1 >= 10000) return null;
  return { u0: Math.round(u0), v0: Math.round(v0), u1: Math.round(u1), v1: Math.round(v1) };
}
