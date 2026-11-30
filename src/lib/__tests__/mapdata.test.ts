import { describe, expect, it } from "vitest";
import type { Meta } from "@/lib/data";
import { boxListOf, cellsOf, countsOf, endsOf, eventsOf, routesOf, sumCounts, tileRect, type ApiCounts, type ApiEvents, type ApiJourneys, type ApiPaths } from "@/lib/mapdata";

/**
 * Answers point at matches by an index into their own matchIds; the website points at them by Match.k,
 * the match's place in its map's list. Here match "a" is k 7 and match "b" is k 2; "gone" is not in the
 * match tables, so its rows are dropped.
 */
const meta = { byId: new Map([["a", { k: 7 }], ["b", { k: 2 }]]) } as unknown as Meta;
const matchIds = ["a", "gone", "b"];
const listed = { map: "Lockdown", total: 0, cap: 0, complete: true, matchIds };

describe("endsOf", () => {
  it("reads rows by column name and points them at the match's place in the map's list", () => {
    const a: ApiJourneys = {
      ...listed,
      counts: { human: { journeys: 0, alive: 0 }, bot: { journeys: 0, alive: 0 } },
      columns: ["samples", "m", "j", "bot", "died", "firstT", "lastT", "firstU", "firstV", "endU", "endV"],
      rows: [
        [12, 2, 4, 1, 2, 5, 300, 100, 200, 900, 800],
        [3, 1, 9, 0, 0, 0, 10, 0, 0, 0, 0],
      ],
    };
    expect(endsOf(meta, a)).toEqual([{ m: 2, j: 4, bot: true, died: 2, firstT: 5, lastT: 300, fu: 100, fv: 200, endU: 900, endV: 800, samples: 12 }]);
  });
});

describe("routesOf", () => {
  it("takes the first sample's time as the route's start, and 0 for a route with no samples", () => {
    const a: ApiPaths = {
      ...listed,
      offset: 0,
      limit: 500,
      next: null,
      columns: ["m", "j", "bot", "segs", "times"],
      rows: [
        [0, 1, 0, [[1, 2, 3, 4]], [[15, 20]]],
        [2, 3, 1, [], []],
      ],
    };
    expect(routesOf(meta, a).map((r) => [r.m, r.j, r.bot, r.firstT])).toEqual([
      [7, 1, false, 15],
      [2, 3, true, 0],
    ]);
  });
});

describe("eventsOf", () => {
  it("names the group, reads a missing count as 1 and drops rows of unknown matches", () => {
    const a: ApiEvents = {
      ...listed,
      columns: ["m", "t", "g", "otherHuman", "bot", "u", "v", "j", "n"],
      rows: [
        [0, 30, 0, 1, 0, 10, 20, 4, 0],
        [1, 31, 3, 0, 0, 10, 20, 5, 2],
        [2, 32, 3, 0, 1, 11, 21, 6, 3],
      ],
    };
    expect(eventsOf(meta, a)).toEqual([
      { m: 7, t: 30, g: "kill", otherHuman: true, bot: false, u: 10, v: 20, j: 4, n: 1, other: null },
      { m: 2, t: 32, g: "loot", otherHuman: false, bot: true, u: 11, v: 21, j: 6, n: 3, other: null },
    ]);
  });

  it("gives no events for an answer that was grouped into cells", () => {
    expect(eventsOf(meta, { map: "Lockdown", total: 90000, cap: 25000, complete: false, cells: [] })).toEqual([]);
  });
});

describe("cellsOf", () => {
  it("reads the cells of a grouped answer and marks them as cells", () => {
    const a: ApiEvents = { map: "Lockdown", total: 9, cap: 5, complete: false, cellColumns: ["g", "bot", "u", "v", "n", "rows"], cells: [[1, 1, 500, 600, 9, 4]] };
    expect(cellsOf(a)).toEqual([{ u: 500, v: 600, n: 9, rows: 4, g: "death", bot: true, cell: true }]);
  });
});

describe("boxListOf", () => {
  it("keeps the order of the answer and drops rows of unknown matches", () => {
    const a = { ...listed, columns: ["m", "j", "t"], rows: [[2, 5, 40], [1, 6, 41], [0, 1, 42]] };
    expect(boxListOf(meta, a)).toEqual([
      { m: 2, j: 5, t: 40 },
      { m: 7, j: 1, t: 42 },
    ]);
  });
});

describe("countsOf and sumCounts", () => {
  const a: ApiCounts = {
    map: "Lockdown",
    zones: 4,
    areaH: 6,
    areaB: 9,
    columns: ["m", "kills", "loot"],
    rows: [
      [0, 3, 1],
      [1, 50, 50],
      [2, 5, 0],
    ],
    matchIds,
  };

  it("puts each match's counts at its place in the map's list", () => {
    const c = countsOf(meta, a, 8);
    expect(Array.from(c.byMatch.kills)).toEqual([0, 0, 5, 0, 0, 0, 0, 3]);
  });

  it("sums the counts of the chosen matches only and copies the map-wide numbers", () => {
    const c = countsOf(meta, a, 8);
    expect(sumCounts(c, [7, 2])).toEqual({ kills: 8, loot: 1, zones: 4, areaH: 6, areaB: 9 });
    expect(sumCounts(c, [2])).toEqual({ kills: 5, loot: 0, zones: 4, areaH: 6, areaB: 9 });
  });

  it("ignores a match whose place is past the end of the list", () => {
    expect(Array.from(countsOf(meta, a, 3).byMatch.kills)).toEqual([0, 0, 5]);
  });
});

describe("tileRect", () => {
  it("is null below zoom 2, where the map-wide answer is used", () => {
    expect(tileRect({ u0: 3000, v0: 3000, u1: 4000, v1: 4000 }, 1.9)).toBeNull();
  });

  it("widens the view to whole tiles that halve in size with every doubling of the zoom", () => {
    // zoom 2 is level 1: tiles of 10000 / 4 = 2500 units
    expect(tileRect({ u0: 3000, v0: 3000, u1: 4000, v1: 4000 }, 2)).toEqual({ u0: 2500, v0: 2500, u1: 5000, v1: 5000 });
    // zoom 4 is level 2: tiles of 1250 units
    expect(tileRect({ u0: 3000, v0: 3000, u1: 4000, v1: 4000 }, 4)).toEqual({ u0: 2500, v0: 2500, u1: 5000, v1: 5000 });
    expect(tileRect({ u0: 3800, v0: 3000, u1: 4000, v1: 4000 }, 4)).toEqual({ u0: 3750, v0: 2500, u1: 5000, v1: 5000 });
  });

  it("gives the same rectangle for a small pan, so no new request is needed", () => {
    expect(tileRect({ u0: 3100, v0: 3050, u1: 4100, v1: 4050 }, 2)).toEqual(tileRect({ u0: 3000, v0: 3000, u1: 4000, v1: 4000 }, 2));
  });

  it("keeps the rectangle inside the map", () => {
    expect(tileRect({ u0: -300, v0: 9000, u1: 1000, v1: 10400 }, 2)).toEqual({ u0: 0, v0: 7500, u1: 2500, v1: 10000 });
  });

  it("is null when the widened view covers the whole map", () => {
    expect(tileRect({ u0: 100, v0: 100, u1: 9900, v1: 9900 }, 3)).toBeNull();
  });
});
