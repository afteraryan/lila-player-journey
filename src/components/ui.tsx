"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon as Check16 } from "@heroicons/react/16/solid";
import { ChevronLeftIcon, ChevronRightIcon, MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { loadMeta, type Meta } from "@/lib/data";
import { COLOR, type GlyphKey } from "@/lib/markers";
import { Glyph } from "./Glyph";
import type { LayerId } from "@/lib/store";
import { useQuery, type Query } from "./useApi";
import { NumChip } from "./Loading";

/* ---------- data hooks ---------- */

/** the maps and every match table (from /api/meta and /api/matches), with loading and error states */
export function useMetaQuery(): Query<Meta> {
  return useQuery("meta+matches", loadMeta);
}
/** the maps and every match table, or null until they have arrived */
export function useMeta(): Meta | null {
  return useMetaQuery().data ?? null;
}

/* ---------- motion ---------- */

/** how long a popup takes to close; matches the "out" animations in globals.css */
export const LEAVE_MS = 120;

/**
 * Keeps a popup on the page for a moment after it is closed, so it can play its closing animation.
 * Returns whether to render it, and whether it is on its way out.
 */
export function usePresence(open: boolean): [boolean, boolean] {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const t = setTimeout(() => setMounted(false), LEAVE_MS);
    return () => clearTimeout(t);
  }, [open, mounted]);
  return [open || mounted, !open && mounted];
}

/** inside an Overlay: closes it after its closing animation */
const LeaveCtx = createContext<((done: () => void) => void) | null>(null);

/* ---------- small parts ---------- */

/** the icon of a map layer: the same glyph the map stamps */
const LAYER_GLYPH: Record<LayerId, GlyphKey> = { spawnH: "first", spawnB: "first", areaH: "first", areaB: "first", lastH: "last", lastB: "last", routeH: "h", routeB: "b", killH: "kill", killB: "kill", deathH: "death", deathB: "death", storm: "storm", lootH: "loot", lootB: "loot" };
export function LayerIcon({ id, size }: { id: LayerId; size: number }) {
  if (id === "areaH" || id === "areaB") {
    // a spawn area is drawn as a see-through disc: solid edge for humans, dashed for bots
    const c = id === "areaB" ? COLOR.bot : COLOR.human;
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="mk" style={{ flexShrink: 0 }} aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill={c} fillOpacity={0.3} stroke={c} strokeWidth={1.6} strokeDasharray={id === "areaB" ? "3.4 2.4" : undefined} />
      </svg>
    );
  }
  const who = id === "storm" || id === "routeH" || id === "routeB" ? undefined : id.endsWith("B") ? "b" : "h";
  return <Glyph k={LAYER_GLYPH[id]} who={who} size={size} className="mk" style={{ flexShrink: 0 }} />;
}

export function Field({
  value,
  onChange,
  placeholder,
  autoFocus,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="field">
      <MagnifyingGlassIcon />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        spellCheck={false}
      />
    </label>
  );
}

/** one row of a layer list: checkbox, small picture, name, count on the right */
export function CheckRow({
  checked,
  onChange,
  icon,
  name,
  count,
  busy,
  onWarm,
  wrap,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: LayerId;
  name: string;
  /** null while the count is not known yet (a grey chip) */
  count: number | null;
  /** the layer's markers are loading: a small spinner where the count sits */
  busy?: boolean;
  /** the mouse rests on the row: start loading the layer early */
  onWarm?: () => void;
  /** a long name wraps onto a second line instead of being cut off (the narrower Inferred box) */
  wrap?: boolean;
}) {
  return (
    <label className="row" title={name} onMouseEnter={onWarm} onFocus={onWarm}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="cb">
        <Check16 />
      </span>
      {icon ? <LayerIcon id={icon} size={24} /> : null}
      <span className="name" style={wrap ? { whiteSpace: "normal", lineHeight: "17px" } : undefined}>
        {name}
      </span>
      <span className="num">
        {busy ? <i className="spin rowspin" role="img" aria-label={`Loading ${name}`} /> : count == null ? <NumChip w={24} /> : count.toLocaleString("en-US")}
      </span>
    </label>
  );
}

