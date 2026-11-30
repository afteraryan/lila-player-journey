import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyFilter } from "@/lib/filter";

/**
 * Heat grids and tiles (src/lib/heatgrid.ts), loaded through a stubbed fetch so the sums are checked on
 * grids built the way the website builds them. Grids here are 4 by 4 (the server sends 256 by 256), so
 * a cell is 2500 map units and cell centres sit at 1250, 3750, 6250 and 8750.
 */

let heat: typeof import("@/lib/heatgrid");
let fetch: ReturnType<typeof vi.fn>;

const F = emptyFilter("Lockdown");
const V = "3.local";

/** flat gx, gy, count triples of each layer the stub knows */
const LAYERS: Record<string, number[]> = {
  kills: [0, 0, 1, 1, 0, 2, 3, 3, 5],
  loot: [2, 2, 10],
  deaths: [],
};

/** one tile of level 1 (2 by 2 tiles over the map), x 1 and y 0: the top right quarter */
const TILE_1_1_0 = { level: 1, x: 1, y: 0, side: 2, grid: 4, rect: { u0: 5000, v0: 0, u1: 10000, v1: 5000 }, max: 4, total: 7, cells: [0, 0, 3, 1, 1, 4] };

beforeEach(async () => {
  vi.resetModules();
  heat = await import("@/lib/heatgrid");
  fetch = vi.fn(async (url: string) => {
    const u = new URL(url, "https://example.test");
    if (u.pathname === "/api/heatmap/tile") {
      const [level, x, y] = ["level", "x", "y"].map((n) => Number(u.searchParams.get(n)));
      if (level === 1 && x === 1 && y === 0) return Response.json({ map: "Lockdown", layer: "kills", ...TILE_1_1_0 });
      return Response.json({ error: "no such tile in this test" }, { status: 404 });
    }
    const layers = Object.fromEntries((u.searchParams.get("layers") ?? "").split(",").filter((s) => s in LAYERS).map((s) => [s, { max: 0, total: 0, cells: LAYERS[s] }]));
    return Response.json({ map: "Lockdown", grid: 4, matches: 12, layers });
  });
  vi.stubGlobal("fetch", fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const layersAsked = () => fetch.mock.calls.map(([url]) => new URL(url as string, "https://example.test").searchParams.get("layers"));

describe("loadGrids", () => {
  it("asks only for the layers not in memory, in one request", async () => {
    await heat.loadGrids(F, ["loot", "kills"], V);
    await heat.loadGrids(F, ["kills", "deaths"], V);
    await heat.loadGrids(F, ["deaths", "loot", "kills"], V);
    expect(layersAsked()).toEqual(["kills,loot", "deaths"]);
  });

  it("builds each grid with the total and the match count of the answer", async () => {
    const { kills, loot } = await heat.loadGrids(F, ["kills", "loot"], V);
    expect([kills.grid, kills.matches, kills.total]).toEqual([4, 12, 8]);
    expect(loot.total).toBe(10);
  });

  it("forgets the layers of a failed request, so the next load asks again", async () => {
    fetch.mockImplementationOnce(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(heat.loadGrids(F, ["kills"], V)).rejects.toMatchObject({ status: 0 });
    await expect(heat.loadGrids(F, ["kills"], V)).resolves.toHaveProperty("kills");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("peekGrids", () => {
  it("gives nothing until every layer asked for is in memory, then the same object every time", async () => {
    await heat.loadGrids(F, ["kills"], V);
    expect(heat.peekGrids(F, ["kills", "loot"], V)).toBeUndefined();
    await heat.loadGrids(F, ["loot"], V);
    const first = heat.peekGrids(F, ["kills", "loot"], V);
    expect(first && Object.keys(first).sort()).toEqual(["kills", "loot"]);
    expect(heat.peekGrids(F, ["kills", "loot"], V)).toBe(first);
  });
});

describe("cellSum", () => {
  it("sums one cell, a block of cells and the whole grid", async () => {
    const { kills } = await heat.loadGrids(F, ["kills"], V);
    expect(heat.cellSum(kills, 1, 0, 1, 0)).toBe(2);
    expect(heat.cellSum(kills, 0, 0, 1, 1)).toBe(3);
    expect(heat.cellSum(kills, 0, 0, 3, 3)).toBe(kills.total);
  });

  it("clips a range that runs past the edges, and gives 0 for an empty range", async () => {
    const { kills } = await heat.loadGrids(F, ["kills"], V);
    expect(heat.cellSum(kills, -5, -5, 99, 99)).toBe(8);
    expect(heat.cellSum(kills, 2, 0, 1, 0)).toBe(0);
  });
});

describe("boxSum", () => {
  it("counts the cells whose centre is inside the box, edges included", async () => {
    const { kills } = await heat.loadGrids(F, ["kills"], V);
    expect(heat.boxSum(kills, { u0: 0, v0: 0, u1: 2500, v1: 2500 })).toBe(1);
    expect(heat.boxSum(kills, { u0: 1250, v0: 1250, u1: 3750, v1: 3750 })).toBe(3);
  });

  it("leaves out a cell the box overlaps when its centre is outside", async () => {
    const { kills } = await heat.loadGrids(F, ["kills"], V);
    expect(heat.boxSum(kills, { u0: 1300, v0: 0, u1: 3700, v1: 2500 })).toBe(0);
  });
});

describe("tiles", () => {
  it("places a tile's cells at their centres in map units", async () => {
    const t = await heat.loadTile(F, "kills", 1, 1, 0, V);
    expect(Array.from(t.pts)).toEqual([6250, 1250, 3, 8750, 3750, 4]);
  });

  it("tileSum counts the cells whose centre is inside a square, left and top edges included", async () => {
    const t = await heat.loadTile(F, "kills", 1, 1, 0, V);
    expect(heat.tileSum(t, 5000, 0, 5000)).toBe(7);
    expect(heat.tileSum(t, 5000, 0, 2500)).toBe(3);
    expect(heat.tileSum(t, 6250, 1250, 2500)).toBe(3);
    expect(heat.tileSum(t, 3750, 0, 2500)).toBe(0);
  });

  it("asks for a tile once", async () => {
    await heat.loadTile(F, "kills", 1, 1, 0, V);
    await heat.loadTile(F, "kills", 1, 1, 0, V);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("detailFromMemory", () => {
  const quarter = { x0: 2, y0: 0, x1: 3, y1: 1 }; // the four level 2 tiles inside level 1 tile (1, 0)

  it("draws nothing and lists every tile as missing when no tile is in memory", () => {
    const d = heat.detailFromMemory(F, "kills", 2, quarter, V);
    expect(d.patches).toEqual([]);
    expect(d.missing).toEqual([
      [2, 0],
      [2, 1],
      [3, 0],
      [3, 1],
    ]);
  });

  it("fills a missing tile with the part of a coarser tile that holds it", async () => {
    const coarse = await heat.loadTile(F, "kills", 1, 1, 0, V);
    const d = heat.detailFromMemory(F, "kills", 2, quarter, V);
    expect(d.used).toEqual([coarse]);
    expect(d.missing).toHaveLength(4);
    const at = (u0: number, v0: number) => d.patches.find((p) => p.u0 === u0 && p.v0 === v0);
    expect(Array.from(at(5000, 0)!.pts)).toEqual([6250, 1250, 3]);
    expect(Array.from(at(7500, 2500)!.pts)).toEqual([8750, 3750, 4]);
    expect(Array.from(at(7500, 0)!.pts)).toEqual([]);
  });
});
