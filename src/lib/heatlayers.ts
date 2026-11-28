import type { Ev, Journey } from "./data";
import type { GlyphKey } from "./markers";

export interface HeatDef {
  slug: string;
  name: string;
  group: string;
  /** which icon of the project's set stands for it */
  glyph: GlyphKey;
  /** what one unit of this layer is, for the "Per match" column */
  unit: string;
}

export const HEAT_LAYERS: HeatDef[] = [
  { slug: "kill-locations", name: "Kill Locations", group: "Combat", glyph: "kill", unit: "kills" },
  { slug: "death-locations", name: "Death Locations", group: "Combat", glyph: "death", unit: "deaths" },
  { slug: "storm-deaths", name: "Storm Deaths", group: "Combat", glyph: "storm", unit: "deaths" },
  { slug: "loot-pickups", name: "Loot Pickups", group: "Loot", glyph: "loot", unit: "pickups" },
  { slug: "human-traffic", name: "Human Traffic", group: "Movement", glyph: "h", unit: "position samples" },
  { slug: "bot-traffic", name: "Bot Traffic", group: "Movement", glyph: "b", unit: "position samples" },
];
export const HEAT_GROUPS = ["Combat", "Loot", "Movement"];

/** flat [u, v, weight, ...] for one heat layer */
export function heatPoints(slug: string, events: Ev[], journeys: Journey[]): Float32Array {
  const out: number[] = [];
  if (slug === "human-traffic" || slug === "bot-traffic") {
    const bot = slug === "bot-traffic";
    for (const j of journeys) {
      if (j.bot !== bot) continue;
      for (const s of j.segs) for (let i = 0; i < s.length; i += 2) out.push(s[i], s[i + 1], 1);
    }
  } else {
    const g = slug === "kill-locations" ? "kill" : slug === "death-locations" ? "death" : slug === "storm-deaths" ? "storm" : "loot";
    for (const e of events) if (e.g === g) out.push(e.u, e.v, e.n);
  }
  return Float32Array.from(out);
}
