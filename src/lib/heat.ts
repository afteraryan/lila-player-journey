/**
 * Heat layer. It is drawn again for the part of the map on screen every time the view settles,
 * the way app.rundown.gg does it: the blur has a fixed size on screen, so zooming in splits one
 * wide blob into finer spots, and the colours are scaled to the busiest spot in view.
 * Between two redraws the last picture is stretched with the map.
 */
import type { Area, MapView } from "./mapview";

const CELL = 3; // CSS pixels per heat cell
const MARGIN = 0.3; // extra area drawn around the screen, so a short pan shows no edge
const SIZE = 10000;

/** colour by strength: clear, indigo, blue, cyan, green, yellow, orange, red */
const STOPS: [number, number, number, number, number][] = [
  [0, 48, 16, 120, 0],
  [0.03, 60, 30, 170, 0.3],
  [0.1, 30, 50, 235, 0.55],
  [0.28, 0, 150, 255, 0.62],
  [0.42, 0, 220, 220, 0.62],
  [0.58, 40, 225, 90, 0.64],
  [0.78, 250, 235, 20, 0.7],
  [0.9, 255, 150, 0, 0.76],
  [1, 255, 25, 10, 0.82],
];
let LUT: Uint8ClampedArray | null = null;
function lut() {
  if (LUT) return LUT;
  LUT = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s = 0;
    while (s < STOPS.length - 2 && t > STOPS[s + 1][0]) s++;
    const a = STOPS[s],
      b = STOPS[s + 1];
    const f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
    for (let c = 0; c < 3; c++) LUT[i * 4 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
    LUT[i * 4 + 3] = (a[4] + (b[4] - a[4]) * f) * 255;
  }
  return LUT;
}

/** three box blurs come close to a gaussian blur */
function blur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length);
  const win = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      const o = y * w;
      for (let x = -r; x <= r; x++) acc += x >= 0 && x < w ? src[o + x] : 0;
      for (let x = 0; x < w; x++) {
        tmp[o + x] = acc / win;
        const add = x + r + 1,
          sub = x - r;
        acc += (add < w ? src[o + add] : 0) - (sub >= 0 ? src[o + sub] : 0);
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += y >= 0 && y < h ? tmp[y * w + x] : 0;
      for (let y = 0; y < h; y++) {
        src[y * w + x] = acc / win;
        const add = y + r + 1,
          sub = y - r;
        acc += (add < h ? tmp[add * w + x] : 0) - (sub >= 0 ? tmp[sub * w + x] : 0);
      }
    }
  }
}

/** when a data cell is wider than this many heat pixels, the cells are drawn as a smooth surface, not as points */
const SMOOTH_FROM = 1.5;

export class HeatLayer {
  /** flat [u, v, weight, u, v, weight, ...] */
  private pts: Float32Array = new Float32Array(0);
  /** the grid of counts the points came from, when the heat is a grid of cells */
  private cells: { dense: Float32Array; grid: number } | null = null;
  private tex: HTMLCanvasElement | null = null;
  private rect: Area | null = null;
  private madeFor = "";
  private stamp = 0;

  setPoints(p: Float32Array) {
    this.pts = p;
    this.cells = null;
    this.stamp++;
    this.madeFor = "";
  }

  /**
   * Heat from a grid of counts (the API's heatmap, `grid` cells per side, dense[gy * grid + gx]).
   * Zoomed out, each cell is a point of its weight at the cell's centre, which draws the same as the
   * single events did, since a cell is smaller than a heat pixel. Zoomed in, where a cell is several
   * pixels wide, the counts are drawn as a smooth surface between the cell centres instead, so the
   * picture does not break up into a lattice of dots.
   */
  setCells(dense: Float32Array, grid: number) {
    const s = SIZE / grid;
    const pts: number[] = [];
    for (let i = 0; i < dense.length; i++) if (dense[i]) pts.push(((i % grid) + 0.5) * s, (Math.floor(i / grid) + 0.5) * s, dense[i]);
    this.pts = Float32Array.from(pts);
    this.cells = { dense, grid };
    this.stamp++;
    this.madeFor = "";
  }

