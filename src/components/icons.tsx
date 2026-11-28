/* Marker glyphs: solid shapes on a 24 grid, detail cut out as holes (evenodd).
   Every event type has its own shape, so markers can be told apart without colour. */

export const GLYPH = {
  kill: "M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm0 3.4a6.1 6.1 0 1 1 0 12.2a6.1 6.1 0 0 1 0-12.2z M10.6 0h2.8v7h-2.8z M10.6 17h2.8v7h-2.8z M0 10.6h7v2.8H0z M17 10.6h7v2.8h-7z M12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z",
  death:
    "M12 2a8.5 8.5 0 0 0-8.5 8.5c0 2.8 1.3 4.9 3.2 6.3V20a1.5 1.5 0 0 0 1.5 1.5h1.3v-2.3h1.6v2.3h1.8v-2.3h1.6v2.3h1.3a1.5 1.5 0 0 0 1.5-1.5v-3.2c1.9-1.4 3.2-3.5 3.2-6.3A8.5 8.5 0 0 0 12 2z M8.6 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M15.4 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M12 13.6l1.3 2.4h-2.6z",
  storm: "M14 1L4.5 13.5h5.8L8.5 23l11-13.5h-6z",
  loot: "M2.5 9l2.3-4.5h14.4L21.5 9v2.2h-19z M3.5 12.8h17V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z M10 12.8h4V17h-4z",
  traffic: "M3 21c2-6 5-9 9-9s7-3 9-9 M3 21h3 M18 3h3",
  h: "M12 2a4.3 4.3 0 1 0 0 8.6A4.3 4.3 0 0 0 12 2z M3.5 22c0-5.2 3.7-9 8.5-9s8.5 3.8 8.5 9z",
  b: "M10.8 1h2.4v3.5h-2.4z M5.5 5.5h13a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18V8a2.5 2.5 0 0 1 2.5-2.5z M7 9.5h3.5V13H7z M13.5 9.5H17V13h-3.5z M8 15.5h8v1.8H8z M0.5 10.5h1.8v5H0.5z M21.7 10.5h1.8v5h-1.8z",
  plus: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z",
  minus: "M3 10h18v4H3z",
  fit: "M10.5 0h3v4.5h2.5L12 9.5L8 4.5h2.5z M10.5 24h3v-4.5h2.5L12 14.5L8 19.5h2.5z M0 10.5v3h4.5v2.5L9.5 12L4.5 8v2.5z M24 10.5v3h-4.5v2.5L14.5 12L19.5 8v2.5z",
  play: "M6 3.5l15 8.5l-15 8.5z",
  pause: "M5 3h5v18H5z M14 3h5v18h-5z",
  gear: "M10.3 1h3.4l.6 3a8 8 0 0 1 2.1 1.2l2.9-1l1.7 2.9l-2.3 2a8 8 0 0 1 0 2.4l2.3 2l-1.7 2.9l-2.9-1a8 8 0 0 1-2.1 1.2l-.6 3h-3.4l-.6-3a8 8 0 0 1-2.1-1.2l-2.9 1l-1.7-2.9l2.3-2a8 8 0 0 1 0-2.4l-2.3-2l1.7-2.9l2.9 1A8 8 0 0 1 9.7 4z M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z",
  full: "M2 2h8v3H5v5H2z M14 2h8v8h-3V5h-5z M2 14h3v5h5v3H2z M19 14h3v8h-8v-3h5z",
  prev: "M16 3l3 3l-6 6l6 6l-3 3l-9-9z",
  next: "M8 3l-3 3l6 6l-6 6l3 3l9-9z",
  close: "M4.2 2L12 9.8L19.8 2L22 4.2L14.2 12L22 19.8L19.8 22L12 14.2L4.2 22L2 19.8L9.8 12L2 4.2z",
  pointer: "M5 2l14 10.5l-6.2.9l3.6 7.3l-2.9 1.4l-3.6-7.3L5 19.5z",
  rect: "M2 2h6v2.5H4.5V8H2z M16 2h6v6h-2.5V4.5H16z M2 16h2.5v3.5H8V22H2z M19.5 16H22v6h-6v-2.5h3.5z M10 2h4v2.5h-4z M10 19.5h4V22h-4z M2 10h2.5v4H2z M19.5 10H22v4h-2.5z",
  back: "M10 4l-8 8l8 8l2.1-2.1L7.7 13.5H22v-3H7.7l4.4-4.4z",
} as const;
export type GlyphName = keyof typeof GLYPH;

/* rundown.gg (Radix dark) colours: humans blue-11, bots gray-11, kills amber-9, deaths red-9,
   storm deaths purple-11, loot green-11 */
export const COLOR = {
  kill: "#ffc53d",
  death: "#e5484d",
  storm: "#d19dff",
  loot: "#3dd68c",
  traffic: "#88b5ff",
  h: "#88b5ff",
  b: "#b4b4b4",
} as const;

/** A glyph in its event colour with a thin black edge, for legends and lists. */
export function Mark({ k, size = 16 }: { k: keyof typeof COLOR; size?: number }) {
  if (k === "traffic")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="mark">
        <path d={GLYPH.traffic} fill="none" stroke="#000" strokeWidth="5" strokeLinecap="round" />
        <path d={GLYPH.traffic} fill="none" stroke={COLOR.traffic} strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="-2 -2 28 28" aria-hidden="true" className="mark">
      <path d={GLYPH[k]} fill={COLOR[k]} fillRule="evenodd" stroke="#000" strokeWidth="1.8" paintOrder="stroke" />
    </svg>
  );
}

/** A plain one-colour icon for buttons. */
export function Icon({ k, size = 16 }: { k: GlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={GLYPH[k]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/* Canvas markers: each glyph is painted once to a small canvas, then stamped. */
const SPR: Record<string, HTMLCanvasElement> = {};
export function sprite(k: "kill" | "death" | "storm" | "loot" | "h" | "b"): HTMLCanvasElement {
  if (SPR[k]) return SPR[k];
  const S = 72,
    c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.setTransform(S / 28, 0, 0, S / 28, S / 14, S / 14);
  const P = new Path2D(GLYPH[k]);
  x.lineJoin = "round";
  x.strokeStyle = "rgba(0,0,0,.9)";
  x.lineWidth = 2.4;
  x.stroke(P);
  x.fillStyle = COLOR[k];
  x.fill(P, "evenodd");
  return (SPR[k] = c);
}
/** Stamp a marker centred on a screen point (CSS pixels). */
export function stamp(ctx: CanvasRenderingContext2D, k: Parameters<typeof sprite>[0], x: number, y: number, size: number) {
  const s = (size * 28) / 24;
  ctx.drawImage(sprite(k), x - s / 2, y - s / 2, s, s);
}
