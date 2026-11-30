/**
 * The website's side of the data API (docs/API.md): one way to ask a route a question, and one
 * memory of answers for the tab, bounded in size (see MAX_ENTRIES below).
 *
 * Every answer is kept by its URL. The URL is the canonical query of the shared filter (src/lib/filter.ts)
 * with the data version from /api/meta as v=, so equal questions are equal URLs: the second time a map,
 * a filter or a match is asked for, the answer comes from memory with no request. A request that is
 * still on its way is shared by everyone who asks for the same URL. A failed request is forgotten, so
 * the next ask (a Retry button) tries again.
 *
 * Behind this memory is the browser's own HTTP cache: the server marks answers under the current v= to
 * be kept a day, so a new tab, a reload or a visit the next morning gets them from disk with no
 * download. Only /api/meta is asked again (kept a minute, then for 4 more minutes used once more while
 * the browser fetches it again in the background), and a new version in it means new URLs.
 *
 * No React here; the hooks are in src/components/useApi.ts.
 */
import { canonicalQuery, emptyFilter, exclId, GET_EXCL_MAX, filterPairs, PICK_GET_MAX, type Filter } from "./filter";

/** an answer that was not 200: status 0 means the request did not reach the server */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

interface Slot {
  p: Promise<unknown>;
  done: boolean;
  value?: unknown;
  /** the length of the answer's JSON text, 0 for values worked out from other answers */
  bytes: number;
}
/** in order of use, least recently used first (a Map keeps the order keys were set in) */
const memory = new Map<string, Slot>();

/**
 * The memory is bounded: past MAX_ENTRIES answers or MAX_BYTES of JSON text, the least recently used
 * answers are dropped. Only answers that have arrived are dropped, never a request on its way, and
 * never /api/meta (the data version this tab uses). A view that still shows a dropped answer keeps it
 * on screen (useQuery holds it), and asking again simply loads it again, from the browser's HTTP cache
 * when the answer was kept there (src/lib/server/http.ts keeps versioned answers a day).
 */
const MAX_ENTRIES = 600;
const MAX_BYTES = 80e6;
let bytesKept = 0;
/** the JSON text length of answers just parsed by send(), picked up by remember() */
const sizes = new WeakMap<object, number>();

const META_URL = "/api/meta";

function put(key: string, slot: Slot) {
  const old = memory.get(key);
  if (old) {
    bytesKept -= old.bytes;
    memory.delete(key);
  }
  memory.set(key, slot);
  bytesKept += slot.bytes;
  trim();
}

/** mark `key` as just used: it moves to the end of the order */
function touch(key: string, slot: Slot) {
  memory.delete(key);
  memory.set(key, slot);
}

function trim() {
  if (memory.size <= MAX_ENTRIES && bytesKept <= MAX_BYTES) return;
  for (const [key, slot] of memory) {
    if (memory.size <= MAX_ENTRIES && bytesKept <= MAX_BYTES) break;
    if (!slot.done || key === META_URL) continue;
    memory.delete(key);
    bytesKept -= slot.bytes;
  }
}

/**
 * The answer kept under `key`, or `load()` started once and kept. Concurrent callers share the request.
 * A failure is not kept.
 */
export function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
  const had = memory.get(key);
  if (had) {
    touch(key, had);
    return had.p as Promise<T>;
  }
  const slot: Slot = { p: Promise.resolve(), done: false, bytes: 0 };
  slot.p = load().then(
    (v) => {
      slot.done = true;
      slot.value = v;
      if (memory.get(key) === slot) {
        slot.bytes = typeof v === "object" && v !== null ? (sizes.get(v) ?? 0) : 0;
        bytesKept += slot.bytes;
        trim();
      }
      return v;
    },
    (e) => {
      if (memory.get(key) === slot) memory.delete(key);
      throw e;
    },
  );
  put(key, slot);
  return slot.p as Promise<T>;
}

