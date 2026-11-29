import type { GlyphKey } from "./markers";

export interface HeatDef {
  slug: string;
  name: string;
  group: string;
  /** which icon of the project's set stands for it */
  glyph: GlyphKey;
  /** what one unit of this layer is, for the "Per match" column */
  unit: string;
  /** the layer's name in /api/heatmap (docs/API.md) */
  api: string;
}

export const HEAT_LAYERS: HeatDef[] = [
  { slug: "kill-locations", name: "Kill Locations", group: "Combat", glyph: "kill", unit: "kills", api: "kills" },
  { slug: "death-locations", name: "Death Locations", group: "Combat", glyph: "death", unit: "deaths", api: "killed" },
  { slug: "storm-deaths", name: "Storm Deaths", group: "Combat", glyph: "storm", unit: "deaths", api: "storm" },
  { slug: "loot-pickups", name: "Loot Pickups", group: "Loot", glyph: "loot", unit: "pickups", api: "loot" },
  { slug: "human-traffic", name: "Human Traffic", group: "Movement", glyph: "h", unit: "position samples", api: "samples:human" },
  { slug: "bot-traffic", name: "Bot Traffic", group: "Movement", glyph: "b", unit: "position samples", api: "samples:bot" },
];
export const HEAT_GROUPS = ["Combat", "Loot", "Movement"];
/** every layer of the page, as /api/heatmap names them */
export const HEAT_API = HEAT_LAYERS.map((l) => l.api);
