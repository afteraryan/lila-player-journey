"use client";
/**
 * How the Map page asks for one layer (DECISIONS.md, "Rules of the design" and stage B2):
 *
 * 1. Nothing is asked while the layer is off (resting the mouse on its toggle starts the request early).
 * 2. The first question is the map's answer with no filter. If it says `complete`, it is kept and the
 *    picker's filters (days, humans, bots, duration, unticked matches, one match) are applied to it in
 *    the browser: filter changes then ask nothing.
 * 3. If it was cut short, the server is asked again with the filter, once the filter settles. The old
 *    picture stays on screen, dimmed, until the new answer arrives.
 * 4. Events cut short come as counts per cell; zoomed in, they are asked for again with the visible
 *    rectangle (tileRect), so single events appear once the rectangle holds fewer than the cap.
 *
 * Routes come in pages (usePages), drawn as each page arrives.
 */
import { useEffect, useMemo, useState } from "react";
import { askRoute, getJson, peek, prefetch, routeUrl } from "@/lib/api";
import { emptyFilter, type Filter } from "@/lib/filter";
import type { ApiEvents, ApiPaths } from "@/lib/mapdata";
import { useQuery } from "./useApi";

type Extra = Record<string, string | number | null | undefined>;
/** after the filter changes, wait this long before asking the server again, so quick changes ask once */
const DEBOUNCE_MS = 250;

export interface Wide<A> {
  /** the map's answer with no filter, when it is complete: the browser filters it */
  whole: A | undefined;
  /** when that answer was cut short: the answer for the filter, or the last one while it loads */
  cut: A | undefined;
  /** the layer is wanted and nothing has arrived yet */
  loading: boolean;
  /** an answer for a new filter is on its way while the old one is on screen */
  refreshing: boolean;
  error: Error | null;
  retry: () => void;
}

interface Answer {
  map: string;
  complete: boolean;
}

/** the URL of a route's answer for a whole map, no filter */
export const wideUrl = (route: string, map: string, extra: Extra, v: string) => routeUrl(route, emptyFilter(map), extra, v);
/** start loading a map's answer early (the mouse rests on a toggle) */
export function warm(route: string, map: string, extra: Extra, v: string) {
  const url = wideUrl(route, map, extra, v);
  prefetch(url, () => getJson(url));
}

export function useWide<A extends Answer>(want: boolean, route: string, extra: Extra, map: string | null, filter: Filter | null, v: string | null): Wide<A> {
  const urlU = map && v != null ? wideUrl(route, map, extra, v) : null;
  const u = urlU ? peek<A>(urlU) : undefined;
  // an answer already in memory stays readable after the layer is switched off (it fades out), with no request
  const qU = useQuery<A>(urlU && (want || u !== undefined) ? urlU : null, () => getJson<A>(urlU!));
  const urlF = filter && map && v != null ? routeUrl(route, filter, extra, v) : null;
  const cutShort = u !== undefined && !u.complete;
  const needF = want && cutShort && urlF !== null && urlF !== urlU;
  const qF = useQuery<A>(needF ? urlF : null, () => askRoute<A>(route, filter!, extra, v!), { debounce: DEBOUNCE_MS });
  // never another map's answer, even for the moment after the map changes
  const f = qF.data && qF.data.map === map ? qF.data : undefined;
  const fNow = needF && urlF ? peek<A>(urlF) : undefined;
  return {
    whole: u?.complete ? u : undefined,
    cut: cutShort ? (urlF === urlU ? u : (fNow ?? f ?? u)) : undefined,
    loading: want && u === undefined && !qU.error,
    refreshing: needF && fNow === undefined && !qF.error,
    error: (want ? qU.error : null) ?? (needF ? qF.error : null),
    retry: () => {
      qU.retry();
      qF.retry();
    },
  };
}

/** one event layer of the Map page: which group and who logged the rows */
export interface EventSpec {
  groups: string;
  actor: "human" | "bot" | "all";
}
export interface EventLayer extends Wide<ApiEvents> {
  /** zoomed in on a layer that was cut short: the answer for the visible rectangle */
  rect: ApiEvents | undefined;
}
/** the cell size for a rectangle's grouped answer: about 64 cells across it, as the map-wide one */
export const cellFor = (r: { u0: number; u1: number }) => Math.max(1, Math.ceil((r.u1 - r.u0) / 64));

