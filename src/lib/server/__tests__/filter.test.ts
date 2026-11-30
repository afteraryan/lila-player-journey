import { describe, expect, it } from "vitest";
import { routeUrl } from "@/lib/api";
import { canonicalQuery, emptyFilter, FilterError, parseFilter, pickText, PICK_GET_MAX, PICK_MAX, type Filter } from "@/lib/filter";
import { canonicalOf, dayLevel, pickParam, readFilter } from "@/lib/server/filter";
import { BadRequest } from "@/lib/server/http";

/**
 * The website builds a URL with canonicalQuery; the server reads it back with readFilter and answers
 * with canonicalOf in X-Canonical-Query. Both must agree, or the same question gets two cache keys.
 */

const MATCH = "e325a53a-1111-4222-8333-444455556666";

/** what the server sees for a URL the website built */
function serverSide(url: string, route: Record<string, string | number>) {
  const q = new URL(url, "https://example.test").searchParams;
  return canonicalOf(readFilter(q), q, route);
}

const filters: [string, Filter][] = [
  ["a map alone", emptyFilter("AmbroseValley")],
  ["one match", { ...emptyFilter("Lockdown"), match: MATCH }],
  [
    "every filter at once",
    { ...emptyFilter("GrandRift"), days: ["2026-02-10", "2026-02-13"], humans: [2, null], bots: [0, 5], dur: [60, 600], excl: ["29be90a4", MATCH] },
  ],
];

describe("the server's canonical query", () => {
  it.each(filters)("is the query the website built, for %s", (_name, f) => {
    const route = { layers: "kills,killed", cap: 5000 };
    const url = routeUrl("heatmap", f, route, "3.local");
    expect(serverSide(url, route)).toBe(canonicalQuery(f, route, "3.local"));
    expect(url).toBe(`/api/heatmap?${serverSide(url, route)}`);
  });

  it("is the same for a hand-written query with the parameters in another order", () => {
    const route = { actor: "bot" };
    const messy = `/api/events?v=3.local&actor=bot&excl=29BE90A4&humans=2-&map=Lockdown`;
    const f = parseFilter(new URLSearchParams("map=Lockdown&humans=2-&excl=29be90a4"));
    expect(serverSide(messy, route)).toBe(canonicalQuery(f, route, "3.local"));
  });

  it("puts the legacy from and to among the route's own parameters when either is given", () => {
    expect(serverSide("/api/events?map=Lockdown&from=2026-02-11", { actor: "all" })).toBe("map=Lockdown&actor=all&from=2026-02-11&to=9999-12-31");
  });
});

describe("readFilter", () => {
  it("reads the shared filter exactly as the website's parseFilter does, plus open legacy dates", () => {
    const q = new URLSearchParams("map=Lockdown&days=2026-02-12,2026-02-10&bots=1-&excl=e325a53a");
    expect(readFilter(q)).toEqual({ ...parseFilter(q), from: "0001-01-01", to: "9999-12-31" });
  });
});

describe("dayLevel", () => {
  const read = (query: string) => readFilter(new URLSearchParams(query));

  it("is true when only the map and days are set, so per-day tables can answer", () => {
    expect(dayLevel(read("map=Lockdown&days=2026-02-10"))).toBe(true);
  });

  it("is false for a match-level filter or a legacy date range", () => {
    expect(dayLevel(read("map=Lockdown&humans=2-"))).toBe(false);
    expect(dayLevel(read("map=Lockdown&to=2026-02-12"))).toBe(false);
  });
});

describe("pickParam", () => {
  /** n journeys of n different made-up matches, written as the website writes them */
  const picks = (n: number) => Array.from({ length: n }, (_, i) => `${i.toString(16).padStart(8, "0")}.0`).join(",");
  const read = (pick: string, post = false) => pickParam(new URLSearchParams({ pick }), post);

  it("is null when nothing is picked", () => {
    expect(pickParam(new URLSearchParams("map=Lockdown"), false)).toBeNull();
    expect(read("")).toBeNull();
  });

  it("gives back the same text the website built with pickText", () => {
    const ids = [MATCH, "29be90a4-aaaa-4bbb-8ccc-ddddeeeeffff"];
    const text = pickText([{ matchId: ids[1], j: 4 }, { matchId: MATCH, j: 0 }, { matchId: MATCH, j: 12 }], ids);
    expect(read(text)?.text).toBe(text);
    expect(read(text)).toMatchObject({ ids: ["29be90a4", "e325a53a", "e325a53a"], js: [4, 0, 12] });
  });

  it(`takes up to ${PICK_GET_MAX} journeys in a GET and asks for a POST above that`, () => {
    expect(read(picks(PICK_GET_MAX))?.ids).toHaveLength(PICK_GET_MAX);
    expect(() => read(picks(PICK_GET_MAX + 1))).toThrow(BadRequest);
  });

  it(`takes up to ${PICK_MAX} journeys in a POST and no more`, () => {
    expect(read(picks(PICK_MAX), true)?.ids).toHaveLength(PICK_MAX);
    expect(() => read(picks(PICK_MAX + 1), true)).toThrow(BadRequest);
  });

  it("rejects a badly written entry", () => {
    expect(() => read("e325a53a")).toThrow(FilterError);
  });
});
