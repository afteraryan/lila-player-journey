"use client";
/**
 * The inferred layer on the Map page: its group in the side panel, how its zones and markers are drawn on
 * the canvas, what pointing at them says, and the note in the player card. The data and the on/off state
 * are in src/lib/inferred.ts. Nothing here changes how LILA's own layers look.
 */
import { CheckIcon } from "@heroicons/react/16/solid";
import { useEffect, useMemo, type CSSProperties } from "react";
import type { Journey } from "@/lib/data";
import {
  CONFIDENCE_WORDS,
  evidencePairs,
  INF_COLOR,
  INF_LAYERS,
  INF_MARKERS,
  infShown,
  infSprite,
  loadInfSaved,
  MARKER_COLOR,
  MARKER_SIGN,
  RING_DASH,
  RING_R,
  setInfAll,
  setInfLayer,
  type InfLayerId,
  type InfMarker,
  type InfState,
  type Inferred,
  type Item,
  type Zone,
} from "@/lib/inferred";
import type { MapView } from "@/lib/mapview";
import { LoadError, NumChip } from "./Loading";

// Inline styles: this project's Turbopack rule turns every .css file into plain global CSS, so CSS
// modules do not work here, and globals.css is shared with other open work.
const S = {
  group: { position: "relative", margin: "0 4px", padding: "4px 0 6px", borderRadius: 12, border: "1px dashed rgb(255 169 77 / 0.45)" },
  sub: { margin: "-6px 12px 4px 44px", fontSize: 12, lineHeight: "16px", color: "var(--txt3)" },
  rows: { border: 0, margin: 0, padding: 0, minWidth: 0 },
  tip: { width: 300, whiteSpace: "normal", margin: "4px 0 2px" },
  text: { fontSize: 13, lineHeight: "18px", color: "#fff" },
  conf: { marginTop: 6, fontSize: 12, lineHeight: "16px", color: INF_COLOR.exit },
  how: { marginTop: 6, fontSize: 12, lineHeight: "16px", color: "var(--txt2)" },
  ev: { display: "grid", gridTemplateColumns: "1fr auto", gap: "2px 12px", margin: "6px 0 0", fontSize: 11, lineHeight: "15px" },
  dt: { color: "var(--txt3)" },
  dd: { margin: 0, color: "var(--txt2)", textAlign: "right", fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
  // two short lines at most, so the row keeps its height (28 px, which cardHeight in PlayerCard counts on)
  note: {
    flex: "0 1 auto",
    maxWidth: 150,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    fontSize: 10.5,
    lineHeight: "12px",
    fontStyle: "italic",
    color: "var(--txt3)",
    pointerEvents: "none",
  },
} satisfies Record<string, CSSProperties>;

/** an exit zone's ring is the rule's own radius: a journey ending within 8 world units of the centre reached it */
const ZONE_UNITS = 8;
/** but never smaller than this on screen, in pixels, so it can be seen and pointed at when zoomed out */
const ZONE_MIN_PX = 13;

/** the inferred items of the chosen matches, by marker layer */
export interface InfParts {
  marks: Record<InfMarker, Item[]>;
}
export function useInfParts(inf: Inferred | null | undefined, chosenK: number[] | null): InfParts | null {
  useEffect(() => {
    loadInfSaved();
  }, []);
  return useMemo(() => {
    if (!inf || !chosenK) return null;
    const ok = new Set(chosenK);
    const marks = Object.fromEntries(INF_MARKERS.map((k) => [k, inf.byType[k].filter((i) => ok.has(i.m))])) as Record<InfMarker, Item[]>;
    return { marks };
  }, [inf, chosenK]);
}

/* ---------- drawing ---------- */

export const zoneRadiusPx = (m: MapView) => Math.max(ZONE_MIN_PX, ((ZONE_UNITS * 10000) / m.metres) * m.k);

/** the exit zones: a dashed orange ring at each, fainter for a possible exit (their ids: drawZoneLabels) */
export function drawZones(ctx: CanvasRenderingContext2D, m: MapView, zones: Zone[]) {
  const r = zoneRadiusPx(m);
  ctx.save();
  for (const z of zones) {
    const x = m.X(z.u),
      y = m.Y(z.v),
      faint = z.confidence !== "likely";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.globalAlpha = faint ? 0.08 : 0.16;
    ctx.fillStyle = INF_COLOR.exit;
    ctx.fill();
    ctx.setLineDash([]);
    ctx.globalAlpha = faint ? 0.35 : 0.6;
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.setLineDash(faint ? [3, 4] : [5, 3]);
    ctx.globalAlpha = faint ? 0.55 : 1;
    ctx.strokeStyle = INF_COLOR.exit;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
/** the id of each exit zone beside its ring, drawn after the markers so no icon hides it */
export function drawZoneLabels(ctx: CanvasRenderingContext2D, m: MapView, zones: Zone[]) {
  const r = zoneRadiusPx(m);
  ctx.save();
  ctx.font = "700 11px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const z of zones) {
    const tx = m.X(z.u) + r * 0.72 + 4,
      ty = m.Y(z.v) - r * 0.72 - 4;
    ctx.globalAlpha = z.confidence === "likely" ? 1 : 0.7;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(z.id, tx, ty);
    ctx.fillStyle = INF_COLOR.exit;
    ctx.fillText(z.id, tx, ty);
  }
  ctx.restore();
}

/** the inferred markers of the layers that are on */
export function drawMarks(ctx: CanvasRenderingContext2D, m: MapView, parts: InfParts, st: InfState, size: number, off: (u: number, v: number) => boolean) {
  const h = size / 2;
  for (const k of INF_MARKERS) {
    if (!infShown(st, k)) continue;
    const sp = infSprite(k);
    for (const it of parts.marks[k]) {
      if (off(it.u, it.v)) continue;
      ctx.drawImage(sp, m.X(it.u) - h, m.Y(it.v) - h, size, size);
    }
  }
}

/* ---------- pointing at them ---------- */

/** what the hover card shows for an inferred thing, under its title */
export interface InfTip {
  text?: string;
  conf: string;
  how?: string;
  pairs: [string, string][];
}
export function itemTip(it: Item): InfTip {
  return { text: it.text, conf: CONFIDENCE_WORDS[it.confidence], pairs: evidencePairs(it.evidence) };
}
export function zoneTip(inf: Inferred, z: Zone): InfTip {
  return {
    conf: CONFIDENCE_WORDS[z.confidence],
    how: inf.rules.exit_zone?.how,
    pairs: [
      ["Journeys that ended here", String(z.journeys)],
      ["Days used", `${z.days} of 5`],
      ["Median minute", String(z.median_minute)],
    ],
  };
}
/** the zone under a point on the screen, the nearest if rings overlap */
export function zoneAt(m: MapView, zones: Zone[], x: number, y: number): Zone | null {
  const r = zoneRadiusPx(m);
  let best: Zone | null = null,
    bd = r + 2;
  for (const z of zones) {
    const d = Math.hypot(m.X(z.u) - x, m.Y(z.v) - y);
    if (d <= bd) {
      bd = d;
      best = z;
    }
  }
  return best;
}

export function InferredTip({ d }: { d: InfTip }) {
  return (
    <div style={S.tip}>
      {d.text ? <p style={S.text}>{d.text}</p> : null}
      <p style={S.conf}>How sure: {d.conf}</p>
      {d.pairs.length ? (
        <dl style={S.ev}>
          {d.pairs.map(([k, v]) => (
            <Pair key={k} k={k} v={v} />
          ))}
        </dl>
      ) : null}
      {d.how ? <p style={S.how}>{d.how}</p> : null}
    </div>
  );
}
function Pair({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt style={S.dt}>{k}</dt>
      <dd style={S.dd}>{v}</dd>
    </>
  );
}

/* ---------- the side panel ---------- */

/** a layer's icon; `color` draws the same sign in another colour (the Users page's Extracted and Dropped off) */
export function InfIcon({ id, size = 24, color }: { id: InfLayerId; size?: number; color?: string }) {
  if (id === "zones")
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="mk" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill={INF_COLOR.exit} fillOpacity={0.16} stroke={INF_COLOR.exit} strokeWidth={1.8} strokeDasharray="3.6 2.2" />
      </svg>
    );
  const col = color ?? MARKER_COLOR[id];
  return (
    <svg viewBox="-2 -2 28 28" width={size} height={size} className="mk" aria-hidden="true">
      <circle cx="12" cy="12" r={RING_R} fill="none" stroke={col} strokeWidth={2} strokeDasharray={RING_DASH.join(" ")} />
      <path d={MARKER_SIGN[id]} fill={col} fillRule="evenodd" stroke="#000" strokeWidth={1.2} paintOrder="stroke" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The "Inferred" group: a master switch for all of it, a line saying it is not LILA's data, and one row
 * per layer. With the master switch off nothing inferred is drawn and the rows are greyed out.
 */
export function InferredPanel({
  st,
  counts,
  busy,
  error,
  onRetry,
  disabled,
}: {
  st: InfState;
  /** every count for the chosen matches (/api/counts), null until it has arrived */
  counts: Record<string, number> | null;
  /** the inferred layer is loading: spinners where the counts of the layers that are on sit */
  busy: boolean;
  error: Error | null;
  onRetry: () => void;
  disabled: boolean;
}) {
  const missing = !!error;
  return (
    <fieldset className="fs" style={S.group} aria-label="Inferred" disabled={disabled}>
      <label className="cathead" title={st.all ? "Hide everything inferred" : "Show the inferred layers"}>
        <input type="checkbox" checked={st.all} aria-label="All of Inferred" onChange={(e) => setInfAll(e.target.checked)} />
        <span className="cb">
          <CheckIcon />
        </span>
        <span>Inferred</span>
      </label>
      <p style={S.sub}>Worked out from the data, not logged by the game</p>
      {error ? (
        <div style={{ margin: "4px 8px 6px" }}>
          <LoadError what="The inferred layer" error={error} onRetry={onRetry} />
        </div>
      ) : null}
      <fieldset style={{ ...S.rows, opacity: !st.all || missing ? 0.4 : 1 }} disabled={!st.all || missing}>
        {INF_LAYERS.map((l) => (
          <label className="row" title={l.name} key={l.id}>
            <input type="checkbox" checked={st.on[l.id]} onChange={(e) => setInfLayer(l.id, e.target.checked)} />
            <span className="cb">
              <CheckIcon />
            </span>
            <InfIcon id={l.id} />
            {/* the longer names wrap to a second line instead of being cut off */}
            <span className="name" style={{ whiteSpace: "normal", lineHeight: "17px" }}>
              {l.name}
            </span>
            <span className="num">
              {busy && st.on[l.id] ? (
                <i className="spin rowspin" role="img" aria-label={`Loading ${l.name}`} />
              ) : counts?.[l.id] == null ? (
                <NumChip w={24} />
              ) : (
                counts[l.id].toLocaleString("en-US")
              )}
            </span>
          </label>
        ))}
      </fieldset>
    </fieldset>
  );
}

/** the note in the player card for a fight whose other side has no file */
export function UntrackedNote({ text }: { text: string }) {
  return <span style={S.note}>{text}</span>;
}

/** the inferred items of one journey that are drawn on the map now */
export function itemsOfJourney(inf: Inferred | null | undefined, st: InfState, j: Journey): Item[] {
  if (!inf || !st.all) return [];
  return (inf.byJourney.get(`${j.m}:${j.j}`) || []).filter((i) => i.type !== "untracked_opponent" && infShown(st, i.type as InfMarker));
}
