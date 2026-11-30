import type { Placed } from "@/lib/cluster";
import type { Ev } from "@/lib/data";
import type { End, Route } from "@/lib/mapdata";
import type { InfTip } from "../Inferred";
import type { EventId } from "./constants";

/** one grouped icon; x and y are pixels from the map's top left corner */
export interface GroupIcon extends Placed {
  id: EventId;
  n: number;
  one: Ev | null;
  /** the count badge: its box and text, when the group holds more than one event */
  badge: { x: number; y: number; w: number; t: string } | null;
}

/** A thing on the map that can be pointed at: an event, a spawn, a last position or a spawn area. */
export interface Hit {
  u: number;
  v: number;
  title: string;
  /** the match and the second to open on a click; a spawn area has none */
  m?: number;
  t?: number;
  j?: number;
  note?: string;
  /** a group of several events: a click zooms in on it */
  group?: boolean;
  /** a route line: it has no moment of its own */
  route?: boolean;
  /** an inferred thing: its sentence, how sure we are and the numbers behind it */
  inf?: InfTip;
}

/** one player of one match: journey numbers repeat between matches, so both are needed */
export interface Who {
  m: number;
  j: number;
}
export const sameWho = (a: Who | null, b: Who | null) => (a && b ? a.m === b.m && a.j === b.j : a === b);
export const keyOf = (w: Who) => `${w.m}:${w.j}`;

/** anything with a route: a route of the map, or a journey of a match */
export type Lined = { segs: number[][]; times: number[][]; firstT: number };

/**
 * The players a drawn box selects: everyone with something shown on the map inside it. What counts
 * follows the layers that are switched on: an event of a shown layer, a spawn or last position if
 * those are shown, and the route itself if routes are shown. With only "Bot spawns" on, a box around
 * three bot spawns selects those three bots.
 * Their routes are drawn brighter than the rest and the card steps through them.
 */
export interface Boxed {
  /** in the order of their first thing in the box: earliest match first, then by the time in the match; null while it is worked out */
  list: (Who & { t: number })[] | null;
  keys: Set<string>;
  routes: Route[];
  ends: End[];
  pathH: Path2D;
  pathB: Path2D;
  /** everything they did in their matches, loot first so kills and deaths are drawn on top of it */
  events: Ev[];
}
