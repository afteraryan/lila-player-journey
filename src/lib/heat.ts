/**
 * Heatmap counting, done in the browser from the viewer data.
 *
 * The map is cut into a 256 x 256 grid. For each layer:
 * - raw: what lands in each cell (events weighted by their repeat count; for traffic, how many routes touched the cell)
 * - near: what is within RADIUS_M metres of each cell. This is the number the hover shows and the colour is drawn from.
 *   For traffic it counts each route once, so it reads "routes that passed within 25 m".
 */
import type { Group, MapData, MapInfo } from "./data";

export const G = 256;
export const RADIUS_M = 25;

export type LayerKey = Group | "traffic";
export interface HeatLayer {
  slug: string;
  key: LayerKey;
  name: string;
  group: string;
  /** what one counted thing is called, plural */
  unit: string;
  about: string;
}
export const HEAT_LAYERS: HeatLayer[] = [
  { slug: "kill-zones", key: "kill", name: "Kill zones", group: "Combat", unit: "kills", about: "Where the player who got the kill was standing." },
  { slug: "death-zones", key: "death", name: "Death zones", group: "Combat", unit: "deaths", about: "Where players were killed by another player or a bot." },
  { slug: "storm-deaths", key: "storm", name: "Storm deaths", group: "Combat", unit: "storm deaths", about: "Where players were killed by the storm." },
  { slug: "loot", key: "loot", name: "Loot pickups", group: "Loot", unit: "pickups", about: "Where items were picked up." },
  { slug: "traffic", key: "traffic", name: "Traffic", group: "Movement", unit: "routes", about: "Where players went. Each player's route counts once per spot." },
];
export const layerBySlug = (s: string) => HEAT_LAYERS.find((l) => l.slug === s);

export interface Who {
  humans: boolean;
  bots: boolean;
}

export interface Base {
  /** matches in the selection */
  n: number;
  raw: Record<LayerKey, Float32Array>;
  total: Record<LayerKey, number>;
  /** cells each selected route touched, for counting routes through an area */
  routeCells: Int32Array[];
  /** cells any route on this map ever touched (all matches, humans and bots): the ground players can reach */
  reach: Uint8Array;
  reachCount: number;
  cellM: number;
  radiusCells: number;
}

const reachCache = new WeakMap<MapData, Uint8Array>();
function touched(segs: number[][], cs: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const sg of segs)
    for (let i = 0; i < sg.length; i += 2) {
      const x0 = sg[i] / cs,
        y0 = sg[i + 1] / cs;
      const x1 = i + 2 < sg.length ? sg[i + 2] / cs : x0,
        y1 = i + 2 < sg.length ? sg[i + 3] / cs : y0;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
      for (let k = 0; k <= steps; k++) {
        const x = Math.min(G - 1, Math.max(0, Math.floor(x0 + ((x1 - x0) * k) / steps)));
        const y = Math.min(G - 1, Math.max(0, Math.floor(y0 + ((y1 - y0) * k) / steps)));
        const q = y * G + x;
        if (!seen.has(q)) {
          seen.add(q);
          out.push(q);
        }
      }
    }
  return out;
}
const routeCellCache = new WeakMap<object, number[]>();

export function computeBase(md: MapData, info: MapInfo, mask: Uint8Array, who: Who): Base {
  const cs = 10000 / G;
  const cellM = info.scale / G;
  const raw = {
    kill: new Float32Array(G * G),
    death: new Float32Array(G * G),
    storm: new Float32Array(G * G),
    loot: new Float32Array(G * G),
    traffic: new Float32Array(G * G),
  };
  const total = { kill: 0, death: 0, storm: 0, loot: 0, traffic: 0 };
  const ok = (bot: boolean) => (bot ? who.bots : who.humans);
  const ci = (v: number) => Math.min(G - 1, Math.max(0, Math.floor(v / cs)));
  for (const e of md.events) {
    if (!mask[e.m] || !ok(e.bot)) continue;
    raw[e.g][ci(e.v) * G + ci(e.u)] += e.n;
    total[e.g] += e.n;
  }
  let reach = reachCache.get(md);
  const build = !reach;
  if (!reach) reach = new Uint8Array(G * G);
  const routeCells: Int32Array[] = [];
  for (const jr of md.journeys) {
    let cells = routeCellCache.get(jr);
    if (!cells) routeCellCache.set(jr, (cells = touched(jr.segs, cs)));
    if (build) for (const q of cells) reach[q] = 1;
    if (!mask[jr.m] || !ok(jr.bot)) continue;
    for (const q of cells) raw.traffic[q]++;
    total.traffic++;
    routeCells.push(Int32Array.from(cells));
  }
  if (build) reachCache.set(md, reach);
  let reachCount = 0;
  for (let i = 0; i < reach.length; i++) reachCount += reach[i];
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return { n, raw, total, routeCells, reach, reachCount, cellM, radiusCells: RADIUS_M / cellM };
}

function diskOffsets(R: number): number[][] {
  const r = Math.ceil(R),
    out: number[][] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= R * R) out.push([dx, dy]);
  return out;
}

