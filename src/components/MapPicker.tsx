"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/20/solid";
import { clockPHT, dayLabel, mmss, type MapId, type Match, type Meta } from "@/lib/data";
import { ALL_DAYS, DAYS, daysText, defaultScope, DURMAX, filtersDefault, NMAX, pass, scopeLine, setScope, useView, type Range, type Scope } from "@/lib/store";
import { CalendarIcon } from "./Glyph";
import { CloseButton, Overlay, usePresence } from "./ui";

const thumb = (id: MapId) => `/maps/thumb_${id}.webp`;

/** the card at the top of the side panel; a click opens "Map and matches" */
export function MapCard({ meta, onPrefetch }: { meta: Meta | null; onPrefetch?: (s: Scope) => void }) {
  const scope = useView((s) => s.scope);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="mapcard" onClick={() => setOpen(true)} aria-label="Change the map and the matches shown">
        <span className="thumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb(scope.map)} alt="" />
        </span>
        <span className="names">
          <span className="t14">{meta?.mapById[scope.map].name ?? " "}</span>
          <span className="t12">{scopeLine(meta?.mapById[scope.map], scope)}</span>
        </span>
        <ChevronUpDownIcon />
      </button>
      {open && meta ? <Picker meta={meta} start={scope} onClose={() => setOpen(false)} onPrefetch={onPrefetch} /> : null}
    </>
  );
}

type SortKey = "date" | "time" | "dur" | "h" | "b" | "p";
const SORTS: Record<SortKey, (m: Match) => number> = {
  date: (m) => m.start,
  time: (m) => (m.start + 8 * 3600e3) % 864e5,
  dur: (m) => m.dur,
  h: (m) => m.humans,
  b: (m) => m.bots,
  p: (m) => m.humans + m.bots,
};
const COLS: { k: SortKey; name: string; tip: string; num?: boolean }[] = [
  { k: "date", name: "Date", tip: "Date the match started" },
  { k: "time", name: "Start", tip: "Start time, Philippine time (UTC+8)" },
  { k: "dur", name: "Duration", tip: "Minutes and seconds" },
  { k: "h", name: "Humans", tip: "Human players with a file", num: true },
  { k: "b", name: "Bots", tip: "Bots with a file", num: true },
  { k: "p", name: "Players", tip: "Humans plus bots", num: true },
];

/**
 * "Map and matches". The match table of every map is already in the browser, so filtering, sorting and
 * ticking here ask nothing of the server. `onPrefetch` (the Heatmaps page) starts loading a map's data
 * when the mouse rests on its tile or on Apply.
 */
