"use client";

import Link from "next/link";
import { useEffect, type ComponentType, type CSSProperties } from "react";
import type { MapInfo, Match, MatchData } from "@/lib/data";
import { COLOR, stamp, type GlyphKey } from "@/lib/markers";
import type { MapView } from "@/lib/mapview";
import { Glyph } from "../Glyph";
import { useMapView, ZoomButtons } from "../Stage";
import { BotIcon, DeathIcon, HumanIcon, KillIcon, LootIcon } from "./icons";

type Icon = ComponentType<{ style?: CSSProperties; className?: string }>;

type LegendItem = { glyph?: GlyphKey; line?: string; name: string };
const ROUTE_LEGEND = (line: string): LegendItem[] => [
  { line, name: "Route" },
  { glyph: "first", name: "First position sample" },
  { glyph: "death", name: "Killed" },
  { glyph: "storm", name: "Died in the storm" },
  { glyph: "last", name: "Last position sample, no death logged" },
];
const MAP_LAYERS: { slug: string; name: string; group: string; Icon: Icon; legend: LegendItem[] }[] = [
  { slug: "human-routes", name: "Human Routes", group: "Routes", Icon: HumanIcon, legend: ROUTE_LEGEND(COLOR.human) },
  { slug: "bot-routes", name: "Bot Routes", group: "Routes", Icon: BotIcon, legend: ROUTE_LEGEND(COLOR.bot) },
  { slug: "kills", name: "Kills", group: "Combat", Icon: KillIcon, legend: [{ glyph: "kill", name: "Kill" }] },
  { slug: "deaths", name: "Deaths", group: "Combat", Icon: DeathIcon, legend: [{ glyph: "death", name: "Killed" }, { glyph: "storm", name: "Died in the storm" }] },
  { slug: "loot", name: "Loot Pickups", group: "Loot", Icon: LootIcon, legend: [{ glyph: "loot", name: "Loot pickup" }] },
];

export function MapsTab({ match, info, md, type, hrefFor }: { match: Match; info: MapInfo; md: MatchData; type: string | null; hrefFor: (type: string) => string }) {
  const layer = MAP_LAYERS.find((l) => l.slug === type) || MAP_LAYERS[0];
  const [canvasRef, mv] = useMapView(match.map, info.scale, { fit: 0.9 });
  useEffect(() => {
    if (!mv) return;
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) => {
      if (layer.group === "Routes") {
        const bot = layer.slug === "bot-routes";
        const js = md.journeys.filter((j) => j.bot === bot);
        ctx.strokeStyle = bot ? COLOR.bot : COLOR.human;
        ctx.lineWidth = bot ? 2 : 2.5;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        if (bot) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const j of js)
          for (const s of j.segs) {
            ctx.moveTo(m.X(s[0]), m.Y(s[1]));
            for (let i = 2; i < s.length; i += 2) ctx.lineTo(m.X(s[i]), m.Y(s[i + 1]));
          }
        ctx.stroke();
        ctx.setLineDash([]);
        for (const j of js) {
          const s = j.segs[0];
          // the pins point at the spot with their tip, so they are lifted by half their height
          stamp(ctx, "first", m.X(s ? s[0] : j.fu), m.Y(s ? s[1] : j.fv) - 9);
          if (j.died) stamp(ctx, j.died === 2 ? "storm" : "death", m.X(j.endU), m.Y(j.endV));
          else stamp(ctx, "last", m.X(j.endU), m.Y(j.endV) - 9);
        }
      } else {
        for (const e of md.events) {
          const hit = layer.slug === "kills" ? e.g === "kill" : layer.slug === "deaths" ? e.g === "death" || e.g === "storm" : e.g === "loot";
          if (hit) stamp(ctx, e.g, m.X(e.u), m.Y(e.v));
        }
      }
    };
    mv.on({ draw });
  }, [mv, md, layer]);
  const groups = ["Routes", "Combat", "Loot"];
  return (
    <div className="twocol">
      <nav className="pick tight" aria-label="Map layer">
        {groups.map((g) => (
          <div className="pick-group" key={g}>
            <p className="group-label">{g}</p>
            {MAP_LAYERS.filter((l) => l.group === g).map((l) => (
              <Link key={l.slug} href={hrefFor(l.slug)} replace scroll={false} className={`pick-item${l.slug === layer.slug ? " on" : ""}`}>
                <l.Icon />
                <span>{l.name}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mapside">
        <div className="stage card">
          <canvas ref={canvasRef} aria-label={layer.name} />
          <ZoomButtons mv={mv} />
        </div>
        <div className="legend">
          {layer.legend.map((l) => (
            <span key={l.name}>
              {l.glyph ? <Glyph k={l.glyph} size={16} /> : <i style={{ background: l.line, height: 3, borderRadius: 2 }} />}
              {l.name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
