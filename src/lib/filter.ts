/**
 * The match filter every data route of the API shares, and its one canonical
 * form in a URL. Used by the server to read a request and by the website to
 * build one, so the same question always gives the same URL and Vercel's
 * cache can answer it.
 *
 * Parameters (all but map are optional; see docs/API.md):
 *
 *   map=AmbroseValley           the map (required)
 *   match=<uuid>                one match only; every other filter is ignored
 *   days=2026-02-10,2026-02-12  local dates (UTC+8) the matches started on
 *   humans=2-10   humans=2-     human files in the match, from-to; no "to" means no upper limit
 *   bots=0-5                    bot files in the match
 *   dur=60-600                  match duration in seconds
 *   excl=e325a53a,29be90a4      matches left out: first 8 characters of the match id
 *                               (or the full id when two ids on the map share them)
 *
 * Canonical form: parameters in the order above, then the route's own
 * parameters in alphabetical order, then v (the data version, which the
 * server ignores but which makes a new cache key after each ingest). Lists
 * sorted and without repeats, defaults left out (0- for a range, no days
 * means every day). Ranges are written lo-hi with whole numbers.
 *
 * Long lists: a GET may carry at most GET_EXCL_MAX excluded ids (about 9 KB
 * of URL). Beyond that, POST the same parameters as a JSON object of strings
 * to the same path. A POST answer is not cached.
 */

export const SHORT_ID_LENGTH = 8;
export const GET_EXCL_MAX = 1000;

/** [from, to]; to null means no upper limit */
export type Range = [number, number | null];
export const OPEN: Range = [0, null];

export interface Filter {
  map: string;
  match: string | null;
  /** local dates, YYYY-MM-DD; null means every day */
  days: string[] | null;
  humans: Range;
  bots: Range;
  dur: Range;
  /** first 8 characters of a match id, or a full id */
  excl: string[];
}

export class FilterError extends Error {}

const MAP_ID = /^[A-Za-z0-9_]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT = /^[0-9a-f]{8}$/;
const RANGE = /^(\d{1,6})-(\d{0,6})$/;

export const FILTER_KEYS = ["map", "match", "days", "humans", "bots", "dur", "excl"] as const;

export function emptyFilter(map: string): Filter {
  return { map, match: null, days: null, humans: OPEN, bots: OPEN, dur: OPEN, excl: [] };
}

function range(q: URLSearchParams, name: string): Range {
  const value = q.get(name);
  if (value === null || value === "") return OPEN;
  const m = RANGE.exec(value);
  if (!m) throw new FilterError(`${name} must look like 2-10 or 2- (no upper limit)`);
  const lo = Number(m[1]);
  const hi = m[2] === "" ? null : Number(m[2]);
  if (hi !== null && hi < lo) throw new FilterError(`${name}: the upper end is below the lower end`);
  return [lo, hi];
}

/** Reads the filter from query parameters. Throws FilterError on bad input. */
export function parseFilter(q: URLSearchParams): Filter {
  const map = q.get("map");
  if (!map || !MAP_ID.test(map)) throw new FilterError("map is required, for example map=AmbroseValley");
  const f = emptyFilter(map);

  const match = q.get("match");
  if (match !== null && match !== "") {
    const id = match.toLowerCase();
    if (!UUID.test(id)) throw new FilterError("match must be a full match id");
    f.match = id;
    return f; // one match: the other filters do not apply
  }

  const days = q.get("days");
  if (days !== null && days !== "") {
    const list = [...new Set(days.split(",").filter(Boolean))].sort();
    if (!list.every((d) => DAY.test(d))) throw new FilterError("days must be dates like 2026-02-10, separated by commas");
    f.days = list;
  }
  f.humans = range(q, "humans");
  f.bots = range(q, "bots");
  f.dur = range(q, "dur");

  const excl = q.get("excl");
  if (excl !== null && excl !== "") {
    const list = [...new Set(excl.toLowerCase().split(",").filter(Boolean))].sort();
    if (!list.every((id) => SHORT.test(id) || UUID.test(id))) {
      throw new FilterError(`excl must be match ids or their first ${SHORT_ID_LENGTH} characters, separated by commas`);
    }
    f.excl = list;
  }
  return f;
}

/** True when the filter needs per-match answers (not just map and dates). */
export function isMatchLevel(f: Filter): boolean {
  const open = (r: Range) => r[0] === 0 && r[1] === null;
  return f.match !== null || !open(f.humans) || !open(f.bots) || !open(f.dur) || f.excl.length > 0;
}

