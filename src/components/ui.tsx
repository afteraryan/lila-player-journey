"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon as Check16 } from "@heroicons/react/16/solid";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { loadMap, loadMeta, type MapData, type MapId, type Meta } from "@/lib/data";
import { COLOR, type GlyphKey } from "@/lib/markers";
import { Glyph } from "./Glyph";
import type { LayerId } from "@/lib/store";

/* ---------- data hooks ---------- */

let metaNow: Meta | null = null;
export function useMeta(): Meta | null {
  const [m, setM] = useState<Meta | null>(metaNow);
  useEffect(() => {
    if (metaNow) return;
    let live = true;
    loadMeta().then((x) => {
      metaNow = x;
      if (live) setM(x);
    });
    return () => {
      live = false;
    };
  }, []);
  return m;
}

const mapNow: Partial<Record<MapId, MapData>> = {};
export function useMapData(id: MapId | null): MapData | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id || mapNow[id]) return;
    let live = true;
    loadMap(id).then((d) => {
      mapNow[id] = d;
      if (live) bump((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [id]);
  return id ? mapNow[id] || null : null;
}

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
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: LayerId;
  name: string;
  count: number;
}) {
  return (
    <label className="row" title={name}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="cb">
        <Check16 />
      </span>
      {icon ? <LayerIcon id={icon} size={24} /> : null}
      <span className="name">{name}</span>
      <span className="num">{count.toLocaleString("en-US")}</span>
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
      {open ? (
        <div className={`menu ${dir}`} role="listbox">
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
  useEffect(() => {
    // with two dialogs open, Escape closes only the one on top
    const esc = (e: KeyboardEvent) => {
      const all = document.querySelectorAll(".overlay");
      if (e.key === "Escape" && all[all.length - 1] === ref.current) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="overlay"
      style={align === "right" ? { justifyContent: "flex-end" } : undefined}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

export function CloseButton({ onClick, big }: { onClick: () => void; big?: boolean }) {
  return (
    <button className={`xbtn${big ? " big" : ""}`} onClick={onClick} aria-label="Close">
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
