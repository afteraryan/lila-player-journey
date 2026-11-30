import { describe, expect, it } from "vitest";
import { cleanSummary, compute, dayNum, defaultFig, FIGS, figOf, figText, kindOf } from "@/lib/usersummary";

/** The Users table's summary bar (src/lib/usersummary.ts). */
describe("the figures of a column", () => {
  it("knows each column's kind, and that User and the strip have none", () => {
    expect(kindOf("matches")).toBe("count");
    expect(kindOf("map:Lockdown")).toBe("count");
    expect(kindOf("time")).toBe("mean");
    expect(kindOf("first")).toBe("date");
    expect(kindOf("user")).toBeNull();
    expect(kindOf("strip")).toBeNull();
    expect(kindOf("map:Nowhere")).toBeNull();
  });
  it("leaves Sum out of the average columns and keeps dates to earliest, latest and range", () => {
    expect(FIGS.mean).not.toContain("sum");
    expect(FIGS.count).toContain("sum");
    expect(FIGS.date).toEqual(["none", "earliest", "latest", "range"]);
  });
  it("defaults to sum for counts, average for averages, earliest first seen and latest last seen", () => {
    expect(defaultFig("kills")).toBe("sum");
    expect(defaultFig("avgLoot")).toBe("avg");
    expect(defaultFig("first")).toBe("earliest");
    expect(defaultFig("last")).toBe("latest");
    expect(defaultFig("user")).toBe("none");
  });
  it("uses a choice that fits the column, and the default for one that does not", () => {
    expect(figOf("kills", { kills: "median" })).toBe("median");
    expect(figOf("kills", { kills: "none" })).toBe("none");
    expect(figOf("time", { time: "sum" })).toBe("avg");
    expect(figOf("first", {})).toBe("earliest");
  });
});

describe("compute", () => {
  const xs = [4, 1, 3, 2];
  it("works out each figure", () => {
    expect(compute("sum", xs)).toBe(10);
    expect(compute("avg", xs)).toBe(2.5);
    expect(compute("min", xs)).toBe(1);
    expect(compute("max", xs)).toBe(4);
    expect(compute("range", xs)).toBe(3);
    expect(compute("earliest", xs)).toBe(1);
    expect(compute("latest", xs)).toBe(4);
    expect(compute("sd", [2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
  });
  it("takes the middle of an odd count and the mean of the two middles of an even one", () => {
    expect(compute("median", [5, 1, 3])).toBe(3);
    expect(compute("median", xs)).toBe(2.5);
    expect(xs).toEqual([4, 1, 3, 2]);
  });
  it("gives no value for an empty list or None", () => {
    expect(compute("sum", [])).toBeNull();
    expect(compute("median", [])).toBeNull();
    expect(compute("none", xs)).toBeNull();
  });
});

describe("figText", () => {
  it("writes a figure the way the column's cells are written", () => {
    expect(figText("kills", "sum", 12345)).toBe("12,345");
    expect(figText("kills", "avg", 2)).toBe("2.0");
    expect(figText("kills", "median", 2.5)).toBe("2.5");
    expect(figText("time", "avg", 125.7)).toBe("2:05");
    expect(figText("avgLoot", "max", 3.14)).toBe("3.1");
    expect(figText("first", "earliest", dayNum("2026-02-10"))).toBe("10 Feb");
    expect(figText("last", "range", 1)).toBe("1 day");
    expect(figText("last", "range", 4)).toBe("4 days");
    expect(figText("kills", "sum", null)).toBe("");
  });
});

describe("cleanSummary", () => {
  it("keeps known columns with figures they allow and drops the rest", () => {
    expect(cleanSummary({ kills: "median", time: "sum", first: "latest", user: "sum", strip: "none", "map:Lockdown": "none", days: 3, nope: "avg" })).toEqual({ kills: "median", first: "latest", "map:Lockdown": "none" });
    expect(cleanSummary(null)).toEqual({});
    expect(cleanSummary(["sum"])).toEqual({});
  });
});