  /** redraw the heat for the current view, if it changed since the last redraw */
  refresh(mv: MapView) {
    const key = `${this.stamp}|${mv.k.toFixed(6)}|${Math.round(mv.cx)}|${Math.round(mv.cy)}|${mv.w}|${mv.h}`;
    if (key === this.madeFor) return false;
    this.madeFor = key;
    const vis = mv.visible();
    const padU = (vis.u1 - vis.u0) * MARGIN,
      padV = (vis.v1 - vis.v0) * MARGIN;
    const reach = 150 / mv.k; // the widest blur, in map units
    const r: Area = {
      u0: Math.max(-reach, vis.u0 - padU),
      v0: Math.max(-reach, vis.v0 - padV),
      u1: Math.min(SIZE + reach, vis.u1 + padU),
      v1: Math.min(SIZE + reach, vis.v1 + padV),
    };
    if (r.u1 <= r.u0 || r.v1 <= r.v0 || !this.pts.length) {
      this.tex = null;
      this.rect = null;
      return true;
    }
    let cell = CELL / mv.k; // map units per cell
    let gw = Math.ceil((r.u1 - r.u0) / cell),
      gh = Math.ceil((r.v1 - r.v0) / cell);
    const big = Math.max(gw, gh);
    if (big > 800) {
      cell *= big / 800;
      gw = Math.ceil((r.u1 - r.u0) / cell);
      gh = Math.ceil((r.v1 - r.v0) / cell);
    }
    const grid = new Float32Array(gw * gh);
    const p = this.pts;
    const cu = this.cells ? SIZE / this.cells.grid : 0; // map units per data cell
    if (this.cells && cu / cell > SMOOTH_FROM) {
      // bilinear between the cell centres; each heat pixel gets its share of the cell's count
      const { dense, grid: g } = this.cells;
      const mass = (cell / cu) ** 2;
      const xi = new Int32Array(gw),
        xt = new Float32Array(gw);
      for (let x = 0; x < gw; x++) {
        const fx = (r.u0 + (x + 0.5) * cell) / cu - 0.5;
        xi[x] = Math.floor(fx);
        xt[x] = fx - xi[x];
      }
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= g || y >= g ? 0 : dense[y * g + x]);
      for (let y = 0; y < gh; y++) {
        const fy = (r.v0 + (y + 0.5) * cell) / cu - 0.5;
        const y0 = Math.floor(fy),
          ty = fy - y0;
        if (y0 < -1 || y0 >= g) continue;
        for (let x = 0; x < gw; x++) {
          const x0 = xi[x],
            tx = xt[x];
          if (x0 < -1 || x0 >= g) continue;
          const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
          const bot = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
          grid[y * gw + x] = mass * (top * (1 - ty) + bot * ty);
        }
      }
    } else for (let i = 0; i < p.length; i += 3) {
      const gx = (p[i] - r.u0) / cell - 0.5,
        gy = (p[i + 1] - r.v0) / cell - 0.5;
      const x0 = Math.floor(gx),
        y0 = Math.floor(gy);
      if (x0 < 0 || y0 < 0 || x0 >= gw - 1 || y0 >= gh - 1) continue;
      const fx = gx - x0,
        fy = gy - y0,
        wt = p[i + 2],
        o = y0 * gw + x0;
      grid[o] += wt * (1 - fx) * (1 - fy);
      grid[o + 1] += wt * fx * (1 - fy);
      grid[o + gw] += wt * (1 - fx) * fy;
      grid[o + gw + 1] += wt * fx * fy;
    }
    const scale = CELL / (cell * mv.k); // 1 unless the grid was capped
    blur(grid, gw, gh, Math.max(1, Math.round(4 * scale)));
    const wide = grid.slice();
    blur(wide, gw, gh, Math.max(2, Math.round(12 * scale)));

    // the colours are scaled to the busiest spot on screen, not on the whole map
    const x0 = Math.max(0, Math.floor((vis.u0 - r.u0) / cell)),
      x1 = Math.min(gw, Math.ceil((vis.u1 - r.u0) / cell)),
      y0 = Math.max(0, Math.floor((vis.v0 - r.v0) / cell)),
      y1 = Math.min(gh, Math.ceil((vis.v1 - r.v0) / cell));
    let mN = 0,
      mW = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const o = y * gw + x;
        if (grid[o] > mN) mN = grid[o];
        if (wide[o] > mW) mW = wide[o];
      }
    const tex = this.tex && this.tex.width === gw && this.tex.height === gh ? this.tex : document.createElement("canvas");
    tex.width = gw;
    tex.height = gh;
    const tctx = tex.getContext("2d")!;
    const img = tctx.createImageData(gw, gh);
    const L = lut();
    if (mN > 0) {
      for (let o = 0; o < grid.length; o++) {
        const v = 0.8 * Math.pow(Math.min(1, grid[o] / mN), 0.6) + 0.2 * Math.sqrt(Math.min(1, wide[o] / (mW || 1)));
        const li = (Math.min(1, v) * 255) | 0;
        img.data[o * 4] = L[li * 4];
        img.data[o * 4 + 1] = L[li * 4 + 1];
        img.data[o * 4 + 2] = L[li * 4 + 2];
        img.data[o * 4 + 3] = L[li * 4 + 3];
      }
    }
    tctx.putImageData(img, 0, 0);
    this.tex = tex;
    this.rect = { u0: r.u0, v0: r.v0, u1: r.u0 + gw * cell, v1: r.v0 + gh * cell };
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, mv: MapView) {
    if (!this.tex) this.refresh(mv);
    if (!this.tex || !this.rect) return;
    const r = this.rect;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.tex, mv.X(r.u0), mv.Y(r.v0), (r.u1 - r.u0) * mv.k, (r.v1 - r.v0) * mv.k);
  }
}
