"use client";

import { useRef } from "react";
import type { Range } from "@/lib/store";

/* ---------- a range filter: two numbers, a small histogram and a slider with two handles ---------- */

export function RangeRow({
  label,
  min,
  max,
  step,
  cont,
  sqrt,
  bins,
  value,
  one,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  /** a continuous scale (duration); otherwise one slot per whole number */
  cont?: boolean;
  sqrt?: boolean;
  bins: number[];
  value: Range;
  one: (v: number) => string;
  onChange: (r: Range) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const which = useRef<"lo" | "hi" | null>(null);
  const n = bins.length;
  const [lo, hi] = value;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const pLo = (v: number) => (cont ? (v - min) / (max - min) : v / n);
  const pHi = (v: number) => (cont ? (v - min) / (max - min) : (v + 1) / n);
  const vLo = (p: number) => (cont ? Math.round((p * (max - min)) / step) * step : Math.floor(p * n));
  const vHi = (p: number) => (cont ? Math.round((p * (max - min)) / step) * step : Math.ceil(p * n) - 1);
  const setLo = (v: number) => onChange([clamp(v, min, hi - (cont ? step : 0)), hi]);
  const setHi = (v: number) => onChange([lo, clamp(v, lo + (cont ? step : 0), max)]);
  const at = (e: React.PointerEvent) => {
    const r = strip.current!.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  const move = (e: React.PointerEvent) => {
    const p = at(e);
    if (which.current === "lo") setLo(vLo(p));
    else setHi(vHi(p));
  };
  const val = (v: number) => (sqrt ? Math.sqrt(v) : v);
  const mx = Math.max(1, ...bins.map(val));
  const a = pLo(lo) * 100,
    b = pHi(hi) * 100;
  const keys = (set: (v: number) => void, cur: number) => (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    set(cur + d * step);
  };
  return (
    <div className="frow erow">
      <span className="flab">{label}</span>
      <div className="enums">
        <NumBtn label={`${label}, lowest`} text={one(lo)} value={lo} step={step} set={setLo} />
        <span>to</span>
        <NumBtn label={`${label}, highest`} text={cont && hi >= max ? "Any" : one(hi)} value={hi} step={step} set={setHi} />
      </div>
      <div
        className="estrip"
        ref={strip}
        onPointerDown={(e) => {
          const p = at(e);
          const t = (e.target as HTMLElement).dataset.h as "lo" | "hi" | undefined;
          which.current = t || (Math.abs(p - pLo(lo)) <= Math.abs(p - pHi(hi)) ? "lo" : "hi");
          e.currentTarget.setPointerCapture(e.pointerId);
          if (!t) move(e);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          if (which.current && e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
        }}
        onPointerUp={() => {
          which.current = null;
        }}
      >
        <div className="ehist">
          {bins.map((v, i) => (
            <i key={i} className={(cont ? i * step >= lo && (i + 1) * step <= hi : i >= lo && i <= hi) ? "in" : ""} style={{ height: v ? `${Math.max(8, (val(v) / mx) * 100)}%` : 0 }} />
          ))}
        </div>
        <div className="etrack">
          <div className="efill" style={{ left: `${a}%`, right: `${100 - b}%` }} />
        </div>
        <button className="ehd" data-h="lo" role="slider" aria-label={`${label}, lowest`} aria-valuemin={min} aria-valuemax={max} aria-valuenow={lo} aria-valuetext={one(lo)} style={{ left: `${a}%` }} onKeyDown={keys(setLo, lo)} />
        <button className="ehd" data-h="hi" role="slider" aria-label={`${label}, highest`} aria-valuemin={min} aria-valuemax={max} aria-valuenow={hi} aria-valuetext={one(hi)} style={{ left: `${b}%` }} onKeyDown={keys(setHi, hi)} />
      </div>
    </div>
  );
}

/** a number of a range filter: drag it sideways to change it (7px per step), or use the arrow keys */
function NumBtn({ label, text, value, step, set }: { label: string; text: string; value: number; step: number; set: (v: number) => void }) {
  const from = useRef<{ x: number; v: number } | null>(null);
  return (
    <button
      className="enum"
      aria-label={label}
      title="Drag sideways to change"
      onPointerDown={(e) => {
        from.current = { x: e.clientX, v: value };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const s = from.current;
        if (!s) return;
        const v = s.v + Math.round((e.clientX - s.x) / 7) * step;
        if (v !== value) set(v);
      }}
      onPointerUp={() => {
        from.current = null;
      }}
      onKeyDown={(e) => {
        const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        set(value + d * step);
      }}
    >
      {text}
    </button>
  );
}
