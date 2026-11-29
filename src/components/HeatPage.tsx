"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { detailLevel, HeatLayer, tilesInView } from "@/lib/heat";
import { HEAT_API, HEAT_GROUPS, HEAT_LAYERS, HEAT_TILE_MAX_LEVEL } from "@/lib/heatlayers";
import { boxSum, cellSum, detailFromMemory, gridsKey, loadGrids, loadTile, peekGrids, prefetchGrids, tileSum, type Grid, type Tile } from "@/lib/heatgrid";
import { filterOf, getMeta, versionOf } from "@/lib/api";
import type { Filter } from "@/lib/filter";
import type { Meta } from "@/lib/data";
import type { Area, MapView } from "@/lib/mapview";
import { chosen, DURMAX, NMAX, useView, type Scope } from "@/lib/store";
import { Glyph } from "./Glyph";
import { LoadError, LoadPill, NumChip, RefreshBar } from "./Loading";
import { MapCard } from "./MapPicker";
import { areaShare, compact, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import { useMeta } from "./ui";
import { useQuery } from "./useApi";

/** the hover grid: cells are about this wide on screen, so they get finer as the map is zoomed in */
const CELL_PX = 16;
/** never finer than the data's own cells, so the number in the tip is a real count, not a share of one */
const cellSize = (m: MapView, grid: number) => Math.max(10000 / grid, 10000 / 2 ** Math.round(Math.log2((10000 * m.k) / CELL_PX)));
/** after a filter change, wait this long before asking, so quick changes ask once */
const DEBOUNCE_MS = 250;

/**
 * The API filter for a scope, once it can be made: the data version is needed, and the match ids of the
 * map only when matches are unticked (to write their short ids). Null while waiting, or when the scope
 * leaves no match (the picker does not allow that, but a saved scope could).
 */
function filterFor(scope: Scope, meta: Meta | null, version: string | null): Filter | null {
  if (version == null) return null;
  const info = meta?.mapById[scope.map];
  if (!info && scope.excl.length) return null;
  if (!scope.match && !scope.days.some(Boolean)) return null;
  if (info && !chosen(info, scope).length) return null;
  // without the match list, a one-match scope is passed on as it is (the server checks the id)
  const ids = info ? info.matches.map((m) => m.id) : scope.match ? [scope.match] : [];
  return filterOf(scope, ids, NMAX, DURMAX);
}

export default function HeatPage() {
  const params = useParams<{ layer: string }>();
  const def = HEAT_LAYERS.find((l) => l.slug === params.layer) || HEAT_LAYERS[0];
  const slug = def.slug;
  const meta = useMeta();
  const apiMeta = useQuery("/api/meta", getMeta);
  const version = apiMeta.data ? versionOf(apiMeta.data) : null;
  const scope = useView((s) => s.scope);
  const mapMeta = apiMeta.data?.maps.find((m) => m.id === scope.map);
  // the map picture is drawn as soon as the map's size is known (the first, smallest answer)
  const [canvasRef, mv] = useMapView(mapMeta || meta ? scope.map : null, mapMeta?.scale ?? meta?.mapById[scope.map].scale ?? 1000);
  const heat = useRef<HeatLayer | null>(null);
  const hover = useRef<{ u: number; v: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; n: number } | null>(null);
  const [area, setArea] = useState<Area | null>(null);

  const filter = useMemo(() => filterFor(scope, meta, version), [scope, meta, version]);
  const ver = version ?? "";

  // The box asks for all six layers, but only for those not in memory, in one request; it is declared
  // first, so after a filter change with a box open its request also carries the layer on screen.
  const boxQ = useQuery(area && filter ? gridsKey(filter, HEAT_API, ver) : null, () => loadGrids(filter!, HEAT_API, ver), {
    debounce: DEBOUNCE_MS,
    peek: () => (filter ? peekGrids(filter, HEAT_API, ver) : undefined),
  });
  const mainQ = useQuery(filter ? gridsKey(filter, [def.api], ver) : null, () => loadGrids(filter!, [def.api], ver), {
    debounce: DEBOUNCE_MS,
    peek: () => (filter ? peekGrids(filter, [def.api], ver) : undefined),
  });
  // the grid on screen: the answer for this layer and filter, or the last one while the new one loads
  const shownGrid: Grid | undefined = mainQ.data?.[def.api] ?? (mainQ.data ? Object.values(mainQ.data)[0] : undefined);
  const refreshing = mainQ.refreshing;
  const dim = useRef(false);
  // heat detail on zoom: what the sharper tiles are asked for (read when the view settles), and whether some are on their way
  const want = useRef<{ filter: Filter | null; spec: string; ver: string; refreshing: boolean }>({ filter: null, spec: def.api, ver, refreshing });
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    want.current = { filter, spec: def.api, ver, refreshing };
  });

  useEffect(() => {
    dim.current = refreshing;
    mv?.invalidate();
  }, [refreshing, mv]);

  useEffect(() => {
    if (!mv) return;
    const h = (heat.current ??= new HeatLayer());
    const g = shownGrid;
    if (g) h.setCells(g.dense, g.grid);
    else h.setPoints(new Float32Array(0));
    /** the sharper tiles drawn now, for the hover count */
    let tiles: Tile[] = [];
    /** the view the last detail was asked for; an answer for another view is not drawn */
    let asked = "";
    /**
     * Heat detail on zoom. Called when the view settles: at a zoom where the whole-map grid is too coarse,
     * the tiles covering the view are drawn from memory at once (or the coarser tiles that hold them, or
     * the whole-map grid), the missing ones are asked for, and the heat is drawn again when they are all in.
     */
    const detail = () => {
      const w = want.current;
      // while a new filter or layer loads, the old heat stays as it is (dimmed)
      if (!g || !w.filter || w.refreshing) {
        setDetailLoading(false);
        return;
      }
      const f = w.filter;
      const level = detailLevel(mv, g.grid, HEAT_TILE_MAX_LEVEL);
      const range = level ? tilesInView(mv, level) : null;
      const view = range ? `${f.map}|${w.spec}|${w.ver}|${level}|${range.x0},${range.y0},${range.x1},${range.y1}` : "";
      const draw = () => {
        const d = range ? detailFromMemory(f, w.spec, level, range, w.ver) : { patches: [], used: [], missing: [] };
        tiles = d.used;
        h.setDetail(d.patches, `${view}|${d.used.map((t) => `${t.level}/${t.x}/${t.y}`).join(",")}`);
        return d.missing;
      };
      asked = view;
      const missing = draw();
      if (!missing.length || !range) {
        setDetailLoading(false);
        return;
      }
      setDetailLoading(true);
      Promise.all(missing.map(([x, y]) => loadTile(f, w.spec, level, x, y, w.ver))).then(
        () => {
          if (asked !== view) return; // the view moved on: the tiles stay in memory for later
          draw();
          setDetailLoading(false);
          showTip();
          if (h.refresh(mv)) mv.invalidate();
        },
        () => {
          // the whole-map heat stays; the next time the view settles asks again
          if (asked === view) setDetailLoading(false);
        },
      );
    };
    detail();
    h.refresh(mv);
    /** the cell under the cursor: its corner, its size and how many events fall in it */
    const cellAt = () => {
      const p = hover.current;
      if (!p || mv.tool !== "pointer" || !g) return null;
      // the sharpest tile drawn under the cursor, if any, else the whole-map grid
      let t: Tile | undefined;
      for (const x of tiles) if (p.u >= x.u0 && p.u < x.u1 && p.v >= x.v0 && p.v < x.v1 && (!t || x.level > t.level)) t = x;
      const s = cellSize(mv, t ? t.grid : g.grid);
      const u0 = Math.floor(p.u / s) * s,
        v0 = Math.floor(p.v / s) * s;
      if (t) return { u0, v0, s, n: tileSum(t, u0, v0, s) };
      // the hover cell is a whole number of data cells, so this is an exact count
      const per = g.grid / 10000;
      const n = cellSum(g, Math.round(u0 * per), Math.round(v0 * per), Math.round((u0 + s) * per) - 1, Math.round((v0 + s) * per) - 1);
      return { u0, v0, s, n };
    };
    const showTip = () => {
      const cell = cellAt();
      setTip(cell ? { x: mv.X(cell.u0 + cell.s / 2), y: mv.Y(cell.v0), n: cell.n } : null);
    };
    const idle = () => {
      detail();
      showTip();
      if (h.refresh(mv)) mv.invalidate();
    };
    mv.on({
      draw: (ctx, m) => {
        // while a new answer loads, the old heat stays, dimmed
        ctx.globalAlpha = dim.current ? 0.45 : 1;
        h.draw(ctx, m);
        ctx.globalAlpha = 1;
        const cell = cellAt();
        if (!cell) return;
        // a faint grid around the cursor that fades with distance, and the cell under it outlined
        const px = cell.s * m.k;
        const R = 3;
        ctx.lineWidth = 1;
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const a = 0.34 * (1 - Math.hypot(dx, dy) / (R + 1));
            if (a <= 0) continue;
            ctx.strokeStyle = `rgba(255,255,255,${a})`;
            ctx.strokeRect(Math.round(m.X(cell.u0 + dx * cell.s)) + 0.5, Math.round(m.Y(cell.v0 + dy * cell.s)) + 0.5, px, px);
          }
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(m.X(cell.u0), m.Y(cell.v0), px, px);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.round(m.X(cell.u0)) + 0.5, Math.round(m.Y(cell.v0)) + 0.5, px, px);
      },
      onHover: (u, v) => {
        hover.current = u >= 0 && v >= 0 && u <= 10000 && v <= 10000 ? { u, v } : null;
        showTip();
        mv.invalidate();
      },
      onLeave: () => {
        hover.current = null;
        setTip(null);
        mv.invalidate();
      },
      // the view stopped moving: draw the heat again at this zoom, sharper where tiles are in memory, and ask for the rest
      onIdle: idle,
    });
    mv.invalidate();
    // MapView does not call onIdle after a drag that stops before the mouse is let go (the drag moves the
    // view outside its frame loop, so the frame sees no change, and there is no glide). Without this the
    // heat would not be drawn again after such a pan. If the map glides on, its own onIdle comes later.
    const canvas = canvasRef.current;
    let downAt: { cx: number; cy: number } | null = null;
    let timer = 0;
    const onDown = () => {
      downAt = { cx: mv.cx, cy: mv.cy };
    };
    const onUp = () => {
      const moved = downAt && (downAt.cx !== mv.cx || downAt.cy !== mv.cy);
      downAt = null;
      if (!moved) return;
      const at = { cx: mv.cx, cy: mv.cy };
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (mv.cx === at.cx && mv.cy === at.cy) idle();
      }, 160);
    };
    canvas?.addEventListener("pointerdown", onDown);
    canvas?.addEventListener("pointerup", onUp);
    return () => {
      asked = "";
      clearTimeout(timer);
      canvas?.removeEventListener("pointerdown", onDown);
      canvas?.removeEventListener("pointerup", onUp);
    };
  }, [mv, shownGrid, canvasRef]);

  // The card's numbers are sums of the cells inside the box. Until all six grids of this filter are in,
  // its rows show grey chips.
  const boxGrids = boxQ.refreshing ? undefined : boxQ.data;
  const rowsFor = (a: Area): AreaRow[] => {
    const share = areaShare(a);
    return HEAT_LAYERS.map((l) => {
      const g = boxGrids?.[l.api];
      const row = { key: l.slug, icon: <Glyph k={l.glyph} />, name: l.name };
      if (!g) return { ...row, value: "", ratio: null, pending: true };
      const n = boxSum(g, a);
      return { ...row, value: compact(n / Math.max(1, g.matches)), ratio: n && g.total && share ? n / g.total / share : null };
    });
  };

  // start a layer loading when the mouse rests on its link, and a map's heat from the picker
  const warmLayer = (api: string) => filter && prefetchGrids(filter, [api], ver);
  const warmScope = (s: Scope) => {
    const f = filterFor(s, meta, version);
    // with a box open the card needs all six layers, asked for together
    if (f) prefetchGrids(f, area ? HEAT_API : [def.api], ver);
  };

  const error = mainQ.error ?? (area ? boxQ.error : null) ?? apiMeta.error;
  const retry = () => {
    if (apiMeta.error) apiMeta.retry();
    if (mainQ.error) mainQ.retry();
    if (boxQ.error) boxQ.retry();
  };
  const loading = !error && (!shownGrid || refreshing || detailLoading);
  const matches = shownGrid?.matches;
  const empty = shownGrid && !refreshing && !shownGrid.total;
  return (
    <main className="split">
      <div className="panel">
        <h3>Heatmaps</h3>
        <MapCard meta={meta} onPrefetch={warmScope} />
        <nav className="pick panel-scroll" aria-label="Heatmap">
          {HEAT_GROUPS.map((g) => (
            <div className="pick-group" key={g}>
              <p className="group-label">{g}</p>
              {HEAT_LAYERS.filter((l) => l.group === g).map((l) => (
                <Link
                  key={l.slug}
                  href={`/heatmaps/${l.slug}`}
                  className={`pick-item${l.slug === slug ? " on" : ""}`}
                  aria-current={l.slug === slug ? "page" : undefined}
                  onMouseEnter={() => warmLayer(l.api)}
                  onFocus={() => warmLayer(l.api)}
                >
                  <Glyph k={l.glyph} mono />
                  <span>{l.name}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </div>
      <div className="stage" aria-busy={loading}>
        <canvas ref={canvasRef} aria-label="Heatmap" />
        <RefreshBar on={refreshing && !error} label="Loading the heatmap for the new filter" />
        {error ? <LoadError what="The heatmap" error={error} onRetry={retry} boxed /> : null}
        {empty ? (
          <div className="hint" style={{ bottom: "auto", top: 16 }}>
            Nothing of this kind was logged here
          </div>
        ) : null}
        {tip && shownGrid ? (
          <div className="maptip celltip" style={{ left: tip.x, top: tip.y }}>
            <p className="t12">{def.name}</p>
            <p className="cellnum">{compact(tip.n)}</p>
            <p className="t12">{compact(tip.n / Math.max(1, shownGrid.matches))} per match</p>
          </div>
        ) : null}
        <MapTools mv={mv} firstCol="Heatmap" valueCol="Per match" rowsFor={rowsFor} onArea={setArea} />
        <ZoomButtons mv={mv} />
        <div className="stagestatus">
          {loading ? <LoadPill>Loading heatmap</LoadPill> : null}
          <p className="datanote">
            Data from <b>{matches == null ? <NumChip w={20} /> : matches.toLocaleString("en-US")}</b> {matches === 1 ? "match" : "matches"}
          </p>
        </div>
      </div>
    </main>
  );
}
