"use client";

import { useMemo } from "react";
import { filterOf, type ApiMatch } from "@/lib/api";
import type { Filter } from "@/lib/filter";
import { matchDataOf, type Ev, type MapInfo, type Meta } from "@/lib/data";
import type { Area } from "@/lib/mapview";
import {
  boxListOf,
  cellsOf,
  endsOf,
  eventsOf,
  matchInferredOf,
  routesOf,
  type ApiBox,
  type ApiJourneys,
  type ApiPaths,
  type End,
  type EvCell,
  type Route,
} from "@/lib/mapdata";
import { chosen, DURMAX, layerOf, NMAX, type LayerId, type Scope } from "@/lib/store";
import { inArea } from "../Stage";
import type { EventLayer } from "../useMapLayers";
import { EVENT_IDS, RANK, type EventId } from "./constants";
import { routeEnters, routePath } from "./geometry";
import { keyOf, type Boxed, type Who } from "./types";

/* ---------- answers turned into what is drawn, once per answer ---------- */

const made = new WeakMap<object, unknown>();
/** the shape made from an answer, made once and kept for as long as the answer is */
export function once<T>(key: object, make: () => T): T {
  let v = made.get(key) as T | undefined;
  if (v === undefined) {
    v = make();
    made.set(key, v);
  }
  return v;
}
/** events split by map layer */
export function byLayer(events: Ev[]): Record<EventId, Ev[]> {
  const out = Object.fromEntries(EVENT_IDS.map((id) => [id, [] as Ev[]])) as Record<EventId, Ev[]>;
  for (const e of events) out[layerOf(e) as EventId].push(e);
  return out;
}
/** one match from /api/matches/<id> as the Map page uses it: journeys (with the ones of a single sample), events, ends, routes and inferred items */
export function mapMatch(a: ApiMatch, k: number) {
  return once(a, () => {
    const md = matchDataOf(a, k, true);
    const samples = new Map(a.journeys.map((j) => [j.j, j.samples]));
    const ends: End[] = md.journeys.map((j) => ({ m: k, j: j.j, bot: j.bot, died: j.died, firstT: j.firstT, lastT: j.lastT, fu: j.fu, fv: j.fv, endU: j.endU, endV: j.endV, samples: samples.get(j.j) ?? 0 }));
    const routes: Route[] = md.journeys.filter((j) => j.segs.length).map((j) => ({ m: k, j: j.j, bot: j.bot, segs: j.segs, times: j.times, firstT: j.firstT }));
    return { ...md, ends, routes, inf: matchInferredOf(a.match.map, a.match.id, k, a.inferred, null) };
  });
}
export type MapMatch = ReturnType<typeof mapMatch>;

/**
 * The API filter for a scope, once it can be made (the same rule as the Heatmaps page): null while the
 * match tables are not known, or when the scope leaves no match.
 */
export function filterFor(scope: Scope, meta: Meta | null): Filter | null {
  const info = meta?.mapById[scope.map];
  if (!info) return null;
  if (!scope.match && !scope.days.some(Boolean)) return null;
  if (!chosen(info, scope).length) return null;
  return filterOf(
    scope,
    info.matches.map((m) => m.id),
    NMAX,
    DURMAX,
  );
}

/** what is drawn for the chosen matches, layer by layer */
export interface Parts {
  /** single events per event layer */
  ev: Record<EventId, Ev[]>;
  /** a layer cut short: the server's counts per cell, drawn as groups */
  cells: Record<EventId, EvCell[] | null>;
  endsH: End[];
  endsB: End[];
  lastH: End[];
  lastB: End[];
  routesH: Route[];
  routesB: Route[];
  pathH: Path2D;
  pathB: Path2D;
  boxes: Map<Route, [number, number, number, number]>;
  routeByKey: Map<string, Route>;
  /** the layer's drawn data is all there is for the chosen matches (so a box can be worked out here) */
  complete: Record<LayerId, boolean>;
  /** something of the layer has arrived */
  ready: Record<LayerId, boolean>;
}

