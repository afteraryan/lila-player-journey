import { describe, expect, it } from "vitest";
import { around, Boxes, groupPoints, iconBox, place, spread, type Box, type Placed } from "@/lib/cluster";

describe("groupPoints", () => {
  const pt = (u: number, v: number, n = 1) => ({ u, v, n });

  it("merges points within R pixels into one group at their average, weighted by count", () => {
    const groups = groupPoints([pt(0, 0, 1), pt(6, 0, 3)], 1, 10);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ x: 4.5, y: 0, n: 4, one: null });
  });

  it("keeps points further apart than R as separate groups, each holding its one row", () => {
    const a = pt(0, 0),
      b = pt(11, 0);
    const groups = groupPoints([a, b], 1, 10);
    expect(groups.map((g) => g.one)).toEqual([a, b]);
  });

  it("measures distance in pixels, so zooming in splits a group", () => {
    const list = [pt(0, 0), pt(6, 0)];
    expect(groupPoints(list, 1, 10)).toHaveLength(1);
    expect(groupPoints(list, 2, 10)).toHaveLength(2);
  });

  it("puts a point into the nearest group when two are within reach", () => {
    const groups = groupPoints([pt(0, 0), pt(15, 0), pt(9, 0)], 1, 10);
    expect(groups.map((g) => g.n)).toEqual([1, 2]);
  });
});

describe("spread", () => {
  const icon = (x: number, y: number, s = 20): Placed => ({ x, y, ox: x, oy: y, s });

  it("leaves a single icon where it is", () => {
    const a = icon(100, 100);
    spread([a]);
    expect([a.x, a.y]).toEqual([100, 100]);
  });

  it("leaves icons that do not overlap where they are", () => {
    const items = [icon(0, 0), icon(50, 0)];
    spread(items);
    expect(items.map((a) => [a.x, a.y])).toEqual([
      [0, 0],
      [50, 0],
    ]);
  });

  it("pushes two icons on the same spot apart by the same amount in opposite directions", () => {
    const [a, b] = [icon(100, 100), icon(100, 100)];
    spread([a, b]);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(15);
    expect(a.x + b.x).toBeCloseTo(200);
    expect(a.y + b.y).toBeCloseTo(200);
  });

  it("never moves an icon more than max pixels from where its events are", () => {
    const items = Array.from({ length: 12 }, () => icon(100, 100));
    spread(items, 5);
    for (const a of items) expect(Math.hypot(a.x - a.ox, a.y - a.oy)).toBeLessThanOrEqual(5 + 1e-9);
  });
});

describe("Boxes", () => {
  it("measures the covered area of a box, times the weight of what covers it", () => {
    const boxes = new Boxes([[0, 0, 10, 10, 1]]);
    expect(boxes.covered([5, 5, 10, 10, 1])).toBe(25);
    boxes.add([0, 0, 10, 10, 2]);
    expect(boxes.covered([5, 5, 10, 10, 1])).toBe(25 + 50);
  });

  it("counts boxes that only touch at an edge as not covering", () => {
    expect(new Boxes([[0, 0, 10, 10, 1]]).covered([10, 0, 10, 10, 1])).toBe(0);
  });

  it("counts a box once even when it spans several grid cells", () => {
    const boxes = new Boxes([[0, 0, 200, 200, 1]]);
    expect(boxes.covered([40, 40, 20, 20, 1])).toBe(400);
    expect(boxes.covered([0, 0, 200, 200, 1])).toBe(200 * 200);
  });
});

describe("place", () => {
  it("takes the first offered spot that touches nothing, and adds the label to the boxes", () => {
    const boxes = new Boxes();
    const spots: [number, number][] = [
      [0, 0],
      [100, 0],
    ];
    expect(place(boxes, 50, 50, 20, 10, spots, 1)).toEqual([40, 45, 20, 10, 1]);
    // the first spot is now taken by that label, so the next label goes to the second spot
    expect(place(boxes, 50, 50, 20, 10, spots, 1)).toEqual([140, 45, 20, 10, 1]);
  });

  it("takes the spot that covers least when none is free", () => {
    const boxes = new Boxes([
      [0, 0, 20, 20, 1],
      [100, 0, 4, 20, 1],
    ]);
    const spots: [number, number][] = [
      [10, 10],
      [102, 10],
    ];
    expect(place(boxes, 0, 0, 20, 20, spots, 1)).toEqual([92, 0, 20, 20, 1]);
  });
});

describe("around", () => {
  it("offers eight spots, the upper right one first", () => {
    const spots = around(20, 40, 12);
    expect(spots).toHaveLength(8);
    const [dx, dy] = spots[0];
    expect(dx).toBeGreaterThan(0);
    expect(dy).toBeLessThan(0);
  });

  it("puts the spots straight right, below, above and left of the icon clear of it", () => {
    const s = 20,
      w = 40,
      h = 12;
    const boxes = new Boxes([iconBox({ x: 0, y: 0, ox: 0, oy: 0, s })]);
    const sides = around(s, w, h).filter(([dx, dy]) => dx === 0 || dy === 0);
    expect(sides).toHaveLength(4);
    for (const [dx, dy] of sides) {
      const label: Box = [dx - w / 2, dy - h / 2, w, h, 1];
      expect(boxes.covered(label)).toBe(0);
    }
  });
});
