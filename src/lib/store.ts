"use client";
/**
 * What the person has chosen, shared by the Map and Heatmaps pages:
 * the map, the filters that pick matches (the same ones the first viewer had), and which map layers are on.
 */
import { useSyncExternalStore } from "react";
import { DAY_COUNT, dayShort, MAP_IDS, shortId, type Ev, type MapId, type MapInfo, type Match } from "./data";
import { emptyQuery, sanitizeQuery, type Query } from "./userquery";

/** the top of the humans and bots sliders: 20 means "20 or more" */
export const NMAX = 20;
/** the top of the duration slider in seconds: 900 means "no upper limit" */
export const DURMAX = 900;
export type Range = [number, number];

export interface Scope {
  map: MapId;
  /** one flag per date, 10 to 14 Feb */
  days: boolean[];
  hum: Range;
  bot: Range;
  dur: Range;
  /** matches unticked in the list */
  excl: string[];
  /** show only this one match, or null */
  match: string | null;
}
export const ALL_DAYS = () => Array.from({ length: DAY_COUNT }, () => true);
export const defaultScope = (map: MapId): Scope => ({ map, days: ALL_DAYS(), hum: [0, NMAX], bot: [0, NMAX], dur: [0, DURMAX], excl: [], match: null });
export const filtersDefault = (s: Scope) =>
  s.days.every(Boolean) && s.hum[0] === 0 && s.hum[1] === NMAX && s.bot[0] === 0 && s.bot[1] === NMAX && s.dur[0] === 0 && s.dur[1] === DURMAX;

const inR = (v: number, r: Range) => v >= r[0] && (r[1] >= NMAX || v <= r[1]);
/** does the match pass the filters (one filter can be skipped, for that filter's own histogram) */
export function pass(m: Match, s: Scope, skip?: "days" | "hum" | "bot" | "dur"): boolean {
  if (skip !== "days" && !s.days[m.day]) return false;
  if (skip !== "hum" && !inR(m.humans, s.hum)) return false;
  if (skip !== "bot" && !inR(m.bots, s.bot)) return false;
  if (skip !== "dur" && (m.dur < s.dur[0] || (s.dur[1] < DURMAX && m.dur > s.dur[1]))) return false;
  return true;
}
/** the matches the filters and the tick boxes leave */
export function chosen(info: MapInfo, s: Scope): Match[] {
  if (s.match) {
    const one = info.matches.find((m) => m.id === s.match);
    if (one) return [one];
  }
  const ex = new Set(s.excl);
  return info.matches.filter((m) => pass(m, s) && !ex.has(m.id));
}

/** "All dates", "Thu 12 Feb", "10 Feb to 12 Feb" or "10 Feb, 13 Feb" */
export function daysText(days: boolean[]): string {
  const a = days.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  if (a.length === days.length) return "All dates";
  if (!a.length) return "No dates";
  if (a.length === 1) return dayShort(a[0]);
  if (a[a.length - 1] - a[0] === a.length - 1) return `${dayShort(a[0])} to ${dayShort(a[a.length - 1])}`;
  return a.map(dayShort).join(", ");
}
/** the line under the map name: how many matches are shown and from which dates */
export function scopeLine(info: MapInfo | undefined, s: Scope): string {
  if (s.match) return `Match ${shortId(s.match)}`;
  if (!info) return daysText(s.days);
  const n = chosen(info, s).length;
  return n === info.matches.length ? `All ${n} matches` : `${n} of ${info.matches.length} matches · ${daysText(s.days)}`;
}

export const LAYERS = [
  { id: "spawnH", name: "Human spawns", group: "Spawn" },
  { id: "spawnB", name: "Bot spawns", group: "Spawn" },
  { id: "areaH", name: "Human spawn areas", group: "Inferred" },
  { id: "areaB", name: "Bot spawn areas", group: "Inferred" },
  { id: "killH", name: "Kills by humans", group: "Kills" },
  { id: "killB", name: "Kills by bots", group: "Kills" },
  { id: "deathH", name: "Human deaths", group: "Deaths" },
  { id: "deathB", name: "Bot deaths", group: "Deaths" },
  { id: "storm", name: "Storm deaths", group: "Deaths" },
  { id: "lootH", name: "Loot by humans", group: "Loot" },
  { id: "lootB", name: "Loot by bots", group: "Loot" },
  { id: "lastH", name: "Humans last seen", group: "Last seen" },
  { id: "lastB", name: "Bots last seen", group: "Last seen" },
  { id: "routeH", name: "Human routes", group: "Routes" },
  { id: "routeB", name: "Bot routes", group: "Routes" },
] as const;
export type LayerId = (typeof LAYERS)[number]["id"];
export const EVENT_LAYERS = LAYERS.filter((l) => l.group === "Kills" || l.group === "Deaths" || l.group === "Loot");

