/**
 * The project's own icon set, taken unchanged from the first viewer: solid shapes on a 24 grid,
 * detail cut out as holes (evenodd), drawn bare in the event's colour with a thin black edge.
 * The same shapes are used on the map, in lists, in legends and on buttons.
 */
import type { Group } from "./data";
import type { MapView } from "./mapview";

export const LG = {
  kill: "M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm0 3.4a6.1 6.1 0 1 1 0 12.2a6.1 6.1 0 0 1 0-12.2z M10.6 0h2.8v7h-2.8z M10.6 17h2.8v7h-2.8z M0 10.6h7v2.8H0z M17 10.6h7v2.8h-7z M12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z",
  death:
    "M12 2a8.5 8.5 0 0 0-8.5 8.5c0 2.8 1.3 4.9 3.2 6.3V20a1.5 1.5 0 0 0 1.5 1.5h1.3v-2.3h1.6v2.3h1.8v-2.3h1.6v2.3h1.3a1.5 1.5 0 0 0 1.5-1.5v-3.2c1.9-1.4 3.2-3.5 3.2-6.3A8.5 8.5 0 0 0 12 2z M8.6 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M15.4 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M12 13.6l1.3 2.4h-2.6z",
  storm: "M14 1L4.5 13.5h5.8L8.5 23l11-13.5h-6z",
  loot: "M2.5 9l2.3-4.5h14.400L21.5 9v2.200h-19z M3.5 12.800h17V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z M10 12.800h4V17h-4z",
  first: "M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.400 7.5 13.5 7.5 13.5s7.5-8.100 7.5-13.5A7.5 7.5 0 0 0 12 1.5z M12 6a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
  last: "M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.400 7.5 13.5 7.5 13.5s7.5-8.100 7.5-13.5A7.5 7.5 0 0 0 12 1.5z M12 4.300a4.700 4.700 0 0 0-4.700 4.700c0 2.900 3 7.200 4.700 9.300c1.700-2.100 4.700-6.400 4.700-9.300A4.700 4.700 0 0 0 12 4.300z",
  h: "M12 2a4.300 4.300 0 1 0 0 8.600A4.300 4.300 0 0 0 12 2z M3.5 22c0-5.200 3.700-9 8.500-9s8.500 3.800 8.500 9z",
  b: "M10.800 1h2.400v3.500h-2.400z M5.500 5.500h13a2.500 2.500 0 0 1 2.500 2.500v10a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18V8a2.500 2.500 0 0 1 2.500-2.500z M7 9.500h3.500V13H7z M13.500 9.500H17V13h-3.500z M8 15.500h8v1.800H8z M0.500 10.500h1.800v5H0.500z M21.700 10.500h1.800v5h-1.800z",
  plus: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z",
  minus: "M3 10h18v4H3z",
  fit: "M10.500 0h3v4.500h2.500L12 9.500L8 4.500h2.500z M10.500 24h3v-4.500h2.500L12 14.500L8 19.500h2.500z M0 10.500v3h4.500v2.500L9.500 12L4.500 8v2.500z M24 10.500v3h-4.500v2.500L14.500 12L19.500 8v2.500z",
} as const;
export type GlyphKey = keyof typeof LG;

export const LCOL: Record<string, string> = {
  kill: "#ff5c5c",
  death: "#eceef5",
  storm: "#5cc8ff",
  loot: "#7ee08f",
  first: "#eceef5",
  last: "#eceef5",
  h: "#fdff3b",
  b: "#a9a5f3",
};

/** colours by meaning, the same values as LCOL */
export const COLOR = {
  kill: LCOL.kill,
  death: LCOL.death,
  storm: LCOL.storm,
  loot: LCOL.loot,
  human: LCOL.h,
  bot: LCOL.b,
} as const;

/** who logged an event: its marker gets an edge in that colour (human yellow, bot purple) */
export type Who = "h" | "b";
export const whoOf = (bot: boolean): Who => (bot ? "b" : "h");

/** map markers: each glyph is painted once to a small canvas, then stamped (32 units wide: 24 plus a 4 unit edge) */
const SPR: Record<string, HTMLCanvasElement> = {};
export function sprite(k: GlyphKey | Group, who?: Who): HTMLCanvasElement {
  return edgeSprite(k, who ? LCOL[who] : undefined);
}
/** a marker with an outer edge of any colour (the Users page edges a user's markers in their group's colour) */
export function edgeSprite(k: GlyphKey | Group, edge?: string): HTMLCanvasElement {
  const key = k as GlyphKey;
  const id = key + (edge || "");
  const hit = SPR[id];
  if (hit) return hit;
  const S = 96,
    c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.setTransform(S / 32, 0, 0, S / 32, S / 8, S / 8);
  const P = new Path2D(LG[key]);
  x.lineJoin = "round";
  if (edge) {
    x.strokeStyle = edge;
    x.lineWidth = 4.4;
    x.stroke(P);
  }
  x.strokeStyle = "rgba(0,0,0,.9)";
  x.lineWidth = 2.4;
  x.stroke(P);
  x.fillStyle = LCOL[key] || "#fff";
  x.fill(P, "evenodd");
  SPR[id] = c;
  return c;
}
/** size a marker is stamped at on the map, in CSS pixels (the glyph itself is three quarters of it) */
export const MARK = 26;

// The map has three views, and everything that depends on zoom switches only between them:
// far (below VIEW_MID), mid (VIEW_MID up to VIEW_NEAR) and near (VIEW_NEAR and up).
export const VIEW_MID = 2;
export const VIEW_NEAR = 4;
/** icon size in the far view, in CSS pixels */
export const MARK_FAR = 22;
const MARK_METRES = 6;
const MARK_MIN = 12;
const MARK_MAX = 40;
/** an icon at its true size on the map: MARK_METRES across, never under MARK_MIN or over MARK_MAX pixels */
export const trueSize = (metres: number, k: number) => Math.min(MARK_MAX, Math.max(MARK_MIN, ((MARK_METRES * 10000) / metres) * k));
/** icon size for the present zoom: readable in the far view, true to the map from the mid view on */
export function markSize(m: MapView): number {
  return m.zoom < VIEW_MID ? MARK_FAR : trueSize(m.metres, m.k);
}
export function stamp(ctx: CanvasRenderingContext2D, k: GlyphKey | Group, x: number, y: number, size = MARK, who?: Who) {
  ctx.drawImage(sprite(k, who), x - size / 2, y - size / 2, size, size);
}
