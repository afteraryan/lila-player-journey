"use client";

import { useRef, useState } from "react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/20/solid";
import { clockPHT, dayLabel, mmss, type MapId, type Match, type Meta } from "@/lib/data";
import { DAYS, defaultScope, DURMAX, filtersDefault, NMAX, pass, scopeLine, setScope, useView, type Scope } from "@/lib/store";
import { CloseButton, Overlay } from "./ui";
import { DateField } from "./picker/DateField";
import { RangeRow } from "./picker/RangeRow";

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
