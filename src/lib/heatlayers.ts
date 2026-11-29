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

/**
 * Heat detail on zoom (/api/heatmap/tile). Level L splits the map into 2^L by 2^L tiles, and each tile
 * is answered as a grid of the map's heat grid (256) cells per side, so level L has 256 * 2^L cells
 * across the whole map and a tile never holds more than 256 * 256 cells. Level 0 is the whole-map grid
 * of /api/heatmap. Level 4 (4096 cells across, about 0.22 m on Ambrose Valley) is as sharp as the
 * renderer can draw at the largest zoom (16x); see DECISIONS.md.
 */
export const HEAT_TILE_MAX_LEVEL = 4;
/** the layers a tile can count: the ones whose count can be split into finer cells */
export const HEAT_TILE_NAMES = ["samples", "kills", "deaths", "killed", "storm", "loot"] as const;