export function layerOf(e: Ev): LayerId {
  if (e.g === "storm") return "storm";
  if (e.g === "kill") return e.bot ? "killB" : "killH";
  if (e.g === "death") return e.bot ? "deathB" : "deathH";
  return e.bot ? "lootB" : "lootH";
}

/* ---------- the Users page ---------- */

export type Grp = "A" | "B";
/** every journey of the ticked users, or only each user's first or last match */
export type UMode = "all" | "first" | "last";
/** a column of the users table: "user", a field ("matches", "first", "byBot") or "map:<map id>" */
export type USort = string;
export interface UsersView {
  /** the ticked users and their group; a user is in one group at most */
  groups: Record<string, Grp>;
  /**
   * Each ticked user's colour slot, kept while they stay ticked: a new tick takes the first free slot,
   * so unticking one user never changes another user's own colour.
   */
  slots: Record<string, number>;
  /** the group a tick puts a user in */
  active: Grp;
  /** the conditions that pick the rows of the table (src/lib/userquery.ts) */
  query: Query;
  /** show only the ticked users in the table */
  only: boolean;
  sort: { k: USort; dir: number };
  /** the map shown; null follows the map with the most journeys */
  map: MapId | null;
  mode: UMode;
  /** which markers are drawn besides spawns and ends */
  marks: { kill: boolean; death: boolean; loot: boolean };
  /** the panel: hidden (the map takes the width), split, or the whole table over the map */
  panel: "hidden" | "split" | "full";
  /** columns the person resized: width in pixels by column key */
  widths: Record<string, number>;
  /** the order of the columns after User (the strip and every field), when the person moved one */
  order: string[];
}
const DEFAULT_USERS: UsersView = {
  groups: {},
  slots: {},
  active: "A",
  query: emptyQuery(),
  only: false,
  sort: { k: "matches", dir: -1 },
  map: null,
  mode: "all",
  marks: { kill: true, death: true, loot: false },
  panel: "split",
  widths: {},
  order: [],
};
/** the pages whose side panel can be hidden on its own (the Users page keeps its own, with three states) */
export type PanelPage = "map" | "heat";

interface State {
  scope: Scope;
  on: Record<LayerId, boolean>;
  rail: boolean;
  users: UsersView;
  /** the Map and Heatmaps side panels: shown or hidden */
  panels: Record<PanelPage, boolean>;
}

const DEFAULT: State = {
  scope: defaultScope("AmbroseValley"),
  on: { spawnH: true, spawnB: true, areaH: true, areaB: true, lastH: false, lastB: false, routeH: false, routeB: false, killH: true, killB: false, deathH: true, deathB: false, storm: true, lootH: false, lootB: false },
  rail: true,
  users: DEFAULT_USERS,
  panels: { map: true, heat: true },
};
let state: State = DEFAULT;
let loaded = false;
const subs = new Set<() => void>();
const KEY = "lila-view-3";

function emit() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  subs.forEach((f) => f());
}
/** read the saved choices once, after the first paint */
export function loadSaved() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    const s = JSON.parse(raw) as State;
    if (!MAP_IDS.includes(s.scope.map) || !Array.isArray(s.scope.days)) return;
    const users = usersFrom(s.users);
    // each panel is shown unless it was saved as hidden (false), so an old or damaged value can never hide one
    const p = (s.panels && typeof s.panels === "object" ? s.panels : {}) as Partial<Record<PanelPage, unknown>>;
    const panels = { map: p.map !== false, heat: p.heat !== false };
    state = { scope: { ...defaultScope(s.scope.map), ...s.scope }, on: { ...DEFAULT.on, ...s.on }, rail: s.rail !== false, users, panels };
    subs.forEach((f) => f());
  } catch {}
}
export function setScope(scope: Scope) {
  state = { ...state, scope };
  emit();
}
/** the player a match page asked the Map page to open with: match number in its map, player number */
let wanted: { m: number; j: number; t: number } | null = null;
/**
 * Called by a match page before it goes to the Map page: shows this match alone on its map, the same
 * as clicking its row in the match list, and asks for the player. The filters are kept if the match
 * passes them, so its row stays in the list; otherwise they are reset.
 */
