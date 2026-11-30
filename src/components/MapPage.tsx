"use client";

import { CheckIcon } from "@heroicons/react/16/solid";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson, getMatch, getMeta, matchUrl, peek, prefetchMatch, routeUrl, versionOf, type ApiMatch } from "@/lib/api";
import { emptyFilter } from "@/lib/filter";
import { clockPHT, dayLabel, mmss, shortId, spawnAreasOf, type ApiSpawns, type Ev, type Journey, type SpawnArea } from "@/lib/data";
import { around, Boxes, groupPoints, iconBox, place, spread } from "@/lib/cluster";
import { COLOR, LCOL, MARK_FAR, markSize, sprite, trueSize, VIEW_MID, VIEW_NEAR, whoOf } from "@/lib/markers";
import type { Area, MapView } from "@/lib/mapview";
import {
  countsOf,
  inferredOf,
  sumCounts,
  testCaps,
  tileRect,
  type ApiBox,
  type ApiCounts,
  type ApiInferences,
  type ApiJourneys,
  type End,
  type EvCell,
  type Route,
} from "@/lib/mapdata";
import { chosen, clearWantedPlayer, EVENT_LAYERS, LAYERS, layerOf, setLayer, setLayers, setPanel, useView, wantedPlayer, type LayerId } from "@/lib/store";
import { INF_MARKERS, infShown, infSprite, untrackedNote, useInfView, type Inferred, type InfMarker, type Item } from "@/lib/inferred";
import { drawMarks, drawZoneLabels, drawZones, InferredPanel, InferredTip, itemsOfJourney, itemTip, useInfParts, zoneAt, zoneTip } from "./Inferred";
import { LoadError, LoadPill, NumChip, RefreshBar } from "./Loading";
import { MapCard } from "./MapPicker";
import { areaShare, compact, inArea, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import PlayerCard, { cardHeight, PlayerCardWaiting, type Step } from "./PlayerCard";
import { CheckRow, LayerIcon, useMetaQuery, PanelEdge } from "./ui";
import { useQuery } from "./useApi";
import { useEventLayer, useRouteLayer, useWide, warm, warmPaths, type EventLayer } from "./useMapLayers";
import {
  BOX_ICONS,
  BOX_LAYERS,
  BOX_PATHS,
  CARD_W,
  CLOSE_RADIUS,
  DIM,
  DRAW_ORDER,
  EVENT_IDS,
  FADE,
  FINE_RADIUS,
  FINE_ZOOM,
  GLYPH_OF,
  groupSize,
  GROUPS,
  HOVER_PREFETCH_MS,
  LAYER_FADE_MS,
  LEAN,
  RANK,
  ROUTE_REACH,
  SPEC,
  WIDE_RADIUS,
  type EventId,
} from "./map/constants";
import { boxOf, reachOf, routeDist2, routePath } from "./map/geometry";
import { NAME_OF, WHAT } from "./map/labels";
import { filterFor, mapMatch, once, useBoxed, useEndsPart, useEvPart, useRoutesPart, type EvPart, type MapMatch, type Parts } from "./map/parts";
import { keyOf, sameWho, type GroupIcon, type Hit, type Lined, type Who } from "./map/types";

export default function MapPage() {
  const panelShown = useView((s) => s.panels.map);
  const metaQ = useMetaQuery();
  const meta = metaQ.data ?? null;
  const apiMeta = useQuery("/api/meta", getMeta);
  const v = apiMeta.data ? versionOf(apiMeta.data) : null;
  const scope = useView((s) => s.scope);
  const ist = useInfView();
  // the spawn areas are inferred data: they show only while the Inferred switch is on, and the two rows keep their own choice
  const onStore = useView((s) => s.on);
  const on = useMemo(() => (ist.all ? onStore : { ...onStore, areaH: false, areaB: false }), [ist.all, onStore]);
  const router = useRouter();
  const info = meta?.mapById[scope.map];
  const mapMeta = apiMeta.data?.maps.find((m) => m.id === scope.map);
  const [canvasRef, mv] = useMapView(mapMeta || meta ? scope.map : null, mapMeta?.scale ?? info?.scale ?? 1000);
  const [tip, setTip] = useState<{ x: number; y: number; h: Hit } | null>(null);
  /** the selected player, and the second their Live Map opens at */
  // the player chosen by a click or the stepper, and the box that was open then
  const [picked, setPicked] = useState<{ w: (Who & { t: number }) | null; area: Area | null }>(() => ({ w: wantedPlayer(), area: null }));
  // A match page can ask for a player to be selected when this page opens. The request is used once:
  // it is kept until the map has gone to that player's route.
  const fitFor = useRef<Who | null>(wantedPlayer());
  // Next keeps this page mounted while another page is open, so the request can also arrive while it is
  // hidden; its effects run again when it is shown, which is when the request is used and cleared.
  useEffect(() => {
    const w = wantedPlayer();
    if (w) fitFor.current = w;
    clearWantedPlayer();
  }, []);
  /** the box drawn with the area tool, if there is one */
  const [area, setArea] = useState<Area | null>(null);
  // A player is a match number and a journey number of one map, so another map lets go of the player and
  // the box (on another map the same numbers are someone else). A new request from a match page selects
  // its player, also when this page was already mounted.
  const wanted = wantedPlayer();
  const [seen, setSeen] = useState(() => ({ map: scope.map, wanted }));
  if (seen.map !== scope.map || (wanted && wanted !== seen.wanted)) {
    setSeen({ map: scope.map, wanted });
    setPicked({ w: wanted, area: null });
    if (seen.map !== scope.map) setArea(null);
  }
  /** the player under the mouse: kept outside React state so moving the mouse only repaints the canvas */
  const hov = useRef<Who | null>(null);
  /** the canvas everything but the selected player is painted on while a player is selected */
  const restLayer = useRef<HTMLCanvasElement | null>(null);
  /** the canvas the box's inactive players are painted on, before it goes on the map faint */
  const boxLayer = useRef<HTMLCanvasElement | null>(null);
  /** the visible part of the map in whole tiles, once zoomed in (for layers cut short) */
  const [tile, setTile] = useState<{ u0: number; v0: number; u1: number; v1: number } | null>(null);

  const caps = testCaps();
  const map = meta && v != null ? scope.map : null;
  const filter = useMemo(() => filterFor(scope, meta), [scope, meta]);
  const chosenList = useMemo(() => (info ? chosen(info, scope) : null), [info, scope]);
  const chosenK = useMemo(() => (chosenList ? chosenList.map((m) => m.k) : null), [chosenList]);
  const ok = useMemo(() => {
    if (!info || !chosenK) return null;
    const a = new Uint8Array(info.matches.length);
    for (const k of chosenK) a[k] = 1;
    return a;
  }, [info, chosenK]);
  const all = !!info && chosenK?.length === info.matches.length;
  // One match on its own (a click in the match list, or Open in Map): the match's own answer holds every
  // layer, so it is drawn from that unless the whole map's answer for a layer is already here.
  const one = chosenList?.length === 1 && scope.match ? chosenList[0] : null;
  const oneQ = useQuery<ApiMatch>(one && v != null ? matchUrl(one.id, v) : null, () => getMatch(one!.id, v!));
  const md: MapMatch | null = one && oneQ.data && oneQ.data.match.id === one.id ? mapMatch(oneQ.data, one.k) : null;
  const solo = !!one;

  // what the box needs besides the layers that are on: every player's whole journey is its backdrop
  const boxOpen = !!area;
  const need = (id: LayerId) => !solo && (on[id] || boxOpen);

  const evL: Record<EventId, EventLayer> = {
    killH: useEventLayer(need("killH"), SPEC.killH, caps.events, map, filter, v, tile),
    killB: useEventLayer(need("killB"), SPEC.killB, caps.events, map, filter, v, tile),
    deathH: useEventLayer(need("deathH"), SPEC.deathH, caps.events, map, filter, v, tile),
    deathB: useEventLayer(need("deathB"), SPEC.deathB, caps.events, map, filter, v, tile),
    storm: useEventLayer(need("storm"), SPEC.storm, caps.events, map, filter, v, tile),
    lootH: useEventLayer(need("lootH"), SPEC.lootH, caps.events, map, filter, v, tile),
    lootB: useEventLayer(need("lootB"), SPEC.lootB, caps.events, map, filter, v, tile),
  };
  const jcap = caps.journeys;
  const endsHL = useWide<ApiJourneys>(need("spawnH") || need("lastH"), "journeys", { actor: "human", cap: jcap }, map, filter, v);
  const endsBL = useWide<ApiJourneys>(need("spawnB") || need("lastB"), "journeys", { actor: "bot", cap: jcap }, map, filter, v);
  const routeHL = useRouteLayer(need("routeH"), "human", caps.paths, map, filter, v);
  const routeBL = useRouteLayer(need("routeB"), "bot", caps.paths, map, filter, v);
  const areasQ = useQuery<ApiSpawns>(map && (on.areaH || on.areaB || peek(routeUrl("spawns", emptyFilter(map!), {}, v!))) ? routeUrl("spawns", emptyFilter(map!), {}, v!) : null, () =>
    getJson<ApiSpawns>(routeUrl("spawns", emptyFilter(map!), {}, v!)),
  );
  const infOn = ist.all && Object.values(ist.on).some(Boolean);
  const infL = useWide<ApiInferences>(infOn, "inferences", {}, map, filter, v);
  const countsQ = useQuery<ApiCounts>(map ? routeUrl("counts", emptyFilter(map!), {}, v!) : null, () => getJson<ApiCounts>(routeUrl("counts", emptyFilter(map!), {}, v!)));

  const areas: SpawnArea[] = useMemo(() => (areasQ.data && areasQ.data.map === scope.map && info ? spawnAreasOf(areasQ.data, info.scale) : []), [areasQ.data, scope.map, info]);
  const counts = useMemo(() => {
    const a = countsQ.data;
    if (!a || !meta || !info || !chosenK || a.map !== scope.map) return null;
    return sumCounts(
      once(a, () => countsOf(meta, a, info.matches.length)),
      chosenK,
    );
  }, [countsQ.data, meta, info, chosenK, scope.map]);

  // the inferred layer: the map's answer, its markers shown only for the chosen matches (exit zones are map-wide)
  const infAns = infL.whole ?? infL.cut;
  const inf: Inferred | null = infAns && meta && infAns.map === scope.map ? once(infAns, () => inferredOf(meta, infAns)) : null;
  const infParts = useInfParts(inf, chosenK);

  const kp = { meta, ok, all, solo, md };
  const pkillH = useEvPart(evL.killH, "killH", kp);
  const pkillB = useEvPart(evL.killB, "killB", kp);
  const pdeathH = useEvPart(evL.deathH, "deathH", kp);
  const pdeathB = useEvPart(evL.deathB, "deathB", kp);
  const pstorm = useEvPart(evL.storm, "storm", kp);
  const plootH = useEvPart(evL.lootH, "lootH", kp);
  const plootB = useEvPart(evL.lootB, "lootB", kp);
  const pendsH = useEndsPart(endsHL.whole, endsHL.cut, false, kp);
  const pendsB = useEndsPart(endsBL.whole, endsBL.cut, true, kp);
  const proutesH = useRoutesPart(routeHL.whole, routeHL.complete, routeHL.cut, false, kp);
  const proutesB = useRoutesPart(routeBL.whole, routeBL.complete, routeBL.cut, true, kp);
  const parts: Parts | null = useMemo(() => {
    if (!meta || !ok) return null;
    const evParts: Record<EventId, EvPart> = { killH: pkillH, killB: pkillB, deathH: pdeathH, deathB: pdeathB, storm: pstorm, lootH: plootH, lootB: plootB };
    const ev = {} as Record<EventId, Ev[]>;
    const cells = {} as Record<EventId, EvCell[] | null>;
    const complete = {} as Record<LayerId, boolean>;
    const ready = {} as Record<LayerId, boolean>;
    for (const id of EVENT_IDS) {
      const p = evParts[id];
      ev[id] = p.ev;
      cells[id] = p.cells;
      complete[id] = p.complete;
      ready[id] = p.ready;
    }
    for (const id of ["spawnH", "lastH"] as const) [complete[id], ready[id]] = [pendsH.complete, pendsH.ready];
    for (const id of ["spawnB", "lastB"] as const) [complete[id], ready[id]] = [pendsB.complete, pendsB.ready];
    [complete.routeH, ready.routeH, complete.routeB, ready.routeB] = [proutesH.complete, proutesH.ready, proutesB.complete, proutesB.ready];
    complete.areaH = complete.areaB = ready.areaH = ready.areaB = true;
    const routesH = proutesH.list,
      routesB = proutesB.list;
    const boxes = new Map<Route, [number, number, number, number]>();
    const routeByKey = new Map<string, Route>();
    for (const r of [...routesH, ...routesB]) {
      boxes.set(r, boxOf(r));
      routeByKey.set(keyOf(r), r);
    }
    return {
      ev,
      cells,
      endsH: pendsH.list,
      endsB: pendsB.list,
      lastH: pendsH.list.filter((e) => !e.died),
      lastB: pendsB.list.filter((e) => !e.died),
      routesH,
      routesB,
      pathH: routePath(routesH),
      pathB: routePath(routesB),
      boxes,
      routeByKey,
      complete,
      ready,
    };
  }, [meta, ok, pkillH, pkillB, pdeathH, pdeathB, pstorm, plootH, plootB, pendsH, pendsB, proutesH, proutesB]);

  /** per layer: is new data on its way over old data (the old is drawn dimmed) */
  const dim = {} as Record<LayerId, boolean>;
  for (const id of EVENT_IDS) dim[id] = evL[id].refreshing;
  dim.spawnH = dim.lastH = endsHL.refreshing;
  dim.spawnB = dim.lastB = endsBL.refreshing;
  dim.routeH = routeHL.refreshing;
  dim.routeB = routeBL.refreshing;
  const dimKey = LAYERS.map((l) => (on[l.id] && dim[l.id] ? 1 : 0)).join("");

  // the players the drawn box selects: worked out here when every layer it looks at is complete,
  // otherwise asked of the server (/api/box)
  const onBox = BOX_LAYERS.filter((id) => on[id]);
  const cutSome = !!parts && onBox.some((id) => parts.ready[id] && !parts.complete[id]);
  const routesAll = !!parts && (solo ? !!md : parts.complete.routeH && parts.complete.routeB);
  const boxHere = !!area && !!parts && !cutSome && onBox.every((id) => parts.complete[id]) && routesAll;
  const boxServer = !!area && cutSome && !!filter && v != null;
  const boxQ = useQuery<ApiBox>(
    boxServer
      ? routeUrl(
          "box",
          filter!,
          {
            u0: Math.max(0, Math.round(area!.u0)),
            v0: Math.max(0, Math.round(area!.v0)),
            u1: Math.min(10000, Math.round(area!.u1)),
            v1: Math.min(10000, Math.round(area!.v1)),
            layers: onBox.join(","),
            cap: caps.box,
          },
          v!,
        )
      : null,
    () =>
      getJson<ApiBox>(
        routeUrl(
          "box",
          filter!,
          { u0: Math.max(0, Math.round(area!.u0)), v0: Math.max(0, Math.round(area!.v0)), u1: Math.min(10000, Math.round(area!.u1)), v1: Math.min(10000, Math.round(area!.v1)), layers: onBox.join(","), cap: caps.box },
          v!,
        ),
      ),
  );
  const boxed = useBoxed(area, parts, info, boxHere, boxServer && !boxQ.refreshing ? boxQ.data : undefined, meta, on);
  // A new box makes its first player the active one, once its list is known (the view stays on the box),
  // until another player is chosen.
  const boxFirst = area && boxed?.list?.length ? boxed.list[0] : null;
  const pick = boxFirst && picked.area !== area ? boxFirst : picked.w;
  const setPick = useCallback((w: (Who & { t: number }) | null) => setPicked({ w, area }), [area]);
  /** the box was drawn or closed: closing it keeps the player who was active */
  const onArea = (a: Area | null) => {
    if (!a) setPicked({ w: pick, area: null });
    setArea(a);
  };
  // the selected player: their whole match, from /api/matches/<id> (kept in memory, so stepping back is free)
  const pickMatch = pick && info ? info.matches[pick.m] : undefined;
  const selQ = useQuery<ApiMatch>(pickMatch && v != null ? matchUrl(pickMatch.id, v) : null, () => getMatch(pickMatch!.id, v!));
  const selData = selQ.data && pickMatch && selQ.data.match.id === pickMatch.id ? mapMatch(selQ.data, pickMatch.k) : null;
  const pickShown = !!pick && !!ok?.[pick.m];
  const sel = useMemo(() => {
    if (!pick || !selData || !pickShown || !pickMatch) return null;
    const j = selData.journeys.find((x) => x.j === pick.j);
    if (!j) return null;
    // loot first, kills and deaths on top of it
    const events = selData.events.filter((e) => e.j === pick.j).sort((a, b) => RANK[a.g] - RANK[b.g]);
    return { j, events, path: routePath([j]), t: pick.t, peers: selData.journeys, inf: selData.inf, match: pickMatch };
  }, [pick, selData, pickShown, pickMatch]);
  // while the next player's match loads, the last card stays, dimmed
  const [held, setHeld] = useState(sel);
  if (sel && sel !== held) setHeld(sel);
  if (!pick && held) setHeld(null);
  const card = sel ?? (pickShown ? held : null);

  // The height of the tallest card among the box's players. While they are stepped through, the top of
  // the card is held where that card's top is, so the stepper does not move under the mouse.
  const boxedHeight = useMemo(() => {
    if (!boxed || !boxed.list?.length) return undefined;
    const mine = new Map<string, Ev[]>();
    for (const e of boxed.events) {
      const k = keyOf(e);
      const l = mine.get(k);
      if (l) l.push(e);
      else mine.set(k, [e]);
    }
    let h = 0;
    for (const e of boxed.ends) h = Math.max(h, cardHeight(e, mine.get(keyOf(e)) || []));
    return h || undefined;
  }, [boxed]);
  // a new box makes its first player the active one, once its list is known; the view stays on the box
  // the players before and after the active one in the box start loading, so stepping is quick
  useEffect(() => {
    const list = boxed?.list;
    if (!list?.length || !pick || !info || v == null) return;
    const at = list.findIndex((w) => sameWho(w, pick));
    for (const d of [1, -1]) {
      const w = list[(at + d + list.length) % list.length];
      if (w) prefetchMatch(info.matches[w.m].id, v);
    }
  }, [boxed, pick, info, v]);

  // Zooms in or out until a player's whole route is in view. The card lies over the right side of the
  // map, so the route is fitted into what is left of it.
  const showRoute = useCallback(
    (s: { j: Journey; events: Ev[] }) => {
      if (!mv) return;
      const [u0, v0, u1, v1] = reachOf(s.j, s.events);
      // on a narrow map there is no room beside the card, so the route is fitted to the whole map instead
      const beside = mv.w - CARD_W - 80 >= 200;
      mv.fitBox(u0, v0, u1, v1, { l: 40, t: 48, b: 72, r: beside ? CARD_W + 40 : 40 });
    },
    [mv],
  );
  // the map goes to a player's route once their match has arrived
  useEffect(() => {
    const w = fitFor.current;
    if (!w || !mv || !sel || !sameWho(w, sel.j)) return;
    fitFor.current = null;
    showRoute(sel);
  }, [mv, sel, showRoute]);
  /** select a player. Without a box the map goes to their route; with a box the view stays on the box. */
  const choose = useCallback(
    (w: Who & { t: number }) => {
      setPick(w);
      fitFor.current = area ? null : w;
      if (!area && sel && sameWho(w, sel.j)) showRoute(sel);
    },
    [area, sel, showRoute, setPick],
  );

  // the grouped icons of the last zoom level drawn, kept so dragging the map does not regroup them
  const grouped = useRef<{ key: string; src: unknown; items: GroupIcon[]; k: number } | null>(null);

  /** how much of each layer is showing, 0 to 1: ticking a box fades its layer in or out instead of popping */
  const shown = useRef<Record<string, number> | null>(null);
  const hasParts = !!parts;
  useEffect(() => {
    // every layer starts at 0, so the icons and routes fade in once the data has loaded
    const cur = (shown.current ||= Object.fromEntries(LAYERS.map((l) => [l.id, 0])));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const l of LAYERS) cur[l.id] = on[l.id] ? 1 : 0;
      mv?.invalidate();
      return;
    }
    if (!mv || !hasParts) return;
    let raf = 0,
      last = performance.now();
    const step = (now: number) => {
      const d = (now - last) / LAYER_FADE_MS;
      last = now;
      let busy = false;
      for (const l of LAYERS) {
        const want = on[l.id] ? 1 : 0,
          val = cur[l.id];
        if (val === want) continue;
        cur[l.id] = want > val ? Math.min(want, val + d) : Math.max(want, val - d);
        if (cur[l.id] !== want) busy = true;
      }
      mv.invalidate();
      raf = busy ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on, mv, hasParts]);

  // resting on a player starts loading their match, so a click shows the card at once
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!mv) return;
    const version = v;
    /** the route of a player under the mouse: from the routes on the map, or from their match once it is in memory */
    const routeOf = (w: Who): (Lined & { bot: boolean }) | null => {
      const r = parts?.routeByKey.get(keyOf(w));
      if (r) return r;
      const id = info?.matches[w.m]?.id;
      const a = id && version != null ? peek<ApiMatch>(matchUrl(id, version)) : undefined;
      if (!a) return null;
      return mapMatch(a, w.m).journeys.find((x) => x.j === w.j) ?? null;
    };
    const dimmed = (id: LayerId) => dimKey[LAYERS.findIndex((l) => l.id === id)] === "1";
    /** the share of a layer showing right now, between 0 and 1 while it fades, dimmed while new data loads over it */
    const A = (id: LayerId) => (shown.current?.[id] ?? 0) * (dimmed(id) ? DIM : 1);
    const isGrouped = (id: LayerId, zoom: number) => !!parts?.cells[id as EventId] || (id !== "storm" && zoom < VIEW_NEAR);
    const groupsFor = (ctx: CanvasRenderingContext2D, m: MapView) => {
      if (!parts) return null;
      const ids = DRAW_ORDER.filter((id) => A(id) > 0 && isGrouped(id, m.zoom)) as EventId[];
      const wide = m.zoom < VIEW_MID,
        fine = m.zoom >= FINE_ZOOM;
      // the zoom where this set of groups begins, and the map scale there
      const from = wide ? 1 : fine ? FINE_ZOOM : VIEW_MID;
      const k = m.fitK * from;
      const key = `${from}|${m.fitK}|${ids.join()}`;
      const old = grouped.current;
      if (old && old.key === key && old.src === parts) return old;
      const R = wide ? WIDE_RADIUS : fine ? FINE_RADIUS : CLOSE_RADIUS;
      const one = wide ? MARK_FAR : trueSize(m.metres, k);
      const big = groupSize(one, wide);
      const items: GroupIcon[] = [];
      for (const id of ids) {
        const cells = parts.cells[id];
        const list: (Ev | EvCell)[] = cells ?? parts.ev[id];
        if (!list.length) continue;
        // close groups stay exactly where their events are
        const lean = wide ? LEAN[GLYPH_OF[id][0]] || [0, 0] : [0, 0];
        for (const g of groupPoints(list, k, R)) {
          // a server cell is always a group: it has no match or moment of its own
          const single = g.one && !("cell" in g.one) ? (g.one as Ev) : null;
          const many = g.n > 1;
          const x = g.x + (many ? lean[0] : 0),
            y = g.y + (many ? lean[1] : 0);
          items.push({ id, n: g.n, one: single, x, y, ox: x, oy: y, s: many ? big : one, badge: null });
        }
      }
      spread(items, wide ? 16 : 8);
      // the biggest groups choose the side for their number first
      const boxes = new Boxes(items.map(iconBox));
      ctx.font = "700 10px Inter, system-ui, sans-serif";
      for (const a of items.filter((a) => a.n > 1).sort((a, b) => b.n - a.n)) {
        const t = compact(a.n),
          w = Math.max(15, ctx.measureText(t).width + 8);
        const q = place(boxes, a.x, a.y, w, 14, around(a.s, w, 14), 3);
        a.badge = { x: q[0], y: q[1], w, t };
      }
      return (grouped.current = { key, src: parts, items, k });
    };
    const draw = (real: CanvasRenderingContext2D, m: MapView) => {
      if (!parts) return;
      const few = chosenK?.length === 1;
      let ctx = real;
      if (sel) {
        const cv = restLayer.current || (restLayer.current = document.createElement("canvas"));
        if (cv.width !== real.canvas.width || cv.height !== real.canvas.height) {
          cv.width = real.canvas.width;
          cv.height = real.canvas.height;
        }
        ctx = cv.getContext("2d")!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
      }
      ctx.save();
      ctx.translate(m.X(0), m.Y(0));
      ctx.scale(m.k, m.k);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      // spawn areas lie on the ground, under everything: humans first, bots on top with a dashed edge
      const areaA = (a: SpawnArea) => A(a.bot ? "areaB" : "areaH");
      const shownAreas = areas.filter((a) => areaA(a) > 0).sort((a, b) => Number(a.bot) - Number(b.bot));
      for (const a of shownAreas) {
        ctx.beginPath();
        ctx.arc(a.u, a.v, a.r, 0, 6.3);
        ctx.globalAlpha = (a.bot ? 0.3 : 0.2) * areaA(a);
        ctx.fillStyle = a.bot ? COLOR.bot : COLOR.human;
        ctx.fill();
      }
      for (const a of shownAreas) {
        ctx.beginPath();
        ctx.arc(a.u, a.v, a.r, 0, 6.3);
        ctx.setLineDash(a.bot ? [5 / m.k, 3 / m.k] : []);
        ctx.globalAlpha = 0.35 * areaA(a);
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 2.6 / m.k;
        ctx.stroke();
        ctx.globalAlpha = 0.9 * areaA(a);
        ctx.strokeStyle = a.bot ? COLOR.bot : COLOR.human;
        ctx.lineWidth = 1.4 / m.k;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (A("routeB") > 0) {
        ctx.strokeStyle = COLOR.bot;
        ctx.globalAlpha = (few ? 0.9 : 0.5) * A("routeB");
        ctx.lineWidth = 1.4 / m.k;
        ctx.setLineDash([4 / m.k, 3 / m.k]);
        ctx.stroke(parts.pathB);
        ctx.setLineDash([]);
      }
      if (A("routeH") > 0) {
        ctx.strokeStyle = COLOR.human;
        ctx.globalAlpha = (few ? 0.95 : Math.min(0.8, Math.max(0.14, 12 / Math.max(1, parts.routesH.length)) + m.zoom * 0.07)) * A("routeH");
        ctx.lineWidth = (few ? 2.2 : 1.4) / m.k;
        ctx.stroke(parts.pathH);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      // inferred exit zones lie on the ground like spawn areas, under every marker
      if (inf && infShown(ist, "zones")) drawZones(ctx, m, inf.zones);
      const vis = m.visible();
      // icons follow the map the same way players do on a match's Live Map
      const size = markSize(m);
      const pad = size / m.k;
      const off = (u: number, v: number) => u < vis.u0 - pad || u > vis.u1 + pad || v < vis.v0 - pad || v > vis.v1 + pad;
      ctx.font = "600 10px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      // the name of a spawn area (H1, B3), once there is room for it
      if (m.zoom >= VIEW_MID) {
        ctx.textAlign = "center";
        for (const a of shownAreas) {
          const x = m.X(a.u),
            y = m.Y(a.v) - a.r * m.k - 8;
          ctx.globalAlpha = areaA(a);
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,0.8)";
          ctx.strokeText(a.id, x, y);
          ctx.fillStyle = a.bot ? COLOR.bot : COLOR.human;
          ctx.fillText(a.id, x, y);
        }
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
      // last positions and spawns: bots under humans
      const ends: [LayerId, End[], "first" | "last"][] = [
        ["lastB", parts.lastB, "last"],
        ["lastH", parts.lastH, "last"],
        ["spawnB", parts.endsB, "first"],
        ["spawnH", parts.endsH, "first"],
      ];
      for (const [id, list, g] of ends) {
        if (!A(id)) continue;
        ctx.globalAlpha = A(id);
        const sp = sprite(g, id.endsWith("B") ? "b" : "h");
        for (const e of list) {
          const u = g === "first" ? e.fu : e.endU,
            v = g === "first" ? e.fv : e.endV;
          if (off(u, v)) continue;
          ctx.drawImage(sp, m.X(u) - size / 2, m.Y(v) - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
      const groups = DRAW_ORDER.some((id) => A(id) > 0 && isGrouped(id, m.zoom)) ? groupsFor(ctx, m) : null;
      if (groups) {
        // a group sits where its events are at the present zoom, plus the nudge it got at its zoom step
        const f = m.k / groups.k,
          ox = m.X(0),
          oy = m.Y(0),
          wide = m.zoom < VIEW_MID,
          big = groupSize(size, wide),
          far = big + 40;
        const seen: { a: GroupIcon; x: number; y: number }[] = [];
        for (const a of groups.items) {
          const x = ox + a.ox * f + (a.x - a.ox),
            y = oy + a.oy * f + (a.y - a.oy);
          if (x > -far && y > -far && x < m.w + far && y < m.h + far) seen.push({ a, x, y });
        }
        for (const { a, x, y } of seen) {
          const [g, who] = GLYPH_OF[a.id];
          // drawn at the present icon size, so a single marker here matches the ungrouped ones around it
          const d = a.n > 1 ? big : size;
          ctx.globalAlpha = A(a.id);
          ctx.drawImage(sprite(g, who), x - d / 2, y - d / 2, d, d);
        }
        // count badges go on top of every icon, so an icon never hides a number
        ctx.font = "700 10px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        for (const { a, x, y } of seen) {
          if (!a.badge) continue;
          ctx.globalAlpha = A(a.id);
          const bx = x + (a.badge.x - a.x),
            by = y + (a.badge.y - a.y);
          ctx.beginPath();
          ctx.roundRect(bx, by, a.badge.w, 14, 7);
          ctx.fillStyle = "rgba(14,14,18,.94)";
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = LCOL[GLYPH_OF[a.id][0]];
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.fillText(a.badge.t, bx + a.badge.w / 2, by + 7.5);
        }
        ctx.textAlign = "left";
        ctx.globalAlpha = 1;
      }
      for (const id of DRAW_ORDER as EventId[]) {
        if (!A(id) || isGrouped(id, m.zoom)) continue;
        ctx.globalAlpha = A(id);
        const list = parts.ev[id];
        if (!list.length) continue;
        const [g, who] = GLYPH_OF[id];
        const sp = sprite(g, who);
        const h = size / 2;
        for (const e of list) {
          if (off(e.u, e.v)) continue;
          const x = m.X(e.u),
            y = m.Y(e.v);
          // a row that stands for several identical events has no number on the map: pointing at it says how many
          ctx.drawImage(sp, x - h, y - h, size, size);
        }
      }
      ctx.globalAlpha = 1;
      // inferred markers: few, and hollow with a dashed ring, so they go on top of the logged ones
      if (infParts) drawMarks(ctx, m, infParts, ist, size, off);
      if (inf && infShown(ist, "zones")) drawZoneLabels(ctx, m, inf.zones);
      if (ctx !== real) {
        // everything painted so far is "the rest": it goes on the map faint, as one picture
        real.save();
        real.setTransform(1, 0, 0, 1, 0, 0);
        real.globalAlpha = FADE;
        real.drawImage(ctx.canvas, 0, 0);
        real.restore();
        ctx = real;
      }
      // one route drawn on top of everything: a dark edge first, so it reads on any ground
      const lift = (path: Path2D, bot: boolean, width: number) => {
        ctx.save();
        ctx.translate(m.X(0), m.Y(0));
        ctx.scale(m.k, m.k);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.lineWidth = (width + 2.6) / m.k;
        ctx.stroke(path);
        ctx.strokeStyle = bot ? COLOR.bot : COLOR.human;
        ctx.lineWidth = width / m.k;
        ctx.stroke(path);
        ctx.restore();
      };
      // The players the box selected. Their whole journeys are shown, whatever layers are on: route,
      // spawn, last position and every event. They are a backdrop: enough to see how much went on
      // around the box, never enough to look active. So they are painted on a layer of their own and
      // that layer is put on the map faint, as one picture. A pile of loot icons, or many routes
      // crossing, is then no brighter than a single one.
      if (boxed && boxed.list) {
        const cv = boxLayer.current || (boxLayer.current = document.createElement("canvas"));
        if (cv.width !== real.canvas.width || cv.height !== real.canvas.height) {
          cv.width = real.canvas.width;
          cv.height = real.canvas.height;
        }
        const bx = cv.getContext("2d")!;
        const faint = (alpha: number, paint: () => void) => {
          bx.setTransform(1, 0, 0, 1, 0, 0);
          bx.clearRect(0, 0, cv.width, cv.height);
          bx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
          paint();
          real.save();
          real.setTransform(1, 0, 0, 1, 0, 0);
          real.globalAlpha = alpha;
          real.drawImage(cv, 0, 0);
          real.restore();
        };
        // the routes are the faintest part
        faint(BOX_PATHS, () => {
          bx.save();
          bx.translate(m.X(0), m.Y(0));
          bx.scale(m.k, m.k);
          bx.lineJoin = "round";
          bx.lineCap = "round";
          bx.lineWidth = 1.3 / m.k;
          bx.strokeStyle = COLOR.bot;
          bx.stroke(boxed.pathB);
          bx.strokeStyle = COLOR.human;
          bx.stroke(boxed.pathH);
          bx.restore();
        });
        const s2 = Math.max(13, size * 0.78),
          h2 = s2 / 2;
        faint(BOX_ICONS, () => {
          for (const e of boxed.events) {
            if ((sel && e.m === sel.j.m && e.j === sel.j.j) || off(e.u, e.v)) continue;
            bx.drawImage(sprite(e.g, e.g === "storm" ? undefined : whoOf(e.bot)), m.X(e.u) - h2, m.Y(e.v) - h2, s2, s2);
          }
          for (const j of boxed.ends) {
            if (sel && sameWho(j, sel.j)) continue;
            const who = whoOf(j.bot);
            if (!j.died && !off(j.endU, j.endV)) bx.drawImage(sprite("last", who), m.X(j.endU) - h2, m.Y(j.endV) - h2, s2, s2);
            if (!off(j.fu, j.fv)) bx.drawImage(sprite("first", who), m.X(j.fu) - h2, m.Y(j.fv) - h2, s2, s2);
          }
        });
      }
      // the player under the mouse: their route, so it is clear what a click would select
      const h = hov.current;
      if (h && !(sel && sameWho(h, sel.j))) {
        const r = routeOf(h);
        if (r) lift(routePath([r]), r.bot, 2);
      }
      // the selected player goes last, above every other route, icon and count
      if (sel) {
        const j = sel.j,
          who = whoOf(j.bot),
          s = Math.max(boxed ? 26 : 22, size * (boxed ? 1.3 : 1.15));
        lift(sel.path, j.bot, boxed ? 4 : 3);
        const put = (sp: HTMLCanvasElement, u: number, v: number) => ctx.drawImage(sp, m.X(u) - s / 2, m.Y(v) - s / 2, s, s);
        if (!j.died) put(sprite("last", who), j.endU, j.endV);
        put(sprite("first", who), j.fu, j.fv);
        for (const e of sel.events) put(sprite(e.g, e.g === "storm" ? undefined : who), e.u, e.v);
        for (const it of itemsOfJourney(sel.inf, ist, j)) put(infSprite(it.type as InfMarker), it.u, it.v);
      }
    };
    const infHit = (it: Item): Hit => ({ u: it.u, v: it.v, title: inf?.rules[it.type]?.name ?? it.type, m: it.m, t: it.t, j: it.j, inf: itemTip(it) });
    const selInf = sel ? itemsOfJourney(sel.inf, ist, sel.j) : [];
    const endHit = (e: End, last: boolean): Hit =>
      last ? { u: e.endU, v: e.endV, title: WHAT[e.bot ? "lastB" : "lastH"], m: e.m, t: e.lastT, j: e.j } : { u: e.fu, v: e.fv, title: WHAT[e.bot ? "spawnB" : "spawnH"], m: e.m, t: e.firstT, j: e.j };
    const near = (u: number, v: number): Hit | null => {
      let best: Hit | null = null,
        bd = Math.max(8, markSize(mv) * 0.45) / mv.k;
      if (!parts) return null;
      const tryAt = (pu: number, pv: number, make: () => Hit) => {
        const d = Math.hypot(pu - u, pv - v);
        if (d <= bd) {
          bd = d;
          best = make();
        }
      };
      const evHit = (id: LayerId, e: Ev): Hit => ({ u: e.u, v: e.v, title: WHAT[id] + (e.n > 1 ? `, ${e.n} times in the same second` : ""), m: e.m, t: e.t, j: e.j });
      // the selected player's icons are drawn on top, so they are also pointed at first
      if (sel) {
        const j = sel.j;
        for (const e of sel.events) tryAt(e.u, e.v, () => evHit(layerOf(e), e));
        tryAt(j.fu, j.fv, () => endHit(j as unknown as End, false));
        if (!j.died) tryAt(j.endU, j.endV, () => endHit(j as unknown as End, true));
        for (const it of selInf) tryAt(it.u, it.v, () => infHit(it));
        if (best) return best;
      }
      // everything of the box's players is drawn, so all of it can be pointed at
      if (boxed?.list) {
        for (const e of boxed.events) tryAt(e.u, e.v, () => evHit(layerOf(e), e));
        for (const j of boxed.ends) {
          tryAt(j.fu, j.fv, () => endHit(j, false));
          if (!j.died) tryAt(j.endU, j.endV, () => endHit(j, true));
        }
        if (best) return best;
      }
      const groups = DRAW_ORDER.some((id) => on[id] && isGrouped(id, mv.zoom)) ? grouped.current : null;
      if (groups)
        for (const a of groups.items) {
          if (!on[a.id]) continue;
          const f = mv.k / groups.k;
          const gu = (a.ox * f + (a.x - a.ox)) / mv.k,
            gv = (a.oy * f + (a.y - a.oy)) / mv.k;
          const one = a.one;
          tryAt(gu, gv, () =>
            one
              ? { ...evHit(a.id, one), u: gu, v: gv }
              : { u: gu, v: gv, title: `${a.n.toLocaleString("en-US")} ${NAME_OF[a.id]}`, note: "Click to zoom in on this place", group: true },
          );
        }
      for (const id of DRAW_ORDER as EventId[]) {
        if (!on[id] || isGrouped(id, mv.zoom)) continue;
        for (const e of parts.ev[id]) tryAt(e.u, e.v, () => evHit(id, e));
      }
      for (const e of [...(on.spawnH ? parts.endsH : []), ...(on.spawnB ? parts.endsB : [])]) tryAt(e.fu, e.fv, () => endHit(e, false));
      for (const e of [...(on.lastH ? parts.lastH : []), ...(on.lastB ? parts.lastB : [])]) tryAt(e.endU, e.endV, () => endHit(e, true));
      // inferred markers are drawn on top, so they win a tie
      if (infParts)
        for (const k of INF_MARKERS) {
          if (!infShown(ist, k)) continue;
          for (const it of infParts.marks[k]) {
            const d = Math.hypot(it.u - u, it.v - v);
            if (d <= bd + 1e-9) {
              bd = d;
              best = infHit(it);
            }
          }
        }
      if (best) return best;
      // an inferred exit zone: map-wide, like a spawn area
      if (inf && infShown(ist, "zones")) {
        const z = zoneAt(mv, inf.zones, mv.X(u), mv.Y(v));
        if (z)
          return {
            u: z.u,
            v: z.v,
            title: `Exit zone ${z.id} (${z.name})`,
            note: "All 5 days, not filtered",
            inf: zoneTip(inf, z),
          };
      }
      // no icon under the mouse: the nearest route line (the selected player's route is always shown)
      const reach = ROUTE_REACH / mv.k;
      let rj: (Lined & Who & { bot: boolean }) | null = null,
        rd = reach * reach;
      const lines: (Lined & Who & { bot: boolean })[] = [];
      if (on.routeH) lines.push(...parts.routesH);
      if (on.routeB) lines.push(...parts.routesB);
      if (boxed?.list) lines.push(...boxed.routes.filter((r) => !(r.bot ? on.routeB : on.routeH)));
      if (sel) lines.push(sel.j);
      for (const j of lines) {
        const b = parts.boxes.get(j as Route) ?? boxOf(j);
        if (u < b[0] - reach || u > b[2] + reach || v < b[1] - reach || v > b[3] + reach) continue;
        const d = routeDist2(j, u, v);
        if (d <= rd) {
          rd = d;
          rj = j;
        }
      }
      const r = rj as (Lined & Who & { bot: boolean }) | null;
      if (r) return { u, v, title: r.bot ? "Bot route" : "Human route", m: r.m, t: r.firstT, j: r.j, route: true };
      // no icon or route under the mouse: a spawn area, the smallest one that holds the point
      let ar: SpawnArea | null = null;
      for (const a of areas) if ((a.bot ? on.areaB : on.areaH) && Math.hypot(a.u - u, a.v - v) <= a.r && (!ar || a.r < ar.r)) ar = a;
      const a = ar as SpawnArea | null;
      return a ? { u: a.u, v: a.v - a.r, title: `${WHAT[a.bot ? "areaB" : "areaH"]} ${a.id}`, note: `${a.starts} ${a.bot ? "bot" : "human"} routes began here · all 5 days, not filtered` } : null;
    };
    mv.on({
      draw,
      onHover: (u, v) => {
        const best = near(u, v);
        mv.setHot(!!best && (best.m != null || !!best.group));
        setTip((old) => (best ? { x: mv.X(best.u), y: mv.Y(best.v), h: best } : old ? null : old));
        const w = best && best.m != null && best.j != null ? { m: best.m, j: best.j } : null;
        if (!sameWho(w, hov.current)) {
          hov.current = w;
          mv.invalidate();
          if (warmTimer.current) clearTimeout(warmTimer.current);
          warmTimer.current = null;
          const id = w && info?.matches[w.m]?.id;
          if (id && version != null)
            warmTimer.current = setTimeout(() => {
              // once the match is here, the route under the mouse can be lifted even with routes off
              getMatch(id, version).then(
                () => mv.invalidate(),
                () => {},
              );
            }, HOVER_PREFETCH_MS);
        }
      },
      onLeave: () => {
        mv.setHot(false);
        setTip(null);
        if (warmTimer.current) clearTimeout(warmTimer.current);
        if (hov.current) {
          hov.current = null;
          mv.invalidate();
        }
      },
      // a click selects the player of a route or an icon; a click on empty ground lets go of them
      onClick: (u, v) => {
        const best = near(u, v);
        if (best?.group) mv.zoomBy(2.2, mv.X(best.u), mv.Y(best.v));
        else if (best && best.m != null && best.j != null) choose({ m: best.m, j: best.j, t: best.t ?? 0 });
        // empty ground lets go of the player, but not while a box holds a set of players
        else if (!boxed?.list?.length) setPick(null);
      },
      // the view stopped moving: the tile to ask cut-short layers for, zoomed in
      onIdle: () => {
        const t = tileRect(mv.visible(), mv.zoom);
        setTile((old) => (old && t && old.u0 === t.u0 && old.v0 === t.v0 && old.u1 === t.u1 && old.v1 === t.v1 ? old : t === old ? old : t));
      },
    });
    mv.invalidate();
  }, [mv, parts, on, sel, areas, boxed, choose, inf, ist, infParts, chosenK, dimKey, info, v, setPick]);

  // Esc lets go of the selected player, once no tool, selected area or measurement is left to cancel
  useEffect(() => {
    if (!mv || !pick) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Escape" || (t && t.tagName === "INPUT") || document.querySelector(".overlay")) return;
      if (mv.tool !== "pointer" || mv.sel || mv.meas) return;
      setPick(null);
    };
    // capture: this must read the map's tools before the map's own Esc handler clears them
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [mv, pick, setPick]);

  // The Selected area card counts single events inside the box. A layer cut short has no single
  // events here, so the box's counts come from the server: /api/events gives the counts of every
  // layer inside a rectangle (cap 1 and one cell: no rows, just the counts).
  const areaCut = !!area && !!parts && EVENT_IDS.some((id) => parts.ready[id] && !parts.complete[id]);
  const areaRect = area ? { u0: Math.max(0, Math.round(area.u0)), v0: Math.max(0, Math.round(area.v0)), u1: Math.min(10000, Math.round(area.u1)), v1: Math.min(10000, Math.round(area.v1)) } : null;
  const areaCountsUrl = areaCut && filter && v != null && areaRect ? routeUrl("events", filter, { ...areaRect, cap: 1, cell: 10000 }, v) : null;
  const areaCountsQ = useQuery<{ counts: Record<string, { human: { n: number }; bot: { n: number } }> }>(areaCountsUrl, () => getJson(areaCountsUrl!));
  const areaCounts = areaCountsQ.refreshing ? undefined : areaCountsQ.data?.counts;
  const rowsFor = (a: Area): AreaRow[] => {
    const share = areaShare(a);
    return EVENT_LAYERS.map((l) => {
      const row = { key: l.id, icon: <LayerIcon id={l.id} size={20} />, name: l.name };
      const total = counts?.[l.id];
      if (total == null || !parts || !parts.ready[l.id]) return { ...row, value: "", ratio: null, pending: true };
      let n = 0;
      if (parts.complete[l.id]) {
        for (const e of parts.ev[l.id]) if (inArea(a, e.u, e.v)) n += e.n;
      } else {
        // cut short: the server's counts for the box
        if (!areaCounts) return { ...row, value: "", ratio: null, pending: true };
        const [g, who] = GLYPH_OF[l.id as EventId];
        const c = areaCounts[g];
        n = who === "h" ? c.human.n : who === "b" ? c.bot.n : c.human.n + c.bot.n;
      }
      return { ...row, value: compact(n), ratio: n && total && share ? n / total / share : null };
    });
  };

  /* ---------- the side panel ---------- */

  const tipMatch = tip && info && tip.h.m != null ? info.matches[tip.h.m] : null;
  const busy = (id: LayerId): boolean => {
    if (!on[id] || !parts) return false;
    if (id === "areaH" || id === "areaB") return !areasQ.data && !areasQ.error;
    if (solo) return !md && !oneQ.error;
    if (id === "routeH") return !!routeHL.progress;
    if (id === "routeB") return !!routeBL.progress;
    if (id === "spawnH" || id === "lastH") return endsHL.loading;
    if (id === "spawnB" || id === "lastB") return endsBL.loading;
    return evL[id as EventId].loading;
  };
  /** start loading a layer when the mouse rests on its toggle */
  const warmLayer = (id: LayerId) => {
    if (!map || v == null || solo) return;
    if (id in SPEC) {
      const s = SPEC[id as EventId];
      warm("events", map, { groups: s.groups, actor: s.actor === "all" ? null : s.actor, cap: caps.events }, v);
    } else if (id === "routeH" || id === "routeB") warmPaths(map, id === "routeH" ? "human" : "bot", v, caps.paths);
    else if (id === "areaH" || id === "areaB") warm("spawns", map, {}, v);
    else warm("journeys", map, { actor: id.endsWith("H") ? "human" : "bot", cap: jcap }, v);
  };
  const group = (g: string) => LAYERS.filter((l) => l.group === g);
  /** one category: its heading with the checkbox for all of it, then its layers */
  const category = (g: string) => (
    <fieldset className="fs" key={g} aria-label={g} disabled={!!card}>
      {catHead(g, group(g))}
      {group(g).map((l) => (
        <CheckRow
          key={l.id}
          checked={on[l.id]}
          onChange={(val) => setLayer(l.id, val)}
          icon={l.id}
          name={l.name}
          count={counts?.[l.id] ?? null}
          busy={busy(l.id)}
          onWarm={() => warmLayer(l.id)}
        />
      ))}
    </fieldset>
  );
  /** the heading of a category with one checkbox for all of its layers: ticked when all are on, a dash when some are */
  const catHead = (name: string, list: readonly { id: LayerId }[]) => {
    const ids = list.map((l) => l.id);
    const allOn = ids.every((id) => on[id]),
      some = !allOn && ids.some((id) => on[id]);
    return (
      <label className={`cathead${some ? " some" : ""}`} title={allOn ? `Hide all of ${name}` : `Show all of ${name}`}>
        <input
          type="checkbox"
          checked={allOn}
          aria-checked={some ? "mixed" : allOn}
          aria-label={`All of ${name}`}
          onChange={() => setLayers(ids, !allOn)}
        />
        <span className="cb">
          <CheckIcon />
        </span>
        <span>{name}</span>
      </label>
    );
  };

  /* ---------- loading, cut short and errors ---------- */

  const onLayers = LAYERS.filter((l) => on[l.id]).map((l) => l.id);
  const routeProgress = [on.routeH ? routeHL.progress : null, on.routeB ? routeBL.progress : null].filter((p) => p) as { loaded: number; expected: number }[];
  const others = onLayers.filter((id) => id !== "routeH" && id !== "routeB" && busy(id));
  const refreshing = onLayers.some((id) => dim[id]) || (boxServer && boxQ.refreshing);
  const n = (x: number) => x.toLocaleString("en-US");
  // what was cut short, said plainly beside the data note
  const cutNotes: string[] = [];
  for (const [L, who, wanted] of [
    [routeHL, "human", on.routeH],
    [routeBL, "bot", on.routeB],
  ] as const)
    if (wanted && L.shownOf) cutNotes.push(`Showing ${n(L.shownOf.shown)} of ${n(L.shownOf.total)} ${who} routes`);
  for (const [L, who, wanted] of [
    [endsHL, "human", on.spawnH || on.lastH],
    [endsBL, "bot", on.spawnB || on.lastB],
  ] as const)
    if (wanted && L.cut && !L.cut.complete) cutNotes.push(`Spawns and last positions of ${n(L.cut.rows.length)} of ${n(L.cut.total)} ${who}s`);
  if (boxServer && boxQ.data && !boxQ.data.complete) cutNotes.push(`The box holds ${n(boxQ.data.total)} players; the card steps through the first ${n(boxQ.data.rows.length)}`);
  const grouping = !!parts && EVENT_IDS.some((id) => on[id] && parts.cells[id]);
  const fails: { what: string; error: Error; retry: () => void }[] = [];
  const fail = (what: string, error: Error | null | undefined, retry: () => void) => error && fails.push({ what, error, retry });
  fail("The map's matches", metaQ.error ?? apiMeta.error, () => {
    metaQ.retry();
    apiMeta.retry();
  });
  for (const id of EVENT_IDS) if (on[id] || boxOpen) fail(LAYERS.find((l) => l.id === id)!.name, evL[id].error, evL[id].retry);
  fail("Human spawns and last positions", endsHL.error, endsHL.retry);
  fail("Bot spawns and last positions", endsBL.error, endsBL.retry);
  fail("Human routes", routeHL.error, routeHL.retry);
  fail("Bot routes", routeBL.error, routeBL.retry);
  if (on.areaH || on.areaB) fail("The spawn areas", areasQ.error, areasQ.retry);
  fail("The layer counts", countsQ.error, countsQ.retry);
  fail("This match", oneQ.error, oneQ.retry);
  fail("The selected player's match", selQ.error, selQ.retry);
  if (boxServer) fail("The players in the selected area", boxQ.error, boxQ.retry);
  const retryAll = () => fails.forEach((f) => f.retry());

  const step: Step | undefined = area
    ? boxed?.list
      ? boxed.list.length
        ? {
            index: pick ? boxed.list.findIndex((w) => sameWho(w, pick)) : -1,
            total: boxed.list.length,
            go: (d) => {
              const list = boxed.list!;
              const n = list.length;
              const at = pick ? list.findIndex((w) => sameWho(w, pick)) : -1;
              // from a player outside the box, forward goes to the first and back to the last
              setPick(list[at < 0 ? (d > 0 ? 0 : n - 1) : (at + d + n) % n]);
            },
          }
        : undefined
      : { index: -1, total: 0, go: () => {}, loading: true }
    : undefined;
  const matches = chosenList?.length;

  return (
    <main className="split">
      <div className={`panel${panelShown ? "" : " hidden"}`}>
        <PanelEdge {...(panelShown ? { left: { title: "Hide the panel", go: () => setPanel("map", false) } } : { right: { title: "Show the panel", go: () => setPanel("map", true) } })} />
        <h3>Map</h3>
        <MapCard meta={meta} />
        <div className={`panel-scroll${card ? " layers-off" : ""}`} title={card ? "Clear the selected player to change the layers" : undefined}>
          {category("Spawn")}
          {GROUPS.map((g) => category(g))}
          {category("Last seen")}
          {category("Routes")}
          <InferredPanel
            st={ist}
            lead={group("Inferred").map((l) => (
              <CheckRow key={l.id} checked={onStore[l.id]} onChange={(val) => setLayer(l.id, val)} icon={l.id} name={l.name} count={counts?.[l.id] ?? null} busy={busy(l.id)} onWarm={() => warmLayer(l.id)} wrap />
            ))}
            counts={counts}
            busy={infOn && infL.loading}
            error={infOn ? infL.error : null}
            onRetry={infL.retry}
            disabled={!!card}
          />
        </div>
      </div>
      <div className="stage" aria-busy={others.length > 0 || routeProgress.length > 0}>
        <canvas ref={canvasRef} aria-label="Map" />
        <RefreshBar on={refreshing} label="Loading the map layers for the new filter" />
        {!meta && !metaQ.error ? <div className="stage-msg">Loading the map data</div> : null}
        {fails.length ? <LoadError what={fails[0].what} error={fails[0].error} onRetry={retryAll} boxed /> : null}
        {tip ? (
          <div
            className="maptip"
            style={
              tip.h.inf
                ? // the inferred card is wide and tall: kept inside the map, and below the point near the top
                  { left: Math.min(Math.max(tip.x, 166), (mv?.w ?? 1e5) - 166), top: tip.y, transform: tip.y < 300 ? "translate(-50%, 18px)" : undefined }
                : { left: tip.x, top: tip.y }
            }
          >
            <p className="t14">{tip.h.title}</p>
            {tip.h.inf ? <InferredTip d={tip.h.inf} /> : null}
            <p className="t12">{tipMatch ? `Match ${shortId(tipMatch.id)}${tip.h.route ? "" : ` at ${mmss(tip.h.t ?? 0)}`} · ${dayLabel(tipMatch.day)} ${clockPHT(tipMatch.start)}` : tip.h.note}</p>
          </div>
        ) : null}
        {card ? (
          <PlayerCard
            j={card.j}
            events={card.events}
            match={card.match}
            peers={card.peers}
            noteFor={ist.all ? (e) => untrackedNote(card.inf, e) : undefined}
            onPick={(j, t) => choose({ m: card.j.m, j, t })}
            onShowRoute={() => showRoute(card)}
            tallest={boxHere ? boxedHeight : undefined}
            step={step}
            waiting={card !== sel}
            onLive={() => router.push(`/matches/${card.match.id}/live-map?t=${Math.max(0, card.t - 3)}&p=${card.j.j}&track=1`)}
            onClose={() => setPick(null)}
          />
        ) : (pick && pickShown) || (step?.loading && !pick) ? (
          <PlayerCardWaiting step={step} onClose={() => (pick ? setPick(null) : mv?.clearSel())} label={pick ? "Loading the selected player" : "Finding the players in the selected area"} />
        ) : null}
        <MapTools mv={mv} firstCol="Event" valueCol="Count" rowsFor={rowsFor} onArea={onArea} />
        <ZoomButtons mv={mv} />
        <div className="stagestatus">
          {routeProgress.length ? (
            <LoadPill>
              {routeProgress.every((p) => p.expected)
                ? `Loading routes, ${routeProgress.reduce((n, p) => n + p.loaded, 0).toLocaleString("en-US")} of ${routeProgress.reduce((n, p) => n + p.expected, 0).toLocaleString("en-US")}`
                : "Loading routes"}
            </LoadPill>
          ) : null}
          {others.length ? <LoadPill>{others.length === 1 ? `Loading ${NAME_OF[others[0]]}` : `Loading ${others.length} layers`}</LoadPill> : null}
          <p className="datanote">
            Data from <b>{matches == null ? <NumChip w={20} /> : matches.toLocaleString("en-US")}</b> {matches === 1 ? "match" : "matches"}
            {cutNotes.map((t) => ` · ${t}`).join("")}
            {grouping ? " · Some markers are counts per place, zoom in to see each one" : ""}
          </p>
        </div>
      </div>
    </main>
  );
}
