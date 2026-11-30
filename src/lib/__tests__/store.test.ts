import { describe, expect, it } from "vitest";
import { usersFrom } from "@/lib/store";

/** The Users page's saved choices read back (src/lib/store.ts). */
describe("the Users page's saved choices", () => {
  it("reads Only selected and grouped, saved before the eye menu, as the selected users and both groups", () => {
    expect(usersFrom({ only: true }).show).toEqual({ picked: true, A: true, B: true });
    expect(usersFrom({ only: false }).show).toEqual({ picked: false, A: false, B: false });
  });
  it("reads the eye menu's choices, and anything of the wrong shape as not ticked", () => {
    expect(usersFrom({ show: { picked: false, A: true, B: false } }).show).toEqual({ picked: false, A: true, B: false });
    expect(usersFrom({ show: { picked: "yes", A: 1, B: true } }).show).toEqual({ picked: false, A: false, B: true });
  });
  it("keeps the Compare part folded unless it was unfolded", () => {
    expect(usersFrom({}).compare).toBe(false);
    expect(usersFrom({ compare: true }).compare).toBe(true);
    expect(usersFrom({ compare: "yes" }).compare).toBe(false);
  });
});
