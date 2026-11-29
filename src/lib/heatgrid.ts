/**
 * Heat grids from /api/heatmap, kept in memory one layer at a time.
 *
 * A grid is the server's 256 by 256 counts for one layer and one filter. Each layer is kept under its own
 * key, so a question for several layers asks only for the ones not yet in memory (or on their way), in one
 * request. That is how the "Selected area" card works: the first box asks for the five layers not on screen,
 * and every later box, resize or layer switch is answered from memory.
 */
import { askRoute, asked, keep, peek, prefetch, remember, routeUrl, type ApiHeat, type ApiHeatTile } from "./api";
import { canonicalQuery, type Filter } from "./filter";
import type { HeatPatch } from "./heat";

export interface Grid {
  /** cells per side */
  grid: number;
  /** matches the filter keeps, for "per match" numbers */
  matches: number;
  total: number;
  /** counts, row by row: dense[gy * grid + gx] */
  dense: Float32Array;
  /** sums of the counts above and to the left, (grid + 1) per side, for the sum inside any box at once */
  integral: Float64Array;
}

function gridOf(a: ApiHeat, spec: string): Grid {
  const g = a.grid;
  const dense = new Float32Array(g * g);
  const layer = a.layers[spec];
  let total = 0;
  if (layer) {
    const c = layer.cells;
    for (let i = 0; i < c.length; i += 3) {
      dense[c[i + 1] * g + c[i]] = c[i + 2];
      total += c[i + 2];
    }
  }
  const w = g + 1;
  const integral = new Float64Array(w * w);
  for (let y = 0; y < g; y++) {
    let row = 0;
    for (let x = 0; x < g; x++) {
      row += dense[y * g + x];
      integral[(y + 1) * w + x + 1] = integral[y * w + x + 1] + row;
    }
  }
  return { grid: g, matches: a.matches, total, dense, integral };
}

/** the sum of the cells from (x0, y0) to (x1, y1), both ends inside; 0 for an empty range */
export function cellSum(g: Grid, x0: number, y0: number, x1: number, y1: number): number {
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(g.grid - 1, x1);
  y1 = Math.min(g.grid - 1, y1);
  if (x1 < x0 || y1 < y0) return 0;
  const w = g.grid + 1,
    I = g.integral;
  return I[(y1 + 1) * w + x1 + 1] - I[y0 * w + x1 + 1] - I[(y1 + 1) * w + x0] + I[y0 * w + x0];
}

/**
 * The counts inside a box of map units (0 to 10000): every cell whose centre is inside the box.
 * Exact to one cell at the edges (a cell is 10000 / 256, about 39 units).
 */
export function boxSum(g: Grid, a: { u0: number; v0: number; u1: number; v1: number }): number {
  const s = g.grid / 10000;
  return cellSum(g, Math.ceil(a.u0 * s - 0.5), Math.ceil(a.v0 * s - 0.5), Math.floor(a.u1 * s - 0.5), Math.floor(a.v1 * s - 0.5));
}

const base = (f: Filter, version: string) => canonicalQuery(f, {}, version);
const layerKey = (b: string, spec: string) => `heat|${b}|${spec}`;
/** the key one question for several layers is kept under */
export const gridsKey = (f: Filter, specs: readonly string[], version: string) => `heat-set|${base(f, version)}|${[...specs].sort().join(",")}`;

/** several layers for one filter: the ones not in memory or on their way are asked for in one request */
export function loadGrids(f: Filter, specs: readonly string[], version: string): Promise<Record<string, Grid>> {
  const b = base(f, version);
  const missing = specs.filter((s) => !asked(layerKey(b, s)));
  if (missing.length) {
    const list = [...missing].sort();
    const req = askRoute<ApiHeat>("heatmap", f, { layers: list.join(",") }, version);
    for (const s of list) remember(layerKey(b, s), () => req.then((a) => gridOf(a, s))).catch(() => {});
  }
  return Promise.all(specs.map((s) => remember(layerKey(b, s), () => askRoute<ApiHeat>("heatmap", f, { layers: s }, version).then((a) => gridOf(a, s))))).then((grids) =>
    Object.fromEntries(specs.map((s, i) => [s, grids[i]])),
  );
}

/** the same answer without a request, when every layer is already in memory (the same object every time) */
export function peekGrids(f: Filter, specs: readonly string[], version: string): Record<string, Grid> | undefined {
  const key = gridsKey(f, specs, version);
  const had = peek<Record<string, Grid>>(key);
  if (had) return had;
  const b = base(f, version);
  const out: Record<string, Grid> = {};
  for (const s of specs) {
    const g = peek<Grid>(layerKey(b, s));
    if (!g) return undefined;
    out[s] = g;
  }
  return keep(key, out);
}

