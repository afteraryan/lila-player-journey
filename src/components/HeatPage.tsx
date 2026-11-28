"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HeatLayer } from "@/lib/heat";
import { HEAT_GROUPS, HEAT_LAYERS, heatPoints } from "@/lib/heatlayers";
import type { Area, MapView } from "@/lib/mapview";
import { cut, useView } from "@/lib/store";
import { Glyph } from "./Glyph";
import { MapCard } from "./MapPicker";
import { areaShare, compact, inArea, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import { useMapData, useMeta } from "./ui";

/** the hover grid: cells are about this wide on screen, so they get finer as the map is zoomed in */
const CELL_PX = 16;
const cellSize = (m: MapView) => 10000 / 2 ** Math.round(Math.log2((10000 * m.k) / CELL_PX));

export default function HeatPage() {
  const params = useParams<{ layer: string }>();
  const def = HEAT_LAYERS.find((l) => l.slug === params.layer) || HEAT_LAYERS[0];
  const slug = def.slug;
  const meta = useMeta();
  const scope = useView((s) => s.scope);
  const data = useMapData(scope.map);
  const info = meta?.mapById[scope.map];
  const [canvasRef, mv] = useMapView(meta ? scope.map : null, info?.scale ?? 1000);
  const heat = useRef<HeatLayer | null>(null);
  const hover = useRef<{ u: number; v: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; n: number } | null>(null);

  const c = useMemo(() => (meta && data ? cut(meta, data, scope) : null), [meta, data, scope]);
  const all = useMemo(() => (c ? Object.fromEntries(HEAT_LAYERS.map((l) => [l.slug, heatPoints(l.slug, c.events, c.journeys)])) : null), [c]);

  useEffect(() => {
    if (!mv) return;
    const h = (heat.current ??= new HeatLayer());
    const pts = all ? all[slug] : new Float32Array(0);
    h.setPoints(pts);
    h.refresh(mv);
    /** the cell under the cursor: its corner, its size and how many events fall in it */
    const cellAt = () => {
      const p = hover.current;
      if (!p || mv.tool !== "pointer") return null;
      const s = cellSize(mv);
      const u0 = Math.floor(p.u / s) * s,
        v0 = Math.floor(p.v / s) * s;
      let n = 0;
      for (let i = 0; i < pts.length; i += 3) if (pts[i] >= u0 && pts[i] < u0 + s && pts[i + 1] >= v0 && pts[i + 1] < v0 + s) n += pts[i + 2];
      return { u0, v0, s, n };
    };
    const showTip = () => {
      const cell = cellAt();
      setTip(cell ? { x: mv.X(cell.u0 + cell.s / 2), y: mv.Y(cell.v0), n: cell.n } : null);
    };
    mv.on({
      draw: (ctx, m) => {
        h.draw(ctx, m);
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
      // the view stopped moving: draw the heat again at this zoom
      onIdle: () => {
        showTip();
        if (h.refresh(mv)) mv.invalidate();
      },
    });
  }, [mv, all, slug]);

  const rowsFor = (a: Area): AreaRow[] => {
    if (!all || !c) return [];
    const share = areaShare(a);
    return HEAT_LAYERS.map((l) => {
      const p = all[l.slug];
      let n = 0,
        total = 0;
      for (let i = 0; i < p.length; i += 3) {
        total += p[i + 2];
        if (inArea(a, p[i], p[i + 1])) n += p[i + 2];
      }
      return {
        key: l.slug,
        icon: <Glyph k={l.glyph} />,
        name: l.name,
        value: compact(n / c.matches),
        ratio: n && total && share ? n / total / share : null,
      };
    });
  };

  const empty = all && !all[slug].length;
  return (
    <main className="split">
      <div className="panel">
        <h3>Heatmaps</h3>
        <MapCard meta={meta} />
        <nav className="pick panel-scroll" aria-label="Heatmap">
          {HEAT_GROUPS.map((g) => (
            <div className="pick-group" key={g}>
              <p className="group-label">{g}</p>
              {HEAT_LAYERS.filter((l) => l.group === g).map((l) => (
                <Link key={l.slug} href={`/heatmaps/${l.slug}`} className={`pick-item${l.slug === slug ? " on" : ""}`} aria-current={l.slug === slug ? "page" : undefined}>
                  <Glyph k={l.glyph} mono />
                  <span>{l.name}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </div>
      <div className="stage">
        <canvas ref={canvasRef} aria-label="Heatmap" />
        {!c ? <div className="stage-msg">Loading the map data</div> : null}
        {empty ? (
          <div className="hint" style={{ bottom: "auto", top: 16 }}>
            Nothing of this kind was logged here
          </div>
        ) : null}
        {tip && c ? (
          <div className="maptip celltip" style={{ left: tip.x, top: tip.y }}>
            <p className="t12">{def.name}</p>
            <p className="cellnum">{compact(tip.n)}</p>
            <p className="t12">{compact(tip.n / Math.max(1, c.matches))} per match</p>
          </div>
        ) : null}
        <MapTools mv={mv} firstCol="Heatmap" valueCol="Per match" rowsFor={rowsFor} />
        <ZoomButtons mv={mv} />
        <p className="datanote">
          Data from <b>{(c?.matches ?? 0).toLocaleString("en-US")}</b> {c?.matches === 1 ? "match" : "matches"}
        </p>
      </div>
    </main>
  );
}