const rangeText = (r: Range) => `${r[0]}-${r[1] ?? ""}`;

/** The filter as [name, value] pairs, in canonical order, defaults left out. */
export function filterPairs(f: Filter): [string, string][] {
  const out: [string, string][] = [["map", f.map]];
  if (f.match) return [...out, ["match", f.match.toLowerCase()]];
  if (f.days) out.push(["days", [...new Set(f.days)].sort().join(",")]);
  for (const name of ["humans", "bots", "dur"] as const) {
    const r = f[name];
    if (!(r[0] === 0 && r[1] === null)) out.push([name, rangeText(r)]);
  }
  if (f.excl.length) out.push(["excl", [...new Set(f.excl.map((x) => x.toLowerCase()))].sort().join(",")]);
  return out;
}

/**
 * The canonical query string (without "?") for a filter plus a route's own
 * parameters. Parameters whose value is undefined, null or "" are left out.
 * Pass the data version from /api/meta as `version` to get a fresh cache key
 * after every ingest.
 */
export function canonicalQuery(f: Filter, extra: Record<string, string | number | boolean | null | undefined> = {}, version?: string | number): string {
  return encodePairs([...filterPairs(f), ...extraPairs(extra, version)]);
}

/** a route's own parameters in alphabetical order (empty ones left out), then v */
function extraPairs(extra: Record<string, string | number | boolean | null | undefined>, version?: string | number): [string, string][] {
  const pairs: [string, string][] = [];
  for (const key of Object.keys(extra).sort()) {
    const value = extra[key];
    if (value === undefined || value === null || value === "") continue;
    pairs.push([key, String(value)]);
  }
  if (version !== undefined && version !== null && version !== "") pairs.push(["v", String(version)]);
  return pairs;
}

const encodePairs = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/gi, ",")}`).join("&");

/**
 * The canonical query string (without "?") of a route that takes no match filter (for example
 * /api/users): its own parameters in alphabetical order, then v. Same rules as canonicalQuery.
 */
export function plainQuery(extra: Record<string, string | number | boolean | null | undefined> = {}, version?: string | number): string {
  return encodePairs(extraPairs(extra, version));
}

/* ---------- picked journeys: pick=e325a53a.0,29be90a4.3 ---------- */

/**
 * `pick` chooses single journeys of the map on /api/paths, /api/journeys and /api/events (added
 * 30 Nov 2026 for the Users page). Each entry is a match id and a journey number joined by a dot:
 * the match's first 8 characters, or the full id when two matches of the map share them (as for
 * excl), then `.j`. The chosen journeys may belong to many matches. It narrows the shared filter.
 *
 * A GET may carry at most PICK_GET_MAX entries (about 6 KB of URL); up to PICK_MAX go in a POST.
 */
export const PICK_GET_MAX = 500;
export const PICK_MAX = 5000;
const PICK_ENTRY = /^([0-9a-f]{8}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,4})$/;

/** Reads a pick list ("e325a53a.0,29be90a4.3"). Throws FilterError on bad input. Sorted and without repeats. */
export function parsePick(text: string): { id: string; j: number }[] {
  const list = [...new Set(text.toLowerCase().split(",").filter(Boolean))].sort();
  return list.map((entry) => {
    const m = PICK_ENTRY.exec(entry);
    if (!m) throw new FilterError(`pick must be journeys written <match id or its first ${SHORT_ID_LENGTH} characters>.<j>, separated by commas`);
    return { id: m[1], j: Number(m[2]) };
  });
}

/** The canonical pick value for a list of journeys: `exclId(match) + "." + j` each, sorted, without repeats. */
export function pickText(journeys: readonly { matchId: string; j: number }[], allIdsOnMap: readonly string[]): string {
  return [...new Set(journeys.map((x) => `${exclId(x.matchId, allIdsOnMap)}.${x.j}`))].sort().join(",");
}

/** The id to put in excl for a match: its first 8 characters, or the full id if another match on the map shares them. */
export function exclId(id: string, allIdsOnMap: readonly string[]): string {
  const short = id.slice(0, SHORT_ID_LENGTH).toLowerCase();
  const clash = allIdsOnMap.some((other) => other !== id && other.slice(0, SHORT_ID_LENGTH).toLowerCase() === short);
  return clash ? id.toLowerCase() : short;
}
