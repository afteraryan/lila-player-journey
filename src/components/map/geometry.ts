import type { Ev, Journey } from "@/lib/data";
import type { Area } from "@/lib/mapview";
import { inArea } from "../Stage";
import type { Lined } from "./types";

/** when a route first comes into the box, in seconds into the match; null if it never does */
export function routeEnters(j: Lined, a: Area): number | null {
  for (let s = 0; s < j.segs.length; s++) {
    const g = j.segs[s],
      ts = j.times[s] || [];
    for (let i = 0; i < g.length; i += 2) {
      const at = ts[i / 2] ?? j.firstT;
      if (inArea(a, g[i], g[i + 1])) return at;
      // two samples on either side of the box: does the line between them cross it?
      if (i >= 2 && crosses(g[i - 2], g[i - 1], g[i], g[i + 1], a)) return ts[i / 2 - 1] ?? at;
    }
  }
  return null;
}
/** does the line from (x0, y0) to (x1, y1) pass through the box (Liang and Barsky's clipping test) */
export function crosses(x0: number, y0: number, x1: number, y1: number, a: Area): boolean {
  let t0 = 0,
    t1 = 1;
  const dx = x1 - x0,
    dy = y1 - y0;
  for (const [p, q] of [
    [-dx, x0 - a.u0],
    [dx, a.u1 - x0],
    [-dy, y0 - a.v0],
    [dy, a.v1 - y0],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return true;
}

/** the box around everything of a player that is drawn: the route, the events, the spawn and the end point */
export function reachOf(j: Journey, events: Ev[]): [number, number, number, number] {
  const box = boxOf(j);
  for (const [u, v] of [[j.fu, j.fv], [j.endU, j.endV], ...events.map((e) => [e.u, e.v])]) {
    box[0] = Math.min(box[0], u);
    box[1] = Math.min(box[1], v);
    box[2] = Math.max(box[2], u);
    box[3] = Math.max(box[3], v);
  }
  return box;
}

/** squared distance from a point to the nearest part of a journey's route, in map units */
export function routeDist2(j: { segs: number[][] }, u: number, v: number): number {
  let best = Infinity;
  for (const s of j.segs) {
    if (s.length === 2) best = Math.min(best, (s[0] - u) ** 2 + (s[1] - v) ** 2);
    for (let i = 2; i < s.length; i += 2) {
      const ax = s[i - 2],
        ay = s[i - 1],
        dx = s[i] - ax,
        dy = s[i + 1] - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / len)) : 0;
      const d = (ax + dx * t - u) ** 2 + (ay + dy * t - v) ** 2;
      if (d < best) best = d;
    }
  }
  return best;
}
/** the box around every position of a journey: [u0, v0, u1, v1] */
export function boxOf(j: { segs: number[][] }): [number, number, number, number] {
  let u0 = Infinity,
    v0 = Infinity,
    u1 = -Infinity,
    v1 = -Infinity;
  for (const s of j.segs)
    for (let i = 0; i < s.length; i += 2) {
      if (s[i] < u0) u0 = s[i];
      if (s[i] > u1) u1 = s[i];
      if (s[i + 1] < v0) v0 = s[i + 1];
      if (s[i + 1] > v1) v1 = s[i + 1];
    }
  return [u0, v0, u1, v1];
}

export function routePath(js: { segs: number[][] }[]) {
  const p = new Path2D();
  for (const j of js)
    for (const s of j.segs) {
      p.moveTo(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]);
    }
  return p;
}
