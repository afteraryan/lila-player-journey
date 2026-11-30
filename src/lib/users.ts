/**
 * The Users page's side of the data API (docs/API.md, "/api/users", "/api/users/journeys" and `pick`).
 *
 * A user is a human account (a UUID user id); a journey is one user in one match. Bots are left out.
 *
 * - getAllUsers: the users table over every map, one row per user, downloaded once and filtered in
 *   the browser (like the match table). usersOf turns it into named objects.
 * - getUserJourneys: every human journey (or the journeys of some users), oldest match first.
 *   userJourneysOf turns it into named objects, with the match id and j that pick journeys to draw.
 * - pickedJourneys, pickedPaths, pickedEvents: what to draw for chosen journeys of one map. They
 *   answer in the same shapes as the Map page's layers (src/lib/mapdata.ts), so endsOf, routesOf and
 *   eventsOf read them unchanged: spawn = the first sample (End.fu, End.fv), end = End.endU, End.endV,
 *   route = Route.segs, and the kill, death and loot events.
 *
 * Every URL carries v= (the data version), so answers are kept a day by the browser and in this tab's
 * memory (src/lib/api.ts). No React here.
 */
import { askRoute, getJson, postJson } from "./api";
import type { MapId, Meta } from "./data";
import { emptyFilter, pickText, plainQuery } from "./filter";
import type { ApiEvents, ApiJourneys, ApiPaths } from "./mapdata";

/* ---------- the answers ---------- */

interface Paged {
  total: number;
  offset: number;
  limit: number;
  complete: boolean;
  next: number | null;
  /** the map ids that `perMap` (users) and `map` (journeys) point into, in this order */
  maps: string[];
  columns: string[];
}
/** GET /api/users: columns user, matches, days, firstDay, lastDay, kills, loot, byPlayer, byBot, byStorm, alive, extracted, droppedOff, fell, seconds, perMap */
export interface ApiUsers extends Paged {
  rows: (string | number | number[])[][];
}
/** GET /api/users/journeys: columns u, m, j, map, start, day, outcome, died, seconds, kills, loot, samples, inferred */
export interface ApiUserJourneys extends Paged {
  outcomes: Outcome[];
  inferred?: Inferred[];
  rows: (string | number)[][];
  userIds: string[];
  matchIds: string[];
}

/** how a journey ended, as the ingest codes it (pipeline/transform.py, outcome_of) */
export type Outcome = "alive_at_last_sample" | "killed_by_player" | "killed_by_bot" | "killed_by_storm";
/**
 * How a journey alive at its last sample was inferred to end (the inferred layer's extracted,
 * disappeared and likely_fall_death); "none" for a journey that died. Inferred, not logged.
 */
export type Inferred = "none" | "extracted" | "dropped_off" | "fell";

/** one row of the users table */
export interface User {
  id: string;
  /** matches played (one journey each) */
  matches: number;
  /** distinct local days (UTC+8) the matches started on */
  days: number;
  /** first and last of those days, YYYY-MM-DD */
  firstDay: string;
  lastDay: string;
  kills: number;
  loot: number;
  /** journeys that ended killed by a player, by a bot, by the storm, and alive at the last sample; they add up to matches */
  byPlayer: number;
  byBot: number;
  byStorm: number;
  alive: number;
  /** of `alive`: inferred to have extracted, dropped off, or fallen to death; the three add up to `alive` */
  extracted: number;
  droppedOff: number;
  fell: number;
  /** seconds in the match summed over the journeys (last row minus first row of each): seconds / matches is the average */
  seconds: number;
  /** matches per map */
  perMap: Partial<Record<MapId, number>>;
}

/** one journey of a user */
export interface UserJourney {
  user: string;
  matchId: string;
  j: number;
  map: MapId;
  /** match start, milliseconds since 1970 (UTC), like Match.start */
  start: number;
  /** local day (UTC+8) the match started, YYYY-MM-DD */
  day: string;
  outcome: Outcome;
  /** for a journey alive at its last sample, how it was inferred to end */
  inferred: Inferred;
  /** as /api/journeys and End.died: 0 no death recorded, 1 killed, 2 killed by the storm */
  died: 0 | 1 | 2;
  /** seconds from the journey's first row to its last row (movement or event) */
  seconds: number;
  kills: number;
  loot: number;
  /** movement samples; a journey with fewer than 2 has no route (3 such journeys today) */
  samples: number;
}