export function openMatchInMap(match: Match, j: number | null, t = 0) {
  const s = state.scope;
  setScope({ ...(s.map === match.map && pass(match, s) ? s : defaultScope(match.map)), match: match.id });
  wanted = j == null ? null : { m: match.k, j, t };
}
export const wantedPlayer = () => wanted;
export function clearWantedPlayer() {
  wanted = null;
}
export function setLayer(id: LayerId, v: boolean) {
  state = { ...state, on: { ...state.on, [id]: v } };
  emit();
}
export function setLayers(ids: readonly LayerId[], v: boolean) {
  const on = { ...state.on };
  for (const id of ids) on[id] = v;
  state = { ...state, on };
  emit();
}
/** change the Users page's view: groups, filters, sort, map, mode */
export function setUsers(patch: Partial<UsersView> | ((u: UsersView) => Partial<UsersView>)) {
  const p = typeof patch === "function" ? patch(state.users) : patch;
  const users = { ...state.users, ...p };
  if (p.groups) users.slots = slotsFor(p.groups, state.users.slots);
  state = { ...state, users };
  emit();
}
/** the ticked users' colour slots: kept for those still ticked, the first free slot for a new one */
function slotsFor(groups: Record<string, Grp>, old: Record<string, number>): Record<string, number> {
  const slots: Record<string, number> = {};
  const used = new Set<number>();
  for (const id of Object.keys(groups))
    if (Number.isInteger(old[id]) && !used.has(old[id])) {
      slots[id] = old[id];
      used.add(old[id]);
    }
  let free = 0;
  for (const id of Object.keys(groups)) {
    if (id in slots) continue;
    while (used.has(free)) free++;
    slots[id] = free;
    used.add(free);
  }
  return slots;
}
/** the Users page's saved choices, made safe: anything missing or of the wrong shape takes its default */
function usersFrom(x: unknown): UsersView {
  const u = (x && typeof x === "object" ? x : {}) as Partial<UsersView>;
  const d = DEFAULT_USERS;
  const groups: Record<string, Grp> = {};
  if (u.groups && typeof u.groups === "object") for (const [id, g] of Object.entries(u.groups)) if (g === "A" || g === "B") groups[id] = g;
  const sort = u.sort && typeof u.sort === "object" && typeof u.sort.k === "string" && (u.sort.dir === 1 || u.sort.dir === -1) ? { k: u.sort.k, dir: u.sort.dir } : d.sort;
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  const m = (u.marks && typeof u.marks === "object" ? u.marks : {}) as Partial<UsersView["marks"]>;
  return {
    groups,
    slots: slotsFor(groups, u.slots && typeof u.slots === "object" ? u.slots : {}),
    active: u.active === "B" ? "B" : "A",
    query: sanitizeQuery(u.query),
    only: bool(u.only, d.only),
    sort,
    map: typeof u.map === "string" && (MAP_IDS as readonly string[]).includes(u.map) ? (u.map as MapId) : null,
    mode: u.mode === "first" || u.mode === "last" ? u.mode : "all",
    marks: { kill: bool(m.kill, d.marks.kill), death: bool(m.death, d.marks.death), loot: bool(m.loot, d.marks.loot) },
    panel: u.panel === "hidden" || u.panel === "full" ? u.panel : "split",
    // checked against the page's columns where they are used; here only their shape
    widths: Object.fromEntries(
      Object.entries(u.widths && typeof u.widths === "object" ? u.widths : {}).filter(([k, w]) => typeof k === "string" && k.length < 40 && typeof w === "number" && Number.isFinite(w) && w >= 20 && w <= 800),
    ),
    order: Array.isArray(u.order) ? u.order.filter((k): k is string => typeof k === "string" && k.length < 40).slice(0, 60) : [],
  };
}
/** show or hide the Map or Heatmaps side panel */
export function setPanel(page: PanelPage, shown: boolean) {
  state = { ...state, panels: { ...state.panels, [page]: shown } };
  emit();
}
export function toggleRail() {
  state = { ...state, rail: !state.rail };
  emit();
}
const sub = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function useView<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(
    sub,
    () => pick(state),
    () => pick(DEFAULT),
  );
}

export const DAYS = Array.from({ length: DAY_COUNT }, (_, i) => i);
