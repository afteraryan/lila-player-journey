import { describe, expect, it } from "vitest";
import { canonicalQuery, emptyFilter, exclId, filterPairs, FilterError, isMatchLevel, OPEN, parseFilter, parsePick, pickText, plainQuery, type Filter } from "@/lib/filter";

const MATCH_A = "e325a53a-1111-4222-8333-444455556666";
const MATCH_B = "29be90a4-aaaa-4bbb-8ccc-ddddeeeeffff";

const parse = (query: string) => parseFilter(new URLSearchParams(query));

describe("parseFilter", () => {
  it("needs a map", () => {
    expect(() => parse("days=2026-02-10")).toThrow(FilterError);
    expect(() => parse("map=")).toThrow(FilterError);
    expect(() => parse("map=Ambrose%20Valley")).toThrow(FilterError);
  });

  it("gives the empty filter for a map alone", () => {
    expect(parse("map=AmbroseValley")).toEqual(emptyFilter("AmbroseValley"));
  });

  it("ignores every other filter when one match is asked for, and lowercases its id", () => {
    const f = parse(`map=Lockdown&match=${MATCH_A.toUpperCase()}&humans=2-&excl=29be90a4&days=2026-02-10`);
    expect(f).toEqual({ ...emptyFilter("Lockdown"), match: MATCH_A });
  });

  it("rejects a match that is not a full match id", () => {
    expect(() => parse("map=Lockdown&match=e325a53a")).toThrow(FilterError);
  });

  it("sorts days and drops repeats", () => {
    expect(parse("map=Lockdown&days=2026-02-12,2026-02-10,2026-02-12").days).toEqual(["2026-02-10", "2026-02-12"]);
  });

  it("rejects a day that is not written as YYYY-MM-DD", () => {
    expect(() => parse("map=Lockdown&days=10-02-2026")).toThrow(FilterError);
  });

  it("reads a range with an upper end, and one without", () => {
    const f = parse("map=Lockdown&humans=2-10&bots=5-&dur=60-600");
    expect(f.humans).toEqual([2, 10]);
    expect(f.bots).toEqual([5, null]);
    expect(f.dur).toEqual([60, 600]);
  });

  it("rejects a range whose upper end is below its lower end, or that is not lo-hi", () => {
    expect(() => parse("map=Lockdown&humans=10-2")).toThrow(FilterError);
    expect(() => parse("map=Lockdown&bots=five")).toThrow(FilterError);
    expect(() => parse("map=Lockdown&dur=-5")).toThrow(FilterError);
  });

  it("lowercases, sorts and drops repeats in excl, and takes short and full ids", () => {
    const f = parse(`map=Lockdown&excl=E325A53A,${MATCH_B},e325a53a`);
    expect(f.excl).toEqual([MATCH_B, "e325a53a"]);
  });

  it("rejects an excluded id that is neither 8 characters nor a full id", () => {
    expect(() => parse("map=Lockdown&excl=e325a5")).toThrow(FilterError);
  });
});

describe("canonicalQuery", () => {
  it("gives the same query for the same filter whatever the order of the parameters and lists", () => {
    const a = parse("map=GrandRift&excl=e325a53a,29be90a4&dur=60-&days=2026-02-12,2026-02-10&humans=2-10");
    const b = parse("humans=2-10&days=2026-02-10,2026-02-12,2026-02-10&excl=29BE90A4,e325a53a&map=GrandRift&dur=60-");
    expect(canonicalQuery(a, { layers: "kills" }, "3.local")).toBe(canonicalQuery(b, { layers: "kills" }, "3.local"));
  });

  it("writes the filter in the documented order, then the route's own parameters alphabetically, then v", () => {
    const f = parse("map=GrandRift&excl=e325a53a&dur=60-600&bots=0-5&humans=2-&days=2026-02-10");
    expect(canonicalQuery(f, { offset: 500, actor: "bot" }, "3.local")).toBe(
      "map=GrandRift&days=2026-02-10&humans=2-&bots=0-5&dur=60-600&excl=e325a53a&actor=bot&offset=500&v=3.local",
    );
  });

  it("leaves default values out of the query", () => {
    expect(canonicalQuery(parse("map=Lockdown&humans=0-&bots=0-&dur=0-&days=&excl="))).toBe("map=Lockdown");
  });

  it("writes ranges as whole numbers, so 02-010 and 2-10 are the same question", () => {
    expect(canonicalQuery(parse("map=Lockdown&humans=02-010"))).toBe("map=Lockdown&humans=2-10");
  });

  it("keeps only map and match when one match is asked for", () => {
    const f: Filter = { ...emptyFilter("Lockdown"), match: MATCH_A, humans: [2, null], excl: ["29be90a4"] };
    expect(canonicalQuery(f, {}, 7)).toBe(`map=Lockdown&match=${MATCH_A}&v=7`);
  });

  it("leaves out route parameters that are undefined, null or empty", () => {
    expect(canonicalQuery(emptyFilter("Lockdown"), { a: undefined, b: null, c: "", d: 0, e: false })).toBe("map=Lockdown&d=0&e=false");
  });

  it("adds no v when there is no version yet", () => {
    expect(canonicalQuery(emptyFilter("Lockdown"), {}, "")).toBe("map=Lockdown");
    expect(canonicalQuery(emptyFilter("Lockdown"), {})).toBe("map=Lockdown");
  });

  it("keeps commas readable and encodes other special characters", () => {
    expect(canonicalQuery(emptyFilter("Lockdown"), { layers: "kills,killed", user: "a b&c" })).toBe("map=Lockdown&layers=kills,killed&user=a%20b%26c");
  });

  it("gives back the same query when its own output is read again", () => {
    const q = canonicalQuery(parse(`map=Lockdown&days=2026-02-11&bots=1-3&excl=${MATCH_B},e325a53a`));
    expect(canonicalQuery(parse(q))).toBe(q);
  });
});