/** the answer kept under `key` if it has arrived, without asking for it */
export function peek<T>(key: string): T | undefined {
  const s = memory.get(key);
  if (!s?.done) return undefined;
  if (memory.size > 1) touch(key, s);
  return s.value as T;
}

/** true when `key` has an answer in memory or a request on its way */
export const asked = (key: string) => memory.has(key);

/** keep a value that was worked out from other answers, so peek() finds it at once */
export function keep<T>(key: string, value: T): T {
  put(key, { p: Promise.resolve(value), done: true, value, bytes: 0 });
  return value;
}

/** start a request early (the mouse rests on a link): errors are left for the real ask to show */
export function prefetch(key: string, load: () => Promise<unknown>) {
  remember(key, load).catch(() => {});
}

async function readJson<T>(r: Response): Promise<T> {
  if (r.ok) {
    const text = await r.text();
    const value = JSON.parse(text) as T;
    if (typeof value === "object" && value !== null) sizes.set(value, text.length);
    return value;
  }
  let msg = `The server answered ${r.status}.`;
  try {
    const body = (await r.json()) as { error?: string };
    if (body?.error) msg = body.error;
  } catch {}
  throw new ApiError(msg, r.status);
}

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new ApiError("Could not reach the server. Check the connection.", 0);
  }
  return readJson<T>(r);
}

/** GET a URL (a path with its query), kept by that URL */
export function getJson<T>(url: string): Promise<T> {
  return remember(url, () => send<T>(url));
}

/**
 * The URL that asks `route` (for example "heatmap") about `filter`, with the route's own parameters and
 * the data version. This is also the key the answer is kept under.
 */
export function routeUrl(route: string, filter: Filter, extra: Record<string, string | number | null | undefined>, version: string | number): string {
  return `/api/${route}?${canonicalQuery(filter, extra, version)}`;
}

/**
 * POST `body` (the parameters as JSON) to `path`, kept in memory under `key` (the GET URL the same
 * question would have). For lists too long for a URL; not cached by Vercel or the browser.
 */
