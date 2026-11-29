"use client";
/**
 * What the person has chosen, shared by the Map and Heatmaps pages:
 * the map, the filters that pick matches (the same ones the first viewer had), and which map layers are on.
 */
import { useSyncExternalStore } from "react";
import { DAY_COUNT, dayShort, MAP_IDS, shortId, type Ev, type Journey, type MapData, type MapId, type MapInfo, type Match, type Meta } from "./data";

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
  { id: "areaH", name: "Human spawn areas", group: "Spawn" },
  { id: "areaB", name: "Bot spawn areas", group: "Spawn" },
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

interface State {
  scope: Scope;
  on: Record<LayerId, boolean>;
  rail: boolean;
}

const DEFAULT: State = {
  scope: defaultScope("AmbroseValley"),
  on: { spawnH: true, spawnB: true, areaH: true, areaB: true, lastH: false, lastB: false, routeH: false, routeB: false, killH: true, killB: false, deathH: true, deathB: false, storm: true, lootH: false, lootB: false },
  rail: true,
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
    state = { scope: { ...defaultScope(s.scope.map), ...s.scope }, on: { ...DEFAULT.on, ...s.on }, rail: s.rail !== false };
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

/* ---------- cutting the data to the chosen matches ---------- */

export interface Cut {
  info: MapInfo;
  journeys: Journey[];
  events: Ev[];
  /** matches the cut covers */
  matches: number;
}

export function cut(meta: Meta, data: MapData, scope: Scope): Cut {
  const info = meta.mapById[scope.map];
  const list = chosen(info, scope);
  if (list.length === info.matches.length) return { info, journeys: data.journeys, events: data.events, matches: list.length };
  if (list.length === 1) {
    const md = data.byMatch.get(list[0].k);
    return { info, journeys: md?.journeys || [], events: md?.events || [], matches: 1 };
  }
  const ok = new Uint8Array(info.matches.length);
  for (const m of list) ok[m.k] = 1;
  return { info, journeys: data.journeys.filter((j) => ok[j.m]), events: data.events.filter((e) => ok[e.m]), matches: list.length };
}
export const DAYS = Array.from({ length: DAY_COUNT }, (_, i) => i);
