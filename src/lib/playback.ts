/**
 * Where a player is at a moment of the match, from the position samples (about one every 5 s).
 * Between two samples the player moves in a straight line. Samples more than 60 s apart are not
 * joined (they are separate segments), so during such a gap the player is held at the last known spot.
 * A player with a single sample has no segment and is held at that one spot.
 */
import type { Journey } from "./data";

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
  // a single position sample has no route: the player stands at that spot from when it was logged
  if (!segs.length) {
    if (t < j.firstT) return null;
    return { u: j.fu, v: j.fv, state: j.died || t <= j.lastT ? "gap" : "left" };
  }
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