export function postJson<T>(key: string, path: string, body: Record<string, unknown>): Promise<T> {
  return remember(key, () => send<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

/**
 * Ask a filtered route. A GET in the canonical form, or, above GET_EXCL_MAX unticked matches or
 * PICK_GET_MAX picked journeys (`pick` in extra), a POST of the same parameters as JSON (not cached
 * by Vercel, still kept in memory here).
 */
export function askRoute<T>(route: string, filter: Filter, extra: Record<string, string | number | null | undefined>, version: string | number): Promise<T> {
  const url = routeUrl(route, filter, extra, version);
  const picks = typeof extra.pick === "string" && extra.pick ? extra.pick.split(",").length : 0;
  if (filter.excl.length <= GET_EXCL_MAX && picks <= PICK_GET_MAX) return getJson<T>(url);
  const body: Record<string, string | string[]> = {};
  for (const [k, v] of filterPairs(filter)) body[k] = k === "excl" ? v.split(",") : v;
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== "") body[k] = String(v);
  return postJson<T>(url, `/api/${route}`, body);
}

/* ---------- the answers the website reads ---------- */

export interface ApiMeta {
  version: number | string | null;
  /** the value for v= in data URLs: the version and the deployment (src/lib/server/http.ts) */
  v?: string;
  timeZone: string;
  maps: { id: string; name: string; image: string; scale: number; heatGrid: number; matches: number; localDays: { day: string; matches: number }[] }[];
  localDays: string[];
}
/** GET /api/meta: the maps and the data version. Asked once per tab. */
export const getMeta = () => getJson<ApiMeta>(META_URL);
/** the value for v= ("" before the first load of the database); `version` alone from a server older than `v` */
export const versionOf = (m: ApiMeta) => m.v ?? (m.version == null ? "" : String(m.version));

export interface ApiMatches {
  total: number;
  complete: boolean;
  next: number | null;
  columns: string[];
  rows: (string | number)[][];
}
/** every match of a map (the match table is metadata and small), following the pages if there is more than one */
export async function getAllMatches(map: string, version: string): Promise<ApiMatches> {
  const first = await askRoute<ApiMatches>("matches", emptyFilter(map), { limit: 5000 }, version);
  if (first.complete || first.next == null) return first;
  const rows = [...first.rows];
  let next: number | null = first.next;
  while (next != null) {
    const page: ApiMatches = await askRoute<ApiMatches>("matches", emptyFilter(map), { limit: 5000, offset: next }, version);
    rows.push(...page.rows);
    next = page.complete ? null : page.next;
  }
  return { ...first, rows, complete: true, next: null };
}

export interface ApiMatch {
  match: {
    id: string;
    map: string;
    day: string;
    start: number;
    durationS: number;
    humans: number;
    bots: number;
    files: number;
    fights: number;
    both: number;
  };
  journeys: {
    j: number;
    userId: string;
    bot: boolean;
    died: 0 | 1 | 2;
    samples: number;
    firstT: number | null;
    firstU: number | null;
    firstV: number | null;
    lastT: number | null;
    lastU: number | null;
    lastV: number | null;
    segs: number[][];
    times: number[][];
  }[];
  events: { columns: string[]; rows: (string | number)[][] };
  inferred: { columns: string[]; rows: unknown[][] };
}
/** GET /api/matches/<id>: one whole match for playback */
export const matchUrl = (id: string, version: string) => `/api/matches/${encodeURIComponent(id)}${version ? `?v=${version}` : ""}`;
export const getMatch = (id: string, version: string) => getJson<ApiMatch>(matchUrl(id, version));
/** start loading a match before it is opened (the mouse rests on its row) */
export const prefetchMatch = (id: string, version: string) => void getMatch(id, version).catch(() => {});

export interface ApiGrid {
  max: number;
  total: number;
  /** flat gx, gy, count triples */
  cells: number[];
}
export interface ApiHeat {
  map: string;
  grid: number;
  matches: number;
  layers: Record<string, ApiGrid>;
}
/** GET /api/heatmap/tile: one tile of a sharper heatmap (heat detail on zoom) */
export interface ApiHeatTile {
  map: string;
  layer: string;
  level: number;
  x: number;
  y: number;
  /** cells per side of the tile */
  side: number;
  /** cells per side of the whole map at this level */
  grid: number;
  rect: { u0: number; v0: number; u1: number; v1: number };
  max: number;
  total: number;
  /** flat gx, gy, count triples, gx and gy from 0 to side - 1 inside the tile */
  cells: number[];
}

/* ---------- from the website's choices to the API's filter ---------- */

/** the first date of the data; day index i of the website is this date plus i days (local time, UTC+8) */
const DAY0 = Date.UTC(2026, 1, 10);
export const dayDate = (i: number) => new Date(DAY0 + i * 864e5).toISOString().slice(0, 10);

export interface ScopeLike {
  map: string;
  days: boolean[];
  hum: [number, number];
  bot: [number, number];
  dur: [number, number];
  excl: string[];
  match: string | null;
}
/**
 * The API filter for the website's Scope (src/lib/store.ts), as docs/API.md maps it: a slider at its top
 * (20 humans or bots, 900 s) means no upper limit, every day ticked leaves days out, unticked matches go
 * by their short id. `ids` are every match id of the map, to find the short id and to drop stale ones.
 */
export function filterOf(s: ScopeLike, ids: readonly string[], nmax: number, durmax: number): Filter {
  const f = emptyFilter(s.map);
  if (s.match && ids.includes(s.match)) {
    f.match = s.match;
    return f;
  }
  if (!s.days.every(Boolean)) f.days = s.days.map((on, i) => (on ? dayDate(i) : "")).filter(Boolean);
  const top = (r: [number, number], max: number): [number, number | null] => [r[0], r[1] >= max ? null : r[1]];
  f.humans = top(s.hum, nmax);
  f.bots = top(s.bot, nmax);
  f.dur = top(s.dur, durmax);
  const on = new Set(ids);
  f.excl = s.excl.filter((id) => on.has(id)).map((id) => exclId(id, ids));
  return f;
}
