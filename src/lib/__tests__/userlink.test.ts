import { describe, expect, it } from "vitest";
import { decodeView, encodeView, type SharedView } from "@/lib/userlink";

/** The Users page's shareable link (src/lib/userlink.ts). Two of the ids share their first 8 characters. */
const IDS = ["e325a53a-1111-4222-8333-444455556666", "e325a53a-9999-4222-8333-444455556666", "0b1c2d3e-aaaa-4bbb-8ccc-ddddeeeeffff", "77777777-aaaa-4bbb-8ccc-ddddeeeeffff"];
const VIEW: SharedView = {
  query: { join: "or", items: [{ id: 1, field: "matches", op: "ge", a: "3", b: "" }, { id: 2, join: "and", items: [{ id: 3, field: "map", op: "played", a: "Lockdown", b: "" }] }] },
  groups: { [IDS[0]]: "A", [IDS[1]]: "B", [IDS[2]]: "B" },
  picked: [IDS[3]],
  only: true,
  sort: { k: "kills", dir: 1 },
  map: "Lockdown",
  mode: "last",
  marks: { kill: false, death: true, loot: true },
};

describe("a link to a Users page view", () => {
  it("gives back the same view, with ids that share a start kept apart", () => {
    const text = encodeView(VIEW, IDS);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeView(text, IDS)).toEqual(VIEW);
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
    expect(back).toEqual({ query: { join: "and", items: [] }, groups: {}, picked: [], only: false, sort: { k: "matches", dir: -1 }, map: null, mode: "all", marks: { kill: true, death: true, loot: false } });
  });
});
