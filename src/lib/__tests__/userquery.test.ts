import { describe, expect, it } from "vitest";
import { condWorks, emptyQuery, passesQuery, sanitizeQuery, workingCount, type Cond, type FieldId, type Group, type Op, type Query } from "@/lib/userquery";
import type { User } from "@/lib/users";

/**
 * The Users page's query (src/lib/userquery.ts). The user below played 2 matches on Lockdown and
 * 1 on Ambrose Valley: 3 matches, 5 kills, 7 loot (2.3 per match as shown), 900 s in all
 * (an average of 5:00), first seen 11 Feb and last seen 13 Feb.
 */
const USER: User = {
  id: "e325a53a-1111-4222-8333-444455556666",
  matches: 3,
  days: 2,
  firstDay: "2026-02-11",
  lastDay: "2026-02-13",
  kills: 5,
  loot: 7,
  byPlayer: 1,
  byBot: 1,
  byStorm: 0,
  alive: 1,
  extracted: 1,
  droppedOff: 0,
  fell: 0,
  seconds: 900,
  perMap: { Lockdown: 2, AmbroseValley: 1 },
};

let nextId = 1;
const cond = (field: FieldId, op: Op, a: string, b = ""): Cond => ({ id: nextId++, field, op, a, b });
const group = (join: "and" | "or", ...items: Cond[]): Group => ({ id: nextId++, join, items });
const query = (join: "and" | "or", ...items: (Cond | Group)[]): Query => ({ join, items });
const passes = (...items: (Cond | Group)[]) => passesQuery(query("and", ...items), USER);

describe("passesQuery", () => {
  it("lets everyone through when there is no condition", () => {
    expect(passesQuery(emptyQuery(), USER)).toBe(true);
  });

  it("needs every condition under AND and any one under OR", () => {
    const yes = cond("kills", "ge", "5"),
      no = cond("kills", "gt", "5");
    expect(passesQuery(query("and", yes, no), USER)).toBe(false);
    expect(passesQuery(query("or", yes, no), USER)).toBe(true);
    expect(passesQuery(query("or", no, no), USER)).toBe(false);
  });

  it("evaluates a group with its own join, as one item of the query", () => {
    const yes = cond("kills", "eq", "5"),
      no = cond("kills", "eq", "4");
    expect(passesQuery(query("and", yes, group("or", no, yes)), USER)).toBe(true);
    expect(passesQuery(query("and", yes, group("and", no, yes)), USER)).toBe(false);
  });

  it("ignores a condition with no value and a group with no working condition", () => {
    const no = cond("kills", "eq", "4");
    const blank = cond("kills", "eq", "  ");
    expect(passes(blank)).toBe(true);
    expect(passesQuery(query("or", no, blank), USER)).toBe(false);
    expect(passesQuery(query("or", no, group("and", blank, cond("user", "contains", ""))), USER)).toBe(false);
  });

  it("compares numbers with each operator", () => {
    expect(passes(cond("kills", "ge", "5"))).toBe(true);
    expect(passes(cond("kills", "gt", "5"))).toBe(false);
    expect(passes(cond("kills", "eq", "5"))).toBe(true);
    expect(passes(cond("kills", "ne", "5"))).toBe(false);
    expect(passes(cond("kills", "le", "5"))).toBe(true);
    expect(passes(cond("kills", "lt", "5"))).toBe(false);
  });

  it("treats a missing end of between as no limit on that side", () => {
    expect(passes(cond("kills", "between", "3", "6"))).toBe(true);
    expect(passes(cond("kills", "between", "6", ""))).toBe(false);
    expect(passes(cond("kills", "between", "", "5"))).toBe(true);
  });

  it("reads Avg time as m:ss or as whole minutes, and ignores a value that is not a time", () => {
    expect(passes(cond("time", "eq", "5:00"))).toBe(true);
    expect(passes(cond("time", "eq", "5"))).toBe(true);
    expect(passes(cond("time", "gt", "4.5"))).toBe(true);
    expect(condWorks(cond("time", "eq", "4:75"))).toBe(false);
    expect(condWorks(cond("time", "eq", "1:30:00"))).toBe(false);
  });

  it("compares Avg loot to one decimal, as the table shows it", () => {
    expect(passes(cond("avgLoot", "eq", "2.3"))).toBe(true);
  });

  it("compares dates with is, before, after and between", () => {
    expect(passes(cond("first", "is", "2026-02-11"))).toBe(true);
    expect(passes(cond("first", "before", "2026-02-11"))).toBe(false);
    expect(passes(cond("last", "after", "2026-02-12"))).toBe(true);
    expect(passes(cond("last", "between", "2026-02-10", "2026-02-12"))).toBe(false);
    expect(passes(cond("last", "between", "2026-02-13", ""))).toBe(true);
  });

  it("matches the user id ignoring case: contains anywhere, is the whole id or its first 8 characters", () => {
    expect(passes(cond("user", "contains", "53A-11"))).toBe(true);
    expect(passes(cond("user", "is", "E325A53A"))).toBe(true);
    expect(passes(cond("user", "is", USER.id))).toBe(true);
    expect(passes(cond("user", "is", "e325"))).toBe(false);
  });

  it("checks whether the user played a map or not", () => {
    expect(passes(cond("map", "played", "Lockdown"))).toBe(true);
    expect(passes(cond("map", "played", "GrandRift"))).toBe(false);
    expect(passes(cond("map", "notPlayed", "GrandRift"))).toBe(true);
    expect(condWorks(cond("map", "played", "Atlantis"))).toBe(false);
  });
});

describe("workingCount", () => {
  it("counts the working conditions, those inside groups included", () => {
    const q = query("and", cond("kills", "ge", "1"), cond("kills", "ge", ""), group("or", cond("loot", "ge", "2"), cond("user", "is", "abc")));
    expect(workingCount(q)).toBe(3);
  });
});

describe("sanitizeQuery", () => {
  it("gives an empty query for anything that is not a saved query", () => {
    expect(sanitizeQuery(null)).toEqual(emptyQuery());
    expect(sanitizeQuery("and")).toEqual(emptyQuery());
    expect(sanitizeQuery({ join: "or" })).toEqual(emptyQuery());
  });

  it("drops unknown fields, fixes an operator that does not fit the field and keeps values as strings", () => {
    const q = sanitizeQuery({
      join: "or",
      items: [
        { field: "kills", op: "contains", a: 5, b: null },
        { field: "shoeSize", op: "eq", a: "42" },
      ],
    });
    expect(q).toEqual({ join: "or", items: [{ id: 1, field: "kills", op: "ge", a: "5", b: "" }] });
  });

  it("keeps one level of groups, drops a group nested deeper and a group left empty", () => {
    const q = sanitizeQuery({
      join: "nonsense",
      items: [
        { join: "or", items: [{ field: "loot", op: "gt", a: "1", b: "" }, { join: "and", items: [{ field: "kills", op: "eq", a: "1" }] }] },
        { join: "and", items: [{ field: "nope" }] },
      ],
    });
    expect(q).toEqual({ join: "and", items: [{ id: 1, join: "or", items: [{ id: 2, field: "loot", op: "gt", a: "1", b: "" }] }] });
  });

  it("cuts values to 64 characters", () => {
    const q = sanitizeQuery({ items: [{ field: "user", op: "contains", a: "x".repeat(100), b: "" }] });
    expect((q.items[0] as Cond).a).toHaveLength(64);
  });
});