export function useEventLayer(want: boolean, spec: EventSpec, cap: number | undefined, map: string | null, filter: Filter | null, v: string | null, rect: { u0: number; v0: number; u1: number; v1: number } | null): EventLayer {
  const extra: Extra = { groups: spec.groups, actor: spec.actor === "all" ? null : spec.actor, cap };
  const w = useWide<ApiEvents>(want, "events", extra, map, filter, v);
  const base = w.cut;
  const needR = want && !!base && !base.complete && !!rect && !!filter && v != null;
  const rextra: Extra | null = needR ? { ...extra, ...rect!, cell: cellFor(rect!) } : null;
  const urlR = rextra ? routeUrl("events", filter!, rextra, v!) : null;
  const qR = useQuery<ApiEvents>(urlR, () => askRoute<ApiEvents>("events", filter!, rextra!, v!), { debounce: 300 });
  const rNow = urlR ? peek<ApiEvents>(urlR) : undefined;
  const r = needR ? (rNow ?? (qR.data && qR.data.map === map ? qR.data : undefined)) : undefined;
  return {
    ...w,
    rect: r,
    refreshing: w.refreshing || (needR && rNow === undefined && !qR.error),
    error: w.error ?? (needR ? qR.error : null),
    retry: () => {
      w.retry();
      qR.retry();
    },
  };
}

/* ---------- routes, in pages ---------- */

/** routes per page: small enough that they appear in a few batches */
export const PAGE = 300;
const pageExtra = (actor: string, cap: number | undefined, offset: number): Extra => ({ actor, cap, limit: PAGE, offset: offset || null });
/**
 * The URL of a later page from the first page's URL. In the canonical query the route's own parameters
 * are sorted (actor, cap, limit, offset) and v comes last, so offset goes right after limit; this is
 * the same URL routeUrl gives for that page.
 */
const pageUrl = (url0: string, offset: number) => url0.replace(`limit=${PAGE}`, `limit=${PAGE}&offset=${offset}`);

