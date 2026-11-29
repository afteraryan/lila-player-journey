/**
 * Loads the prebuilt viewer data in public/data and turns the compact arrays into named objects.
 * Positions are whole numbers 0 to 10000: u from the left edge of the minimap, v from the top.
 * Times are seconds into the match. Dates are shown in Philippine time (UTC+8), where the game launched.
 */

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

export interface MapData {
  journeys: Journey[];
  events: Ev[];
  byMatch: Map<number, MatchData>;
}

const DAY0 = Date.UTC(2026, 1, 10);
const PHT = 8 * 3600e3;

let metaP: Promise<Meta> | null = null;
export function loadMeta(): Promise<Meta> {
  if (!metaP) {
    const get = (f: string) =>
      fetch(`/data/${f}`).then((r) => {
        if (!r.ok) throw new Error(`${f} ${r.status}`);
        return r.json();
      });
    metaP = Promise.all([get("meta.json"), get("match_score.json")])
      .then(([raw, scores]: [{ maps: { id: MapId; name: string; scale: number; matches: [string, string, number, number, number][] }[] }, Record<string, [number, number, number]>]) => {
        const byId = new Map<string, Match>();
        const maps: MapInfo[] = raw.maps.map((mp) => {
          const matches = mp.matches.map(([id, iso, dur, h, b], k) => {
            const start = Date.parse(iso);
            const day = Math.floor((start + PHT - DAY0) / 864e5);
            const [files, both, fights] = scores[id] || [h + b, 0, 0];
            const m: Match = { id, map: mp.id, k, start, day, dur, humans: h, bots: b, files, fights, both, score: scoreOf(files, both, fights) };
            byId.set(id, m);
            return m;
          });
          return { id: mp.id, name: mp.name, scale: mp.scale || 900, matches };
        });
        const mapById = Object.fromEntries(maps.map((m) => [m.id, m])) as Record<MapId, MapInfo>;
        return { maps, byId, mapById };
      });
    metaP.catch(() => {
      metaP = null;
    });
  }
  return metaP;
}

type RawPath = [number, number, number[][], 0 | 1 | 2, number, number, number, number, number, number, number, number[][]];
type RawEv = [number, number, number, number, number, number, number, number, number];

const mapP: Partial<Record<MapId, Promise<MapData>>> = {};
export function loadMap(id: MapId): Promise<MapData> {
  let p = mapP[id];
  if (!p) {
    p = Promise.all([
      fetch(`/data/m_${id}.json`).then((r) => {
        if (!r.ok) throw new Error(`m_${id}.json ${r.status}`);
        return r.json() as Promise<{ p: RawPath[]; e: RawEv[] }>;
      }),
      loadPlayerIds(),
    ]).then(([raw, ids]) => build(raw, ids[id] || []));
    p.catch(() => {
      delete mapP[id];
    });
    mapP[id] = p;
  }
  return p;
}

/** player ids by map, match and player number (see scripts/build_player_ids.py). The map still works without them. */
let idsP: Promise<Partial<Record<MapId, string[][]>>> | null = null;
function loadPlayerIds() {
  if (!idsP)
    idsP = fetch("/data/player_ids.json")
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  return idsP;
}
/** a player id as shown on screen: the first 8 characters of a human's UUID, a bot's number as it is */
export const shortPlayer = (id: string) => (id.length > 8 ? id.slice(0, 8) : id);

function build(raw: { p: RawPath[]; e: RawEv[] }, ids: string[][]): MapData {
  const events: Ev[] = raw.e.map(([m, t, g, oh, bot, u, v, j, n]) => ({
    m,
    t,
    g: GROUPS[g],
    otherHuman: !!oh,
    bot: !!bot,
    u,
    v,
    j,
    n: n || 1,
    other: null,
  }));
  const byMatch = new Map<number, MatchData>();
  const slot = (m: number) => {
    let s = byMatch.get(m);
    if (!s) byMatch.set(m, (s = { journeys: [], events: [] }));
    return s;
  };
  for (const e of events) slot(e.m).events.push(e);
  for (const s of byMatch.values()) {
    s.events.sort((a, b) => a.t - b.t);
    // pair kills with deaths: other player, same 2 seconds, and the victim is the kind the kill row says
    const deaths = s.events.filter((e) => e.g === "death");
    for (const k of s.events) {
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
  const journeys: Journey[] = raw.p.map(([m, bot, segs, died, ft, , , lt, lu, lv, j, times]) => {
    const own = (byMatch.get(m)?.events || []).filter((e) => e.j === j);
    const dv = died ? own.find((e) => e.g === (died === 2 ? "storm" : "death")) : undefined;
    let endT = lt,
      endU = lu,
      endV = lv;
    if (dv) {
      endT = Math.max(dv.t, lt);
      endU = dv.u;
      endV = dv.v;
    }
    return { m, j, bot: !!bot, segs, times: times || [], died, firstT: ft, lastT: lt, endT, endU, endV, name: "", id: ids[m]?.[j] || "" };
  });
  for (const jr of journeys) slot(jr.m).journeys.push(jr);
  for (const s of byMatch.values()) {
    s.journeys.sort((a, b) => Number(a.bot) - Number(b.bot) || a.j - b.j);
    const nh = s.journeys.filter((x) => !x.bot).length;
    let hi = 0,
      bi = 0;
    for (const x of s.journeys) x.name = x.bot ? `Bot ${++bi}` : nh > 1 ? `Human ${++hi}` : "Human";
  }
  return { journeys, events, byMatch };
}

/* ---------- spawn areas ---------- */

/**
 * A place where many journeys began, found by grouping the first positions of all 5 days.
 * It does not follow the match filters. u, v are map units; r is the radius in map units.
 */
export interface SpawnArea {
  id: string;
  bot: boolean;
  starts: number;
  u: number;
  v: number;
  r: number;
}
type RawSpawn = { type: "human" | "bot"; starts: number; px: number; py: number; id: string };
let spawnP: Promise<Record<MapId, SpawnArea[]>> | null = null;
export function loadSpawns(scales: Record<MapId, number>): Promise<Record<MapId, SpawnArea[]>> {
  if (!spawnP) {
    spawnP = fetch("/data/spawn_points.json")
      .then((r) => {
        if (!r.ok) throw new Error("spawn_points.json " + r.status);
        return r.json();
      })
      .then((raw: Record<MapId, { spawns: RawSpawn[] }>) => {
        const out = {} as Record<MapId, SpawnArea[]>;
        for (const id of MAP_IDS) {
          const list = raw[id]?.spawns || [];
          const most = Math.max(1, ...list.map((s) => s.starts));
          // 20 to 25 metres, a little larger where more journeys began; positions are on a 1024 grid
          out[id] = list.map((s) => ({
            id: s.id,
            bot: s.type === "bot",
            starts: s.starts,
            u: (s.px * 10000) / 1024,
            v: (s.py * 10000) / 1024,
            r: ((20 + 5 * Math.sqrt(s.starts / most)) * 10000) / (scales[id] || 900),
          }));
        }
        return out;
      });
    spawnP.catch(() => {
      spawnP = null;
    });
  }
  return spawnP;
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
export const shortId = (id: string) => id.slice(0, 8);
/** Match Data Score as a whole percent, "48%" */
export const scorePct = (score: number) => `${Math.round(score * 100)}%`;
export const DAY_COUNT = 5;
