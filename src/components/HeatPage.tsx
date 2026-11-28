"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { HeatLayer } from "@/lib/heat";
import { HEAT_GROUPS, HEAT_LAYERS, heatPoints } from "@/lib/heatlayers";
import type { Area } from "@/lib/mapview";
import { cut, useView } from "@/lib/store";
import { Glyph } from "./Glyph";
import { MapCard } from "./MapPicker";
import { areaShare, compact, inArea, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import { useMapData, useMeta } from "./ui";

export default function HeatPage() {
  const params = useParams<{ layer: string }>();
  const slug = HEAT_LAYERS.some((l) => l.slug === params.layer) ? params.layer : HEAT_LAYERS[0].slug;
  const meta = useMeta();
  const scope = useView((s) => s.scope);
  const data = useMapData(scope.map);
  const info = meta?.mapById[scope.map];
  const [canvasRef, mv] = useMapView(meta ? scope.map : null, info?.scale ?? 1000);
  const heat = useRef<HeatLayer | null>(null);

  const c = useMemo(() => (meta && data ? cut(meta, data, scope) : null), [meta, data, scope]);
  const all = useMemo(() => (c ? Object.fromEntries(HEAT_LAYERS.map((l) => [l.slug, heatPoints(l.slug, c.events, c.journeys)])) : null), [c]);

  useEffect(() => {
    if (!mv) return;
    const h = (heat.current ??= new HeatLayer());
    h.setPoints(all ? all[slug] : new Float32Array(0));
    h.refresh(mv);
    mv.on({
      draw: (ctx, m) => h.draw(ctx, m),
      // the view stopped moving: draw the heat again at this zoom
      onIdle: () => {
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
        <MapTools mv={mv} firstCol="Heatmap" valueCol="Per match" rowsFor={rowsFor} />
        <ZoomButtons mv={mv} />
        <p className="datanote">
          Data from <b>{(c?.matches ?? 0).toLocaleString("en-US")}</b> {c?.matches === 1 ? "match" : "matches"}
        </p>
      </div>
    </main>
  );
}
