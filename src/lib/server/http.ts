import { unstable_rethrow } from "next/navigation";
import { FilterError, GET_EXCL_MAX } from "@/lib/filter";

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
 * The data only changes when the ingest script runs, so answers can be kept:
 * Vercel's network serves a stored answer for an hour, then keeps serving it
 * for up to a day while it fetches a fresh one in the background. Most visits
 * therefore never reach the function or the database.
 */
const CACHE = "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400";

/**
 * Sends JSON. GET answers get the caching header above. POST answers (the
 * variant for filters too long for a URL) are never stored. `canonical` is
 * the canonical query of the question, sent back in a header so a client can
 * check it builds the same URL.
 */
export function json(data: unknown, opts: { post?: boolean; canonical?: string } = {}): Response {
  const headers: Record<string, string> = { "Cache-Control": opts.post ? "no-store" : CACHE };
  if (opts.canonical) headers["X-Canonical-Query"] = opts.canonical;
  return Response.json(data, { headers });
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

/** Wraps a route so bad input gives a clear 400 and anything else a plain 500. */
export function route<Ctx>(handler: (request: Request, ctx: Ctx) => Promise<Response>) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await handler(request, ctx);
    } catch (error) {
      // Next.js signals "this route must run at request time" by throwing.
      // That is not a failure, so hand it back to Next.js untouched.
      unstable_rethrow(error);
      if (error instanceof BadRequest || error instanceof FilterError) {
        return Response.json({ error: error.message }, { status: 400 });
      }
      if (error instanceof NotFound) {
        return Response.json({ error: error.message }, { status: 404 });
      }
      console.error(error);
      return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
    }
  };
}
