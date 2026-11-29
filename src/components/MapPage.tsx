"use client";

import { CheckIcon } from "@heroicons/react/16/solid";
import { XMarkIcon } from "@heroicons/react/20/solid";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { clockPHT, dayLabel, loadSpawns, mmss, shortId, type Ev, type Journey, type MapId, type SpawnArea } from "@/lib/data";
import { around, Boxes, groupPoints, iconBox, place, spread, type Placed } from "@/lib/cluster";
import { COLOR, LCOL, MARK_FAR, markSize, sprite, trueSize, VIEW_MID, VIEW_NEAR, whoOf } from "@/lib/markers";
import type { Area, MapView } from "@/lib/mapview";
import { cut, EVENT_LAYERS, LAYERS, layerOf, setLayer, setLayers, useView, type LayerId } from "@/lib/store";
import { MapCard } from "./MapPicker";
import { areaShare, compact, inArea, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import { Glyph } from "./Glyph";
import { CheckRow, LayerChip, LayerIcon, useMapData, useMeta } from "./ui";

const EVENT_IDS = EVENT_LAYERS.map((l) => l.id);
const GROUPS = ["Kills", "Deaths", "Loot"] as const;
const DRAW_ORDER: LayerId[] = ["lootB", "lootH", "deathB", "deathH", "killB", "killH", "storm"];
// Kills, deaths and loot are grouped so a busy place is one icon with a count. The map has three
// views and the grouping changes only between them:
//   far  (below VIEW_MID):        everything within WIDE_RADIUS pixels is one group
//   mid  (VIEW_MID to VIEW_NEAR): only events within CLOSE_RADIUS pixels of each other are grouped.
//        From FINE_ZOOM on, halfway through the mid view, the groups are split once more into smaller
//        ones (FINE_RADIUS), so the step to single markers at VIEW_NEAR is not a sudden one.
//   near (VIEW_NEAR and up):      nothing is grouped, every event has its own marker
// The groups of a view are worked out once, at the zoom where the view begins. Inside the view they
// stay the same and only spread apart as the map is zoomed.
/** is this layer drawn as groups at this zoom (storm deaths never are) */
const isGrouped = (id: LayerId, zoom: number) => id !== "storm" && zoom < VIEW_NEAR;
const WIDE_RADIUS = 52;
/** how long a map layer takes to fade in or out when its box is ticked */
const LAYER_FADE_MS = 180;
const CLOSE_RADIUS = 46;
const FINE_ZOOM = 3;
const FINE_RADIUS = 30;
/** a grouped icon is drawn larger than a single marker, so a group is told apart at a glance */
const groupSize = (size: number, wide: boolean) => (wide ? Math.max(26, size * 1.3) : Math.max(18, size * 1.4));
/** groups of different event types often share a spot, so each type leans a little its own way */
const LEAN: Record<string, [number, number]> = { kill: [-8, -5], death: [8, -5], loot: [0, 9] };
/** one grouped icon; x and y are pixels from the map's top left corner */
interface GroupIcon extends Placed {
  id: LayerId;
  n: number;
  one: Ev | null;
  /** the count badge: its box and text, when the group holds more than one event */
  badge: { x: number; y: number; w: number; t: string } | null;
}

/** A thing on the map that can be pointed at: an event, a spawn, a last position or a spawn area. */
interface Hit {
  u: number;
  v: number;
  title: string;
  /** the match and the second to open on a click; a spawn area has none */
  m?: number;
  t?: number;
  j?: number;
  note?: string;
  /** a group of several events: a click zooms in on it */
  group?: boolean;
  /** a route line: it has no moment of its own */
  route?: boolean;
}

/** one player of one match: journey numbers repeat between matches, so both are needed */
interface Who {
  m: number;
  j: number;
}
const sameWho = (a: Who | null, b: Who | null) => (a && b ? a.m === b.m && a.j === b.j : a === b);
/**
 * While a player is selected, everything else is painted on a layer of its own and that layer is put
 * on the map this faint. Fading it as one picture keeps a pile of icons as faint as a single one.
 */
const FADE = 0.2;
/** how near the mouse must be to a route line to point at it, in pixels */
const ROUTE_REACH = 6;

/** squared distance from a point to the nearest part of a journey's route, in map units */
function routeDist2(j: Journey, u: number, v: number): number {
  let best = Infinity;
  for (const s of j.segs) {
    if (s.length === 2) best = Math.min(best, (s[0] - u) ** 2 + (s[1] - v) ** 2);
    for (let i = 2; i < s.length; i += 2) {
      const ax = s[i - 2],
        ay = s[i - 1],
        dx = s[i] - ax,
        dy = s[i + 1] - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / len)) : 0;
      const d = (ax + dx * t - u) ** 2 + (ay + dy * t - v) ** 2;
      if (d < best) best = d;
    }
  }
  return best;
}
/** the box around every position of a journey: [u0, v0, u1, v1] */
function boxOf(j: Journey): [number, number, number, number] {
  let u0 = Infinity,
    v0 = Infinity,
    u1 = -Infinity,
    v1 = -Infinity;
  for (const s of j.segs)
    for (let i = 0; i < s.length; i += 2) {
      if (s[i] < u0) u0 = s[i];
      if (s[i] > u1) u1 = s[i];
      if (s[i + 1] < v0) v0 = s[i + 1];
      if (s[i + 1] > v1) v1 = s[i + 1];
    }
  return [u0, v0, u1, v1];
}
const WHAT: Record<LayerId, string> = {
  spawnH: "Human spawn (first position logged)",
  spawnB: "Bot spawn (first position logged)",
  areaH: "Human spawn area",
  areaB: "Bot spawn area",
  lastH: "Human last seen, no death logged",
  lastB: "Bot last seen, no death logged",
  routeH: "Human route",
  routeB: "Bot route",
  killH: "Kill by a human",
  killB: "Kill by a bot",
  deathH: "Human death",
  deathB: "Bot death",
  storm: "Death in the storm",
  lootH: "Loot picked up by a human",
  lootB: "Loot picked up by a bot",
};

