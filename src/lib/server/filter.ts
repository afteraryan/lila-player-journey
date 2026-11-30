import { canonicalQuery, isMatchLevel, parseFilter, parsePick, PICK_GET_MAX, PICK_MAX, SHORT_ID_LENGTH, type Filter } from "@/lib/filter";
import { sql } from "./db";
import { BadRequest, dayRange, NotFound, type Row } from "./http";

/**
 * The server side of the shared filter (src/lib/filter.ts): which matches of
 * a map it picks, as an SQL fragment to embed in a route's query.
 */

export interface ServerFilter extends Filter {
  /** legacy from/to: UTC days the match ended on, as the first API had them */
  from: string;
  to: string;
}

export function readFilter(q: URLSearchParams): ServerFilter {
  const f = parseFilter(q);
  return { ...f, ...dayRange(q) };
}

export function hasLegacyDays(f: ServerFilter): boolean {
  return f.from !== "0001-01-01" || f.to !== "9999-12-31";
}

/** Whether per-day tables can answer: no match-level filter and no legacy UTC range. */
export function dayLevel(f: ServerFilter): boolean {
  return !isMatchLevel(f) && !hasLegacyDays(f);
}

/** The canonical query of a request: the filter plus the route's own parameters (as the route read them, defaults may be left out). */
export function canonicalOf(f: ServerFilter, q: URLSearchParams, route: Record<string, string | number | null | undefined>): string {
  const extra: Record<string, string | number | null | undefined> = { ...route };
  if (hasLegacyDays(f)) {
    extra.from = f.from;
    extra.to = f.to;
  }
  return canonicalQuery(f, extra, q.get("v") ?? undefined);
}

/**
 * `select match_id, started_at, local_day from matches where ...` for the
 * filter. Embed it: sql`with chosen as (${chosen(f)}) select ...`.
 */
export function chosen(f: ServerFilter) {
  const short = f.excl.filter((x) => x.length === SHORT_ID_LENGTH);
  const full = f.excl.filter((x) => x.length !== SHORT_ID_LENGTH);
  const days = f.days;
  return sql`select match_id, started_at, local_day, humans, bots, duration_s
    from matches
    where map_id = ${f.map}
      and day between ${f.from}::date and ${f.to}::date
      and (${f.match}::uuid is null or match_id = ${f.match}::uuid)
      and (${days}::date[] is null or local_day = any(${days}::date[]))
      and humans >= ${f.humans[0]}::int and (${f.humans[1]}::int is null or humans <= ${f.humans[1]}::int)
      and bots >= ${f.bots[0]}::int and (${f.bots[1]}::int is null or bots <= ${f.bots[1]}::int)
      and duration_s >= ${f.dur[0]}::int and (${f.dur[1]}::int is null or duration_s <= ${f.dur[1]}::int)
      and not (left(match_id::text, ${SHORT_ID_LENGTH}) = any(${short}::text[]))
      and not (match_id = any(${full}::uuid[]))`;
}

/**
 * Checks the map exists and that no short excluded id (or short id in `pick`)
 * stands for two matches of the map (then the caller must send the full id).
 * One small query.
 */
export async function checkFilter(f: ServerFilter, pick: Pick | null = null): Promise<void> {
  // without repeats: several picked journeys can share a match
  const short = [...new Set([...f.excl, ...(pick ? pick.ids : [])])].filter((x) => x.length === SHORT_ID_LENGTH);
  const rows = (await sql`select
      (select count(*)::int from maps where map_id = ${f.map}) as maps,
      (select coalesce(array_agg(p), array[]::text[]) from (
         select p from unnest(${short}::text[]) p
         join matches m on m.map_id = ${f.map} and left(m.match_id::text, ${SHORT_ID_LENGTH}) = p
         group by p having count(*) > 1) a) as ambiguous`) as Row[];
  if (!rows[0].maps) throw new NotFound("No map with that id.");
  if (rows[0].ambiguous.length) {
    throw new BadRequest(`these ids stand for more than one match on this map, send the full ids: ${rows[0].ambiguous.join(", ")}`);
  }
}

/**
 * The optional `pick` of /api/paths, /api/journeys and /api/events: single journeys of the map
 * (src/lib/filter.ts, parsePick). `ids` and `js` are parallel lists; `text` is the canonical value.
 */
