/**
 * Grouping of map markers when the map is zoomed out, so a busy place is one icon with a count
 * instead of a pile of icons. Everything here works in pixels measured from the map's top left
 * corner (map units times the zoom factor), so the groups stay put while the map is dragged.
 */

export interface Point {
  u: number;
  v: number;
  /** how many events this row stands for */
  n: number;
}

export interface Group<T extends Point> {
  x: number;
  y: number;
  n: number;
  /** the only row of the group, or null when the group holds more than one row */
  one: T | null;
}

/** Merge every point into the nearest group within R pixels. A group sits at the average of its points. */
export function groupPoints<T extends Point>(list: T[], k: number, R: number): Group<T>[] {
  type G = Group<T> & { sx: number; sy: number; rows: number };
  const cells = new Map<number, G[]>(),
    out: G[] = [];
  for (const e of list) {
    const x = e.u * k,
      y = e.v * k;
    const gx = Math.floor(x / R),
      gy = Math.floor(y / R);
    let best: G | null = null,
      bd = R * R;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const a = cells.get((gx + i) * 65536 + gy + j);
        if (!a) continue;
        for (const c of a) {
          const d = (c.x - x) ** 2 + (c.y - y) ** 2;
          if (d <= bd) {
            bd = d;
            best = c;
          }
        }
      }
    if (best) {
      best.n += e.n;
      best.rows++;
      best.one = null;
      best.sx += x * e.n;
      best.sy += y * e.n;
      best.x = best.sx / best.n;
      best.y = best.sy / best.n;
    } else {
      const c: G = { x, y, n: e.n, one: e, sx: x * e.n, sy: y * e.n, rows: 1 };
      const key = gx * 65536 + gy;
      const cell = cells.get(key);
      if (cell) cell.push(c);
      else cells.set(key, [c]);
      out.push(c);
    }
  }
  return out;
}

export interface Placed {
  x: number;
  y: number;
  /** where the events really are, before any nudge */
  ox: number;
  oy: number;
  /** icon size in pixels */
  s: number;
}

/** Nudge icons that overlap away from each other, never more than `max` pixels from where the events are. */
export function spread(items: Placed[], max = 16) {
  for (let it = 0; it < 10; it++) {
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i],
          b = items[j],
          min = (a.s + b.s) * 0.42;
        let dx = b.x - a.x,
          dy = b.y - a.y;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        let d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 0.01) {
          dx = Math.cos(i * 2.4);
          dy = Math.sin(i * 2.4);
          d = 1;
        }
        const push = (min - d) / 2;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
      }
    for (const a of items) {
      const dx = a.x - a.ox,
        dy = a.y - a.oy,
        d = Math.hypot(dx, dy);
      if (d > max) {
        a.x = a.ox + (dx / d) * max;
        a.y = a.oy + (dy / d) * max;
      }
    }
  }
}

/** [x, y, width, height, weight]: covering a box costs its area times its weight */
export type Box = [number, number, number, number, number];
export const iconBox = (a: Placed): Box => [a.x - a.s * 0.36, a.y - a.s * 0.36, a.s * 0.72, a.s * 0.72, 1];

/**
 * Put a w by h label at the first of the offered spots that touches nothing. If none is free, take
 * the one that covers least. The chosen box is added to `boxes` so later labels avoid it.
 */
export function place(boxes: Box[], cx: number, cy: number, w: number, h: number, spots: [number, number][], weight: number): Box {
  let best: Box = [cx - w / 2, cy - h / 2, w, h, weight],
    least = Infinity;
  for (const [dx, dy] of spots) {
    const q: Box = [cx + dx - w / 2, cy + dy - h / 2, w, h, weight];
    let o = 0;
    for (const b of boxes) {
      const ix = Math.min(q[0] + w, b[0] + b[2]) - Math.max(q[0], b[0]);
      if (ix <= 0) continue;
      const iy = Math.min(q[1] + h, b[1] + b[3]) - Math.max(q[1], b[1]);
      if (iy > 0) o += ix * iy * b[4];
    }
    if (o < least) {
      least = o;
      best = q;
      if (!o) break;
    }
  }
  boxes.push(best);
  return best;
}

/** Spots around an icon of size s for a label of w by h, the upper right corner first. */
export function around(s: number, w: number, h: number): [number, number][] {
  const r = s * 0.36,
    x = r + w / 2 + 1,
    y = r + h / 2 + 1;
  return [
    [x - 3, -y + 4],
    [x, 0],
    [x - 3, y - 4],
    [0, y],
    [0, -y],
    [-x, 0],
    [-x + 3, -y + 4],
    [-x + 3, y - 4],
  ];
}