/** What is within RADIUS_M of each cell. */
export function near(base: Base, key: LayerKey): Float32Array {
  const out = new Float32Array(G * G);
  const disk = diskOffsets(base.radiusCells);
  if (key === "traffic") {
    const st = new Int32Array(G * G).fill(-1);
    let id = 0;
    for (const cells of base.routeCells) {
      id++;
      for (const q of cells) {
        const x = q % G,
          y = (q / G) | 0;
        for (const [dx, dy] of disk) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= G || yy >= G) continue;
          const p = yy * G + xx;
          if (st[p] !== id) {
            st[p] = id;
            out[p]++;
          }
        }
      }
    }
    return out;
  }
  const raw = base.raw[key];
  for (let q = 0; q < raw.length; q++) {
    const c = raw[q];
    if (!c) continue;
    const x = q % G,
      y = (q / G) | 0;
    for (const [dx, dy] of disk) {
      const xx = x + dx,
        yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < G && yy < G) out[yy * G + xx] += c;
    }
  }
  return out;
}

function blur(a: Float32Array, sig: number): Float32Array {
  const r = Math.ceil(sig * 3),
    k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * sig * sig));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const t = new Float32Array(G * G),
    o = new Float32Array(G * G);
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) {
        const xx = x + i;
        if (xx >= 0 && xx < G) v += a[y * G + xx] * k[i + r];
      }
      t[y * G + x] = v;
    }
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) {
        const yy = y + i;
        if (yy >= 0 && yy < G) v += t[yy * G + x] * k[i + r];
      }
      o[y * G + x] = v;
    }
  return o;
}

/* jet-like: blue (few) to cyan, green, yellow, red (many) */
const RAMP: [number, number[]][] = [
  [0, [30, 80, 255]],
  [0.25, [0, 200, 255]],
  [0.5, [40, 220, 110]],
  [0.72, [255, 225, 40]],
  [1, [240, 40, 40]],
];
export const RAMP_CSS = `linear-gradient(90deg,${RAMP.map(([p, c]) => `rgb(${c.join(",")}) ${p * 100}%`).join(",")})`;
function ramp(t: number): number[] {
  for (let i = 1; i < RAMP.length; i++)
    if (t <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1],
        [b, cb] = RAMP[i];
      const f = (t - a) / (b - a);
      return ca.map((v, j) => Math.round(v + (cb[j] - v) * f));
    }
  return RAMP[RAMP.length - 1][1];
}

export interface HeatPicture {
  near: Float32Array;
  max: number;
  canvas: HTMLCanvasElement;
}
export function picture(base: Base, key: LayerKey): HeatPicture {
  const nr = near(base, key);
  let max = 0;
  for (let i = 0; i < nr.length; i++) if (nr[i] > max) max = nr[i];
  const soft = blur(nr, Math.max(1, base.radiusCells * 0.45));
  let smax = 0;
  for (let i = 0; i < soft.length; i++) if (soft[i] > smax) smax = soft[i];
  const cv = document.createElement("canvas");
  cv.width = cv.height = G;
  const x = cv.getContext("2d")!;
  const im = x.createImageData(G, G);
  const floor = smax * 0.02;
  for (let i = 0; i < soft.length; i++) {
    const v = soft[i];
    if (v <= floor || !smax) continue;
    const t = Math.pow(v / smax, 0.6);
    const [r, g, b] = ramp(t);
    const edge = Math.min(1, (v - floor) / (floor * 4));
    im.data[i * 4] = r;
    im.data[i * 4 + 1] = g;
    im.data[i * 4 + 2] = b;
    im.data[i * 4 + 3] = Math.round(255 * edge * (0.55 + 0.4 * t));
  }
  x.putImageData(im, 0, 0);
  return { near: nr, max, canvas: cv };
}

export const cellAt = (u: number, v: number) => {
  const cs = 10000 / G;
  const x = Math.floor(u / cs),
    y = Math.floor(v / cs);
  if (x < 0 || y < 0 || x >= G || y >= G) return -1;
  return y * G + x;
};

export interface AreaRow {
  layer: HeatLayer;
  count: number;
  perMatch: number;
  /** box density over the map's average density on reachable ground; null when nothing reachable is in the box */
  vsAvg: number | null;
}
export function areaStats(base: Base, b: { u0: number; v0: number; u1: number; v1: number }): AreaRow[] {
  const cs = 10000 / G;
  const x0 = Math.max(0, Math.floor(b.u0 / cs)),
    x1 = Math.min(G - 1, Math.floor(b.u1 / cs));
  const y0 = Math.max(0, Math.floor(b.v0 / cs)),
    y1 = Math.min(G - 1, Math.floor(b.v1 / cs));
  let reachIn = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) reachIn += base.reach[y * G + x];
  const inBox = (q: number) => {
    const x = q % G,
      y = (q / G) | 0;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  };
  return HEAT_LAYERS.map((layer) => {
    const raw = base.raw[layer.key];
    let sum = 0,
      all = 0;
    for (let q = 0; q < raw.length; q++) all += raw[q];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sum += raw[y * G + x];
    let count = sum;
    if (layer.key === "traffic") count = base.routeCells.filter((cells) => cells.some(inBox)).length;
    const avg = all / Math.max(1, base.reachCount);
    const vsAvg = reachIn && avg ? sum / reachIn / avg : null;
    return { layer, count, perMatch: base.n ? count / base.n : 0, vsAvg };
  });
}
