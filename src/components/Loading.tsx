"use client";
/**
 * What the site shows while data is on its way (DECISIONS.md, "How loading is shown"):
 * skeleton rows for a table loading for the first time, a thin moving bar over a panel whose data is
 * being refreshed, a grey chip for a number not known yet, a pill on the map, and an error with Retry.
 * The styles are in src/app/styles/21-loading-states.css.
 */
import type { CSSProperties, ReactNode } from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/20/solid";
import { useShowAfter } from "./useApi";

/** one grey bar; `w` is its width in pixels or a CSS length */
export function Bar({ w, h = 10, round, style }: { w: number | string; h?: number; round?: boolean; style?: CSSProperties }) {
  return <i className={`skel${round ? " round" : ""}`} style={{ width: w, height: h, ...style }} aria-hidden="true" />;
}

/** what goes in one cell of a skeleton row: bars side by side */
export interface SkelCell {
  /** bars in the cell, each a width (px) or a [width, height] pair */
  bars: (number | [number, number])[];
  /** a square picture before the bars, this many pixels wide (a map thumbnail) */
  pic?: number;
  right?: boolean;
  /** render the cell as a th (the first column of the Matches table is a th) */
  th?: boolean;
}

/**
 * Skeleton rows for a table body, in the shape of the real rows: same cells, same row height (the cells
 * keep the table's own padding), bars where the text will be. They appear only when the load takes longer
 * than `after` ms, so a fast answer does not flash them; until then the rows hold their space unseen.
 * The last bar of a cell (when wider than 30 px) changes width from row to row, so the rows do not look stamped.
 */
export function SkeletonRows({ cells, rows = 10, after = 150, label = "Loading" }: { cells: SkelCell[]; rows?: number; after?: number; label?: string }) {
  const show = useShowAfter(true, after);
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className={`skelrow${show ? " on" : ""}`} aria-hidden={r > 0 ? true : undefined}>
          {cells.map((c, i) => {
            const Cell = c.th ? "th" : "td";
            return (
              <Cell key={i} className={c.right ? "r" : undefined}>
                {r === 0 && i === 0 ? <span className="sr-only">{label}</span> : null}
                <span className={`skelcell${c.right ? " r" : ""}`}>
                  {c.pic ? <Bar w={c.pic} h={c.pic} round /> : null}
                  {c.bars.map((b, k) => {
                    const [w, h] = Array.isArray(b) ? b : [b, 10];
                    // a little shorter or longer on some rows
                    const vary = k === c.bars.length - 1 && w > 30 ? Math.round(w * (0.78 + ((r * 7 + i * 3) % 5) * 0.08)) : w;
                    return <Bar key={k} w={vary} h={h} />;
                  })}
                </span>
              </Cell>
            );
          })}
        </tr>
      ))}
    </>
  );
}

/**
 * A thin bar that moves along the top edge of its panel while new data loads over old data.
 * The panel needs position: relative (or absolute); dim the old content with the class "dimmed".
 */
export function RefreshBar({ on, label = "Loading new data" }: { on: boolean; label?: string }) {
  if (!on) return null;
  return (
    <div className="refreshbar" role="status" aria-label={label}>
      <i />
    </div>
  );
}

/** a grey chip the width of a number that is not known yet */
export function NumChip({ w = 28 }: { w?: number }) {
  return <i className="numchip" style={{ width: w }} aria-label="Not known yet" role="img" />;
}

/** a small pill on the map: what is loading, with a spinner */
export function LoadPill({ children }: { children: ReactNode }) {
  return (
    <span className="loadpill" role="status">
      <i className="spin" aria-hidden="true" />
      {children}
    </span>
  );
}

/** a short message and a Retry button, in the place where the content would be */
export function LoadError({ error, onRetry, what, boxed }: { error: Error; onRetry: () => void; what: string; boxed?: boolean }) {
  const status = (error as { status?: number }).status;
  const detail = status === 0 ? "The server could not be reached." : error.message || "Something went wrong.";
  return (
    <div className={`loaderr${boxed ? " boxed" : ""}`} role="alert">
      <ExclamationTriangleIcon />
      <div>
        <p className="t14">{what} did not load</p>
        <p className="t12">{detail}</p>
      </div>
      <button className="minibtn fill" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
