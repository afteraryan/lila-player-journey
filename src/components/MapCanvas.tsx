"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";
import type { MapId } from "@/lib/data";
import { Icon } from "./icons";

/** The minimap is drawn as a 10000 x 10000 world, so a position (u, v) from the data lands on it as it is. */
export const WORLD = 10000;
/** deepest zoom, as a multiple of the fit-whole-map scale */
const MAX_ZOOM = 12;
/** past this zoom the sharper 4096 px picture is used */
const HI_ZOOM = 2;
const BACKDROP = "rgb(13,13,13)";

export interface View {
  /** CSS pixels per world unit */
  k: number;
  /** k when the whole map fits */
  fk: number;
  /** screen position of world (0, 0), CSS pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  dpr: number;
}
export interface Box {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
export interface MapPoint {
  u: number;
  v: number;
  sx: number;
  sy: number;
}
export interface MapCanvasHandle {
  draw(): void;
  fit(): void;
  /** put a world point in the middle of the map; `zoom` is a multiple of the fit scale */
  centerOn(u: number, v: number, zoom?: number, animate?: boolean): void;
  view(): View;
}

interface Props {
  mapId: MapId;
  /** how much the minimap is darkened so drawings stand out, 0 to 1 */
  dim?: number;
  /** draws on top of the map; the context is in CSS pixel space */
  paint?: (ctx: CanvasRenderingContext2D, v: View) => void;
  onHover?: (p: MapPoint | null) => void;
  onClick?: (p: MapPoint) => void;
  /** whether the thing under the mouse can be clicked (shows the pointer cursor) */
  isClickable?: (p: MapPoint) => boolean;
  tool?: "pan" | "rect";
  onRect?: (b: Box | null) => void;
  /** the viewer panned or zoomed by hand */
  onUserMove?: () => void;
  children?: ReactNode;
}

/** Use the world transform: after this, draw in world units (0 to 10000). */
export function toWorld(ctx: CanvasRenderingContext2D, v: View) {
  ctx.setTransform(v.dpr * v.k, 0, 0, v.dpr * v.k, v.dpr * v.x, v.dpr * v.y);
}
export function toScreen(ctx: CanvasRenderingContext2D, v: View) {
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
}

/* ---------- pictures: normal size first, the 4096 px one only when zoomed in ---------- */
interface Pics {
  lo: HTMLImageElement;
  hi: HTMLImageElement | null;
  hiAsked: boolean;
  halo: HTMLCanvasElement | null;
}
const pics: Partial<Record<MapId, Pics>> = {};
function picsFor(id: MapId, redraw: () => void): Pics {
  let p = pics[id];
  if (!p) {
    const lo = new Image();
    p = { lo, hi: null, hiAsked: false, halo: null };
    pics[id] = p;
    const pp = p;
    lo.onload = () => {
      pp.halo = makeHalo(lo);
      redraw();
    };
    lo.src = `/maps/${id}.webp`;
  } else if (!p.lo.complete) p.lo.addEventListener("load", redraw, { once: true });
  return p;
}
function wantHi(id: MapId, p: Pics, redraw: () => void) {
  if (p.hiAsked || id === "GrandRift") return;
  p.hiAsked = true;
  const hi = new Image();
  hi.onload = () => {
    p.hi = hi;
    redraw();
  };
  hi.src = `/maps/${id}_4k.webp`;
}
/** A soft blue glow just outside the land, made once from a small copy of the picture. */
function makeHalo(img: HTMLImageElement): HTMLCanvasElement {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, S, S);
  const px = x.getImageData(0, 0, S, S).data;
  const land = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) land[i] = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] > 60 ? 1 : 0;
  const r = 7;
  const tmp = new Float32Array(S * S),
    bl = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let xx = 0; xx < S; xx++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const q = xx + i;
        if (q >= 0 && q < S) s += land[y * S + q];
      }
      tmp[y * S + xx] = s / (2 * r + 1);
    }
  for (let y = 0; y < S; y++)
    for (let xx = 0; xx < S; xx++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const q = y + i;
        if (q >= 0 && q < S) s += tmp[q * S + xx];
      }
      bl[y * S + xx] = s / (2 * r + 1);
    }
  const im = x.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const a = Math.max(0, Math.min(1, bl[i] * 1.8)) * (1 - land[i]);
    im.data[i * 4] = 60;
    im.data[i * 4 + 1] = 110;
    im.data[i * 4 + 2] = 255;
    im.data[i * 4 + 3] = Math.round(a * 110);
  }
  x.putImageData(im, 0, 0);
  return c;
}