const colsOf = (columns: readonly string[]) => Object.fromEntries(columns.map((n, i) => [n, i])) as Record<string, number>;

/* ---------- the users table ---------- */

const usersUrl = (version: string, offset: number) => `/api/users?${plainQuery({ limit: 20000, offset: offset || null }, version)}`;

/** every user, following the pages if there is more than one (today one page of 245 users) */
export async function getAllUsers(version: string): Promise<ApiUsers> {
  const first = await getJson<ApiUsers>(usersUrl(version, 0));
  if (first.complete || first.next == null) return first;
  const rows = [...first.rows];
  let next: number | null = first.next;
  while (next != null) {
    const page: ApiUsers = await getJson<ApiUsers>(usersUrl(version, next));
    rows.push(...page.rows);
    next = page.complete ? null : page.next;
  }
  return { ...first, rows, complete: true, next: null };
}

export function usersOf(a: ApiUsers): User[] {
  const c = colsOf(a.columns);
  return a.rows.map((r) => {
    const per = r[c.perMap] as number[];
    const perMap: Partial<Record<MapId, number>> = {};
    a.maps.forEach((id, i) => {
      if (per[i]) perMap[id as MapId] = per[i];
    });
    return {
      id: r[c.user] as string,
      matches: r[c.matches] as number,
      days: r[c.days] as number,
      firstDay: r[c.firstDay] as string,
      lastDay: r[c.lastDay] as string,
      kills: r[c.kills] as number,
      loot: r[c.loot] as number,
      byPlayer: r[c.byPlayer] as number,
      byBot: r[c.byBot] as number,
      byStorm: r[c.byStorm] as number,
      alive: r[c.alive] as number,
      extracted: (r[c.extracted] as number) ?? 0,
      droppedOff: (r[c.droppedOff] as number) ?? 0,
      fell: (r[c.fell] as number) ?? 0,
      seconds: r[c.seconds] as number,
      perMap,
    };
  });
}

/* ---------- the users' journeys ---------- */

/** a GET carries at most this many user ids; more go in a POST (the server's USER_GET_MAX) */
const USER_GET_MAX = 200;

function journeysPage(version: string, users: readonly string[] | null, offset: number): Promise<ApiUserJourneys> {
  const user = users && users.length ? [...new Set(users.map((u) => u.toLowerCase()))].sort().join(",") : null;
  const extra = { limit: 20000, offset: offset || null, user };
  const url = `/api/users/journeys?${plainQuery(extra, version)}`;
  if (!user || user.split(",").length <= USER_GET_MAX) return getJson<ApiUserJourneys>(url);
  return postJson<ApiUserJourneys>(url, "/api/users/journeys", { ...extra, user: user.split(",") });
}

/**
 * Every human journey, oldest match first (today 781, one page), or only those of `users`.
 * Follows the pages if there is more than one and joins them into one answer.
 */
export async function getUserJourneys(version: string, users: readonly string[] | null = null): Promise<ApiUserJourneys> {
  const first = await journeysPage(version, users, 0);
  if (first.complete || first.next == null) return first;
  const all: ApiUserJourneys = { ...first, rows: [...first.rows], userIds: [...first.userIds], matchIds: [...first.matchIds], complete: true, next: null };
  const c = colsOf(first.columns);
  // each page has its own userIds and matchIds: point the rows into the joined lists
  const uAt = new Map(all.userIds.map((id, i) => [id, i]));
  const mAt = new Map(all.matchIds.map((id, i) => [id, i]));
  let next: number | null = first.next;
  while (next != null) {
    const page: ApiUserJourneys = await journeysPage(version, users, next);
    const index = (list: string[], at: Map<string, number>, id: string) => {
      let i = at.get(id);
      if (i === undefined) {
        i = list.push(id) - 1;
        at.set(id, i);
      }
      return i;
    };
    for (const r of page.rows) {
      const row = [...r];
      row[c.u] = index(all.userIds, uAt, page.userIds[r[c.u] as number]);
      row[c.m] = index(all.matchIds, mAt, page.matchIds[r[c.m] as number]);
      all.rows.push(row);
    }
    next = page.complete ? null : page.next;
  }
  return all;
}