export interface Pick {
  ids: string[];
  js: number[];
  text: string;
}
export function pickParam(q: URLSearchParams, post: boolean): Pick | null {
  const value = q.get("pick");
  if (value === null || value === "") return null;
  const list = parsePick(value);
  if (!post && list.length > PICK_GET_MAX) throw new BadRequest(`more than ${PICK_GET_MAX} picked journeys: POST the same parameters as JSON instead`);
  if (list.length > PICK_MAX) throw new BadRequest(`at most ${PICK_MAX} picked journeys`);
  return { ids: list.map((x) => x.id), js: list.map((x) => x.j), text: list.map((x) => `${x.id}.${x.j}`).join(",") };
}

/**
 * "This journey is one of the picked ones", for a table aliased j (journeys) or e (events), as a
 * fragment to put after a where clause (empty when nothing is picked). A short id stands for the
 * match of the map that starts with it; an id that is not on the map picks nothing.
 */
export function pickedOnly(alias: "j" | "e", map: string, pick: Pick | null) {
  if (!pick) return sql``;
  // joined on the first 8 characters (an equality, so Postgres can sort or hash both sides: 7 ms for
  // 554 picks on Ambrose Valley's events, against 97 ms with a case expression it could only loop over)
  const picked = sql`select m.match_id, x.j from unnest(${pick.ids}::text[], ${pick.js}::int[]) as x(id, j)
    join matches m on m.map_id = ${map}
     and left(m.match_id::text, ${SHORT_ID_LENGTH}) = left(x.id, ${SHORT_ID_LENGTH})
     and (length(x.id) = ${SHORT_ID_LENGTH} or m.match_id::text = x.id)`;
  return alias === "j" ? sql`and (j.match_id, j.j) in (${picked})` : sql`and (e.match_id, e.j) in (${picked})`;
}

/** The group a raw event name belongs to, as numbered in the API (and the old viewer files). */
export const GROUPS = ["kill", "death", "storm", "loot"] as const;
export const GROUP_KINDS: Record<(typeof GROUPS)[number], string[]> = {
  kill: ["Kill", "BotKill"],
  death: ["Killed", "BotKilled"],
  storm: ["KilledByStorm"],
  loot: ["Loot"],
};
export function groupOf(kind: string): number {
  return GROUPS.findIndex((g) => GROUP_KINDS[g].includes(kind));
}
/** true when the other side of a kill or death was a human: only Kill and Killed say so */
export const otherIsHuman = (kind: string) => kind === "Kill" || kind === "Killed";

/** A list of match ids that rows point into by index, so each row carries a small number instead of a 36 character id. */
export class MatchIndex {
  ids: string[] = [];
  private at = new Map<string, number>();
  of(id: string): number {
    let i = this.at.get(id);
    if (i === undefined) {
      i = this.ids.length;
      this.ids.push(id);
      this.at.set(id, i);
    }
    return i;
  }
}

/** Minimap fraction to the API's whole number 0 to 10000. */
export const uvInt = (x: number) => Math.round(x * 10000);

/** died as the website uses it: 0 no death recorded, 1 killed, 2 killed by the storm */
export function diedOf(outcome: string): 0 | 1 | 2 {
  return outcome === "alive_at_last_sample" ? 0 : outcome === "killed_by_storm" ? 2 : 1;
}

/**
 * "This row's position lies in the rectangle", for a table aliased e (events)
 * or p (positions). The website compares whole-number positions, so this
 * does too (round(u * 10000) between u0 and u1); the plain range on u and v
 * around it lets Postgres use the (map_id, u, v) index.
 */
export function inRect(alias: "e" | "p", r: { u0: number; v0: number; u1: number; v1: number }) {
  const [U0, V0, U1, V1] = [r.u0, r.v0, r.u1, r.v1].map(uvInt);
  const [lu, lv, hu, hv] = [(U0 - 0.5) / 10000, (V0 - 0.5) / 10000, (U1 + 0.5) / 10000, (V1 + 0.5) / 10000];
  return alias === "e"
    ? sql`e.u between ${lu}::real and ${hu}::real and e.v between ${lv}::real and ${hv}::real
          and round(e.u * 10000) between ${U0}::int and ${U1}::int and round(e.v * 10000) between ${V0}::int and ${V1}::int`
    : sql`p.u between ${lu}::real and ${hu}::real and p.v between ${lv}::real and ${hv}::real
          and round(p.u * 10000) between ${U0}::int and ${U1}::int and round(p.v * 10000) between ${V0}::int and ${V1}::int`;
}

export function badIf(cond: boolean, message: string) {
  if (cond) throw new BadRequest(message);
}
