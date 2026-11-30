import type { CSSProperties } from "react";
import { LCOL, LG, type GlyphKey, type Who } from "@/lib/markers";

/**
 * One icon of the project's own set. In colour it is drawn the way the map draws it
 * (event colour, thin black edge); with `mono` it takes the colour of the text around it.
 * `who` adds the outer edge that says who logged the event: yellow for a human, purple for a bot.
 */
export function Glyph({ k, size, mono, who, style, className }: { k: GlyphKey; size?: number; mono?: boolean; who?: Who; style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox={mono ? "0 0 24 24" : who ? "-4 -4 32 32" : "-2 -2 28 28"} width={size} height={size} style={style} className={className} aria-hidden="true">
      {mono ? (
        <path d={LG[k]} fill="currentColor" fillRule="evenodd" />
      ) : (
        <>
          {who ? <path d={LG[k]} fill="none" stroke={LCOL[who]} strokeWidth={4.4} strokeLinejoin="round" /> : null}
          <path d={LG[k]} fill={LCOL[k] || "#fff"} fillRule="evenodd" stroke="#000" strokeWidth={who ? 2.4 : 1.6} paintOrder="stroke" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** a mono glyph as a component, for places that take an icon component */
export function glyphIcon(k: GlyphKey) {
  return function GlyphIcon({ style, className }: { style?: CSSProperties; className?: string }) {
    return <Glyph k={k} mono style={style} className={className} />;
  };
}

/** the three view icons of the first viewer (routes, heatmap, timeline), and users in the same style */
export function ViewIcon({ k, style, className }: { k: "routes" | "heat" | "time" | "users"; style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" style={style} className={className} aria-hidden="true">
      {k === "routes" ? (
        <>
          <path d="M6 18.5C6 10.5 18 13.5 18 7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
          <circle cx="6" cy="19" r="3.4" />
          <path d="M18 .5l4.5 4.5-4.5 4.5-4.5-4.5z" />
        </>
      ) : k === "users" ? (
        <>
          <path d="M16.5 3.5a3.6 3.6 0 1 0 0 7.2a3.6 3.6 0 0 0 0-7.2z M23 19.5c0-4.400-2.900-7.500-6.500-7.500c-1.300 0-2.500.4-3.500 1.100c1.600 1.600 2.600 3.800 2.700 6.400z" opacity="0.5" />
          <path d="M9 4a4.300 4.300 0 1 0 0 8.600A4.300 4.300 0 0 0 9 4z M.5 21.500c0-5 3.700-8.500 8.500-8.500s8.500 3.500 8.500 8.500z" />
        </>
      ) : k === "heat" ? (
        <>
          <rect x="2" y="2" width="6" height="6" opacity="0.3" />
          <rect x="9" y="2" width="6" height="6" opacity="0.6" />
          <rect x="16" y="2" width="6" height="6" opacity="0.3" />
          <rect x="2" y="9" width="6" height="6" opacity="0.6" />
          <rect x="9" y="9" width="6" height="6" opacity="1" />
          <rect x="16" y="9" width="6" height="6" opacity="1" />
          <rect x="2" y="16" width="6" height="6" opacity="0.3" />
          <rect x="9" y="16" width="6" height="6" opacity="1" />
          <rect x="16" y="16" width="6" height="6" opacity="0.6" />
        </>
      ) : (
        <>
          <path d="M7.5 2l11.5 6.8-11.5 6.8z" />
          <rect x="2" y="18.8" width="20" height="2.4" />
          <circle cx="9" cy="20" r="3.2" />
        </>
      )}
    </svg>
  );
}
export const viewIcon = (k: "routes" | "heat" | "time" | "users") =>
  function ViewIconOf({ style, className }: { style?: CSSProperties; className?: string }) {
    return <ViewIcon k={k} style={style} className={className} />;
  };

/** the calendar icon of the first viewer */
export function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M6 1h2.6v2.5h6.8V1H18v2.5h2.5a1 1 0 0 1 1 1V21a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1H6z M5 9v10.500h14V9z" />
    </svg>
  );
}
