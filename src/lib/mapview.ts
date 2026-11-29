/**
 * The map canvas: draws the minimap and lets the page draw its layers on top.
 * Zoom and pan follow what was measured on app.rundown.gg: zoom is anchored at the cursor,
 * about 1.08x per wheel tick with a short ease-out, pan glides after release and the map
 * cannot be thrown off screen. Positions are in map units: 0 to 10000 from the left and top edge.
 */

export type Tool = "pointer" | "rect" | "measure";
export interface Area {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
export interface MapViewOptions {
  /** arrow keys pan the map (off where arrow keys seek playback) */
  arrowKeys?: boolean;
  /** share of the smaller side the whole map fills at fit */
  fit?: number;
}

const SIZE = 10000;
const WHEEL_STEP = 1.08;
const ZOOM_TAU = 55; // ms, the zoom settles in about 200 ms
const GLIDE_TAU = 220; // ms
const MAX_ZOOM = 16;
const FLY_MS = 420; // ms, the shortest glide to a box of the map (fitBox)
const FLY_MS_PER_ZOOM = 160; // ms more for every doubling or halving of the zoom, up to two
const BACKDROP = "#2b2b2b";

/**
 * The minimaps are drawn on a black square. This finds the black that touches the border of the
 * picture and returns a soft mask that hides it, so the map sits on the backdrop without a box.
 */
function edgeMask(img: HTMLImageElement): HTMLCanvasElement {
  const N = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const c = cv.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(img, 0, 0, N, N);
  const px = c.getImageData(0, 0, N, N);
  const d = px.data;
  const dark = (i: number) => d[i * 4] < 14 && d[i * 4 + 1] < 14 && d[i * 4 + 2] < 14;
  const out = new Uint8Array(N * N);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!out[i] && dark(i)) {
      out[i] = 1;
      stack.push(i);
    }
  };
  for (let i = 0; i < N; i++) {
    push(i);
    push((N - 1) * N + i);
    push(i * N);
    push(i * N + N - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % N;
    if (x > 0) push(i - 1);
    if (x < N - 1) push(i + 1);
    if (i >= N) push(i - N);
    if (i < N * (N - 1)) push(i + N);
  }
  // soften: average over a small window, then keep only the inner half so no black rim is left
  const R = 3;
  const tmp = new Float32Array(N * N),
    soft = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 0;
      for (let k = -R; k <= R; k++) {
        const xx = Math.min(N - 1, Math.max(0, x + k));
        a += out[y * N + xx] ? 0 : 1;
      }
      tmp[y * N + x] = a / (2 * R + 1);
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 0;
      for (let k = -R; k <= R; k++) {
        const yy = Math.min(N - 1, Math.max(0, y + k));
        a += tmp[yy * N + x];
      }
      soft[y * N + x] = a / (2 * R + 1);
    }
  for (let i = 0; i < N * N; i++) {
    const t = Math.min(1, Math.max(0, (soft[i] - 0.5) * 2));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    d[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
  }
  c.putImageData(px, 0, 0);
  return cv;
}

