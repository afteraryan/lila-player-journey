"use client";
/**
 * What the person has chosen, shared by the Map and Heatmaps pages:
 * the map, the date or single match the data is cut to, and which map layers are on.
 */
import { useSyncExternalStore } from "react";
import { DAY_COUNT, dayLabel, MAP_IDS, shortId, type Ev, type Journey, type MapData, type MapId, type MapInfo, type Meta } from "./data";

export interface Scope {
  map: MapId;
  /** 0 to 4 for one date, null for all dates */
  day: number | null;
  /** one match id, or null */
  match: string | null;
}

export const LAYERS = [
  { id: "routeH", name: "Human routes", group: "Routes" },
  { id: "routeB", name: "Bot routes", group: "Routes" },
  { id: "killH", name: "Kills by humans", group: "Kills" },
  { id: "killB", name: "Kills by bots", group: "Kills" },
  { id: "deathH", name: "Human deaths", group: "Deaths" },
  { id: "deathB", name: "Bot deaths", group: "Deaths" },
  { id: "storm", name: "Storm deaths", group: "Deaths" },
  { id: "lootH", name: "Loot by humans", group: "Loot" },
  { id: "lootB", name: "Loot by bots", group: "Loot" },
] as const;
export type LayerId = (typeof LAYERS)[number]["id"];
export const EVENT_LAYERS = LAYERS.filter((l) => l.group !== "Routes");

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
  scope: { map: "AmbroseValley", day: null, match: null },
  on: { routeH: true, routeB: false, killH: true, killB: false, deathH: true, deathB: false, storm: true, lootH: false, lootB: false },
  rail: true,
};
let state: State = DEFAULT;
let loaded = false;
const subs = new Set<() => void>();
const KEY = "lila-view-1";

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
    if (!MAP_IDS.includes(s.scope.map)) return;
    state = { scope: s.scope, on: { ...DEFAULT.on, ...s.on }, rail: s.rail !== false };
    subs.forEach((f) => f());
  } catch {}
}
export function setScope(scope: Scope) {
  state = { ...state, scope };
  emit();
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

/* ---------- cutting the data to the chosen date or match ---------- */

export interface Cut {
  info: MapInfo;
  journeys: Journey[];
  events: Ev[];
  /** matches the cut covers */
  matches: number;
}

export function cut(meta: Meta, data: MapData, scope: Scope): Cut {
  const info = meta.mapById[scope.map];
  const one = scope.match ? meta.byId.get(scope.match) : undefined;
  if (one && one.map === scope.map) {
    const md = data.byMatch.get(one.k);
    return { info, journeys: md?.journeys || [], events: md?.events || [], matches: 1 };
  }
  if (scope.day == null) return { info, journeys: data.journeys, events: data.events, matches: info.matches.length };
  const ok = info.matches.map((m) => m.day === scope.day);
  return {
    info,
    journeys: data.journeys.filter((j) => ok[j.m]),
    events: data.events.filter((e) => ok[e.m]),
    matches: ok.filter(Boolean).length,
  };
}

/** "All dates", "Thu 12 Feb" or "Match 9df97a3c" */
export function scopeLabel(scope: Scope): string {
  if (scope.match) return `Match ${shortId(scope.match)}`;
  return scope.day == null ? "All dates" : dayLabel(scope.day);
}
export const DAYS = Array.from({ length: DAY_COUNT }, (_, i) => i);
