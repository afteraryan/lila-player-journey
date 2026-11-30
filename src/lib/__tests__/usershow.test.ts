import { describe, expect, it } from "vitest";
import { inShow, SHOW_ALL, showLabel, showsAll, tickShow, type UShow } from "@/lib/usershow";

/** The Users page's eye menu: which users the table shows besides passing the filters (src/lib/usershow.ts). */
const w = (picked: boolean, A: boolean, B: boolean): UShow => ({ picked, A, B });

describe("the eye menu of the Users page", () => {
  it("unticks the other three when All is ticked, and keeps All ticked when it is clicked again", () => {
    expect(tickShow(w(true, false, true), "all")).toEqual(SHOW_ALL);
    expect(tickShow(SHOW_ALL, "all")).toEqual(SHOW_ALL);
  });
  it("unticks All when one of the three is ticked, and ticks several together", () => {
    const a = tickShow(SHOW_ALL, "A");
    expect(a).toEqual(w(false, true, false));
    expect(showsAll(a)).toBe(false);
    expect(tickShow(a, "picked")).toEqual(w(true, true, false));
  });
  it("ticks All again when the last of the three is unticked", () => {
    expect(showsAll(tickShow(w(false, false, true), "B"))).toBe(true);
    expect(showsAll(tickShow(w(true, false, true), "B"))).toBe(false);
  });
  it("names what is shown", () => {
    expect(showLabel(SHOW_ALL)).toBe("All");
    expect(showLabel(w(true, false, false))).toBe("Selected");
    expect(showLabel(w(false, true, false))).toBe("A");
    expect(showLabel(w(false, true, true))).toBe("A, B");
    expect(showLabel(w(true, true, true))).toBe("Selected, A, B");
  });
  it("shows the union of the ticked sets, and everyone with All", () => {
    expect(inShow(SHOW_ALL, false, undefined)).toBe(true);
    const aSel = w(true, true, false);
    expect(inShow(aSel, true, undefined)).toBe(true);
    expect(inShow(aSel, false, "A")).toBe(true);
    expect(inShow(aSel, false, "B")).toBe(false);
    expect(inShow(aSel, false, undefined)).toBe(false);
    expect(inShow(w(false, false, true), true, "B")).toBe(true);
  });
});
