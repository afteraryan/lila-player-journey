/**
 * Journey shapes shared by the routes that return routes and playback data.
 */

/** Samples further apart than this are not joined by a line (same rule as pipeline/config.py MAX_GAP_SECONDS). */
export const MAX_GAP_SECONDS = 60;

/**
 * Splits a journey's samples into segments after every gap of more than
 * MAX_GAP_SECONDS, exactly as scripts/build_viewer_data.py (removed with the files on 29 Nov 2026) did for the old
 * viewer files: a segment is a flat [u, v, u, v, ...] list, and a segment
 * with a single sample is dropped (a line needs two points). `times` holds,
 * per segment, the seconds into the match of each sample.
 */
export function segments(t: number[], u: number[], v: number[]): { segs: number[][]; times: number[][] } {
  const segs: number[][] = [];
  const times: number[][] = [];
  let cur: number[] = [];
  let ct: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (cur.length && t[i] - t[i - 1] > MAX_GAP_SECONDS) {
      if (cur.length >= 4) {
        segs.push(cur);
        times.push(ct);
      }
      cur = [];
      ct = [];
    }
    cur.push(u[i], v[i]);
    ct.push(t[i]);
  }
  if (cur.length >= 4) {
    segs.push(cur);
    times.push(ct);
  }
  return { segs, times };
}
