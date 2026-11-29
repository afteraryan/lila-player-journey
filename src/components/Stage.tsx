"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { XMarkIcon } from "@heroicons/react/20/solid";
import type { MapId } from "@/lib/data";
import { Glyph } from "./Glyph";
import { NumChip } from "./Loading";
import { MapView, type Area, type MapViewOptions, type Tool } from "@/lib/mapview";

const HAS_4K: Record<MapId, boolean> = { AmbroseValley: true, GrandRift: false, Lockdown: true };

/** makes the map canvas work and loads the minimap of the chosen map */
export function useMapView(mapId: MapId | null, metres: number, opts?: MapViewOptions): [RefObject<HTMLCanvasElement | null>, MapView | null] {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [mv, setMv] = useState<MapView | null>(null);
  const optsRef = useRef(opts);
  useEffect(() => {
    if (!ref.current) return;
    const m = new MapView(ref.current, optsRef.current);
    setMv(m);
    return () => m.dispose();
  }, []);
  useEffect(() => {
    if (!mv || !mapId) return;
    mv.setMap(`/maps/${mapId}.webp`, HAS_4K[mapId] ? `/maps/${mapId}_4k.webp` : null, metres);
  }, [mv, mapId, metres]);
  return [ref, mv];
}

export function ZoomButtons({ mv }: { mv: MapView | null }) {
  // the zoom level is read every frame and shown when its rounded value changes
  const [zoom, setZoom] = useState("1.0");
  useEffect(() => {
    if (!mv) return;
    let raf = 0;
    const tick = () => {
      const z = mv.zoom.toFixed(1);
      setZoom((old) => (old === z ? old : z));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mv]);
  return (
    <div className="zoomer">
      <span className="zlevel" title="Zoom level: 1.0 shows the whole map">
        {zoom}×
      </span>
      <button onClick={() => mv?.zoomBy(1.6)} aria-label="Zoom in" title="Zoom in (+)">
        <Glyph k="plus" mono />
      </button>
      <button onClick={() => mv?.zoomBy(1 / 1.6)} aria-label="Zoom out" title="Zoom out (-)">
        <Glyph k="minus" mono />
      </button>
      <button onClick={() => mv?.fit()} aria-label="Fit the whole map" title="Fit the whole map (Home)">
        <Glyph k="fit" mono />
      </button>
    </div>
  );
}

/* tool pictures taken from rundown's own icon set */
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PointerIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M6 3v15l3.5-3.4L12 20.1l2.1-.9-2.6-5.5h5z" />
  </svg>
);
const RectIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <rect x="3.75" y="5.25" width="16.5" height="13.5" rx="1.5" strokeDasharray="3 2" />
  </svg>
);
const RulerIcon = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M3.4 15.6 15.6 3.4a1.5 1.5 0 0 1 2.1 0l2.9 2.9a1.5 1.5 0 0 1 0 2.1L8.4 20.6a1.5 1.5 0 0 1-2.1 0l-2.9-2.9a1.5 1.5 0 0 1 0-2.1Z" />
    <path d="M6 13l1.5 1.5M8.5 10.5l2.25 2.25M11 8l1.5 1.5M13.5 5.5l2.25 2.25" />
  </svg>
);

export interface AreaRow {
  key: string;
  icon: ReactNode;
  name: string;
  value: string;
  /** how many times the map-wide average; null when there is nothing to compare */
  ratio: number | null;
  /** the numbers are on their way: grey chips are shown instead */
  pending?: boolean;
}