export interface Option<T> {
  value: T;
  label: string;
}
/** a button that opens a short list of choices */
export function Select<T extends string | number | null>({
  label,
  icon,
  value,
  options,
  onChange,
  dir = "down",
  width,
}: {
  label?: string;
  icon?: ReactNode;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  dir?: "up" | "down";
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  const [shown, leaving] = usePresence(open);
  const cur = options.find((o) => o.value === value);
  return (
    <div className="select" ref={ref}>
      <button className="btn" style={width ? { width, justifyContent: "space-between" } : undefined} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
          {icon}
          {label ? <span className="k">{label}</span> : null}
          <span>{cur?.label}</span>
        </span>
        <ChevronDownIcon />
      </button>
      {shown ? (
        <div className={`menu ${dir}${leaving ? " out" : ""}`} role="listbox">
          {options.map((o) => (
            <button
              key={String(o.value)}
              role="option"
              aria-selected={o.value === value}
              className={o.value === value ? "on" : ""}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <i>{o.value === value ? <Check16 /> : null}</i>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** dimmed, blurred backdrop with its content in the middle; Escape or a click outside closes it */
export function Overlay({ onClose, children, align }: { onClose: () => void; children: ReactNode; align?: "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  /** play the closing animation, then run done (onClose, or a close button's own handler) */
  const leave = useCallback(
    (done: () => void) => {
      if (leaving) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
      setLeaving(true);
      setTimeout(done, LEAVE_MS);
    },
    [leaving],
  );
  useEffect(() => {
    // with two dialogs open, Escape closes only the one on top
    const esc = (e: KeyboardEvent) => {
      const all = document.querySelectorAll(".overlay");
      if (e.key === "Escape" && all[all.length - 1] === ref.current) leave(onClose);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, leave]);
  return (
    <LeaveCtx.Provider value={leave}>
      <div
        ref={ref}
        className={`overlay${align === "right" ? " right" : ""}${leaving ? " out" : ""}`}
        style={align === "right" ? { justifyContent: "flex-end" } : undefined}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) leave(onClose);
        }}
      >
        {children}
      </div>
    </LeaveCtx.Provider>
  );
}

export function CloseButton({ onClick, big }: { onClick: () => void; big?: boolean }) {
  const leave = useContext(LeaveCtx);
  return (
    <button className={`xbtn${big ? " big" : ""}`} onClick={() => (leave ? leave(onClick) : onClick())} aria-label="Close">
      <XMarkIcon />
    </button>
  );
}

export function Switch({ on, onChange, title, text }: { on: boolean; onChange: (v: boolean) => void; title: string; text?: string }) {
  return (
    <label className="toggle">
      <div>
        <p>{title}</p>
        {text ? <p>{text}</p> : null}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} className="sw" onClick={() => onChange(!on)} />
    </label>
  );
}

/**
 * The control on the right edge of a side panel: chevrons that hide the panel, bring it back, or (on the
 * Users page) widen it over the map. It straddles the panel's border, so it takes no room from the panel.
 * `left` and `right` are what the two chevrons do; a missing one is not drawn.
 */
export function PanelEdge({ left, right }: { left?: { title: string; go: () => void }; right?: { title: string; go: () => void } }) {
  return (
    <div className="pedge" role="group" aria-label="Panel">
      {left ? (
        <button onClick={left.go} aria-label={left.title} title={left.title}>
          <ChevronLeftIcon />
        </button>
      ) : null}
      {right ? (
        <button onClick={right.go} aria-label={right.title} title={right.title}>
          <ChevronRightIcon />
        </button>
      ) : null}
    </div>
  );
}