/** "kills by humans", "loot by bots": the layer's name inside a sentence */
const NAME_OF = Object.fromEntries(LAYERS.map((l) => [l.id, l.name.charAt(0).toLowerCase() + l.name.slice(1)])) as Record<LayerId, string>;

/** where a route begins: its first position sample */
const startOf = (j: Journey): [number, number] | null => (j.segs[0] ? [j.segs[0][0], j.segs[0][1]] : null);

function routePath(js: Journey[]) {
  const p = new Path2D();
  for (const j of js)
    for (const s of j.segs) {
      p.moveTo(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]);
    }
  return p;
}

export default function MapPage() {
  const meta = useMeta();
  const scope = useView((s) => s.scope);
  const on = useView((s) => s.on);
  const data = useMapData(scope.map);
  const router = useRouter();
  const info = meta?.mapById[scope.map];
  const [canvasRef, mv] = useMapView(meta ? scope.map : null, info?.scale ?? 1000);
  const [tip, setTip] = useState<{ x: number; y: number; h: Hit } | null>(null);
  /** the selected player, and the second their Live Map opens at */
  const [pick, setPick] = useState<(Who & { t: number }) | null>(null);
  /** the player under the mouse: kept outside React state so moving the mouse only repaints the canvas */
  const hov = useRef<Who | null>(null);
  /** the canvas everything but the selected player is painted on while a player is selected */
  const restLayer = useRef<HTMLCanvasElement | null>(null);
  const [spawns, setSpawns] = useState<Record<MapId, SpawnArea[]> | null>(null);
  useEffect(() => {
    if (!meta) return;
    let live = true;
    loadSpawns(Object.fromEntries(meta.maps.map((m) => [m.id, m.scale])) as Record<MapId, number>).then(
      (d) => live && setSpawns(d),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [meta]);
  const areas = useMemo(() => spawns?.[scope.map] || [], [spawns, scope.map]);

  const c = useMemo(() => (meta && data ? cut(meta, data, scope) : null), [meta, data, scope]);
  const parts = useMemo(() => {
    if (!c) return null;
    const ev = Object.fromEntries(EVENT_IDS.map((id) => [id, [] as Ev[]])) as Record<LayerId, Ev[]>;
    const count = Object.fromEntries(LAYERS.map((l) => [l.id, 0])) as Record<LayerId, number>;
    for (const e of c.events) {
      const id = layerOf(e);
      ev[id].push(e);
      count[id] += e.n;
    }
    const humans = c.journeys.filter((j) => !j.bot),
      bots = c.journeys.filter((j) => j.bot);
    count.routeH = count.spawnH = humans.length;
    count.routeB = count.spawnB = bots.length;
    // a route with no death ends at its last position sample
    const lastH = humans.filter((j) => !j.died),
      lastB = bots.filter((j) => !j.died);
    count.lastH = lastH.length;
    count.lastB = lastB.length;
    count.areaH = areas.filter((a) => !a.bot).length;
    count.areaB = areas.filter((a) => a.bot).length;
    const boxes = new Map<Journey, [number, number, number, number]>();
    for (const j of c.journeys) boxes.set(j, boxOf(j));
    return { ev, count, humans, bots, lastH, lastB, pathH: routePath(humans), pathB: routePath(bots), boxes };
  }, [c, areas]);

  // the selected player with their route and events; null once the filters no longer show their match
  const sel = useMemo(() => {
    if (!c || !pick) return null;
    const j = c.journeys.find((x) => x.m === pick.m && x.j === pick.j);
    if (!j) return null;
    const events = c.events.filter((e) => e.m === pick.m && e.j === pick.j);
    // loot first, kills and deaths on top of it
    const rank = { loot: 0, death: 1, storm: 1, kill: 2 };
    events.sort((a, b) => rank[a.g] - rank[b.g]);
    return { j, events, path: routePath([j]), t: pick.t };
  }, [c, pick]);

  // the grouped icons of the last zoom level drawn, kept so dragging the map does not regroup them
  const grouped = useRef<{ key: string; src: unknown; items: GroupIcon[]; k: number } | null>(null);

  /** how much of each layer is showing, 0 to 1: ticking a box fades its layer in or out instead of popping */
  const shown = useRef<Record<string, number> | null>(null);
  useEffect(() => {
    // every layer starts at 0, so the icons and routes fade in once the data has loaded
    const cur = (shown.current ||= Object.fromEntries(LAYERS.map((l) => [l.id, 0])));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const l of LAYERS) cur[l.id] = on[l.id] ? 1 : 0;
      mv?.invalidate();
      return;
    }
    if (!mv || !c) return;
    let raf = 0,
      last = performance.now();
    const step = (now: number) => {
      const d = (now - last) / LAYER_FADE_MS;
      last = now;
      let busy = false;
      for (const l of LAYERS) {
        const want = on[l.id] ? 1 : 0,
          v = cur[l.id];
        if (v === want) continue;
        cur[l.id] = want > v ? Math.min(want, v + d) : Math.max(want, v - d);
        if (cur[l.id] !== want) busy = true;
      }
      mv.invalidate();
      raf = busy ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on, mv, c]);

  useEffect(() => {
    if (!mv) return;
    /** the share of a layer showing right now, between 0 and 1 while it fades */
    const A = (id: LayerId) => shown.current?.[id] ?? 0;
    const groupsFor =(ctx: CanvasRenderingContext2D, m: MapView) => {
      if (!parts) return null;
      const ids = DRAW_ORDER.filter((id) => A(id) > 0 && isGrouped(id, m.zoom));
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
        const list = parts.ev[id];
        if (!list.length) continue;
        // close groups stay exactly where their events are
        const lean = wide ? LEAN[list[0].g] || [0, 0] : [0, 0];
        for (const g of groupPoints(list, k, R)) {
          const x = g.x + (g.n > 1 ? lean[0] : 0),
            y = g.y + (g.n > 1 ? lean[1] : 0);
          items.push({ id, n: g.n, one: g.one, x, y, ox: x, oy: y, s: g.n > 1 ? big : one, badge: null });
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
      if (!parts || !c) return;
      const few = c.matches === 1;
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
        ctx.globalAlpha = (few ? 0.95 : Math.min(0.8, Math.max(0.14, 12 / Math.max(1, parts.humans.length)) + m.zoom * 0.07)) * A("routeH");
        ctx.lineWidth = (few ? 2.2 : 1.4) / m.k;
        ctx.stroke(parts.pathH);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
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
      const ends: [LayerId, Journey[], "first" | "last"][] = [
        ["lastB", parts.lastB, "last"],
        ["lastH", parts.lastH, "last"],
        ["spawnB", parts.bots, "first"],
        ["spawnH", parts.humans, "first"],
      ];
      for (const [id, list, g] of ends) {
        if (!A(id)) continue;
        ctx.globalAlpha = A(id);
        const sp = sprite(g,id.endsWith("B") ? "b" : "h");
        for (const j of list) {
          const p = g === "first" ? startOf(j) : [j.endU, j.endV];
          if (!p || off(p[0], p[1])) continue;
          ctx.drawImage(sp, m.X(p[0]) - size / 2, m.Y(p[1]) - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
      const groups = m.zoom < VIEW_NEAR ? groupsFor(ctx, m) : null;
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
          const e = parts.ev[a.id][0];
          // drawn at the present icon size, so a single marker here matches the ungrouped ones around it
          const d = a.n > 1 ? big : size;
          ctx.globalAlpha = A(a.id);
          ctx.drawImage(sprite(e.g, whoOf(e.bot)), x - d / 2, y - d / 2, d, d);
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
          ctx.strokeStyle = LCOL[parts.ev[a.id][0].g];
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.fillText(a.badge.t, bx + a.badge.w / 2, by + 7.5);
        }
        ctx.textAlign = "left";
        ctx.globalAlpha = 1;
      }
      for (const id of DRAW_ORDER) {
        if (!A(id) || isGrouped(id, m.zoom)) continue;
        ctx.globalAlpha = A(id);
        const list = parts.ev[id];
        if (!list.length) continue;
        const sp = sprite(list[0].g, id === "storm" ? undefined : whoOf(list[0].bot));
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
      // the player under the mouse: their route, so it is clear what a click would select
      const h = hov.current;
      if (h && !(sel && sameWho(h, sel.j))) {
        const j = c.journeys.find((x) => x.m === h.m && x.j === h.j);
        if (j) lift(routePath([j]), j.bot, 2);
      }
      // the selected player goes last, above every other route, icon and count
      if (sel) {
        const j = sel.j,
          who = whoOf(j.bot),
          s = Math.max(22, size * 1.15);
        lift(sel.path, j.bot, 3);
        const put = (sp: HTMLCanvasElement, u: number, v: number) => ctx.drawImage(sp, m.X(u) - s / 2, m.Y(v) - s / 2, s, s);
        if (!j.died) put(sprite("last", who), j.endU, j.endV);
        const p0 = startOf(j);
        if (p0) put(sprite("first", who), p0[0], p0[1]);
        for (const e of sel.events) put(sprite(e.g, e.g === "storm" ? undefined : who), e.u, e.v);
      }
    };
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
        const p0 = startOf(j);
        if (p0) tryAt(p0[0], p0[1], () => ({ u: p0[0], v: p0[1], title: WHAT[j.bot ? "spawnB" : "spawnH"], m: j.m, t: j.firstT, j: j.j }));
        if (!j.died) tryAt(j.endU, j.endV, () => ({ u: j.endU, v: j.endV, title: WHAT[j.bot ? "lastB" : "lastH"], m: j.m, t: j.lastT, j: j.j }));
        if (best) return best;
      }
      const groups = mv.zoom < VIEW_NEAR ? grouped.current : null;
      if (groups)
        for (const a of groups.items) {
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
      for (const id of DRAW_ORDER) {
        if (!on[id] || isGrouped(id, mv.zoom)) continue;
        for (const e of parts.ev[id]) tryAt(e.u, e.v, () => evHit(id, e));
      }
      for (const j of [...(on.spawnH ? parts.humans : []), ...(on.spawnB ? parts.bots : [])]) {
        const p = startOf(j);
        if (p) tryAt(p[0], p[1], () => ({ u: p[0], v: p[1], title: WHAT[j.bot ? "spawnB" : "spawnH"], m: j.m, t: j.firstT, j: j.j }));
      }
      for (const j of [...(on.lastH ? parts.lastH : []), ...(on.lastB ? parts.lastB : [])])
        tryAt(j.endU, j.endV, () => ({ u: j.endU, v: j.endV, title: WHAT[j.bot ? "lastB" : "lastH"], m: j.m, t: j.lastT, j: j.j }));
      if (best) return best;
      // no icon under the mouse: the nearest route line (the selected player's route is always shown)
      const reach = ROUTE_REACH / mv.k;
      let rj: Journey | null = null,
        rd = reach * reach;
      for (const j of c ? c.journeys : []) {
        if (!(j.bot ? on.routeB : on.routeH) && !(sel && sel.j === j)) continue;
        const b = parts.boxes.get(j);
        if (!b || u < b[0] - reach || u > b[2] + reach || v < b[1] - reach || v > b[3] + reach) continue;
        const d = routeDist2(j, u, v);
        if (d <= rd) {
          rd = d;
          rj = j;
        }
      }
      const r = rj as Journey | null;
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
        }
      },
      onLeave: () => {
        mv.setHot(false);
        setTip(null);
        if (hov.current) {
          hov.current = null;
          mv.invalidate();
        }
      },
      // a click selects the player of a route or an icon; a click on empty ground lets go of them
      onClick: (u, v) => {
        const best = near(u, v);
        if (best?.group) mv.zoomBy(2.2, mv.X(best.u), mv.Y(best.v));
        else if (best && best.m != null && best.j != null) setPick({ m: best.m, j: best.j, t: best.t ?? 0 });
        else setPick(null);
      },
    });
  }, [mv, parts, on, c, sel, areas]);

  // Esc lets go of the selected player, once no tool, selected area or measurement is left to cancel
  useEffect(() => {
    if (!mv || !sel) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Escape" || (t && t.tagName === "INPUT") || document.querySelector(".overlay")) return;
      if (mv.tool !== "pointer" || mv.sel || mv.meas) return;
      setPick(null);
    };
    // capture: this must read the map's tools before the map's own Esc handler clears them
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [mv, sel]);

  const rowsFor = (a: Area): AreaRow[] => {
    if (!parts) return [];
    const share = areaShare(a);
    return EVENT_LAYERS.map((l) => {
      let n = 0;
      for (const e of parts.ev[l.id]) if (inArea(a, e.u, e.v)) n += e.n;
      const total = parts.count[l.id];
      return {
        key: l.id,
        icon: <LayerIcon id={l.id} size={20} />,
        name: l.name,
        value: compact(n),
        ratio: n && total && share ? n / total / share : null,
      };
    });
  };

  const tipMatch = tip && info && tip.h.m != null ? info.matches[tip.h.m] : null;
  const selMatch = sel && info ? info.matches[sel.j.m] : null;
  const group = (g: string) => LAYERS.filter((l) => l.group === g);
  /** one category: its heading with the checkbox for all of it, then its layers */
  const category = (g: string) => {
    const list = group(g);
    const count = (id: LayerId) => parts?.count[id] ?? 0;
    return (
      <fieldset className="fs" key={g} aria-label={g} disabled={!!sel}>
        {/* loot is one item: its heading turns human and bot loot on together and shows their total */}
        {catHead(g, list, g === "Loot" ? list.reduce((a, l) => a + count(l.id), 0) : undefined)}
        {g === "Loot" ? null : g === "Routes" ? (
          // routes: humans and bots side by side; the icon says which, the name shows on hover
          <div className="layer-pairs">
            {list.map((l) => (
              <LayerChip key={l.id} checked={on[l.id]} onChange={(v) => setLayer(l.id, v)} icon={l.id} name={l.name} count={count(l.id)} />
            ))}
          </div>
        ) : (
          list.map((l) => <CheckRow key={l.id} checked={on[l.id]} onChange={(v) => setLayer(l.id, v)} icon={l.id} name={l.name} count={count(l.id)} />)
        )}
      </fieldset>
    );
  };
  /** the heading of a category with one checkbox for all of its layers: ticked when all are on, a dash when some are */
  const catHead = (name: string, list: readonly { id: LayerId }[], total?: number) => {
    const ids = list.map((l) => l.id);
    const all = ids.every((id) => on[id]),
      some = !all && ids.some((id) => on[id]);
    return (
      <label className={`cathead${some ? " some" : ""}${total != null ? " counted" : ""}`} title={all ? `Hide all of ${name}` : `Show all of ${name}`}>
        <input
          type="checkbox"
          checked={all}
          aria-checked={some ? "mixed" : all}
          aria-label={`All of ${name}`}
          onChange={() => setLayers(ids, !all)}
        />
        <span className="cb">
          <CheckIcon />
        </span>
        {total != null ? <LayerIcon id={ids[0]} size={24} /> : null}
        <span>{name}</span>
        {total != null ? <span className="num">{total.toLocaleString("en-US")}</span> : null}
      </label>
    );
  };

  return (
    <main className="split">
      <div className="panel">
        <h3>Map</h3>
        <MapCard meta={meta} />
        <div className={`panel-scroll${sel ? " layers-off" : ""}`} title={sel ? "Clear the selected player to change the layers" : undefined}>
          {category("Spawn")}
          {GROUPS.map((g) => category(g))}
          {category("Last seen")}
          {category("Routes")}
        </div>
      </div>
      <div className="stage">
        <canvas ref={canvasRef} aria-label="Map" />
        {!c ? <div className="stage-msg">Loading the map data</div> : null}
        {tip ? (
          <div className="maptip" style={{ left: tip.x, top: tip.y }}>
            <p className="t14">{tip.h.title}</p>
            <p className="t12">{tipMatch ? `Match ${shortId(tipMatch.id)}${tip.h.route ? "" : ` at ${mmss(tip.h.t ?? 0)}`} · ${dayLabel(tipMatch.day)} ${clockPHT(tipMatch.start)}` : tip.h.note}</p>
          </div>
        ) : null}
        {sel && selMatch ? (
          <section className="pickcard" aria-label="Selected player">
            <Glyph k={sel.j.bot ? "b" : "h"} size={22} />
            <div>
              <p className="t14">{sel.j.name}</p>
              <p className="t12">
                Match {shortId(selMatch.id)} · {dayLabel(selMatch.day)} {clockPHT(selMatch.start)}
              </p>
            </div>
            <button className="btn" onClick={() => router.push(`/matches/${selMatch.id}/live-map?t=${Math.max(0, sel.t - 3)}&p=${sel.j.j}`)}>
              Open in Live Map
            </button>
            <button className="xbtn" onClick={() => setPick(null)} aria-label="Clear the selected player" title="Clear the selected player (Esc)">
              <XMarkIcon />
            </button>
          </section>
        ) : null}
        <MapTools mv={mv} firstCol="Event" valueCol="Count" rowsFor={rowsFor} />
        <ZoomButtons mv={mv} />
        <p className="datanote">
          Data from <b>{(c?.matches ?? 0).toLocaleString("en-US")}</b> {c?.matches === 1 ? "match" : "matches"}
        </p>
      </div>
    </main>
  );
}
