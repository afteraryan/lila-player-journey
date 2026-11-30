/**
 * The website's data types, and the loaders that turn the API's compact rows into named objects.
 * Everything comes from the database API (src/lib/api.ts, docs/API.md): the maps and match tables,
 * single matches, and the Map page's layers (src/lib/mapdata.ts).
 * Positions are whole numbers 0 to 10000: u from the left edge of the minimap, v from the top.
 * Times are seconds into the match. Dates are shown in Philippine time (UTC+8), where the game launched.
 */
import { getAllMatches, getMeta, versionOf, type ApiMatch } from "./api";

export const MAP_IDS = ["AmbroseValley", "GrandRift", "Lockdown"] as const;
export type MapId = (typeof MAP_IDS)[number];

/** Event groups, in the order the data files number them. */
export const GROUPS = ["kill", "death", "storm", "loot"] as const;
export type Group = (typeof GROUPS)[number];

export interface Match {
  id: string;
  map: MapId;
  /** index of the match in its map's list (what the path and event rows point to) */
  k: number;
  /** start time, milliseconds since 1970 (UTC) */
  start: number;
  /** 0 to 4 = 10 to 14 Feb 2026, by the Philippine date the match started */
  day: number;
  dur: number;
  humans: number;
  bots: number;
  /** players with a file (humans plus bots) */
  files: number;
  /** kills and deaths a human logged; bot-on-bot fights do not count */
  fights: number;
  /** of those, how many the other player's file also logged (within 2 seconds) */
  both: number;
  /** Match Data Score, 0 to 1: see scoreOf */
  score: number;
}

/** A full match: 10 humans and 40 bots, each with a file (the data README). */
export const FULL_MATCH_FILES = 50;
/**
 * Match Data Score: how much of a full match is in the data, 0 to 1.
 * 75% player files out of 50, 25% the share of fights logged by both sides.
 * A match with no human fight uses the player files share for both parts.
 */
export function scoreOf(files: number, both: number, fights: number): number {
  const p = Math.min(1, files / FULL_MATCH_FILES);
  const f = fights > 0 ? both / fights : p;
  return 0.75 * p + 0.25 * f;
}

export interface MapInfo {
  id: MapId;
  name: string;
  /** game metres across the whole minimap */
  scale: number;
  matches: Match[];
}

export interface Meta {
  maps: MapInfo[];
  byId: Map<string, Match>;
  mapById: Record<MapId, MapInfo>;
  /** the data version from /api/meta, put in every API URL as v= */
  version: string;
}

export interface Ev {
  m: number;
  t: number;
  g: Group;
  /** true when the other side of a kill or death was a human */
  otherHuman: boolean;
  /** true when the player who logged the event is a bot */
  bot: boolean;
  u: number;
  v: number;
  j: number;
  /** identical rows in the same second, merged into one */
  n: number;
  /**
   * For a kill: the journey of the player who was killed. For a death: the journey of the killer.
   * The data has no such id. It is found by pairing a kill row with a death row of another player in
   * the same match within 2 seconds, and stays null when no row pairs up (most victims have no file).
   */
  other: number | null;
}

export interface Journey {
  m: number;
  j: number;
  bot: boolean;
  /** each segment is flat [u, v, u, v, ...]; a new segment starts after a gap of more than 60 s */
  segs: number[][];
  /** seconds into the match of every sample, one list per segment */
  times: number[][];
  /** 0 no death recorded, 1 killed, 2 killed by the storm */
  died: 0 | 1 | 2;
  firstT: number;
  lastT: number;
  /** the first movement sample: where the player was first seen (the spawn marker) */
  fu: number;
  fv: number;
  /** when and where the journey ends: the death if there is one, else the last sample */
  endT: number;
  endU: number;
  endV: number;
  /** "Human", "Human 2", "Bot 3": names are made up per match, the data has none */
  name: string;
  /** the player's id from the raw file name: a UUID for a human, a number for a bot. Empty if the id file did not load. */
  id: string;
}

export interface MatchData {
  journeys: Journey[];
  events: Ev[];
}

