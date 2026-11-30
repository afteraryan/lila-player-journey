import { describe, expect, it } from "vitest";
import type { Journey } from "@/lib/data";
import { posAt, routeLength, trailTo } from "@/lib/playback";

/**
 * A journey of two segments: (0,0) at 10 s, (100,0) at 15 s, (100,100) at 20 s, then a gap of more than
 * 60 s, then (500,500) at 100 s and (600,500) at 105 s.
 */
function journey(over: Partial<Journey> = {}): Journey {
  return {
    m: 0,
    j: 1,
    bot: false,
    segs: [
      [0, 0, 100, 0, 100, 100],
      [500, 500, 600, 500],
    ],
    times: [
      [10, 15, 20],
      [100, 105],
    ],
    died: 0,
    firstT: 10,
    lastT: 105,
    fu: 0,
    fv: 0,
    endT: 105,
    endU: 600,
    endV: 500,
    name: "Human",
    id: "",
    ...over,
  };
}

describe("posAt", () => {
  it("gives nothing before the first sample: the player has not appeared yet", () => {
    expect(posAt(journey(), 5)).toBeNull();
  });

  it("moves the player in a straight line between two samples", () => {
    expect(posAt(journey(), 12.5)).toEqual({ u: 50, v: 0, state: "moving" });
    expect(posAt(journey(), 20)).toEqual({ u: 100, v: 100, state: "moving" });
  });

  it("holds the player at the last known spot during a gap between segments", () => {
    expect(posAt(journey(), 50)).toEqual({ u: 100, v: 100, state: "gap" });
  });

  it("marks a player who was not killed as left after the last sample", () => {
    expect(posAt(journey(), 200)).toEqual({ u: 600, v: 500, state: "left" });
  });

  it("shows a killed player dead at the death spot from the death time on", () => {
    const j = journey({ died: 1, endT: 103, endU: 560, endV: 500 });
    expect(posAt(j, 102.5)?.state).toBe("moving");
    expect(posAt(j, 103)).toEqual({ u: 560, v: 500, state: "dead" });
    expect(posAt(j, 500)).toEqual({ u: 560, v: 500, state: "dead" });
  });

  it("holds a killed player at the last sample until a death that comes after it", () => {
    const j = journey({ died: 2, endT: 110, endU: 610, endV: 505 });
    expect(posAt(j, 107)).toEqual({ u: 600, v: 500, state: "gap" });
    expect(posAt(j, 110)).toEqual({ u: 610, v: 505, state: "dead" });
  });
});

describe("trailTo", () => {
  it("is empty before the first sample", () => {
    expect(trailTo(journey(), 5)).toEqual([]);
  });

  it("ends at the interpolated position between two samples", () => {
    expect(trailTo(journey(), 12.5)).toEqual([[0, 0, 50, 0]]);
  });

  it("keeps each segment apart, so the gap is not drawn as a line", () => {
    expect(trailTo(journey(), 102.5)).toEqual([
      [0, 0, 100, 0, 100, 100],
      [500, 500, 550, 500],
    ]);
  });
});

describe("routeLength", () => {
  it("adds up the segments in metres and does not count the jump across a gap", () => {
    // 100 + 100 + 100 map units, and the map is 900 m across its 10000 units
    expect(routeLength(journey(), 900)).toBeCloseTo(27);
  });
});

describe("posAt with a single position sample (no route)", () => {
  const single = (over: Partial<Journey> = {}) => journey({ segs: [], times: [], firstT: 0, lastT: 0, fu: 40, fv: 60, endT: 0, endU: 40, endV: 60, ...over });

  it("holds a player who was later killed at their one spot until the death", () => {
    const j = single({ died: 1, endT: 75, endU: 40, endV: 62 });
    expect(posAt(j, 0)).toEqual({ u: 40, v: 60, state: "gap" });
    expect(posAt(j, 74)).toEqual({ u: 40, v: 60, state: "gap" });
    expect(posAt(j, 75)).toEqual({ u: 40, v: 62, state: "dead" });
  });

  it("gives nothing before the sample", () => {
    expect(posAt(single({ firstT: 10, lastT: 10 }), 5)).toBeNull();
  });

  it("shows a player with no death as gone after the sample", () => {
    expect(posAt(single(), 0)?.state).toBe("gap");
    expect(posAt(single(), 30)).toEqual({ u: 40, v: 60, state: "left" });
  });

  it("has no trail", () => {
    expect(trailTo(single(), 30)).toEqual([]);
  });
});
