"use client";

import { useEffect, useRef, useState } from "react";
import { dayLabel } from "@/lib/data";
import { ALL_DAYS, daysText } from "@/lib/store";
import { CalendarIcon } from "../Glyph";
import { usePresence } from "../ui";

/* ---------- date: a calendar with range picking, as in the first viewer ---------- */

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FIRST_DAY = 10; // the data runs from 10 to 14 February 2026; 1 February 2026 is a Sunday

export function DateField({ days, counts, onChange }: { days: boolean[]; counts: number[]; onChange: (days: boolean[]) => void }) {
  const [open, setOpen] = useState(false);
  /** the first day of a range being picked, or null */
  const [anchor, setAnchor] = useState<number | null>(null);
  /** the day under the mouse, to preview the range while it is being picked */
  const [hov, setHov] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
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
  const sel = days.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  const allOn = sel.length === days.length;
  const lo = sel[0],
    hi = sel[sel.length - 1];
  const click = (d: number) => {
    if (anchor === null) {
      setAnchor(d);
      onChange(days.map((_, i) => i === d));
    } else {
      const a = Math.min(anchor, d),
        b = Math.max(anchor, d);
      setAnchor(null);
      onChange(days.map((_, i) => i >= a && i <= b));
    }
  };
  return (
    <div className="select" ref={box}>
      <button className="btn datebtn" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open}>
        <span>{daysText(days)}</span>
        <CalendarIcon />
      </button>
      {shown ? (
        <div className={`cal${leaving ? " out" : ""}`} role="dialog" aria-label="Choose dates">
          <div className="cal-head">
            <span className="t14">February 2026</span>
          </div>
          <div className="cal-grid">
            {WEEK.map((w) => (
              <span key={w} className="cal-wd">
                {w}
              </span>
            ))}
            {Array.from({ length: 28 }, (_, i) => {
              const date = i + 1;
              const d = date - FIRST_DAY;
              if (d < 0 || d >= days.length)
                return (
                  <span key={date} className="cal-day off">
                    <b>{date}</b>
                  </span>
                );
              // while a range is being picked, show it growing from the first day to the day under the mouse
              const pa = anchor !== null && hov !== null ? Math.min(anchor, hov) : null;
              const pb = anchor !== null && hov !== null ? Math.max(anchor, hov) : null;
              const on = pa !== null && pb !== null ? d >= pa && d <= pb : days[d] && !allOn;
              const a = pa !== null ? pa : lo,
                b = pb !== null ? pb : hi;
              const end = on && (d === a || d === b);
              return (
                <button
                  key={date}
                  className={`cal-day${on ? " in" : ""}${end ? " end" : ""}${on && d === a ? " lo" : ""}${on && d === b ? " hi" : ""}${anchor === d ? " first" : ""}`}
                  aria-pressed={on}
                  aria-label={`${dayLabel(d)}, ${counts[d]} matches`}
                  onClick={() => click(d)}
                  onMouseEnter={() => setHov(d)}
                  onMouseLeave={() => setHov(null)}
                >
                  <b>{date}</b>
                  <small>{counts[d]}</small>
                </button>
              );
            })}
          </div>
          <button
            className={`cal-all${allOn ? " on" : ""}`}
            aria-pressed={allOn}
            onClick={() => {
              setAnchor(null);
              onChange(ALL_DAYS());
            }}
          >
            <span>All 5 days</span>
            <small>{counts.reduce((a, b) => a + b, 0)}</small>
          </button>
        </div>
      ) : null}
    </div>
  );
}
