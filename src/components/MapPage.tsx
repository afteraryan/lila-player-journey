"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { clockPHT, dayLabel, mmss, shortId, type Ev, type Journey } from "@/lib/data";
import { COLOR, MARK, sprite, stamp, whoOf } from "@/lib/markers";
import type { Area, MapView } from "@/lib/mapview";
import { cut, EVENT_LAYERS, LAYERS, layerOf, setLayer, setLayers, useView, type LayerId } from "@/lib/store";
import { MapCard } from "./MapPicker";
import { areaShare, compact, inArea, MapTools, useMapView, ZoomButtons, type AreaRow } from "./Stage";
import { CheckRow, Field, LayerIcon, useMapData, useMeta } from "./ui";

const EVENT_IDS = EVENT_LAYERS.map((l) => l.id);
const GROUPS = ["Kills", "Deaths", "Loot"] as const;
const DRAW_ORDER: LayerId[] = ["lootB", "lootH", "deathB", "deathH", "killB", "killH", "storm"];
const WHAT: Record<LayerId, string> = {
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
  const [q, setQ] = useState("");
  const [tip, setTip] = useState<{ x: number; y: number; e: Ev } | null>(null);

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
    count.routeH = humans.length;
    count.routeB = bots.length;
    return { ev, count, humans, bots, pathH: routePath(humans), pathB: routePath(bots) };
  }, [c]);

  useEffect(() => {
    if (!mv) return;
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) => {
      if (!parts || !c) return;
      const few = c.matches === 1;
      ctx.save();
      ctx.translate(m.X(0), m.Y(0));
      ctx.scale(m.k, m.k);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (on.routeB) {
        ctx.strokeStyle = COLOR.bot;
        ctx.globalAlpha = few ? 0.9 : 0.5;
        ctx.lineWidth = 1.4 / m.k;
        ctx.setLineDash([4 / m.k, 3 / m.k]);
        ctx.stroke(parts.pathB);
        ctx.setLineDash([]);
      }
      if (on.routeH) {
        ctx.strokeStyle = COLOR.human;
        ctx.globalAlpha = few ? 0.95 : Math.min(0.8, Math.max(0.14, 12 / Math.max(1, parts.humans.length)) + m.zoom * 0.07);
        ctx.lineWidth = (few ? 2.2 : 1.4) / m.k;
        ctx.stroke(parts.pathH);
      }
      ctx.restore();
      if (few) {
        // where each shown route starts
        for (const j of [...(on.routeB ? parts.bots : []), ...(on.routeH ? parts.humans : [])]) {
          const s = j.segs[0];
          if (!s) continue;
          stamp(ctx, "first", m.X(s[0]), m.Y(s[1]) - 10);
        }
      }
      const vis = m.visible();
      const pad = 12 / m.k;
      const labels = m.zoom >= 3;
      ctx.font = "600 10px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      for (const id of DRAW_ORDER) {
        if (!on[id]) continue;
        const list = parts.ev[id];
        if (!list.length) continue;
        const sp = sprite(list[0].g, id === "storm" ? undefined : whoOf(list[0].bot));
        const h = MARK / 2;
        for (const e of list) {
          if (e.u < vis.u0 - pad || e.u > vis.u1 + pad || e.v < vis.v0 - pad || e.v > vis.v1 + pad) continue;
          const x = m.X(e.u),
            y = m.Y(e.v);
          ctx.drawImage(sp, x - h, y - h, MARK, MARK);
          if (labels && e.n > 1) {
            const t = `×${e.n}`;
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(0,0,0,0.8)";
            ctx.strokeText(t, x + 13, y);
            ctx.fillStyle = "#fff";
            ctx.fillText(t, x + 13, y);
          }
        }
      }
    };
    const near = (u: number, v: number) => {
      let best: Ev | null = null,
        bd = 10 / mv.k;
      if (parts)
        for (const id of DRAW_ORDER) {
          if (!on[id]) continue;
          for (const e of parts.ev[id]) {
            const d = Math.hypot(e.u - u, e.v - v);
            if (d <= bd) {
              bd = d;
              best = e;
            }
          }
        }
      return best as Ev | null;
    };
    mv.on({
      draw,
      onHover: (u, v) => {
        const best = near(u, v);
        mv.setHot(!!best);
        setTip((old) => (best ? { x: mv.X(best.u), y: mv.Y(best.v), e: best } : old ? null : old));
      },
      onLeave: () => {
        mv.setHot(false);
        setTip(null);
      },
      onClick: (u, v) => {
        const best = near(u, v);
        if (best && info) router.push(`/matches/${info.matches[best.m].id}/live-map?t=${Math.max(0, best.t - 3)}&p=${best.j}`);
      },
    });
  }, [mv, parts, on, c, info, router]);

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

  const s = q.trim().toLowerCase();
  const shown = EVENT_LAYERS.filter((l) => !s || l.name.toLowerCase().includes(s));
  const anyOn = EVENT_IDS.some((id) => on[id]);
  const tipMatch = tip && info ? info.matches[tip.e.m] : null;

  return (
    <main className="split">
      <div className="panel">
        <h3>Map</h3>
        <MapCard meta={meta} />
        <div className="panel-scroll">
          <fieldset className="fs">
            <legend>Routes</legend>
            {LAYERS.filter((l) => l.group === "Routes").map((l) => (
              <CheckRow key={l.id} checked={on[l.id]} onChange={(v) => setLayer(l.id, v)} icon={l.id} name={l.name} count={parts?.count[l.id] ?? 0} />
            ))}
          </fieldset>
          <div className="fs-head">
            <h2>Events</h2>
            <button className="minibtn" onClick={() => setLayers(EVENT_IDS, !anyOn)}>
              {anyOn ? "Hide all" : "Show all"}
            </button>
          </div>
          <div style={{ padding: "0 12px" }}>
            <Field value={q} onChange={setQ} placeholder="Search events…" />
          </div>
          {GROUPS.map((g) => {
            const list = shown.filter((l) => l.group === g);
            return list.length ? (
              <fieldset className="fs sub" key={g}>
                <legend>{g}</legend>
                {list.map((l) => (
                  <CheckRow key={l.id} checked={on[l.id]} onChange={(v) => setLayer(l.id, v)} icon={l.id} name={l.name} count={parts?.count[l.id] ?? 0} />
                ))}
              </fieldset>
            ) : null;
          })}
          {!shown.length ? <p className="empty-note">No event layer has that name.</p> : null}
          <p className="whokey">
            <i style={{ background: COLOR.human }} />
            Yellow edge: logged by a human
            <br />
            <i style={{ background: COLOR.bot }} />
            Purple edge: logged by a bot
          </p>
        </div>
      </div>
      <div className="stage">
        <canvas ref={canvasRef} aria-label="Map" />
        {!c ? <div className="stage-msg">Loading the map data</div> : null}
        {tip && tipMatch ? (
          <div className="maptip" style={{ left: tip.x, top: tip.y }}>
            <p className="t14">
              {WHAT[layerOf(tip.e)]}
              {tip.e.n > 1 ? ` ×${tip.e.n}` : ""}
            </p>
            <p className="t12">
              Match {shortId(tipMatch.id)} at {mmss(tip.e.t)} · {dayLabel(tipMatch.day)} {clockPHT(tipMatch.start)}
            </p>
          </div>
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