const DAY0 = Date.UTC(2026, 1, 10);
const PHT = 8 * 3600e3;
/** 0 to 4 = 10 to 14 Feb, the Philippine date of a start time in milliseconds */
const dayOf = (start: number) => Math.floor((start + PHT - DAY0) / 864e5);

/** one match from a row of /api/matches (or the match of /api/matches/<id>); k is its place in the map's list */
export function matchOf(map: MapId, k: number, r: { id: string; start: number; dur: number; humans: number; bots: number; files: number; fights: number; both: number }): Match {
  const start = r.start * 1000;
  return { id: r.id, map, k, start, day: dayOf(start), dur: r.dur, humans: r.humans, bots: r.bots, files: r.files, fights: r.fights, both: r.both, score: scoreOf(r.files, r.both, r.fights) };
}

let metaP: Promise<Meta> | null = null;
/**
 * The maps and every match of every map, from /api/meta and /api/matches (one request per map, about
 * 35 KB compressed in all). The match tables are metadata: the picker, the Matches page and the search
 * filter, sort and count them in the browser. The matches of a map come oldest first, so k is the same
 * index the old viewer files (deleted 29 Nov 2026) used, checked for all 796 matches on 29 Nov 2026.
 */
export function loadMeta(): Promise<Meta> {
  if (!metaP) {
    metaP = getMeta()
      .then(async (raw) => {
        const version = versionOf(raw);
        const known = raw.maps.filter((mp) => (MAP_IDS as readonly string[]).includes(mp.id));
        const tables = await Promise.all(known.map((mp) => getAllMatches(mp.id, version)));
        const byId = new Map<string, Match>();
        const maps: MapInfo[] = known.map((mp, i) => {
          const t = tables[i];
          const c = Object.fromEntries(t.columns.map((n, x) => [n, x]));
          const matches = t.rows.map((row, k) => {
            const m = matchOf(mp.id as MapId, k, {
              id: row[c.id] as string,
              start: row[c.start] as number,
              dur: row[c.dur] as number,
              humans: row[c.humans] as number,
              bots: row[c.bots] as number,
              files: row[c.files] as number,
              fights: row[c.fights] as number,
              both: row[c.both] as number,
            });
            byId.set(m.id, m);
            return m;
          });
          return { id: mp.id as MapId, name: mp.name, scale: mp.scale || 900, matches };
        });
        const mapById = Object.fromEntries(maps.map((m) => [m.id, m])) as Record<MapId, MapInfo>;
        return { maps, byId, mapById, version };
      });
    metaP.catch(() => {
      metaP = null;
    });
  }
  return metaP;
}

/**
 * Kill and death pairing: a kill row and a death row of another player in the same match within
 * 2 seconds, where the victim is the kind the kill row says. Sets `other` on both. The data has no
 * such id, so it is worked out here. `events` must be one match's events in time order.
 */
export function pairFights(events: Ev[]) {
  const deaths = events.filter((e) => e.g === "death");
  for (const k of events) {
    if (k.g !== "kill") continue;
    let best: Ev | null = null;
    for (const d of deaths) {
      if (d.other != null || d.j === k.j || d.bot === k.otherHuman) continue;
      const dt = Math.abs(d.t - k.t);
      if (dt <= 2 && (!best || dt < Math.abs(best.t - k.t))) best = d;
    }
    if (best) {
      k.other = best.j;
      best.other = k.j;
    }
  }
}

/** sorts one match's journeys humans first and names them "Human", "Human 2", "Bot 3" */
function nameJourneys(list: Journey[]) {
  list.sort((a, b) => Number(a.bot) - Number(b.bot) || a.j - b.j);
  const nh = list.filter((x) => !x.bot).length;
  let hi = 0,
    bi = 0;
  for (const x of list) x.name = x.bot ? `Bot ${++bi}` : nh > 1 ? `Human ${++hi}` : "Human";
}

/** where a journey ends: its first death (or storm) row if it died, else its last sample */
function endOf(died: 0 | 1 | 2, own: Ev[], lt: number, lu: number, lv: number) {
  const dv = died ? own.find((e) => e.g === (died === 2 ? "storm" : "death")) : undefined;
  return dv ? { endT: Math.max(dv.t, lt), endU: dv.u, endV: dv.v } : { endT: lt, endU: lu, endV: lv };
}