export interface Pages {
  /** the pages that have arrived, in order, stopping at the first one still missing */
  pages: ApiPaths[];
  /** journeys the filter holds, and the most the server gives */
  total: number | null;
  cap: number | null;
  /** routes that have arrived, and how many will */
  loaded: number;
  expected: number | null;
  /** every page within the cap has arrived */
  done: boolean;
  /** the first page says the routes were cut short (more than the cap) */
  cutShort: boolean;
  error: Error | null;
  retry: () => void;
}
/** the routes of one actor for one filter, page after page; pages already in memory are read with no request */
export function usePages(want: boolean, filter: Filter | null, actor: "human" | "bot", v: string | null, cap: number | undefined, debounce = 0): Pages {
  const [tick, bump] = useState(0);
  const [failed, setFailed] = useState<{ key: string; error: Error } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const url0 = filter && v != null ? routeUrl("paths", filter, pageExtra(actor, cap, 0), v) : null;
  // read what has arrived; the same pages give the same list, so what is drawn from it is made once
  const got = useMemo(() => {
    const p0 = url0 ? peek<ApiPaths>(url0) : undefined;
    const pages: ApiPaths[] = [];
    let loaded = 0;
    let done = false;
    const end = p0 ? Math.min(p0.total, p0.cap) : null;
    if (p0) {
      pages.push(p0);
      loaded = p0.rows.length;
      done = true;
      for (let o = PAGE; o < (end ?? 0); o += PAGE) {
        const p = peek<ApiPaths>(pageUrl(url0!, o));
        if (!p) {
          done = false;
          break;
        }
        pages.push(p);
        loaded += p.rows.length;
      }
    }
    return { p0, pages, loaded, done, end };
    // tick: a page arrived
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url0, tick]);
  const { p0, pages, loaded, done, end } = got;
  useEffect(() => {
    if (!want || !url0 || done) return;
    let live = true;
    const f = filter!,
      ver = v!;
    const timer = setTimeout(async () => {
      try {
        const first = await askRoute<ApiPaths>("paths", f, pageExtra(actor, cap, 0), ver);
        if (!live) return;
        bump((n) => n + 1);
        const last = Math.min(first.total, first.cap);
        const rest: Promise<unknown>[] = [];
        for (let o = PAGE; o < last; o += PAGE)
          rest.push(
            askRoute<ApiPaths>("paths", f, pageExtra(actor, cap, o), ver).then(() => {
              if (live) bump((n) => n + 1);
            }),
          );
        await Promise.all(rest);
      } catch (e) {
        if (live) setFailed({ key: url0, error: e instanceof Error ? e : new Error(String(e)) });
      }
    }, debounce);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // the URL of the first page says what is asked; filter and v are read through it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, url0, attempt, done]);
  const error = failed && failed.key === url0 && !done ? failed.error : null;
  return {
    pages,
    total: p0 ? p0.total : null,
    cap: p0 ? p0.cap : null,
    loaded,
    expected: end,
    done,
    cutShort: !!p0 && !p0.complete,
    error,
    retry: () => {
      setFailed(null);
      setAttempt((n) => n + 1);
    },
  };
}
/** start loading the first page of a map's routes early (the mouse rests on the toggle) */
export function warmPaths(map: string, actor: "human" | "bot", v: string, cap: number | undefined) {
  warm("paths", map, pageExtra(actor, cap, 0), v);
}

export interface RouteLayer {
  /** the map's routes with no filter, the pages arrived so far, when they are not cut short: the browser filters them */
  whole: ApiPaths[] | undefined;
  /** every page of `whole` has arrived */
  complete: boolean;
  /** cut short: the pages for the filter (or the map's, with no filter) that have arrived */
  cut: ApiPaths[] | undefined;
  /** how many routes the filter holds and how many are drawn, when cut short */
  shownOf: { shown: number; total: number } | null;
  loading: boolean;
  /** the pill: routes arrived and routes expected, while pages are on their way */
  progress: { loaded: number; expected: number } | null;
  refreshing: boolean;
  error: Error | null;
  retry: () => void;
}
/** the cut-short routes drawn last, per map and actor, shown dimmed while the next filter's pages load */
const lastCut = new Map<string, ApiPaths[]>();
/** one actor's routes: the map's pages first, then, if they were cut short, the filter's pages */
export function useRouteLayer(want: boolean, actor: "human" | "bot", cap: number | undefined, map: string | null, filter: Filter | null, v: string | null): RouteLayer {
  const fU = map ? emptyFilter(map) : null;
  const U = usePages(want, fU, actor, v, cap);
  const filtered = !!filter && !!map && v != null && routeUrl("paths", filter, {}, v) !== routeUrl("paths", fU!, {}, v);
  const needF = want && U.cutShort && filtered;
  const F = usePages(needF, needF ? filter : null, actor, v, cap, DEBOUNCE_MS);
  const src = needF ? F : U;
  // while the pages of a new filter load, the last routes drawn stay (dimmed)
  const lastKey = `${map}:${actor}`;
  let cutPages: ApiPaths[] | undefined;
  if (U.cutShort) {
    if (!needF) cutPages = U.pages;
    else if (F.pages.length) cutPages = F.pages;
    else cutPages = lastCut.get(lastKey) ?? U.pages;
  }
  useEffect(() => {
    if (cutPages?.length) lastCut.set(lastKey, cutPages);
  });
  const busy = want && !src.done && !src.error;
  return {
    whole: !U.cutShort && U.pages.length ? U.pages : undefined,
    complete: !U.cutShort && U.done,
    cut: cutPages,
    shownOf: U.cutShort && src.total != null ? { shown: src.loaded, total: src.total } : null,
    loading: want && (U.pages.length === 0 || (!U.cutShort && !U.done)) && !U.error,
    progress: busy && src.expected != null ? { loaded: src.loaded, expected: src.expected } : busy ? { loaded: 0, expected: 0 } : null,
    refreshing: needF && !F.pages.length && !F.error,
    error: U.error ?? (needF ? F.error : null),
    retry: () => {
      U.retry();
      F.retry();
    },
  };
}