/** keys for useQuery (src/components/useApi.ts) around getAllUsers and getUserJourneys */
export const usersKey = (version: string) => `users:${version}`;
export const userJourneysKey = (version: string, users: readonly string[] | null = null) =>
  `user-journeys:${version}:${users ? [...new Set(users.map((u) => u.toLowerCase()))].sort().join(",") : "all"}`;

export function userJourneysOf(a: ApiUserJourneys): UserJourney[] {
  const c = colsOf(a.columns);
  return a.rows.map((r) => ({
    user: a.userIds[r[c.u] as number],
    matchId: a.matchIds[r[c.m] as number],
    j: r[c.j] as number,
    map: a.maps[r[c.map] as number] as MapId,
    start: (r[c.start] as number) * 1000,
    day: r[c.day] as string,
    outcome: a.outcomes[r[c.outcome] as number],
    inferred: (a.inferred && c.inferred != null ? a.inferred[r[c.inferred] as number] : undefined) ?? "none",
    died: r[c.died] as 0 | 1 | 2,
    seconds: r[c.seconds] as number,
    kills: r[c.kills] as number,
    loot: r[c.loot] as number,
    samples: r[c.samples] as number,
  }));
}

/* ---------- what to draw for chosen journeys of one map ---------- */

/**
 * The pick= value for chosen journeys of `map`: each match by its first 8 characters (the full id
 * when another match of the map shares them), then `.j`; sorted, so equal choices give equal URLs.
 * Journeys of other maps are left out.
 */
export function pickFor(meta: Meta, map: MapId, journeys: readonly { matchId: string; j: number; map?: string }[]): string {
  const ids = meta.mapById[map].matches.map((m) => m.id);
  return pickText(
    journeys.filter((x) => x.map === undefined || x.map === map),
    ids,
  );
}

/** spawns and ends of the picked journeys: /api/journeys?pick=..., read with endsOf (src/lib/mapdata.ts) */
export function pickedJourneys(map: MapId, pick: string, version: string): Promise<ApiJourneys> {
  return askRoute<ApiJourneys>("journeys", emptyFilter(map), { pick }, version);
}

/**
 * The routes of the picked journeys: /api/paths?pick=... (every page), read each with routesOf
 * (src/lib/mapdata.ts). Pages of 500, the route's default, so a page of long journeys stays well under
 * Vercel's 4.5 MB answer limit.
 */
export async function pickedPaths(map: MapId, pick: string, version: string): Promise<ApiPaths[]> {
  const page = (offset: number) => askRoute<ApiPaths>("paths", emptyFilter(map), { pick, offset: offset || null }, version);
  const pages = [await page(0)];
  while (pages[pages.length - 1].next != null) pages.push(await page(pages[pages.length - 1].next!));
  return pages;
}

/**
 * The events of the picked journeys: /api/events?pick=..., read with eventsOf (src/lib/mapdata.ts).
 * `groups` as /api/events takes it, by default kills, deaths and loot ("kill,death,loot"; add storm for
 * storm deaths, which are also the journey's end). Asked with the route's largest cap (100,000), so
 * picked journeys come as single events; over it the answer is grouped cells (`complete` false), which
 * eventsOf does not read: the page says so.
 */
export const PICKED_EVENTS_CAP = 100_000;
export function pickedEvents(map: MapId, pick: string, version: string, groups = "kill,death,loot"): Promise<ApiEvents> {
  return askRoute<ApiEvents>("events", emptyFilter(map), { groups, pick, cap: PICKED_EVENTS_CAP }, version);
}
