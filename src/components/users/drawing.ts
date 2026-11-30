import type { Ev } from "@/lib/data";
import type { End, Route } from "@/lib/mapdata";
import type { UserJourney } from "@/lib/users";

/* ---------- what is drawn ---------- */

/** one journey on the map: its route, spawn and end, its events, and the colour of its user */
export interface Drawn {
  key: string;
  uj: UserJourney;
  m: number;
  color: string;
  route: Route | null;
  path: Path2D | null;
  box: [number, number, number, number] | null;
  end: End | null;
  /** loot first, then deaths, then kills, so kills are drawn on top */
  ev: Ev[];
}
export const RANK = { loot: 0, death: 1, storm: 1, kill: 2 };
const parsed = new WeakMap<object, unknown>();
export function once<T>(key: object, make: () => T): T {
  let v = parsed.get(key) as T | undefined;
  if (v === undefined) parsed.set(key, (v = make()));
  return v;
}
export function pathOf(segs: number[][]) {
  const p = new Path2D();
  for (const s of segs) {
    p.moveTo(s[0], s[1]);
    for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]);
  }
  return p;
}
export function boxOf(segs: number[][], more: [number, number][] = []): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (u: number, v: number) => {
    if (u < b[0]) b[0] = u;
    if (v < b[1]) b[1] = v;
    if (u > b[2]) b[2] = u;
    if (v > b[3]) b[3] = v;
  };
  for (const s of segs) for (let i = 0; i < s.length; i += 2) add(s[i], s[i + 1]);
  for (const [u, v] of more) add(u, v);
  return b;
}
/** squared distance from a point to a route, in map units */
export function routeDist2(segs: number[][], u: number, v: number): number {
  let best = Infinity;
  for (const s of segs) {
    if (s.length === 2) best = Math.min(best, (s[0] - u) ** 2 + (s[1] - v) ** 2);
    for (let i = 2; i < s.length; i += 2) {
      const ax = s[i - 2],
        ay = s[i - 1],
        dx = s[i] - ax,
        dy = s[i + 1] - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / len)) : 0;
      best = Math.min(best, (ax + dx * t - u) ** 2 + (ay + dy * t - v) ** 2);
    }
  }
  return best;
}
/** how near the mouse must be to a route to point at it, in pixels */
export const ROUTE_REACH = 6;
/** how strongly everything else is drawn while one user or journey is pointed at */
export const DIMMED = 0.12;
/** while a card is open, everything but its journey goes on the map this faint, as one picture (the Map page's FADE) */
export const FADE = 0.2;
/** width of the player card with its gap to the edge (see .ustage .jcard) */
export const CARD_W = 452;
export const WHAT: Record<string, string> = { kill: "Kill", death: "Death", storm: "Death in the storm", loot: "Loot", first: "Spawn (first position logged)", last: "Last seen, no death logged" };

/** the user or journey under the mouse, in the table or on the map */
export interface Hot {
  user: string;
  key?: string;
}
