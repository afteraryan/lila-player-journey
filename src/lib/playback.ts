/**
 * Where a player is at a moment of the match, from the position samples (about one every 5 s).
 * Between two samples the player moves in a straight line. Samples more than 60 s apart are not
 * joined (they are separate segments), so during such a gap the player is held at the last known spot.
 */
import type { Ev, Journey } from "./data";

export type PlayerState = "waiting" | "moving" | "gap" | "dead" | "left";
export interface At {
  u: number;
  v: number;
  state: PlayerState;
}

export function posAt(j: Journey, t: number): At | null {
  if (j.died && t >= j.endT) return { u: j.endU, v: j.endV, state: "dead" };
  const segs = j.segs,
    times = j.times;
  if (!segs.length) return null;
  if (t < times[0][0]) return null;
  for (let s = 0; s < segs.length; s++) {
    const ts = times[s],
      sg = segs[s];
    const end = ts[ts.length - 1];
    if (t > end) {
      const nextStart = s + 1 < segs.length ? times[s + 1][0] : Infinity;
      if (t < nextStart) {
        const u = sg[sg.length - 2],
          v = sg[sg.length - 1];
        if (s === segs.length - 1) return { u, v, state: j.died ? "gap" : "left" };
        return { u, v, state: "gap" };
      }
      continue;
    }
    // inside this segment: binary search the sample pair
    let lo = 0,
      hi = ts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ts[mid] <= t) lo = mid;
      else hi = mid;
    }
    const t0 = ts[lo],
      t1 = ts[hi];
    const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    return { u: sg[lo * 2] + (sg[hi * 2] - sg[lo * 2]) * f, v: sg[lo * 2 + 1] + (sg[hi * 2 + 1] - sg[lo * 2 + 1]) * f, state: "moving" };
  }
  return null;
}

/** The path walked up to time t, as flat [u, v, ...] lists (one per segment). */
export function trailTo(j: Journey, t: number): number[][] {
  const out: number[][] = [];
  for (let s = 0; s < j.segs.length; s++) {
    const ts = j.times[s],
      sg = j.segs[s];
    if (ts[0] > t) break;
    const pts: number[] = [];
    for (let i = 0; i < ts.length; i++) {
      if (ts[i] <= t) pts.push(sg[i * 2], sg[i * 2 + 1]);
      else {
        const f = (t - ts[i - 1]) / (ts[i] - ts[i - 1]);
        pts.push(sg[(i - 1) * 2] + (sg[i * 2] - sg[(i - 1) * 2]) * f, sg[(i - 1) * 2 + 1] + (sg[i * 2 + 1] - sg[(i - 1) * 2 + 1]) * f);
        break;
      }
    }
    if (pts.length >= 4) out.push(pts);
  }
  return out;
}

/** Route length in metres. */
export function routeLength(j: Journey, scale: number): number {
  let d = 0;
  for (const sg of j.segs) for (let i = 2; i < sg.length; i += 2) d += Math.hypot(sg[i] - sg[i - 2], sg[i + 1] - sg[i - 1]);
  return (d / 10000) * scale;
}

/** Plain words for an event. Only what the data says: the other side of a fight has no id, only human or bot. */
export function eventText(e: Ev, who: string): string {
  const other = e.otherHuman ? "a human" : "a bot";
  const times = e.n > 1 ? ` (${e.n} items)` : "";
  switch (e.g) {
    case "kill":
      return e.bot ? `${who} got a kill` : `${who} killed ${other}`;
    case "death":
      return e.bot ? `${who} was killed` : `${who} was killed by ${other}`;
    case "storm":
      return `${who} was killed by the storm`;
    case "loot":
      return `${who} picked up loot${times}`;
  }
}

export const GROUP_NAME = { kill: "Kills", death: "Deaths", storm: "Storm deaths", loot: "Loot pickups" } as const;
