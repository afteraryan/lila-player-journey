import { unstable_rethrow } from "next/navigation";
import { FilterError, GET_EXCL_MAX } from "@/lib/filter";
import { sql } from "@/lib/server/db";

/**
 * Small helpers shared by every API route: reading and checking query
 * parameters, and sending JSON with the right caching headers.
 */

/** One row as it comes back from the database. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

/** Thrown when the caller sent a bad parameter. Becomes a 400 response. */
export class BadRequest extends Error {}
/** Thrown when the thing asked for does not exist. Becomes a 404 response. */
export class NotFound extends Error {}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAP_ID = /^[A-Za-z0-9_]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function mapParam(q: URLSearchParams): string {
  const map = q.get("map");
  if (!map || !MAP_ID.test(map)) throw new BadRequest("map is required, for example map=AmbroseValley");
  return map;
}

/** An optional date range. Missing ends are open, so no dates means all days. */
export function dayRange(q: URLSearchParams): { from: string; to: string } {
  const from = q.get("from") ?? "0001-01-01";
  const to = q.get("to") ?? "9999-12-31";
  if (!DAY.test(from) || !DAY.test(to)) throw new BadRequest("from and to must look like 2026-02-10");
  return { from, to };
}

export function oneOf<T extends string>(q: URLSearchParams, name: string, allowed: readonly T[], fallback: T): T {
  const value = q.get(name);
  if (value === null) return fallback;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new BadRequest(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

export function listOf<T extends string>(q: URLSearchParams, name: string, allowed: readonly T[]): T[] {
  const value = q.get(name);
  if (!value) return [...allowed];
  const items = value.split(",").filter(Boolean);
  const bad = items.filter((item) => !(allowed as readonly string[]).includes(item));
  if (bad.length) throw new BadRequest(`${name} can contain: ${allowed.join(", ")}`);
  return items as T[];
}

export function intParam(q: URLSearchParams, name: string, fallback: number, max: number): number {
  const value = q.get(name);
  if (value === null) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new BadRequest(`${name} must be a whole number`);
  return Math.min(n, max);
}

/** Positions in the API are whole numbers 0 to 10000 (0 is the left or top edge of the minimap). */
export const UV = 10000;

/**
 * An optional rectangle of the minimap: u0, v0, u1, v1 as whole numbers 0 to
 * 10000. All four or none. Returned as fractions 0 to 1, the way the tables
 * store positions; the edges count as inside.
 */
export function rectParam(q: URLSearchParams, required = false): { u0: number; v0: number; u1: number; v1: number } | null {
  const names = ["u0", "v0", "u1", "v1"] as const;
  const given = names.filter((n) => q.get(n) !== null);
  if (given.length === 0) {
    if (required) throw new BadRequest("a rectangle is required: u0, v0, u1, v1 as whole numbers 0 to 10000");
    return null;
  }
  if (given.length !== 4) throw new BadRequest("give all four of u0, v0, u1, v1, or none");
  const [u0, v0, u1, v1] = names.map((n) => {
    const x = Number(q.get(n));
    if (!Number.isInteger(x) || x < 0 || x > UV) throw new BadRequest(`${n} must be a whole number 0 to 10000`);
    return x;
  });
  if (u1 < u0 || v1 < v0) throw new BadRequest("u1 and v1 must not be below u0 and v0");
  return { u0: u0 / UV, v0: v0 / UV, u1: u1 / UV, v1: v1 / UV };
}

/** A whole number from 1 to max; a larger value gives a 400 so a caller never gets less than it asked for without knowing. */
export function capParam(q: URLSearchParams, name: string, fallback: number, max: number): number {
  const value = q.get(name);
  if (value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new BadRequest(`${name} must be a whole number from 1 to ${max}`);
  return n;
}

export function uuidParam(value: string): string {
  if (!UUID.test(value)) throw new BadRequest("not a valid match id");
  return value.toLowerCase();
}

/** "human" and "bot" filter on that actor, "all" applies no filter. */
export function botFilter(actor: "human" | "bot" | "all"): boolean | null {
  return actor === "all" ? null : actor === "bot";
}

/**
 * How long answers are kept (DECISIONS.md, "Answers are kept in the browser for a day").
 *
 * The data only changes when the ingest script runs, and every data URL the
 * website asks carries the data version as v=. A new ingest gives a new
 * version and therefore new URLs, so an answer under a URL with the current
 * version can be kept for a long time:
 *
 * - CACHE_VERSIONED: a GET whose v= is the current one (urlVersion below: the
 *   ingest run id and the deployment). The browser keeps
 *   it a day (across tabs, reloads and return visits); Vercel's network keeps
 *   it an hour, then serves it for up to a day while it fetches a fresh one.
 * - CACHE_SHORT: a GET with no v= or with a v= that is not the current one.
 *   The browser keeps it only a minute, so nothing gets pinned for a day under
 *   a URL that does not change when the data does.
 * - CACHE_META: /api/meta, which tells the website the version. The browser
 *   uses it a minute, then for 4 more minutes may still use it once while it
 *   fetches a fresh one in the background (stale-while-revalidate), so a page
 *   load does not wait for it. Vercel's network keeps it a minute plus a minute
 *   stale (CDN_META, sent as Vercel-CDN-Cache-Control). A visitor picks up a new
 *   ingest or deploy within about 5 minutes and from then on asks new URLs.
 *   Why two headers: when Cache-Control is the only one, Vercel removes
 *   s-maxage and stale-while-revalidate before the answer reaches the browser;
 *   when Vercel-CDN-Cache-Control is also set, Vercel uses that one for its own
 *   cache, does not pass it on, and passes Cache-Control on unchanged.
 * - POST answers and error answers are never stored.
 */
const CACHE_SHORT = "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400";
const CACHE_VERSIONED = "public, max-age=86400, s-maxage=3600, stale-while-revalidate=86400";
const CACHE_META = "public, max-age=60, stale-while-revalidate=240";
const CDN_META = "max-age=60, stale-while-revalidate=60";
const NO_STORE = "no-store";

/**
 * Sends JSON. GET answers get CACHE_SHORT here; route() below raises it to
 * CACHE_VERSIONED when the URL's v= is the current version. POST answers (the
 * variant for filters too long for a URL) are never stored. `meta` marks the
 * answer of /api/meta. `canonical` is the canonical query of the question,
 * sent back in a header so a client can check it builds the same URL. Only
 * for a GET: a POST carries lists too long for a URL (5,000 picked journeys
 * are about 55 KB), and some HTTP clients refuse a header line over 64 KB.
 */
export function json(data: unknown, opts: { post?: boolean; canonical?: string; meta?: boolean } = {}): Response {
  const headers: Record<string, string> = { "Cache-Control": opts.post ? NO_STORE : opts.meta ? CACHE_META : CACHE_SHORT };
  if (opts.meta && !opts.post) headers["Vercel-CDN-Cache-Control"] = CDN_META;
  if (opts.canonical && !opts.post) headers["X-Canonical-Query"] = opts.canonical;
  return Response.json(data, { headers });
}

/**
 * The deployment this server runs. It is part of the v= the website puts in data URLs, because the
 * browser keeps those answers a day: a deploy that changes what a route answers must not be handed
 * answers the browser kept from the deployment before. ("local" outside Vercel.)
 */
const DEPLOY = (process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local").replace(/[^A-Za-z0-9_-]/g, "");

/** the value for v= in data URLs: the last ingest run id and the deployment, "" before the first load of the database */
export const urlVersion = (runId: number | null) => (runId == null ? "" : `${runId}.${DEPLOY}`);

/** the current v=, remembered by this server instance for a minute */
let versionMemo: { v: string; at: number } | null = null;
const VERSION_TTL = 60_000;

/** /api/meta tells this instance the run id it just read, so the next check needs no query */
export function noteVersion(runId: number | null) {
  versionMemo = { v: urlVersion(runId), at: Date.now() };
}

/** the current v= ("" when the database was never loaded, null when it could not be read) */
async function currentVersion(): Promise<string | null> {
  if (versionMemo && Date.now() - versionMemo.at < VERSION_TTL) return versionMemo.v;
  try {
    const runs = (await sql`select run_id from ingest_runs order by run_id desc limit 1`) as Row[];
    noteVersion(runs[0] ? Number(runs[0].run_id) : null);
    return versionMemo!.v;
  } catch {
    return null;
  }
}

/**
 * The parameters of a request: the query string of a GET, or for a POST a
 * JSON object whose values are the same strings a query string would hold
 * (lists as comma separated strings or as arrays).
 */
export async function requestParams(request: Request): Promise<{ q: URLSearchParams; post: boolean }> {
  if (request.method !== "POST") {
    const q = new URL(request.url).searchParams;
    const excl = q.get("excl");
    if (excl && excl.split(",").length > GET_EXCL_MAX) {
      throw new BadRequest(`more than ${GET_EXCL_MAX} excluded matches: POST the same parameters as JSON instead`);
    }
    return { q, post: false };
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new BadRequest("the POST body must be a JSON object of parameters");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequest("the POST body must be a JSON object of parameters");
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) q.set(key, value.map(String).join(","));
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") q.set(key, String(value));
    else throw new BadRequest(`${key} must be a string, a number or a list`);
  }
  return { q, post: true };
}

const failure = (message: string, status: number) => Response.json({ error: message }, { status, headers: { "Cache-Control": NO_STORE } });

/**
 * Wraps a route so bad input gives a clear 400 and anything else a plain 500
 * (never stored), and so a GET answer whose v= is the current data version is
 * kept by the browser for a day.
 */
export function route<Ctx>(handler: (request: Request, ctx: Ctx) => Promise<Response>) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    try {
      const v = request.method === "GET" ? new URL(request.url).searchParams.get("v") : null;
      // asked at the same time as the handler's own queries, so it adds no wait
      const current = v ? currentVersion() : null;
      const res = await handler(request, ctx);
      if (current && res.status === 200 && res.headers.get("Cache-Control") === CACHE_SHORT && (await current) === v) {
        res.headers.set("Cache-Control", CACHE_VERSIONED);
      }
      return res;
    } catch (error) {
      // Next.js signals "this route must run at request time" by throwing.
      // That is not a failure, so hand it back to Next.js untouched.
      unstable_rethrow(error);
      if (error instanceof BadRequest || error instanceof FilterError) return failure(error.message, 400);
      if (error instanceof NotFound) return failure(error.message, 404);
      console.error(error);
      return failure("Something went wrong on the server.", 500);
    }
  };
}