function Picker({ meta, start, onClose, onPrefetch }: { meta: Meta; start: Scope; onClose: () => void; onPrefetch?: (s: Scope) => void }) {
  const [want, setWant] = useState<Scope>(start);
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warm = (s: Scope | null) => {
    if (rest.current) clearTimeout(rest.current);
    if (s && onPrefetch) rest.current = setTimeout(() => onPrefetch(s), 120);
  };
  const tileScope = (id: MapId): Scope => ({ ...defaultScope(id), days: want.days, hum: want.hum, bot: want.bot, dur: want.dur });
  const [sort, setSort] = useState<{ k: SortKey; dir: number }>({ k: "date", dir: 1 });
  const info = meta.mapById[want.map];
  const excl = new Set(want.excl);
  const list = info.matches.filter((m) => pass(m, want));
  const key = SORTS[sort.k];
  const rows = list.slice().sort((x, y) => (key(x) - key(y)) * sort.dir || x.start - y.start);
  const ticked = list.filter((m) => !excl.has(m.id)).length;
  const patch = (p: Partial<Scope>) => setWant({ ...want, match: null, ...p });
  const same = JSON.stringify(want) === JSON.stringify(start);

  const bins = (k: "dur" | "hum" | "bot") => {
    const n = k === "dur" ? 30 : NMAX + 1;
    const b = new Array<number>(n).fill(0);
    for (const m of info.matches) if (pass(m, want, k)) b[k === "dur" ? Math.min(n - 1, Math.floor(m.dur / 30)) : Math.min(NMAX, k === "hum" ? m.humans : m.bots)]++;
    return b;
  };

  return (
    <Overlay onClose={onClose}>
      <div className="modal" role="dialog" aria-label="Map and matches">
        <div className="modal-head">
          <h2>Map and matches</h2>
          <CloseButton big onClick={onClose} />
        </div>
        <div className="modal-body pick2">
          <div className="pick2-maps">
            <p className="group-label">Map</p>
            {meta.maps.map((m) => (
              <button
                key={m.id}
                className={`maptile${want.map === m.id ? " on" : ""}`}
                aria-pressed={want.map === m.id}
                onClick={() => setWant(tileScope(m.id))}
                onMouseEnter={() => warm(tileScope(m.id))}
                onFocus={() => warm(tileScope(m.id))}
                onMouseLeave={() => warm(null)}
              >
                <span className="pic">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb(m.id)} alt="" />
                </span>
                <span className="cap">
                  <span className="t14">{m.name}</span>
                  <span className="t12">{m.matches.length} matches</span>
                </span>
                {want.map === m.id ? (
                  <span className="tick">
                    <CheckIcon />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="pick2-main">
            <div className="filters">
              <div className="frow">
                <span className="flab">Date</span>
                <DateField days={want.days} counts={DAYS.map((d) => info.matches.filter((m) => m.day === d && pass(m, want, "days")).length)} onChange={(days) => patch({ days })} />
                <span style={{ flex: 1 }} />
                <button className="minibtn fill" disabled={filtersDefault(want) && !want.excl.length && !want.match} onClick={() => setWant(defaultScope(want.map))}>
                  Reset filters
                </button>
              </div>
              <RangeRow label="Duration" min={0} max={DURMAX} step={30} cont bins={bins("dur")} value={want.dur} one={mmss} onChange={(dur) => patch({ dur })} />
              <RangeRow label="Humans" min={0} max={NMAX} step={1} sqrt bins={bins("hum")} value={want.hum} one={(v) => (v >= NMAX ? `${NMAX}+` : String(v))} onChange={(hum) => patch({ hum })} />
              <RangeRow label="Bots" min={0} max={NMAX} step={1} sqrt bins={bins("bot")} value={want.bot} one={(v) => (v >= NMAX ? `${NMAX}+` : String(v))} onChange={(bot) => patch({ bot })} />
            </div>
            <div className="sec-head" style={{ justifyContent: "space-between" }}>
              <h2>Matches on the map</h2>
              <span className="t12">
                {want.match ? (
                  <>
                    <b style={{ color: "var(--txt)" }}>1</b> shown alone
                  </>
                ) : (
                  <>
                    <b style={{ color: "var(--txt)" }}>{ticked}</b> of {list.length}
                  </>
                )}
              </span>
            </div>
            <div className="mlist">
              <div className="mrow mhead">
                <span>
                  <input
                    type="checkbox"
                    aria-label="Tick or untick every match in the list"
                    checked={list.length > 0 && ticked === list.length}
                    ref={(el) => {
                      if (el) el.indeterminate = ticked > 0 && ticked < list.length;
                    }}
                    disabled={!list.length}
                    onChange={() => {
                      const allOn = ticked === list.length;
                      const ex = new Set(want.excl);
                      for (const m of list) {
                        if (allOn) ex.add(m.id);
                        else ex.delete(m.id);
                      }
                      patch({ excl: [...ex] });
                    }}
                  />
                </span>
                {COLS.map((c) => (
                  <button
                    key={c.k}
                    className={c.num ? "n" : ""}
                    title={c.tip}
                    aria-pressed={sort.k === c.k}
                    onClick={() => setSort({ k: c.k, dir: sort.k === c.k ? -sort.dir : c.k === "date" || c.k === "time" ? 1 : -1 })}
                  >
                    {c.name}
                    <i>{sort.k === c.k ? (sort.dir > 0 ? "↑" : "↓") : ""}</i>
                  </button>
                ))}
              </div>
              <div className="mrows">
                {rows.map((m) => {
                  const on = !excl.has(m.id);
                  return (
                    <div
                      key={m.id}
                      className={`mrow${on ? "" : " off"}${want.match === m.id ? " sel" : ""}`}
                      title="Click the row to show this match alone. Click it again to go back."
                      onClick={() => setWant({ ...want, match: want.match === m.id ? null : m.id })}
                    >
                      <span onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Show the match of ${dayLabel(m.day)} at ${clockPHT(m.start)}`}
                          checked={on}
                          onChange={() => {
                            const ex = new Set(want.excl);
                            if (on) ex.add(m.id);
                            else ex.delete(m.id);
                            patch({ excl: [...ex] });
                          }}
                        />
                      </span>
                      <span>{dayLabel(m.day)}</span>
                      <span>{clockPHT(m.start)}</span>
                      <span>{mmss(m.dur)}</span>
                      <span className={`n${m.humans ? "" : " zero"}`}>{m.humans}</span>
                      <span className={`n${m.bots ? "" : " zero"}`}>{m.bots}</span>
                      <span className="n">{m.humans + m.bots}</span>
                    </div>
                  );
                })}
                {!rows.length ? <p className="empty-note">No matches fit these filters.</p> : null}
              </div>
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <div className="cur">
            <span className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(want.map)} alt="" />
            </span>
            <div>
              <p className="t14">{info.name}</p>
              <p className="t12">{scopeLine(info, want)}</p>
            </div>
          </div>
          <div className="acts">
            <button
              className="btn primary"
              disabled={same || (!want.match && !ticked)}
              onMouseEnter={() => warm(want)}
              onFocus={() => warm(want)}
              onMouseLeave={() => warm(null)}
              onClick={() => {
                setScope(want);
                onClose();
              }}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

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
  /** a continuous scale (duration); otherwise one slot per whole number from `min` (bins[0] is `min`) */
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
  const pLo = (v: number) => (cont ? (v - min) / (max - min) : (v - min) / n);
  const pHi = (v: number) => (cont ? (v - min) / (max - min) : (v - min + 1) / n);
  const vLo = (p: number) => (cont ? Math.round((p * (max - min)) / step) * step : Math.floor(p * n) + min);
  const vHi = (p: number) => (cont ? Math.round((p * (max - min)) / step) * step : Math.ceil(p * n) - 1 + min);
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
            <i key={i} className={(cont ? i * step >= lo && (i + 1) * step <= hi : i + min >= lo && i + min <= hi) ? "in" : ""} style={{ height: v ? `${Math.max(8, (val(v) / mx) * 100)}%` : 0 }} />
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
