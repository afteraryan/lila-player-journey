import type { ReactNode } from "react";
import { clockPHT, isoDay, MAP_IDS, mmss, type MapId, type Meta } from "@/lib/data";
import type { User, UserJourney } from "@/lib/users";
import { Glyph } from "../Glyph";
import { InfIcon } from "../Inferred";
import { END_COLOR, endOf, endText, type End5 } from "./colors";

/* ---------- the columns ---------- */

export const jkey = (j: { matchId: string; j: number }) => `${j.matchId}.${j.j}`;
const avg = (u: User) => u.seconds / Math.max(1, u.matches);
const avgLoot = (u: User) => u.loot / Math.max(1, u.matches);

/**
 * A column of the table. One width, from `w` (or the person's resize), sets the <col>, so the heading
 * and every cell of a column share it; heading and cells also share one padding and one alignment, and
 * a right-aligned heading keeps its sort arrow on the left, so its label ends where the numbers end.
 */
export interface Col {
  k: string;
  head: ReactNode;
  tip: string;
  w: number;
  min: number;
  align: "l" | "r";
  sort?: (u: User) => number | string;
  /** sorts oldest or smallest first on the first click */
  up?: boolean;
}
const pair = (a: ReactNode, b: ReactNode) => (
  <span className="hpair">
    {a}
    {b}
  </span>
);
/** the strip; it can move like any field column */
export const STRIP: Col = { k: "strip", head: "Journeys", tip: "One block per match, oldest first", w: 140, min: 80, align: "l" };
/** the default order of the columns before Fell moved up beside the storm; a saved order equal to it was never a choice */
export const OLD_ORDER = ["strip", "matches", "days", "kills", "time", "avgLoot", "loot", "first", "last", "byBot", "byPlayer", "byStorm", "extracted", "droppedOff", "fell", ...MAP_IDS.map((id) => `map:${id}`)].join();
/** User always comes first after the tick box */
export const USER: Col = { k: "user", head: "User", tip: "User ID", w: 78, min: 64, align: "l", sort: (u) => u.id, up: true };
export function fields(meta: Meta | null): Col[] {
  const num = (k: keyof User & string, head: ReactNode, tip: string, w: number, min = 44): Col => ({ k, head, tip, w, min, align: "r", sort: (u) => u[k] as number });
  const ends: Col[] = (
    [
      ["byBot", pair(<Glyph k="death" size={14} />, <Glyph k="b" size={14} />), 60],
      ["byPlayer", pair(<Glyph k="death" size={14} />, <Glyph k="h" size={14} />), 60],
      ["byStorm", pair(<Glyph k="death" size={14} />, <Glyph k="storm" size={14} />), 60],
      ["fell", pair(<Glyph k="death" size={14} />, <InfIcon id="likely_fall_death" size={16} color={END_COLOR.fell} />), 62],
      ["extracted", <InfIcon key="x" id="extracted" size={18} color={END_COLOR.extracted} />, 48],
      ["droppedOff", <InfIcon key="d" id="disappeared" size={18} color={END_COLOR.droppedOff} />, 48],
    ] as [End5, ReactNode, number][]
  ).map(([k, head, w]) => num(k, head, endText(k), w, 40));
  return [
    num("matches", "Matches", "Matches played", 80),
    num("days", "Days", "Days with a match", 60),
    num("kills", <Glyph k="kill" size={16} />, "Kills over every match", 50, 40),
    { k: "time", head: "Avg time", tip: "Average time in a match", w: 82, min: 56, align: "r", sort: avg },
    { k: "avgLoot", head: "Avg loot", tip: "Average loot in a match", w: 80, min: 56, align: "r", sort: avgLoot },
    num("loot", <Glyph k="loot" size={16} />, "Loot over every match", 54, 40),
    { k: "first", head: "First seen", tip: "Day of the first match", w: 90, min: 64, align: "r", sort: (u) => u.firstDay, up: true },
    { k: "last", head: "Last seen", tip: "Day of the last match", w: 86, min: 64, align: "r", sort: (u) => u.lastDay },
    ...ends,
    ...MAP_IDS.map(
      (id): Col => ({
        k: `map:${id}`,
        // eslint-disable-next-line @next/next/no-img-element
        head: <img className="mthumb" src={`/maps/thumb_${id}.webp`} alt={meta?.mapById[id].name ?? id} />,
        tip: `Matches on ${meta?.mapById[id].name ?? id}`,
        w: 50,
        min: 40,
        align: "r",
        sort: (u) => u.perMap[id] ?? 0,
      }),
    ),
  ];
}
/** a field's value as shown in its cell */
export function cellOf(k: string, u: User): ReactNode {
  const n = (v: number) => (v ? v : <span className="zero">0</span>);
  switch (k) {
    case "time":
      return mmss(avg(u));
    case "avgLoot":
      return avgLoot(u).toFixed(1);
    case "first":
      return isoDay(u.firstDay);
    case "last":
      return isoDay(u.lastDay);
    case "matches":
    case "days":
    case "kills":
    case "loot":
      return u[k];
  }
  if (k.startsWith("map:")) return n(u.perMap[k.slice(4) as MapId] ?? 0);
  return n(u[k as End5]);
}
export const W_TICK = 34;
/** above this many blocks a strip packs them tighter */
export const DENSE = 18;

/** one block of the strip says when, where, how it ended and how long it lasted */
export function blockTitle(j: UserJourney, meta: Meta | null) {
  return `${isoDay(j.day, true)} ${clockPHT(j.start)} · ${meta?.mapById[j.map]?.name ?? j.map} · ${endText(endOf(j))} · ${mmss(j.seconds)}`;
}
