"use client";

import { clockPHT, dayLabel, mmss, shortId, type Match } from "@/lib/data";
import type { MapView } from "@/lib/mapview";
import { InferredTip } from "../Inferred";
import type { Hit } from "./types";

/** the card beside the mouse on the Map page: what is under it, and the match and moment it belongs to */
export function MapHoverTip({ tip, tipMatch, mv }: { tip: { x: number; y: number; h: Hit }; tipMatch: Match | null; mv: MapView | null }) {
  return (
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
  );
}
