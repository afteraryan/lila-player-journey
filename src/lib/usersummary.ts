/**
 * The Users table's summary bar: one figure per column (sum, average, median and the rest) over the
 * users in the list. A column's kind says which figures it allows: whole-number counts take all of
 * them, the two average columns everything but a sum, the two date columns earliest, latest and range.
 * The person's choices are kept per column key, only for the columns they changed; "none" is a choice.
 */
import { isoDay, MAP_IDS, mmss } from "./data";

export type Fig = "none" | "sum" | "avg" | "median" | "min" | "max" | "range" | "sd" | "earliest" | "latest";
/** count: a whole number per user; mean: an average per user (avg time, avg loot); date: a day */
export type SumKind = "count" | "mean" | "date";

const COUNTS = new Set(["matches", "days", "kills", "loot", "byBot", "byPlayer", "byStorm", "fell", "extracted", "droppedOff", ...MAP_IDS.map((id) => `map:${id}`)]);

/** the kind of a column, or null for a column with no summary (the tick box, User, the strip) */
export function kindOf(k: string): SumKind | null {
  if (k === "time" || k === "avgLoot") return "mean";
  if (k === "first" || k === "last") return "date";
  return COUNTS.has(k) ? "count" : null;
}

/** the figures a kind allows, in the menu's order */
export const FIGS: Record<SumKind, Fig[]> = {
  count: ["none", "sum", "avg", "median", "min", "max", "range", "sd"],
  mean: ["none", "avg", "median", "min", "max", "range", "sd"],
  date: ["none", "earliest", "latest", "range"],
};
/** a figure's name in the menu */
export const FIG_NAME: Record<Fig, string> = {
  none: "None",
  sum: "Sum",
  avg: "Average",
  median: "Median",
  min: "Min",
  max: "Max",
  range: "Range",
  sd: "Standard deviation",
  earliest: "Earliest",
  latest: "Latest",
};
/** a figure's short name in the bar */
export const FIG_SHORT: Record<Fig, string> = { ...FIG_NAME, avg: "Avg", sd: "Std dev" };

/** the figure a column shows when the person never chose: sum of counts, average of averages, earliest first seen, latest last seen */
export function defaultFig(k: string): Fig {
  const kind = kindOf(k);
  return kind === "mean" ? "avg" : kind === "count" ? "sum" : k === "first" ? "earliest" : k === "last" ? "latest" : "none";
}
/** the figure a column shows: the person's choice when it fits the column, else the default */
export function figOf(k: string, summary: Record<string, Fig>): Fig {
  const kind = kindOf(k);
  const f = summary[k];
  return kind && f && FIGS[kind].includes(f) ? f : defaultFig(k);
}

/** saved or linked choices made safe: only known columns, and only figures their kind allows */
export function cleanSummary(x: unknown): Record<string, Fig> {
  const out: Record<string, Fig> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  for (const [k, f] of Object.entries(x)) {
    const kind = kindOf(k);
    if (kind && typeof f === "string" && (FIGS[kind] as string[]).includes(f)) out[k] = f as Fig;
  }
  return out;
}

/** a day "YYYY-MM-DD" as a whole number of days, and back */
export const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);
export const dayIso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);

/** a figure over a list of numbers; null for an empty list or no figure */
export function compute(f: Fig, xs: number[]): number | null {
  const n = xs.length;
  if (!n || f === "none") return null;
  let sum = 0,
    min = Infinity,
    max = -Infinity;
  for (const x of xs) {
    sum += x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  switch (f) {
    case "sum":
      return sum;
    case "avg":
      return sum / n;
    case "median": {
      const s = [...xs].sort((a, b) => a - b);
      const h = n >> 1;
      return n % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
    }
    case "min":
    case "earliest":
      return min;
    case "max":
    case "latest":
      return max;
    case "range":
      return max - min;
    case "sd": {
      // the spread of these users themselves (population), not an estimate for a larger group
      const m = sum / n;
      let v = 0;
      for (const x of xs) v += (x - m) * (x - m);
      return Math.sqrt(v / n);
    }
  }
}

const whole = (v: number) => Math.round(v).toLocaleString("en-US");
const oneDp = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** a figure's value as the bar shows it, written the way the column's cells are */
export function figText(k: string, f: Fig, v: number | null): string {
  const kind = kindOf(k);
  if (v == null || !kind || f === "none") return "";
  if (kind === "date") return f === "range" ? `${v} ${v === 1 ? "day" : "days"}` : isoDay(dayIso(v));
  if (k === "time") return mmss(v);
  if (k === "avgLoot") return v.toFixed(1);
  return f === "avg" || f === "median" || f === "sd" ? oneDp(v) : whole(v);
}