/** share of the map the area covers (the part of it that lies on the map) */
export function areaShare(a: Area) {
  const w = Math.max(0, Math.min(10000, a.u1) - Math.max(0, a.u0));
  const h = Math.max(0, Math.min(10000, a.v1) - Math.max(0, a.v0));
  return (w * h) / 1e8;
}
export const inArea = (a: Area, u: number, v: number) => u >= a.u0 && u <= a.u1 && v >= a.v0 && v <= a.v1;
/** 91234 to "91.2K" */
export function compact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K`;
  if (Number.isInteger(n)) return n.toLocaleString("en-US");
  return n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
}

/** the floating toolbar, the hint line of the measure tool and the "Selected area" card */
export function MapTools({
  mv,
  firstCol,
  valueCol,
  rowsFor,
  onArea,
}: {
  mv: MapView | null;
  firstCol: string;
  valueCol: string;
  rowsFor: (a: Area) => AreaRow[];
  /** told when a box is drawn or cleared, for a page that does more with the box than count what is in it */
  onArea?: (a: Area | null) => void;
}) {
  const [tool, setTool] = useState<Tool>("pointer");
  const [area, setArea] = useState<Area | null>(null);
  const [, tick] = useState(0);
  // where the person dragged the "Selected area" card to; until then it sits in the top left corner
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const tell = useRef(onArea);
  useEffect(() => {
    tell.current = onArea;
  }, [onArea]);
  useEffect(() => {
    if (!mv) return;
    mv.on({
      onTool: setTool,
      onSel: (a) => {
        setArea(a);
        tell.current?.(a);
      },
      onView: () => tick((n) => n + 1),
    });
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".overlay")) return;
      const k = e.key.toLowerCase();
      const next: Tool | null = k === "v" ? "pointer" : k === "r" ? "rect" : k === "m" ? "measure" : null;
      if (!next) return;
      mv.setTool(next);
      setTool(next);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      mv.on({ onTool: () => {}, onSel: () => {}, onView: () => {} });
    };
  }, [mv]);
  const pick = (t: Tool) => {
    mv?.setTool(t);
    setTool(t);
  };

  let card: ReactNode = null;
  if (mv && area) {
    const rows = rowsFor(area);
    const size = mv.areaSize(area);
    const cardH = 84 + rows.length * 36;
    // The card starts in the top left corner of the map area, where it covers the least of the map,
    // and stays wherever it is dragged to. It is kept inside the map area.
    const left = Math.max(8, Math.min(mv.w - 328, at ? at.x : 12));
    const top = Math.max(8, Math.min(Math.max(8, mv.h - cardH - 8), at ? at.y : 12));
    card = (
      <section className="selcard" style={{ left, top }} aria-label="Selected area">
        <header
          title="Drag to move this card"
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            grab.current = { dx: e.clientX - left, dy: e.clientY - top };
          }}
          onPointerMove={(e) => {
            const g = grab.current;
            if (g) setAt({ x: e.clientX - g.dx, y: e.clientY - g.dy });
          }}
          onPointerUp={() => {
            grab.current = null;
          }}
          onPointerCancel={() => {
            grab.current = null;
          }}
        >
          <div>
            <p className="t14">Selected area</p>
            <p className="t12">
              {Math.round(size.w)}m × {Math.round(size.h)}m
            </p>
          </div>
          <button className="xbtn" onClick={() => mv.clearSel()} aria-label="Close">
            <XMarkIcon />
          </button>
        </header>
        <div className="selhead">
          <span className="c1">{firstCol}</span>
          <span className="c2">{valueCol}</span>
          <span className="c3" title="How many times denser this area is than the map as a whole">
            vs. avg
          </span>
        </div>
        <ul>
          {rows.map((r) => (
            <li key={r.key} className={r.pending ? "wait" : r.ratio == null ? "zero" : ""}>
              {r.icon}
              <span className="c1">{r.name}</span>
              <span className="c2">{r.pending ? <NumChip w={34} /> : r.value}</span>
              <span className="c3">{r.pending ? <NumChip w={30} /> : r.ratio == null ? <span className="ratio none">–</span> : <span className="ratio">{r.ratio.toFixed(1)}×</span>}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <>
      {card}
      {tool === "measure" ? (
        <div className="hint">
          Click to add points <em>·</em> <kbd>↵</kbd> <span>Finish</span> <em>·</em> <kbd>⌫</kbd> <span>Undo</span>
        </div>
      ) : tool === "rect" ? (
        <div className="hint">
          Drag to select an area <em>·</em> <kbd>Esc</kbd> <span>Cancel</span>
        </div>
      ) : null}
      <div className="toolbar" role="toolbar" aria-label="Map tools">
        <button className={tool === "pointer" ? "on" : ""} onClick={() => pick("pointer")} aria-label="Pointer" title="Pointer (V)">
          <PointerIcon />
        </button>
        <button className={tool === "rect" ? "on" : ""} onClick={() => pick("rect")} aria-label="Rectangle select" title="Rectangle select (R)">
          <RectIcon />
        </button>
        <button className={tool === "measure" ? "on" : ""} onClick={() => pick("measure")} aria-label="Measure distance" title="Measure distance (M)">
          <RulerIcon />
        </button>
      </div>
    </>
  );
}