describe("filterPairs", () => {
  it("lowercases and sorts excluded ids even in a filter that was not read by parseFilter", () => {
    const f: Filter = { ...emptyFilter("Lockdown"), excl: ["E325A53A", "29be90a4", "e325a53a"] };
    expect(filterPairs(f)).toEqual([
      ["map", "Lockdown"],
      ["excl", "29be90a4,e325a53a"],
    ]);
  });
});

describe("isMatchLevel", () => {
  it("is false for a map alone or a map and days", () => {
    expect(isMatchLevel(emptyFilter("Lockdown"))).toBe(false);
    expect(isMatchLevel({ ...emptyFilter("Lockdown"), days: ["2026-02-10"] })).toBe(false);
  });

  it("is true when match, humans, bots, dur or excl is set", () => {
    const base = emptyFilter("Lockdown");
    expect(isMatchLevel({ ...base, match: MATCH_A })).toBe(true);
    expect(isMatchLevel({ ...base, humans: [2, null] })).toBe(true);
    expect(isMatchLevel({ ...base, bots: [0, 5] })).toBe(true);
    expect(isMatchLevel({ ...base, dur: [60, null] })).toBe(true);
    expect(isMatchLevel({ ...base, excl: ["e325a53a"] })).toBe(true);
    expect(isMatchLevel({ ...base, humans: OPEN })).toBe(false);
  });
});

describe("exclId", () => {
  it("uses the first 8 characters when no other match on the map shares them", () => {
    expect(exclId(MATCH_A, [MATCH_A, MATCH_B])).toBe("e325a53a");
  });

  it("uses the full id when another match on the map shares the first 8 characters", () => {
    const twin = "e325a53a-9999-4999-8999-999999999999";
    expect(exclId(MATCH_A, [MATCH_A, twin, MATCH_B])).toBe(MATCH_A);
    expect(exclId(MATCH_B, [MATCH_A, twin, MATCH_B])).toBe("29be90a4");
  });

  it("lowercases the id", () => {
    expect(exclId(MATCH_A.toUpperCase(), [MATCH_A.toUpperCase()])).toBe("e325a53a");
  });
});

describe("parsePick", () => {
  it("reads match id and journey pairs, lowercased, sorted and without repeats", () => {
    expect(parsePick(`E325A53A.3,${MATCH_B}.0,e325a53a.3,e325a53a.10`)).toEqual([
      { id: MATCH_B, j: 0 },
      { id: "e325a53a", j: 10 },
      { id: "e325a53a", j: 3 },
    ]);
  });

  it("rejects an entry without a journey number or with a match id of the wrong length", () => {
    expect(() => parsePick("e325a53a")).toThrow(FilterError);
    expect(() => parsePick("e325a5.1")).toThrow(FilterError);
    expect(() => parsePick("e325a53a.x")).toThrow(FilterError);
  });
});

describe("pickText", () => {
  it("writes each journey as its excluded-style match id and j, sorted and without repeats", () => {
    const twin = "29be90a4-9999-4999-8999-999999999999";
    const ids = [MATCH_A, MATCH_B, twin];
    const text = pickText(
      [
        { matchId: MATCH_B, j: 2 },
        { matchId: MATCH_A, j: 5 },
        { matchId: MATCH_A, j: 5 },
      ],
      ids,
    );
    expect(text).toBe(`${MATCH_B}.2,e325a53a.5`);
  });

  it("gives the same text in any order, and parsePick reads it back unchanged", () => {
    const ids = [MATCH_A, MATCH_B];
    const a = pickText([{ matchId: MATCH_A, j: 1 }, { matchId: MATCH_B, j: 7 }], ids);
    const b = pickText([{ matchId: MATCH_B, j: 7 }, { matchId: MATCH_A, j: 1 }], ids);
    expect(a).toBe(b);
    expect(parsePick(a).map((x) => `${x.id}.${x.j}`).join(",")).toBe(a);
  });
});

describe("plainQuery", () => {
  it("writes a route's own parameters alphabetically, without empty ones, then v", () => {
    expect(plainQuery({ offset: null, limit: 20000, user: "b,a" }, "3.local")).toBe("limit=20000&user=b,a&v=3.local");
  });
});