/** start loading layers early: the mouse rests on a layer link, a map tile or the Apply button */
export function prefetchGrids(f: Filter, specs: readonly string[], version: string) {
  prefetch(gridsKey(f, specs, version), () => loadGrids(f, specs, version));
}

/* ---------- heat detail on zoom: tiles of /api/heatmap/tile ---------- */

/** one tile of a sharper grid, as kept in memory */
export interface Tile {
  level: number;
  x: number;
  y: number;
  /** cells per side of the tile, and of the whole map at this level */
  side: number;
  grid: number;
  /** the tile in map units */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** flat gx, gy, count triples inside the tile */
  cells: Int32Array;
  /** flat u, v, count at the centres of the cells, in map units, for the heat layer */
  pts: Float32Array;
}

function tileOf(a: ApiHeatTile): Tile {
  const cells = Int32Array.from(a.cells);
  const pts = new Float32Array(cells.length);
  const s = 10000 / a.grid;
  for (let i = 0; i < cells.length; i += 3) {
    pts[i] = (a.x * a.side + cells[i] + 0.5) * s;
    pts[i + 1] = (a.y * a.side + cells[i + 1] + 0.5) * s;
    pts[i + 2] = cells[i + 2];
  }
  return { level: a.level, x: a.x, y: a.y, side: a.side, grid: a.grid, ...a.rect, cells, pts };
}

const tileParams = (spec: string, level: number, x: number, y: number) => ({ layer: spec, level, x, y });
/** the memory key of a tile: its URL, so a filter change makes new keys and nothing has to be cleared */
const tileKey = (f: Filter, spec: string, level: number, x: number, y: number, version: string) =>
  `heat-tile|${routeUrl("heatmap/tile", f, tileParams(spec, level, x, y), version)}`;

/** one tile, from memory or asked for once (a request on its way is shared) */
export function loadTile(f: Filter, spec: string, level: number, x: number, y: number, version: string): Promise<Tile> {
  return remember(tileKey(f, spec, level, x, y, version), () => askRoute<ApiHeatTile>("heatmap/tile", f, tileParams(spec, level, x, y), version).then(tileOf));
}

export const peekTile = (f: Filter, spec: string, level: number, x: number, y: number, version: string) => peek<Tile>(tileKey(f, spec, level, x, y, version));

/**
 * What can be drawn now for the tiles x0..x1, y0..y1 of `level`, from memory only: each tile itself, or
 * failing that the part of a coarser tile (down to level 1) that holds it, which is still sharper than the
 * whole-map grid. Tiles with nothing in memory are left out, so the whole-map grid shows there.
 * `missing` lists the tiles of `level` that are not in memory yet.
 */
export function detailFromMemory(f: Filter, spec: string, level: number, r: { x0: number; y0: number; x1: number; y1: number }, version: string) {
  const patches: HeatPatch[] = [];
  const used: Tile[] = [];
  const missing: [number, number][] = [];
  const span = 10000 / 2 ** level;
  for (let x = r.x0; x <= r.x1; x++)
    for (let y = r.y0; y <= r.y1; y++) {
      const box = { u0: x * span, v0: y * span, u1: (x + 1) * span, v1: (y + 1) * span };
      const own = peekTile(f, spec, level, x, y, version);
      if (own) {
        patches.push({ ...box, pts: own.pts });
        used.push(own);
        continue;
      }
      missing.push([x, y]);
      for (let l = level - 1; l >= 1; l--) {
        const up = peekTile(f, spec, l, x >> (level - l), y >> (level - l), version);
        if (!up) continue;
        // the coarser tile's cells inside this tile (its cell edges fall on this tile's edges)
        const pts: number[] = [];
        const p = up.pts;
        for (let i = 0; i < p.length; i += 3) if (p[i] >= box.u0 && p[i] < box.u1 && p[i + 1] >= box.v0 && p[i + 1] < box.v1) pts.push(p[i], p[i + 1], p[i + 2]);
        patches.push({ ...box, pts: Float32Array.from(pts) });
        if (!used.includes(up)) used.push(up);
        break;
      }
    }
  return { patches, used, missing };
}

/** the count inside a square of map units (u0, v0, side s) from a tile: every cell whose centre is inside */
export function tileSum(t: Tile, u0: number, v0: number, s: number): number {
  let n = 0;
  const p = t.pts;
  for (let i = 0; i < p.length; i += 3) if (p[i] >= u0 && p[i] < u0 + s && p[i + 1] >= v0 && p[i + 1] < v0 + s) n += p[i + 2];
  return n;
}