/**
 * One match for playback from /api/matches/<id>, in the shapes the old file loader made:
 * events in time order with kills and deaths paired, journeys named, humans first.
 * `m` is the match's index in its map's list (-1 if not known yet; playback does not use it).
 * Journeys with a single movement sample are left out, as the old files did: they have no route.
 */
export function matchDataOf(a: ApiMatch, m: number, keepSingles = false): MatchData {
  const c = Object.fromEntries(a.events.columns.map((n, i) => [n, i]));
  const events: Ev[] = a.events.rows.map((r) => ({
    m,
    t: r[c.t] as number,
    g: GROUPS[r[c.g] as number],
    otherHuman: !!r[c.otherHuman],
    bot: !!r[c.bot],
    u: r[c.u] as number,
    v: r[c.v] as number,
    j: r[c.j] as number,
    n: (r[c.n] as number) || 1,
    other: null,
  }));
  events.sort((x, y) => x.t - y.t);
  pairFights(events);
  const journeys: Journey[] = a.journeys
    .filter((j) => j.segs.length > 0 || (keepSingles && j.samples > 0))
    .map((j) => {
      const lt = j.lastT ?? 0;
      const own = events.filter((e) => e.j === j.j);
      return {
        m,
        j: j.j,
        bot: j.bot,
        segs: j.segs,
        times: j.times,
        died: j.died,
        firstT: j.firstT ?? 0,
        lastT: lt,
        fu: j.firstU ?? 0,
        fv: j.firstV ?? 0,
        ...endOf(j.died, own, lt, j.lastU ?? 0, j.lastV ?? 0),
        name: "",
        id: j.userId,
      };
    });
  nameJourneys(journeys);
  return { journeys, events };
}

/** a player id as shown on screen: the first 8 characters of a human's UUID, a bot's number as it is */
export const shortPlayer = (id: string) => (id.length > 8 ? id.slice(0, 8) : id);

/* ---------- spawn areas ---------- */

/**
 * A place where many journeys began, found by grouping the first positions of all 5 days
 * (pipeline/spawns.py, served by /api/spawns). It does not follow the match filters.
 * u, v are map units; r is the radius in map units.
 */
export interface SpawnArea {
  id: string;
  bot: boolean;
  starts: number;
  u: number;
  v: number;
  r: number;
}
export interface ApiSpawns {
  map: string;
  areas: { id: string; bot: boolean; starts: number; u: number; v: number }[];
}
/** the spawn areas of /api/spawns with their radius: 20 to 25 metres, a little larger where more journeys began */
export function spawnAreasOf(a: ApiSpawns, scale: number): SpawnArea[] {
  const most = Math.max(1, ...a.areas.map((s) => s.starts));
  return a.areas.map((s) => ({ id: s.id, bot: s.bot, starts: s.starts, u: s.u, v: s.v, r: ((20 + 5 * Math.sqrt(s.starts / most)) * 10000) / (scale || 900) }));
}

/* ---------- formatting ---------- */

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pht = (ms: number) => new Date(ms + PHT);
const two = (n: number) => String(n).padStart(2, "0");

/** "Tue 10 Feb" */
export function dayLabel(day: number): string {
  const d = new Date(DAY0 + day * 864e5);
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()} Feb`;
}
/** "10 Feb" */
export const dayShort = (day: number) => `${10 + day} Feb`;
/** "08:01" Philippine time */
export function clockPHT(ms: number): string {
  const d = pht(ms);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
/** "Tue 10 Feb, 08:01" */
export const startLabel = (m: Match) => `${dayLabel(m.day)}, ${clockPHT(m.start)}`;
/** seconds to "4:05" */
export function mmss(s: number): string {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export const fmtN = (n: number) => n.toLocaleString("en-US");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** a local day as YYYY-MM-DD to "10 Feb", or "Tue 10 Feb" with the weekday; works for any date in the data */
export function isoDay(iso: string, weekday = false): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return `${weekday ? `${WD[d.getUTCDay()]} ` : ""}${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}
export const shortId = (id: string) => id.slice(0, 8);
/** Match Data Score as a whole percent, "48%" */
export const scorePct = (score: number) => `${Math.round(score * 100)}%`;
export const DAY_COUNT = 5;