/** what the browser keeps of the chosen matches: the map's answer filtered here, or one match's own answer */
export interface Keep {
  meta: Meta | null;
  ok: Uint8Array | null;
  /** every match of the map is chosen: nothing to filter */
  all: boolean;
  /** one match on its own: its own answer is used when the map's is not here */
  solo: boolean;
  md: MapMatch | null;
}
const keepOf = (k: Keep) => <T extends { m: number }>(list: T[]) => (k.all || !k.ok ? list : list.filter((x) => k.ok![x.m]));
/** one event layer, ready to draw */
export interface EvPart {
  ev: Ev[];
  cells: EvCell[] | null;
  complete: boolean;
  ready: boolean;
}
export function useEvPart(L: EventLayer, id: EventId, k: Keep): EvPart {
  const { whole, cut, rect } = L;
  const { meta, ok, all, solo, md } = k;
  return useMemo(() => {
    const none: EvPart = { ev: [], cells: null, complete: false, ready: false };
    if (!meta) return none;
    if (whole) return { ev: keepOf({ meta, ok, all, solo, md })(once(whole, () => eventsOf(meta, whole))), cells: null, complete: true, ready: true };
    if (solo) return md ? { ev: once(md.events, () => byLayer(md.events))[id], cells: null, complete: true, ready: true } : none;
    const a = rect ?? cut;
    if (!a) return none;
    if (a.complete) return { ev: once(a, () => eventsOf(meta, a)), cells: null, complete: a === cut, ready: true };
    return { ev: [], cells: once(a, () => cellsOf(a)), complete: false, ready: true };
  }, [whole, cut, rect, id, meta, ok, all, solo, md]);
}
/** spawns and last positions of one actor, ready to draw */
export function useEndsPart(whole: ApiJourneys | undefined, cut: ApiJourneys | undefined, bot: boolean, k: Keep): { list: End[]; complete: boolean; ready: boolean } {
  const { meta, ok, all, solo, md } = k;
  return useMemo(() => {
    if (!meta) return { list: [], complete: false, ready: false };
    if (whole) return { list: keepOf({ meta, ok, all, solo, md })(once(whole, () => endsOf(meta, whole))), complete: true, ready: true };
    if (solo) return md ? { list: md.ends.filter((e) => e.bot === bot), complete: true, ready: true } : { list: [], complete: false, ready: false };
    if (cut) return { list: once(cut, () => endsOf(meta, cut)), complete: cut.complete, ready: true };
    return { list: [], complete: false, ready: false };
  }, [whole, cut, bot, meta, ok, all, solo, md]);
}
/** the routes of one actor, ready to draw */
export function useRoutesPart(whole: ApiPaths[] | undefined, wholeDone: boolean, cut: ApiPaths[] | undefined, bot: boolean, k: Keep): { list: Route[]; complete: boolean; ready: boolean } {
  const { meta, ok, all, solo, md } = k;
  return useMemo(() => {
    if (!meta) return { list: [], complete: false, ready: false };
    if (whole) return { list: keepOf({ meta, ok, all, solo, md })(whole.flatMap((p) => once(p, () => routesOf(meta, p)))), complete: wholeDone, ready: true };
    if (solo) return md ? { list: md.routes.filter((r) => r.bot === bot), complete: true, ready: true } : { list: [], complete: false, ready: false };
    if (cut) return { list: cut.flatMap((p) => once(p, () => routesOf(meta, p))), complete: false, ready: true };
    return { list: [], complete: false, ready: false };
  }, [whole, wholeDone, cut, bot, meta, ok, all, solo, md]);
}

/** the players a drawn box selects, worked out here or from the server's list, with their whole journeys as the backdrop */
export function useBoxed(area: Area | null, parts: Parts | null, info: MapInfo | undefined, boxHere: boolean, served: ApiBox | undefined, meta: Meta | null, on: Record<LayerId, boolean>): Boxed | null {
  return useMemo(() => {
    if (!area || !parts || !info) return null;
    let list: (Who & { t: number })[] | null = null;
    if (boxHere) {
      const first = new Map<string, Who & { t: number }>();
      const seen = (m: number, j: number, t: number) => {
        const key = `${m}:${j}`;
        const old = first.get(key);
        if (!old || t < old.t) first.set(key, { m, j, t });
      };
      for (const id of EVENT_IDS) if (on[id]) for (const e of parts.ev[id]) if (inArea(area, e.u, e.v)) seen(e.m, e.j, e.t);
      for (const e of [...parts.endsH, ...parts.endsB]) {
        if ((e.bot ? on.spawnB : on.spawnH) && inArea(area, e.fu, e.fv)) seen(e.m, e.j, e.firstT);
        if (!e.died && (e.bot ? on.lastB : on.lastH) && inArea(area, e.endU, e.endV)) seen(e.m, e.j, e.lastT);
      }
      for (const r of [...parts.routesH, ...parts.routesB])
        if (r.bot ? on.routeB : on.routeH) {
          const t = routeEnters(r, area);
          if (t != null) seen(r.m, r.j, t);
        }
      const start = (m: number) => info.matches[m]?.start ?? 0;
      // a player whose route is not in the data (a single position) cannot be shown or stepped to
      list = [...first.values()].filter((w) => parts.routeByKey.has(keyOf(w))).sort((x, y) => start(x.m) - start(y.m) || x.m - y.m || x.t - y.t || x.j - y.j);
    } else if (served && meta) list = boxListOf(meta, served);
    const keys = new Set((list || []).map(keyOf));
    const routes = [...parts.routesH, ...parts.routesB].filter((r) => keys.has(keyOf(r)));
    const events = EVENT_IDS.flatMap((id) => parts.ev[id].filter((e) => keys.has(keyOf(e)))).sort((x, y) => RANK[x.g] - RANK[y.g]);
    return {
      list,
      keys,
      routes,
      ends: [...parts.endsH, ...parts.endsB].filter((e) => keys.has(keyOf(e))),
      pathH: routePath(routes.filter((r) => !r.bot)),
      pathB: routePath(routes.filter((r) => r.bot)),
      events,
    };
  }, [area, parts, info, boxHere, served, meta, on]);
}