/* ---------- the component ---------- */
const MapCanvas = forwardRef<MapCanvasHandle, Props>(function MapCanvas(props, ref) {
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const P = useRef(props);
  const V = useRef<View>({ k: 0.05, fk: 0.05, x: 0, y: 0, w: 1, h: 1, dpr: 1 });
  const drag = useRef<Box | null>(null);
  const raf = useRef(0);
  /* motion: a zoom heading for a target scale around an anchor, a glide after a drag, or a move to a target view */
  const M = useRef<{
    zk: number | null;
    zx: number;
    zy: number;
    vx: number;
    vy: number;
    to: { k: number; x: number; y: number } | null;
    last: number;
  }>({ zk: null, zx: 0, zy: 0, vx: 0, vy: 0, to: null, last: 0 });

  const clamp = useCallback(() => {
    const v = V.current;
    v.k = Math.min(v.fk * MAX_ZOOM, Math.max(v.fk, v.k));
    // the middle of the screen always stays over the map
    const s = WORLD * v.k;
    v.x = Math.min(v.w / 2, Math.max(v.w / 2 - s, v.x));
    v.y = Math.min(v.h / 2, Math.max(v.h / 2 - s, v.y));
  }, []);

  const paintNow = useCallback(
    (now: number) => {
      raf.current = 0;
      const cv = cvRef.current;
      if (!cv) return;
      const v = V.current;
      /* step the motion */
      const m = M.current;
      const dt = Math.min(64, m.last ? now - m.last : 16);
      m.last = now;
      let moving = false;
      if (m.zk != null) {
        const a = 1 - Math.exp(-dt / 55);
        let k2 = v.k + (m.zk - v.k) * a;
        if (Math.abs(m.zk - v.k) / m.zk < 0.002) {
          k2 = m.zk;
          m.zk = null;
        } else moving = true;
        v.x = m.zx - (m.zx - v.x) * (k2 / v.k);
        v.y = m.zy - (m.zy - v.y) * (k2 / v.k);
        v.k = k2;
      }
      if (m.vx || m.vy) {
        v.x += m.vx * dt;
        v.y += m.vy * dt;
        const f = Math.exp(-dt / 110);
        m.vx *= f;
        m.vy *= f;
        if (Math.hypot(m.vx, m.vy) < 0.02) m.vx = m.vy = 0;
        else moving = true;
      }
      if (m.to) {
        const a = 1 - Math.exp(-dt / 60);
        v.k += (m.to.k - v.k) * a;
        v.x += (m.to.x - v.x) * a;
        v.y += (m.to.y - v.y) * a;
        if (Math.abs(m.to.k - v.k) / m.to.k < 0.002 && Math.abs(m.to.x - v.x) < 0.5 && Math.abs(m.to.y - v.y) < 0.5) {
          v.k = m.to.k;
          v.x = m.to.x;
          v.y = m.to.y;
          m.to = null;
        } else moving = true;
      }
      if (!m.to) clamp();
      if (!moving) m.last = 0;

      const ctx = cv.getContext("2d")!;
      const r = cv.getBoundingClientRect(),
        d = window.devicePixelRatio || 1;
      const w = Math.round(r.width * d),
        h = Math.round(r.height * d);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      v.w = r.width;
      v.h = r.height;
      v.dpr = d;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = BACKDROP;
      ctx.fillRect(0, 0, w, h);
      const { mapId, dim = 0.3, paint } = P.current;
      const p = picsFor(mapId, draw);
      if (v.k > v.fk * HI_ZOOM) wantHi(mapId, p, draw);
      const img = v.k > v.fk * HI_ZOOM && p.hi ? p.hi : p.lo;
      if (img.complete && img.naturalWidth) {
        toWorld(ctx, v);
        ctx.imageSmoothingEnabled = true;
        // "lighten": the picture's black sea takes the backdrop colour, so there is no hard square frame
        ctx.globalCompositeOperation = "lighten";
        ctx.drawImage(img, 0, 0, WORLD, WORLD);
        ctx.globalCompositeOperation = "source-over";
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `rgba(0,0,0,${dim})`;
        ctx.fillRect(0, 0, w, h);
        if (p.halo) {
          toWorld(ctx, v);
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(p.halo, 0, 0, WORLD, WORLD);
          ctx.globalCompositeOperation = "source-over";
        }
      }
      toScreen(ctx, v);
      if (paint) {
        ctx.save();
        paint(ctx, v);
        ctx.restore();
      }
      const b = drag.current;
      if (b) {
        toScreen(ctx, v);
        const x0 = v.x + Math.min(b.u0, b.u1) * v.k,
          y0 = v.y + Math.min(b.v0, b.v1) * v.k;
        const bw = Math.abs(b.u1 - b.u0) * v.k,
          bh = Math.abs(b.v1 - b.v0) * v.k;
        ctx.fillStyle = "rgba(136,181,255,.10)";
        ctx.fillRect(x0, y0, bw, bh);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#88b5ff";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0, y0, bw, bh);
        ctx.setLineDash([]);
      }
      if (moving) draw();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clamp],
  );
  const draw = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame((t) => paintNowRef.current(t));
  }, []);
  const paintNowRef = useRef(paintNow);
  useEffect(() => {
    paintNowRef.current = paintNow;
  }, [paintNow]);

  const fitView = useCallback(() => {
    const cv = cvRef.current!;
    const r = cv.getBoundingClientRect();
    const fk = (Math.min(r.width, r.height) * 0.96) / WORLD;
    return { fk, k: fk, x: (r.width - WORLD * fk) / 2, y: (r.height - WORLD * fk) / 2 };
  }, []);
  /** jump to the whole map (on load and resize) */
  const fitNow = useCallback(() => {
    if (!cvRef.current) return;
    const f = fitView(),
      v = V.current;
    const r = cvRef.current.getBoundingClientRect();
    v.w = r.width;
    v.h = r.height;
    v.fk = f.fk;
    v.k = f.k;
    v.x = f.x;
    v.y = f.y;
    M.current.zk = null;
    M.current.to = null;
    M.current.vx = M.current.vy = 0;
    draw();
  }, [fitView, draw]);
  /** glide back to the whole map (the Fit button, Home key) */
  const fitAnimated = useCallback(() => {
    const f = fitView();
    V.current.fk = f.fk;
    const m = M.current;
    m.zk = null;
    m.vx = m.vy = 0;
    m.to = { k: f.k, x: f.x, y: f.y };
    draw();
  }, [fitView, draw]);

  /** zoom by a factor around a screen point, eased */
  const zoomBy = useCallback(
    (px: number, py: number, f: number) => {
      const v = V.current,
        m = M.current;
      m.to = null;
      const from = m.zk ?? v.k;
      m.zk = Math.min(v.fk * MAX_ZOOM, Math.max(v.fk, from * f));
      m.zx = px;
      m.zy = py;
      draw();
    },
    [draw],
  );

  useImperativeHandle(
    ref,
    () => ({
      draw,
      fit: fitAnimated,
      view: () => V.current,
      centerOn(u, v, zoom, animate) {
        const vw = V.current,
          m = M.current;
        const k = zoom ? Math.min(vw.fk * MAX_ZOOM, Math.max(vw.fk, vw.fk * zoom)) : (m.to?.k ?? vw.k);
        const t = { k, x: vw.w / 2 - u * k, y: vw.h / 2 - v * k };
        m.zk = null;
        m.vx = m.vy = 0;
        if (animate) m.to = t;
        else {
          m.to = null;
          vw.k = t.k;
          vw.x = t.x;
          vw.y = t.y;
        }
        draw();
      },
    }),
    [draw, fitAnimated],
  );

  useEffect(() => {
    P.current = props;
    draw();
  });
  useEffect(() => {
    fitNow();
  }, [props.mapId, fitNow]);

  useEffect(() => {
    const cv = cvRef.current!;
    const box = boxRef.current!;
    let lw = 0,
      lh = 0;
    const ro = new ResizeObserver(() => {
      const r = cv.getBoundingClientRect();
      if (Math.abs(r.width - lw) > 2 || Math.abs(r.height - lh) > 2) {
        lw = r.width;
        lh = r.height;
        const v = V.current;
        if (Math.abs(v.w - r.width) < 2 && Math.abs(v.h - r.height) < 2) return;
        // keep the same spot in the middle and the same zoom relative to the whole map
        const zoom = v.k / v.fk,
          cu = (v.w / 2 - v.x) / v.k,
          cv2 = (v.h / 2 - v.y) / v.k;
        const fk = (Math.min(r.width, r.height) * 0.96) / WORLD;
        v.w = r.width;
        v.h = r.height;
        v.fk = fk;
        v.k = fk * zoom;
        v.x = r.width / 2 - cu * v.k;
        v.y = r.height / 2 - cv2 * v.k;
        draw();
      }
    });
    ro.observe(cv);

    const pt = (e: PointerEvent | WheelEvent): MapPoint => {
      const v = V.current;
      return { sx: e.offsetX, sy: e.offsetY, u: (e.offsetX - v.x) / v.k, v: (e.offsetY - v.y) / v.k };
    };
    let down: { x: number; y: number; moved: boolean } | null = null;
    let last: { x: number; y: number; t: number } | null = null;
    let vel = { x: 0, y: 0 };
    let hq = 0,
      hp: MapPoint | null = null;
    const cursor = (p: MapPoint | null) => {
      const { tool, isClickable } = P.current;
      cv.style.cursor = down?.moved && tool !== "rect" ? "grabbing" : tool === "rect" ? "crosshair" : p && isClickable?.(p) ? "pointer" : "default";
    };
    const hover = () => {
      hq = 0;
      P.current.onHover?.(hp);
      cursor(hp);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      cv.setPointerCapture(e.pointerId);
      const m = M.current;
      m.vx = m.vy = 0;
      m.zk = null;
      m.to = null;
      down = { x: e.offsetX, y: e.offsetY, moved: false };
      last = { x: e.offsetX, y: e.offsetY, t: performance.now() };
      vel = { x: 0, y: 0 };
      if (P.current.tool === "rect") {
        const p = pt(e);
        drag.current = { u0: p.u, v0: p.v, u1: p.u, v1: p.v };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!down) {
        if (e.pointerType === "mouse") {
          hp = pt(e);
          if (!hq) hq = requestAnimationFrame(hover);
        }
        return;
      }
      if (!down.moved && Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 4) {
        down.moved = true;
        P.current.onHover?.(null);
      }
      if (!down.moved) return;
      if (P.current.tool === "rect" && drag.current) {
        const p = pt(e);
        drag.current.u1 = p.u;
        drag.current.v1 = p.v;
        draw();
        return;
      }
      const v = V.current,
        now = performance.now();
      const dx = e.offsetX - last!.x,
        dy = e.offsetY - last!.y,
        dt = Math.max(1, now - last!.t);
      v.x += dx;
      v.y += dy;
      vel = { x: vel.x * 0.6 + (dx / dt) * 0.4, y: vel.y * 0.6 + (dy / dt) * 0.4 };
      last = { x: e.offsetX, y: e.offsetY, t: now };
      cursor(null);
      P.current.onUserMove?.();
      draw();
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const wasMoved = down.moved;
      down = null;
      if (P.current.tool === "rect") {
        const b = drag.current;
        drag.current = null;
        if (b && wasMoved) {
          P.current.onRect?.({
            u0: Math.max(0, Math.min(b.u0, b.u1)),
            v0: Math.max(0, Math.min(b.v0, b.v1)),
            u1: Math.min(WORLD, Math.max(b.u0, b.u1)),
            v1: Math.min(WORLD, Math.max(b.v0, b.v1)),
          });
        } else if (e.type === "pointerup") P.current.onRect?.(null);
        draw();
        return;
      }
      if (wasMoved && last && performance.now() - last.t < 80) {
        // let the map glide on and slow down
        M.current.vx = vel.x;
        M.current.vy = vel.y;
        M.current.last = 0;
        draw();
      }
      if (!wasMoved && e.type === "pointerup") P.current.onClick?.(pt(e));
      cursor(pt(e));
    };
    const onLeave = () => {
      if (down) return;
      hp = null;
      P.current.onHover?.(null);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 33;
      else if (e.deltaMode === 2) dy *= 400;
      // a mouse wheel tick (about 100) zooms 1.08x; trackpad pinch (ctrlKey) and fine trackpad deltas scale with their size
      const f = e.ctrlKey ? Math.exp(-dy * 0.01) : Math.pow(1.08, -dy / 100);
      zoomBy(e.offsetX, e.offsetY, f);
      P.current.onUserMove?.();
    };
    const onKey = (e: KeyboardEvent) => {
      const v = V.current;
      const step = 80;
      let used = true;
      if (e.key === "ArrowLeft") v.x += step;
      else if (e.key === "ArrowRight") v.x -= step;
      else if (e.key === "ArrowUp") v.y += step;
      else if (e.key === "ArrowDown") v.y -= step;
      else if (e.key === "+" || e.key === "=") zoomBy(v.w / 2, v.h / 2, 1.4);
      else if (e.key === "-" || e.key === "_") zoomBy(v.w / 2, v.h / 2, 1 / 1.4);
      else if (e.key === "Home") fitAnimated();
      else used = false;
      if (used) {
        e.preventDefault();
        if (e.key.startsWith("Arrow")) P.current.onUserMove?.();
        draw();
      }
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("wheel", onWheel, { passive: false });
    box.addEventListener("keydown", onKey);
    return () => {
      ro.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("wheel", onWheel);
      box.removeEventListener("keydown", onKey);
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [draw, fitNow, fitAnimated, zoomBy]);

  const mid = (f: number) => {
    const v = V.current;
    zoomBy(v.w / 2, v.h / 2, f);
  };

  return (
    <div className="mapbox" ref={boxRef} tabIndex={0} aria-label="Map. Arrow keys move, plus and minus zoom, Home shows the whole map.">
      <canvas ref={cvRef} className="mapcv" />
      {props.children}
      <div className="zoom">
        <button onClick={() => mid(1.5)} aria-label="Zoom in" title="Zoom in (+)">
          <Icon k="plus" />
        </button>
        <button onClick={() => mid(1 / 1.5)} aria-label="Zoom out" title="Zoom out (−)">
          <Icon k="minus" />
        </button>
        <button onClick={fitAnimated} aria-label="Show the whole map" title="Show the whole map (Home)">
          <Icon k="fit" />
        </button>
      </div>
    </div>
  );
});
export default MapCanvas;
