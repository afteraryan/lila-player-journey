"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { use, useCallback, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { fmtN, loadMeta } from "@/lib/data";
import { asMap, daysParam, parseDays, setQuery, useMapData } from "@/lib/client";
import { areaStats, cellAt, computeBase, HEAT_LAYERS, layerBySlug, picture, RADIUS_M, RAMP_CSS, type Base, type HeatPicture } from "@/lib/heat";
import MapCanvas, { toScreen, toWorld, WORLD, type Box, type MapCanvasHandle, type MapPoint, type View } from "./MapCanvas";
import { DayChips, MapPicker, WhoChips } from "./Filters";
import { Icon, Mark } from "./icons";

const baseCache = new Map<string, Base>();
const picCache = new Map<string, HeatPicture>();
/* the selected area survives a switch to another layer (each layer is its own page) */
let keptBox: { map: string; box: Box } | null = null;

const fmtRate = (v: number) => (v === 0 ? "0" : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : v.toFixed(3));
const fmtCount = (v: number) => (v >= 10 ? fmtN(Math.round(v)) : String(Math.round(v * 10) / 10));

export default function HeatmapView() {
  use(browser("The heatmap is counted and drawn in the browser."));
  const meta = use(loadMeta());
  const params = useParams<{ layer: string }>();
  const q = useSearchParams();
  const layer = layerBySlug(params.layer) || HEAT_LAYERS[0];
  const mapId = asMap(q.get("map"));
  const info = meta.mapById[mapId];
  const days = parseDays(q.get("days"));
  const who = { humans: q.get("players") !== "bots", bots: q.get("players") !== "humans" };
  const { data, error } = useMapData(mapId);

  const [tool, setTool] = useState<"pan" | "rect">("pan");
  const [hover, setHover] = useState<MapPoint | null>(null);
  const [box, setBox] = useState<Box | null>(() => (keptBox && keptBox.map === mapId ? keptBox.box : null));
  const cvRef = useRef<MapCanvasHandle>(null);

  const dkey = days.map(Number).join("");
  const mask = useMemo(() => {
    const m = new Uint8Array(info.matches.length);
    for (const x of info.matches) if (days[x.day]) m[x.k] = 1;
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, dkey]);
  const bkey = `${mapId}|${dkey}|${who.humans}${who.bots}`;
  const base = useMemo(() => {
    if (!data) return null;
    let b = baseCache.get(bkey);
    if (!b) baseCache.set(bkey, (b = computeBase(data, info, mask, who)));
    return b;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, bkey]);
  const pic = useMemo(() => {
    if (!base) return null;
    const k = `${bkey}|${layer.key}`;
    let p = picCache.get(k);
    if (!p) picCache.set(k, (p = picture(base, layer.key)));
    return p;
  }, [base, bkey, layer.key]);
  const area = useMemo(() => (base && box ? areaStats(base, box) : null), [base, box]);

  const dayCounts = [0, 1, 2, 3, 4].map((d) => info.matches.filter((m) => m.day === d).length);
  const whoCounts = useMemo(() => {
    if (!data) return undefined;
    let h = 0,
      b = 0;
    for (const j of data.journeys) {
      if (!mask[j.m]) continue;
      if (j.bot) b++;
      else h++;
    }
    return { h, b };
  }, [data, mask]);
  const n = base?.n ?? mask.reduce((a, v) => a + v, 0);
  const rM = (RADIUS_M / info.scale) * WORLD;

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, v: View) => {
      if (pic) {
        toWorld(ctx, v);
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = 0.92;
        ctx.drawImage(pic.canvas, 0, 0, WORLD, WORLD);
        ctx.globalAlpha = 1;
      }
      toScreen(ctx, v);
      if (box) {
        const x = v.x + box.u0 * v.k,
          y = v.y + box.v0 * v.k,
          w = (box.u1 - box.u0) * v.k,
          h = (box.v1 - box.v0) * v.k;
        ctx.fillStyle = "rgba(136,181,255,.08)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "#88b5ff";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
      }
      if (hover && tool === "pan" && inMap(hover)) {
        ctx.beginPath();
        ctx.arc(hover.sx, hover.sy, rM * v.k, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,.85)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    },
    [pic, box, hover, tool, rM],
  );

  const pickBox = (b: Box | null) => {
    setBox(b);
    keptBox = b ? { map: mapId, box: b } : null;
    if (b) setTool("pan");
  };
  const qs = q.toString();
  const href = (slug: string) => `/heatmaps/${slug}${qs ? `?${qs}` : ""}`;
  const hoverVal = hover && pic && inMap(hover) ? pic.near[cellAt(hover.u, hover.v)] || 0 : null;
  const groups = [...new Set(HEAT_LAYERS.map((l) => l.group))];
  const m2 = (u: number) => Math.round((u / WORLD) * info.scale);

  return (
    <div className="page">
      <aside className="side">
        <section className="sblock">
          <MapPicker
            meta={meta}
            value={mapId}
            onChange={(m) => {
              pickBox(null);
              setQuery({ map: m === "AmbroseValley" ? null : m });
            }}
          />
        </section>
        <section className="sblock">
          <DayChips days={days} counts={dayCounts} onChange={(d) => setQuery({ days: daysParam(d) })} />
          <WhoChips humans={who.humans} bots={who.bots} counts={whoCounts} onChange={(h, b) => setQuery({ players: h && b ? null : h ? "humans" : "bots" })} />
        </section>
        <section className="sblock layers">
          {groups.map((g) => (
            <div key={g} className="lgroup">
              <h3 className="ghead">{g}</h3>
              {HEAT_LAYERS.filter((l) => l.group === g).map((l) => (
                <Link key={l.slug} href={href(l.slug)} className="lrow" aria-current={l.slug === layer.slug ? "page" : undefined} scroll={false}>
                  <Mark k={l.key} size={16} />
                  <span className="lname">{l.name}</span>
                  <span className="lcount">{base ? fmtN(base.total[l.key]) : ""}</span>
                </Link>
              ))}
            </div>
          ))}
          <p className="about">
            <b>{layer.name}:</b> {layer.about.charAt(0).toLowerCase() + layer.about.slice(1)} Counts follow the date and player filters.
          </p>
        </section>
      </aside>
      <main className="stage">
        <MapCanvas
          ref={cvRef}
          mapId={mapId}
          dim={0.45}
          paint={paint}
          tool={tool}
          onHover={setHover}
          onRect={pickBox}
        >
          {error && <div className="mstate">Could not load this map. Reload the page to try again.</div>}
          {!data && !error && <div className="mstate">Loading {info.name}</div>}

          {hoverVal != null && tool === "pan" && hover && (
            <div className="tip" style={{ left: hover.sx + 16, top: hover.sy + 16 }}>
              <div className="tiphead">
                <Mark k={layer.key} size={14} />
                {layer.name}
              </div>
              <div className="tipbig">{fmtCount(hoverVal)}</div>
              <div className="tipsub">
                {layer.unit} within {RADIUS_M} m
              </div>
              <div className="tipsub">{fmtRate(n ? hoverVal / n : 0)} per match</div>
            </div>
          )}

          {area && box && (
            <div className="float areacard">
              <div className="fhd">
                <div>
                  <b>Selected area</b>
                  <span>
                    {m2(box.u1 - box.u0)} m × {m2(box.v1 - box.v0)} m, {fmtN(n)} matches
                  </span>
                </div>
                <button className="iconbtn" onClick={() => pickBox(null)} aria-label="Clear selected area" title="Clear selected area">
                  <Icon k="close" size={12} />
                </button>
              </div>
              <table className="atable">
                <thead>
                  <tr>
                    <th>Layer</th>
                    <th className="n">Total</th>
                    <th className="n">Per match</th>
                    <th className="n" title="How dense this area is compared with the map's average, over ground that players reached">
                      vs. avg
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {area.map((r) => (
                    <tr key={r.layer.slug} className={r.layer.slug === layer.slug ? "on" : ""}>
                      <td>
                        <Mark k={r.layer.key} size={14} />
                        {r.layer.name}
                      </td>
                      <td className="n">{fmtN(Math.round(r.count))}</td>
                      <td className="n">{fmtRate(r.perMatch)}</td>
                      <td className={`n ${r.vsAvg == null ? "" : r.vsAvg >= 1.5 ? "hi" : r.vsAvg <= 0.67 ? "lo" : ""}`}>{r.vsAvg == null ? "–" : `${r.vsAvg >= 10 ? r.vsAvg.toFixed(0) : r.vsAvg.toFixed(1)}x`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="fnote">Traffic counts each route once if it entered the area.</p>
            </div>
          )}

          <div className="toolbar" role="group" aria-label="Map tools">
            <button aria-pressed={tool === "pan"} onClick={() => setTool("pan")} title="Pointer: drag to move, hover for numbers">
              <Icon k="pointer" />
              Pointer
            </button>
            <button aria-pressed={tool === "rect"} onClick={() => setTool(tool === "rect" ? "pan" : "rect")} title="Drag a box to compare every layer inside it">
              <Icon k="rect" />
              Select area
            </button>
          </div>

          <div className="legend heatlegend">
            <div className="lgtitle">{layer.name}</div>
            <div className="lgbar" style={{ background: RAMP_CSS }} />
            <div className="lgnums">
              <span>0</span>
              <span>{pic ? fmtCount(pic.max) : ""}</span>
            </div>
            <div className="lgunit">
              {layer.unit} within {RADIUS_M} m
            </div>
          </div>
          <div className="foot">Data from {fmtN(n)} matches</div>
        </MapCanvas>
      </main>
    </div>
  );
}

const inMap = (p: MapPoint) => p.u >= 0 && p.v >= 0 && p.u < WORLD && p.v < WORLD;
