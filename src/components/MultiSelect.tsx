"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon as Check16 } from "@heroicons/react/16/solid";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { usePresence } from "./ui";

export interface MultiOption<T> {
  value: T;
  label: string;
  /** a small picture before the name, such as a map thumbnail */
  pic?: string;
  count?: number;
}

/** a button that opens a list of checkboxes; the list stays open while boxes are ticked */
export function MultiSelect<T extends string>({
  icon,
  allLabel,
  value,
  options,
  onChange,
}: {
  icon?: ReactNode;
  /** the label when every option is ticked, such as "All maps" */
  allLabel: string;
  value: T[];
  options: MultiOption<T>[];
  onChange: (v: T[]) => void;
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
  const all = value.length === options.length;
  const label = all ? allLabel : value.length === 0 ? "No map" : value.length === 1 ? options.find((o) => o.value === value[0])?.label : `${value.length} maps`;
  const toggle = (v: T) => onChange(options.map((o) => o.value).filter((x) => (x === v ? !value.includes(x) : value.includes(x))));
  const total = options.reduce((a, o) => a + (o.count || 0), 0);
  return (
    <div className="select" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
          {icon}
          <span>{label}</span>
        </span>
        <ChevronDownIcon />
      </button>
      {shown ? (
        <div className={`menu down multi${leaving ? " out" : ""}`} role="listbox" aria-multiselectable="true">
          <label className="row">
            <input type="checkbox" checked={all} onChange={() => onChange(all ? [] : options.map((o) => o.value))} />
            <span className="cb">
              <Check16 />
            </span>
            <span className="name">{allLabel}</span>
            <span className="num">{total.toLocaleString("en-US")}</span>
          </label>
          <div className="sep" />
          {options.map((o) => (
            <label key={o.value} className="row">
              <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
              <span className="cb">
                <Check16 />
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {o.pic ? <img src={o.pic} alt="" /> : null}
              <span className="name">{o.label}</span>
              {o.count != null ? <span className="num">{o.count.toLocaleString("en-US")}</span> : null}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
