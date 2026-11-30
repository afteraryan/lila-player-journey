import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET_EXCL_MAX } from "@/lib/filter";

/**
 * The server half of "Answers are kept in the browser for a day" (DECISIONS.md, docs/API.md "Caching"):
 * a GET whose v= is the current data version is kept a day, anything else a minute, and POST and error
 * answers are never stored. The database is replaced by a stub that reports ingest run 3.
 */

const { sql } = vi.hoisted(() => ({ sql: vi.fn() }));
vi.mock("@/lib/server/db", () => ({ sql }));

const DAY = "public, max-age=86400, s-maxage=3600, stale-while-revalidate=86400";
const MINUTE = "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400";

let http: typeof import("@/lib/server/http");

beforeEach(async () => {
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_test");
  sql.mockReset();
  sql.mockResolvedValue([{ run_id: 3 }]);
  // a fresh module: the deployment id is read on import, and the current version is remembered for a minute
  vi.resetModules();
  http = await import("@/lib/server/http");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const okRoute = () => http.route(async () => http.json({ ok: true }));
const get = (query: string) => new Request(`https://example.test/api/heatmap?${query}`);

describe("route caching headers", () => {
  it("keeps a GET under the current version a day", async () => {
    const res = await okRoute()(get("map=Lockdown&v=3.dpl_test"), {});
    expect(res.headers.get("Cache-Control")).toBe(DAY);
  });

  it("keeps a GET under an older ingest a minute", async () => {
    const res = await okRoute()(get("map=Lockdown&v=2.dpl_test"), {});
    expect(res.headers.get("Cache-Control")).toBe(MINUTE);
  });

  it("keeps a GET under the current ingest but an older deployment a minute", async () => {
    const res = await okRoute()(get("map=Lockdown&v=3.dpl_before"), {});
    expect(res.headers.get("Cache-Control")).toBe(MINUTE);
  });

  it("keeps a GET without v a minute and does not ask the database for the version", async () => {
    const res = await okRoute()(get("map=Lockdown"), {});
    expect(res.headers.get("Cache-Control")).toBe(MINUTE);
    expect(sql).not.toHaveBeenCalled();
  });

  it("keeps a GET a minute when the version cannot be read", async () => {
    sql.mockRejectedValue(new Error("database asleep"));
    const res = await okRoute()(get("map=Lockdown&v=3.dpl_test"), {});
    expect(res.headers.get("Cache-Control")).toBe(MINUTE);
  });

  it("asks the database for the version once a minute, not on every request", async () => {
    const handler = okRoute();
    await handler(get("map=Lockdown&v=3.dpl_test"), {});
    await handler(get("map=GrandRift&v=3.dpl_test"), {});
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("never stores a POST answer", async () => {
    const handler = http.route(async () => http.json({ ok: true }, { post: true }));
    const res = await handler(new Request("https://example.test/api/heatmap", { method: "POST", body: "{}" }), {});
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("turns bad input into a 400, an unknown thing into a 404 and anything else into a 500, none of them stored", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = (error: Error) => http.route(async () => Promise.reject(error))(get("map=Lockdown&v=3.dpl_test"), {});

    const bad = await failing(new http.BadRequest("cap must be a whole number"));
    expect([bad.status, await bad.json(), bad.headers.get("Cache-Control")]).toEqual([400, { error: "cap must be a whole number" }, "no-store"]);

    const missing = await failing(new http.NotFound("No map with that id."));
    expect([missing.status, missing.headers.get("Cache-Control")]).toEqual([404, "no-store"]);

    const broken = await failing(new Error("connection reset"));
    expect([broken.status, await broken.json(), broken.headers.get("Cache-Control")]).toEqual([500, { error: "Something went wrong on the server." }, "no-store"]);
  });
});

describe("json", () => {
  it("sends the canonical query back on a GET answer only, never on a POST answer", () => {
    expect(http.json({}, { canonical: "map=Lockdown" }).headers.get("X-Canonical-Query")).toBe("map=Lockdown");
    expect(http.json({}, { canonical: "map=Lockdown", post: true }).headers.get("X-Canonical-Query")).toBeNull();
  });
});

describe("requestParams", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i.toString(16).padStart(8, "0")).join(",");

  it(`takes a GET with up to ${GET_EXCL_MAX} excluded ids and refuses one with more`, async () => {
    await expect(http.requestParams(get(`map=Lockdown&excl=${ids(GET_EXCL_MAX)}`))).resolves.toMatchObject({ post: false });
    await expect(http.requestParams(get(`map=Lockdown&excl=${ids(GET_EXCL_MAX + 1)}`))).rejects.toThrow(http.BadRequest);
  });

  it("reads a POST body of strings, numbers and lists as the query string a GET would carry", async () => {
    const body = { map: "Lockdown", excl: ["e325a53a", "29be90a4"], cap: 5000, layers: "kills,killed", days: null };
    const { q, post } = await http.requestParams(new Request("https://example.test/api/heatmap", { method: "POST", body: JSON.stringify(body) }));
    expect(post).toBe(true);
    expect(q.toString()).toBe("map=Lockdown&excl=e325a53a%2C29be90a4&cap=5000&layers=kills%2Ckilled");
  });

  it("refuses a POST body that is not a JSON object of plain values", async () => {
    const post = (body: string) => http.requestParams(new Request("https://example.test/api/heatmap", { method: "POST", body }));
    await expect(post("not json")).rejects.toThrow(http.BadRequest);
    await expect(post("[1, 2]")).rejects.toThrow(http.BadRequest);
    await expect(post('{"map": {"id": "Lockdown"}}')).rejects.toThrow(http.BadRequest);
  });
});