export class MapView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  dpr = 1;
  cx = SIZE / 2;
  cy = SIZE / 2;
  /** CSS pixels per map unit */
  k = 0.05;
  fitK = 0.05;
  private tk = 0.05;
  private anchor: { sx: number; sy: number; u: number; v: number } | null = null;
  private vx = 0;
  private vy = 0;
  private target: { u: number; v: number } | null = null;
  /** one eased move of zoom and position together, from where the view was to where it should end */
  private fly: { t0: number; dur: number; k0: number; k1: number; u0: number; v0: number; u1: number; v1: number } | null = null;
  private raf = 0;
  private last = 0;
  private idleTimer = 0;
  private imgSmall: HTMLCanvasElement | null = null;
  private imgBig: HTMLCanvasElement | null = null;
  private mask: HTMLCanvasElement | null = null;
  private bigUrl: string | null = null;
  private drag: { x: number; y: number; t: number; moved: boolean; id: number } | null = null;
  /** a drag moved the view since the last frame (it moves it in the pointer handler, before the frame looks) */
  private dragged = false;
  private fitted = false;
  private ro: ResizeObserver;
  private opts: MapViewOptions;
  private disposed = false;

  tool: Tool = "pointer";
  sel: Area | null = null;
  private selStart: { u: number; v: number } | null = null;
  meas: { pts: number[]; done: boolean } | null = null;
  private cursor: { u: number; v: number } | null = null;
  private measPill: { x: number; y: number; w: number; h: number } | null = null;
  /** metres across the whole map, for the measure tool */
  metres = 1000;
  /** set by the page when the cursor is over something clickable */
  hot = false;

  draw: (ctx: CanvasRenderingContext2D, mv: MapView) => void = () => {};
  onSel: (a: Area | null) => void = () => {};
  onTool: (t: Tool) => void = () => {};
  onHover: (u: number, v: number, sx: number, sy: number) => void = () => {};
  onLeave: () => void = () => {};
  onClick: (u: number, v: number) => void = () => {};
  /** the view stopped changing (the heat layer redraws itself here) */
  onIdle: () => void = () => {};
  /** the person moved the map by hand */
  onUserMove: () => void = () => {};
  /** every frame the view changed */
  onView: () => void = () => {};

  constructor(canvas: HTMLCanvasElement, opts: MapViewOptions = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.ctx = canvas.getContext("2d")!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("pointerleave", this.onOut);
    canvas.addEventListener("dblclick", this.onDbl);
    window.addEventListener("keydown", this.onKey);
    this.resize();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.idleTimer);
    this.ro.disconnect();
    const c = this.canvas;
    c.removeEventListener("wheel", this.onWheel);
    c.removeEventListener("pointerdown", this.onDown);
    c.removeEventListener("pointermove", this.onMove);
    c.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointercancel", this.onUp);
    c.removeEventListener("pointerleave", this.onOut);
    c.removeEventListener("dblclick", this.onDbl);
    window.removeEventListener("keydown", this.onKey);
  }

  /** set the callbacks the page gives the map */
  on(h: Partial<Pick<MapView, "draw" | "onSel" | "onTool" | "onHover" | "onLeave" | "onClick" | "onIdle" | "onUserMove" | "onView">>) {
    Object.assign(this, h);
    this.invalidate();
  }
  setHot(v: boolean) {
    this.hot = v;
  }
  /** show another map: new picture, tools cleared, whole map in view */
  setMap(small: string, big: string | null, metres: number) {
    this.metres = metres;
    this.setImage(small, big);
    this.sel = null;
    this.meas = null;
    this.onSel(null);
    this.fit();
  }

  /* ---------- picture ---------- */

  setImage(small: string, big?: string | null) {
    this.imgSmall = null;
    this.imgBig = null;
    this.mask = null;
    this.bigUrl = big || null;
    const im = new Image();
    im.onload = () => {
      if (this.disposed) return;
      this.mask = edgeMask(im);
      this.imgSmall = this.cutOut(im);
      this.invalidate();
    };
    im.src = small;
  }
  private wantBig() {
    if (!this.bigUrl || this.imgBig) return;
    const url = this.bigUrl;
    this.bigUrl = null;
    const im = new Image();
    im.onload = () => {
      if (this.disposed) return;
      this.imgBig = this.cutOut(im);
      this.invalidate();
    };
    im.src = url;
  }
  /** the picture without the black around the map */
  private cutOut(im: HTMLImageElement): HTMLCanvasElement {
    const cv = document.createElement("canvas");
    cv.width = im.naturalWidth;
    cv.height = im.naturalHeight;
    const c = cv.getContext("2d")!;
    c.drawImage(im, 0, 0);
    if (this.mask) {
      c.globalCompositeOperation = "destination-in";
      c.imageSmoothingQuality = "high";
      c.drawImage(this.mask, 0, 0, cv.width, cv.height);
    }
    return cv;
  }

  /* ---------- geometry ---------- */

  X(u: number) {
    return (u - this.cx) * this.k + this.w / 2;
  }
  Y(v: number) {
    return (v - this.cy) * this.k + this.h / 2;
  }
  U(sx: number) {
    return (sx - this.w / 2) / this.k + this.cx;
  }
  V(sy: number) {
    return (sy - this.h / 2) / this.k + this.cy;
  }
  /** the part of the map on screen, in map units */
  visible(): Area {
    return { u0: this.U(0), v0: this.V(0), u1: this.U(this.w), v1: this.V(this.h) };
  }
  /** how far in the view is: 1 at fit */
  get zoom() {
    return this.k / this.fitK;
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    const old = this.fitK;
    this.fitK = (Math.min(this.w, this.h) * (this.opts.fit ?? 0.84)) / SIZE;
    if (!this.fitted) {
      this.fitted = true;
      this.k = this.tk = this.fitK;
    } else {
      this.k *= this.fitK / old;
      this.tk *= this.fitK / old;
    }
    this.clamp();
    // setting canvas.width wipes it; paint now so a resize (like the sliding page list) never shows a blank frame
    this.paint();
    this.invalidate();
    this.touch();
  }

  private clamp() {
    const mx = Math.min(SIZE / 2, (0.35 * this.w) / this.k);
    const my = Math.min(SIZE / 2, (0.35 * this.h) / this.k);
    this.cx = Math.min(SIZE - mx, Math.max(mx, this.cx));
    this.cy = Math.min(SIZE - my, Math.max(my, this.cy));
  }

  /* ---------- camera ---------- */

  invalidate() {
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame);
  }
  private touch() {
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.disposed) this.onIdle();
    }, 140);
  }

  fit() {
    this.fly = null;
    this.anchor = null;
    this.tk = this.fitK;
    this.target = { u: SIZE / 2, v: SIZE / 2 };
    this.vx = this.vy = 0;
    this.invalidate();
  }
  zoomBy(f: number, sx = this.w / 2, sy = this.h / 2) {
    this.tk = Math.min(this.fitK * MAX_ZOOM, Math.max(this.fitK, this.tk * f));
    this.anchor = { sx, sy, u: this.U(sx), v: this.V(sy) };
    this.target = null;
    this.fly = null;
    this.invalidate();
  }
  /**
   * Zoom in or out so that a box of the map (map units) fills the part of the view that is free.
   * `pad` is the room to leave at each side in pixels, for example for a card that lies over the map.
   */
  fitBox(u0: number, v0: number, u1: number, v1: number, pad: { l?: number; t?: number; r?: number; b?: number } = {}) {
    const l = pad.l ?? 0,
      t = pad.t ?? 0,
      r = pad.r ?? 0,
      b = pad.b ?? 0;
    const fw = Math.max(40, this.w - l - r),
      fh = Math.max(40, this.h - t - b);
    const k = Math.min(fw / Math.max(1, u1 - u0), fh / Math.max(1, v1 - v0));
    this.tk = Math.min(this.fitK * MAX_ZOOM, Math.max(this.fitK, k));
    // the middle of the box goes to the middle of the free part, which is off centre when the pads differ
    const u = (u0 + u1) / 2 + (r - l) / 2 / this.tk,
      v = (v0 + v1) / 2 + (b - t) / 2 / this.tk;
    // Zoom and position travel together on one eased curve, so the map glides to the box instead of
    // jumping to the new zoom first. A bigger change of zoom gets a little more time.
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = still ? 0 : FLY_MS + FLY_MS_PER_ZOOM * Math.min(2, Math.abs(Math.log2(this.tk / this.k)));
    this.fly = { t0: performance.now(), dur, k0: this.k, k1: this.tk, u0: this.cx, v0: this.cy, u1: u, v1: v };
    this.target = null;
    this.anchor = null;
    this.vx = this.vy = 0;
    this.invalidate();
  }
  /** glide so that this map point sits in the middle */
  centerOn(u: number, v: number) {
    this.fly = null;
    this.target = { u, v };
    this.anchor = null;
    this.invalidate();
  }
  nudge(dx: number, dy: number) {
    this.vx += dx / GLIDE_TAU;
    this.vy += dy / GLIDE_TAU;
    this.target = null;
    this.fly = null;
    this.invalidate();
  }

  private frame = (now: number) => {
    this.raf = 0;
    const dt = Math.min(64, this.last ? now - this.last : 16);
    this.last = now;
    let moving = false;
    const beforeK = this.k,
      beforeX = this.cx,
      beforeY = this.cy;

    if (this.fly) {
      const f = this.fly;
      const p = f.dur > 0 ? Math.min(1, Math.max(0, (now - f.t0) / f.dur)) : 1;
      // slow start, slow end
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      // zoom changes by equal steps of scale, which looks even to the eye
      this.k = f.k0 * Math.pow(f.k1 / f.k0, e);
      this.cx = f.u0 + (f.u1 - f.u0) * e;
      this.cy = f.v0 + (f.v1 - f.v0) * e;
      if (p >= 1) this.fly = null;
      else moving = true;
    } else if (Math.abs(this.tk - this.k) > this.k * 0.0005) {
      this.k += (this.tk - this.k) * (1 - Math.exp(-dt / ZOOM_TAU));
      moving = true;
    } else this.k = this.tk;
    if (this.anchor) {
      this.cx = this.anchor.u - (this.anchor.sx - this.w / 2) / this.k;
      this.cy = this.anchor.v - (this.anchor.sy - this.h / 2) / this.k;
      if (!moving) this.anchor = null;
    }
    if (this.target) {
      const f = 1 - Math.exp(-dt / 90);
      this.cx += (this.target.u - this.cx) * f;
      this.cy += (this.target.v - this.cy) * f;
      if (Math.hypot(this.target.u - this.cx, this.target.v - this.cy) * this.k < 0.3) this.target = null;
      else moving = true;
    }
    if (!this.drag && (Math.abs(this.vx) > 0.004 || Math.abs(this.vy) > 0.004)) {
      this.cx -= (this.vx * dt) / this.k;
      this.cy -= (this.vy * dt) / this.k;
      const d = Math.exp(-dt / GLIDE_TAU);
      this.vx *= d;
      this.vy *= d;
      moving = true;
    } else if (!this.drag) this.vx = this.vy = 0;
    this.clamp();

    this.paint();
    if (this.dragged || beforeK !== this.k || beforeX !== this.cx || beforeY !== this.cy) {
      this.dragged = false;
      this.onView();
      this.touch();
    }
    if (moving) this.invalidate();
    else this.last = 0;
  };

  private paint() {
    const { ctx, w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(0, 0, w, h);
    const x = this.X(0),
      y = this.Y(0),
      s = SIZE * this.k;
    let img = this.imgSmall;
    if (img && s * dpr > img.width * 1.15) {
      this.wantBig();
      if (this.imgBig) img = this.imgBig;
    }
    if (img) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 36;
      ctx.drawImage(img, x, y, s, s);
      ctx.restore();
    }
    this.draw(ctx, this);
    this.paintTools(ctx);
  }

  /* ---------- tools ---------- */

  setTool(t: Tool) {
    this.tool = t;
    if (t === "measure") this.meas = { pts: [], done: false };
    else if (this.meas && !this.meas.done) this.meas = null;
    this.selStart = null;
    this.setCursor();
    this.invalidate();
  }
  clearSel() {
    this.sel = null;
    this.onSel(null);
    this.invalidate();
  }
  private finishMeasure() {
    if (!this.meas) return;
    if (this.meas.pts.length >= 4) this.meas.done = true;
    else this.meas = null;
    this.tool = "pointer";
    this.onTool("pointer");
    this.setCursor();
    this.invalidate();
  }
  private metresOf(units: number) {
    return (units / SIZE) * this.metres;
  }
  private dist(m: number) {
    return m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${Math.round(m)}m`;
  }
  /** width and height of the selection in metres */
  areaSize(a: Area) {
    return { w: this.metresOf(Math.abs(a.u1 - a.u0)), h: this.metresOf(Math.abs(a.v1 - a.v0)) };
  }

  private pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, blue: boolean, close: boolean) {
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    const tw = ctx.measureText(text).width;
    const w = tw + 16 + (close ? 18 : 0),
      h = 20;
    const px = x - w / 2,
      py = y - h / 2;
    ctx.beginPath();
    ctx.roundRect(px, py, w, h, 6);
    ctx.fillStyle = blue ? "#2b57e0" : "rgba(29,29,29,0.92)";
    ctx.fill();
    if (!blue) {
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(text, px + 8, y + 0.5);
    if (close) {
      const cx = px + w - 13;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx - 3, y - 3);
      ctx.lineTo(cx + 3, y + 3);
      ctx.moveTo(cx + 3, y - 3);
      ctx.lineTo(cx - 3, y + 3);
      ctx.stroke();
    }
    return { x: px, y: py, w, h };
  }

  private paintTools(ctx: CanvasRenderingContext2D) {
    const a = this.sel;
    if (a) {
      const x0 = this.X(Math.min(a.u0, a.u1)),
        y0 = this.Y(Math.min(a.v0, a.v1)),
        x1 = this.X(Math.max(a.u0, a.u1)),
        y1 = this.Y(Math.max(a.v0, a.v1));
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = "#fff";
      for (const [hx, hy] of [
        [x0, y0],
        [x1, y0],
        [x0, y1],
        [x1, y1],
      ])
        ctx.fillRect(hx - 3.5, hy - 3.5, 7, 7);
    }
    const m = this.meas;
    this.measPill = null;
    if (m && m.pts.length) {
      const pts = m.pts.slice();
      if (!m.done && this.cursor) pts.push(this.cursor.u, this.cursor.v);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) ctx.moveTo(this.X(pts[i]), this.Y(pts[i + 1]));
        else ctx.lineTo(this.X(pts[i]), this.Y(pts[i + 1]));
      }
      ctx.stroke();
      ctx.fillStyle = "#fff";
      for (let i = 0; i < m.pts.length; i += 2) {
        ctx.beginPath();
        ctx.arc(this.X(m.pts[i]), this.Y(m.pts[i + 1]), 3.5, 0, 6.3);
        ctx.fill();
      }
      let total = 0;
      const segs = pts.length / 2 - 1;
      for (let i = 2; i < pts.length; i += 2) {
        const d = this.metresOf(Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
        total += d;
        const sx = (this.X(pts[i]) + this.X(pts[i - 2])) / 2,
          sy = (this.Y(pts[i + 1]) + this.Y(pts[i - 1])) / 2;
        const long = Math.hypot(this.X(pts[i]) - this.X(pts[i - 2]), this.Y(pts[i + 1]) - this.Y(pts[i - 1]));
        if (segs > 1 && long > 56) this.pill(ctx, this.dist(d), sx, sy, false, false);
      }
      if (segs >= 1) {
        const ex = this.X(pts[pts.length - 2]),
          ey = this.Y(pts[pts.length - 1]);
        const r = this.pill(ctx, this.dist(total), ex + 38, ey + 22, !m.done, m.done);
        if (m.done) this.measPill = r;
      }
    }
  }

  /* ---------- input ---------- */

  private pos(e: MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private setCursor() {
    const c = this.drag?.moved ? "grabbing" : this.tool !== "pointer" ? "crosshair" : this.hot ? "pointer" : "default";
    if (this.canvas.style.cursor !== c) this.canvas.style.cursor = c;
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.pos(e);
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 33;
    else if (e.deltaMode === 2) dy *= 400;
    // a pinch on a trackpad arrives as ctrl + wheel with small steps
    const f = e.ctrlKey ? Math.exp(-dy * 0.01) : Math.pow(WHEEL_STEP, -Math.max(-12, Math.min(12, dy / 100)));
    this.vx = this.vy = 0;
    this.zoomBy(f, p.x, p.y);
  };

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = this.pos(e);
    this.canvas.setPointerCapture(e.pointerId);
    if (this.tool === "rect") {
      this.selStart = { u: this.U(p.x), v: this.V(p.y) };
      this.sel = null;
      this.onSel(null);
      return;
    }
    if (this.tool === "measure") return;
    if (this.measPill) {
      const r = this.measPill;
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        this.meas = null;
        this.invalidate();
        return;
      }
    }
    this.vx = this.vy = 0;
    this.target = null;
    this.anchor = null;
    this.fly = null;
    this.tk = this.k;
    this.drag = { x: p.x, y: p.y, t: performance.now(), moved: false, id: e.pointerId };
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pos(e);
    this.cursor = { u: this.U(p.x), v: this.V(p.y) };
    if (this.tool === "rect" && this.selStart) {
      this.sel = { u0: this.selStart.u, v0: this.selStart.v, u1: this.cursor.u, v1: this.cursor.v };
      this.invalidate();
      return;
    }
    if (this.tool === "measure") {
      this.invalidate();
      return;
    }
    const d = this.drag;
    if (d) {
      const dx = p.x - d.x,
        dy = p.y - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      if (!d.moved) {
        d.moved = true;
        this.onLeave();
        this.onUserMove();
      }
      const now = performance.now();
      const dt = Math.max(1, now - d.t);
      this.cx -= dx / this.k;
      this.cy -= dy / this.k;
      // so the next frame counts this as a change of view: onView runs, and onIdle once the hand stops,
      // also when it stops before letting go (then there is no glide to report it)
      this.dragged = true;
      const mix = Math.min(1, dt / 60);
      this.vx += (dx / dt - this.vx) * mix;
      this.vy += (dy / dt - this.vy) * mix;
      d.x = p.x;
      d.y = p.y;
      d.t = now;
      this.setCursor();
      this.invalidate();
      return;
    }
    this.onHover(this.cursor.u, this.cursor.v, p.x, p.y);
    this.setCursor();
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pos(e);
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (this.tool === "rect") {
      const a = this.sel;
      this.selStart = null;
      if (a && Math.abs(a.u1 - a.u0) * this.k > 6 && Math.abs(a.v1 - a.v0) * this.k > 6) {
        // in whole map units, as the API takes a rectangle, so a box worked out here and one asked of the
        // server count the same things on its edges
        const r = Math.round;
        this.sel = { u0: r(Math.min(a.u0, a.u1)), v0: r(Math.min(a.v0, a.v1)), u1: r(Math.max(a.u0, a.u1)), v1: r(Math.max(a.v0, a.v1)) };
        this.onSel(this.sel);
        this.tool = "pointer";
        this.onTool("pointer");
        this.setCursor();
      } else this.sel = null;
      this.invalidate();
      return;
    }
    if (this.tool === "measure") {
      if (e.type === "pointerup" && this.meas && !this.meas.done) {
        const n = this.meas.pts.length;
        const u = this.U(p.x),
          v = this.V(p.y);
        // a double click sends two ups at the same spot: keep one point
        if (!n || Math.hypot(this.meas.pts[n - 2] - u, this.meas.pts[n - 1] - v) * this.k > 2) this.meas.pts.push(u, v);
        this.invalidate();
      }
      return;
    }
    const d = this.drag;
    this.drag = null;
    if (d && !d.moved && e.type === "pointerup") this.onClick(this.U(p.x), this.V(p.y));
    if (d && d.moved) {
      // no glide when the hand had stopped before letting go
      if (performance.now() - d.t > 90) this.vx = this.vy = 0;
      this.invalidate();
    }
    this.setCursor();
  };

  private onOut = () => {
    this.cursor = null;
    this.onLeave();
    if (this.tool === "measure") this.invalidate();
  };

  private onDbl = () => {
    if (this.tool === "measure") this.finishMeasure();
  };

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector(".overlay")) return;
    if (!this.canvas.isConnected || !this.w) return;
    const k = e.key;
    if (this.tool === "measure") {
      if (k === "Enter") return void this.finishMeasure();
      if (k === "Backspace" && this.meas) {
        this.meas.pts.splice(-2);
        return void this.invalidate();
      }
    }
    if (k === "Escape") {
      if (this.tool !== "pointer") {
        this.meas = this.meas?.done ? this.meas : null;
        this.selStart = null;
        this.tool = "pointer";
        this.onTool("pointer");
        this.setCursor();
      } else if (this.sel) this.clearSel();
      else if (this.meas) this.meas = null;
      this.invalidate();
      return;
    }
    if (k === "+" || k === "=") this.zoomBy(1.5);
    else if (k === "-" || k === "_") this.zoomBy(1 / 1.5);
    else if (k === "Home" || k === "0") this.fit();
    else if (this.opts.arrowKeys !== false && k.startsWith("Arrow")) {
      const s = 110;
      this.nudge(k === "ArrowLeft" ? s : k === "ArrowRight" ? -s : 0, k === "ArrowUp" ? s : k === "ArrowDown" ? -s : 0);
      this.onUserMove();
    } else return;
    e.preventDefault();
  };
}
