import { describe, expect, it } from "vitest";
import { decodeView, defaultShared, encodeView, isDefaultView, linkSelects, type SharedView } from "@/lib/userlink";

/** The Users page's shareable link (src/lib/userlink.ts). Two of the ids share their first 8 characters. */
const IDS = ["e325a53a-1111-4222-8333-444455556666", "e325a53a-9999-4222-8333-444455556666", "0b1c2d3e-aaaa-4bbb-8ccc-ddddeeeeffff", "77777777-aaaa-4bbb-8ccc-ddddeeeeffff"];
const VIEW: SharedView = {
  query: { join: "or", items: [{ id: 1, field: "matches", op: "ge", a: "3", b: "" }, { id: 2, join: "and", items: [{ id: 3, field: "map", op: "played", a: "Lockdown", b: "" }] }] },
  groups: { [IDS[0]]: "A", [IDS[1]]: "B", [IDS[2]]: "B" },
  picked: [IDS[3]],
  show: { picked: true, A: false, B: true },
  sort: { k: "kills", dir: 1 },
  map: "Lockdown",
  mode: "last",
  marks: { kill: false, death: true, loot: true },
  summary: { kills: "median", time: "max", first: "none", "map:Lockdown": "avg" },
};

describe("a link to a Users page view", () => {
  it("gives back the same view, with ids that share a start kept apart", () => {
    const text = encodeView(VIEW, IDS);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeView(text, IDS)).toEqual({ ...VIEW, card: "first" });
  });
  it("leaves out a user the page no longer has", () => {
    const back = decodeView(encodeView(VIEW, IDS), IDS.slice(0, 3));
    expect(back?.picked).toEqual([]);
    expect(Object.keys(back!.groups)).toHaveLength(3);
  });
  it("reads text that is not a view as no view, and a damaged view with defaults", () => {
    expect(decodeView("not a view!", IDS)).toBeNull();
    expect(decodeView(btoa("[1,2]"), IDS)).toBeNull();
    const back = decodeView(btoa(JSON.stringify({ q: 5, a: "x", s: ["kills", 9], m: "Nowhere", k: "1" })), IDS);
    expect(back).toEqual({ query: { join: "and", items: [] }, groups: {}, picked: [], show: { picked: false, A: false, B: false }, sort: { k: "matches", dir: -1 }, map: null, mode: "all", marks: { kill: true, death: true, loot: false }, summary: {}, card: "first" });
  });
  it("reads the summary bar's figures, dropping a column or figure it does not know", () => {
    const text = btoa(JSON.stringify({ f: { kills: "max", time: "sum", user: "sum", nope: "avg", last: "range" } }));
    expect(decodeView(text, IDS)?.summary).toEqual({ kills: "max", last: "range" });
  });
  it("reads a link from before the summary bar with every column at its default", () => {
    const { f: _f, ...old } = JSON.parse(atob(encodeView(VIEW, IDS).replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, unknown>;
    expect(_f).toEqual(VIEW.summary);
    const back = decodeView(btoa(JSON.stringify(old)), IDS);
    expect(back).toEqual({ ...VIEW, summary: {}, card: "first" });
  });
  it("reads a link from before the eye menu: Only selected and grouped is the selected users and both groups", () => {
    // the loot-groups link in INSIGHTS.md has "o": 1
    expect(decodeView(btoa(JSON.stringify({ o: 1 })), IDS)?.show).toEqual({ picked: true, A: true, B: true });
    expect(decodeView(btoa(JSON.stringify({ o: 0 })), IDS)?.show).toEqual({ picked: false, A: false, B: false });
    expect(decodeView(btoa("{}"), IDS)?.show).toEqual({ picked: false, A: false, B: false });
    // a new link's "w" wins
    expect(decodeView(btoa(JSON.stringify({ o: 1, w: "a" })), IDS)?.show).toEqual({ picked: false, A: true, B: false });
    expect(decodeView(btoa(JSON.stringify({ w: "" })), IDS)?.show).toEqual({ picked: false, A: false, B: false });
  });
  it("carries the open journey card, or that it is closed", () => {
    const card = { matchId: "b71aa3c1-0000-4000-8000-000000000000", j: 7 };
    expect(decodeView(encodeView({ ...VIEW, card }, IDS), IDS)).toEqual({ ...VIEW, card });
    expect(decodeView(encodeView({ ...VIEW, card: null }, IDS), IDS)?.card).toBeNull();
  });
  it("reads a link from before the card was in links, or a damaged card, as the first journey's card", () => {
    // the links in INSIGHTS.md have no "c"
    expect(decodeView(encodeView(VIEW, IDS), IDS)?.card).toBe("first");
    for (const c of [1, "x", ["m"], ["m", -1], ["m", 1.5], [5, 2], ["", 2]]) expect(decodeView(btoa(JSON.stringify({ c })), IDS)?.card).toBe("first");
  });
  it("knows the view a new visitor has, which needs no link", () => {
    expect(isDefaultView({ ...defaultShared(), card: null }, IDS)).toBe(true);
    expect(isDefaultView({ ...defaultShared(), card: { matchId: "m", j: 1 } }, IDS)).toBe(false);
    expect(isDefaultView({ ...defaultShared(), show: { picked: false, A: true, B: false }, card: null }, IDS)).toBe(false);
    expect(isDefaultView({ ...defaultShared(), map: "Lockdown", card: null }, IDS)).toBe(false);
    expect(isDefaultView({ ...defaultShared(), picked: [IDS[0]], card: null }, IDS)).toBe(false);
    // an added condition with no value yet is still part of the view
    expect(isDefaultView({ ...defaultShared(), query: { join: "and", items: [{ id: 1, field: "kills", op: "ge", a: "", b: "" }] }, card: null }, IDS)).toBe(false);
    // what a link with nothing in it reads as is the default view
    const back = decodeView(btoa("{}"), IDS)!;
    expect(isDefaultView({ ...back, card: null }, IDS)).toBe(true);
  });
  it("selects the users a link's filter leaves only when the link names no selected or grouped user", () => {
    const filter = { join: "and" as const, items: [{ id: 1, field: "map" as const, op: "played" as const, a: "Lockdown", b: "" }] };
    expect(linkSelects({ ...defaultShared(), query: filter })).toBe(true);
    expect(linkSelects({ ...defaultShared(), query: filter, picked: [IDS[0]] })).toBe(false);
    expect(linkSelects({ ...defaultShared(), query: filter, groups: { [IDS[0]]: "B" } })).toBe(false);
    // no condition, or only conditions with no value: nothing to select by
    expect(linkSelects(defaultShared())).toBe(false);
    expect(linkSelects({ ...defaultShared(), query: { join: "and", items: [{ id: 1, field: "kills", op: "ge", a: "", b: "" }] } })).toBe(false);
  });
});
