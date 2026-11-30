"use client";

import { ChevronLeftIcon, ChevronRightIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { ClockIcon } from "@heroicons/react/16/solid";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { clockPHT, dayLabel, mmss, shortId, shortPlayer, type Ev, type Journey, type Match } from "@/lib/data";
import { COLOR, type GlyphKey } from "@/lib/markers";
import { Glyph, ViewIcon } from "./Glyph";
import { Bar } from "./Loading";

/** what one row of the card shows: an event of the player, or where their route starts and ends */
type Kind = "first" | "last" | "kill" | "death" | "storm" | "loot";
interface Row {
  t: number;
  k: Kind;
  /** loot pickups one after the other share a row: one icon each */
  n: number;
  ev?: Ev;
}
const NAME: Record<Kind, string> = { first: "First seen", last: "Last seen", kill: "Kill", death: "Death", storm: "Death in the storm", loot: "Loot" };
/** the bar of a minute takes the colour of the most serious thing that happened in it */
const BAR: [Kind, string][] = [
  ["death", COLOR.death],
  ["storm", COLOR.storm],
  ["kill", COLOR.kill],
  ["loot", COLOR.loot],
];
const BAR_QUIET = "rgb(255 255 255 / 0.3)";
/** the note on the "Last seen" row (the Users page: how the journey was inferred to end); two short lines at most, so the row keeps its 28 px */
const END_NOTE: CSSProperties = {
  flex: "0 1 auto",
  maxWidth: 150,
  overflow: "hidden",
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  fontSize: 10.5,
  lineHeight: "12px",
  fontStyle: "italic",
  color: "var(--txt3)",
  pointerEvents: "none",
};

/** what the list needs of a journey: when it starts and ends and whether it died */
type Span = Pick<Journey, "firstT" | "lastT" | "died">;
/** the player's events by minute of the match, in the order they happened */
function byMinute(j: Span, events: Ev[]): { minute: number; rows: Row[]; bar: string }[] {
  const list: Row[] = [{ t: j.firstT, k: "first", n: 1 }];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    // identical rows of the same second were merged in the data: loot keeps its count, a fight gets its rows back
    if (e.g === "loot") list.push({ t: e.t, k: "loot", n: e.n, ev: e });
    else for (let i = 0; i < e.n; i++) list.push({ t: e.t, k: e.g, n: 1, ev: e });
  }
  if (!j.died) list.push({ t: j.lastT, k: "last", n: 1 });
  const out: { minute: number; rows: Row[]; bar: string }[] = [];
  for (const r of list) {
    const minute = Math.floor(Math.max(0, r.t) / 60);
    let blk = out[out.length - 1];
    if (!blk || blk.minute !== minute) out.push((blk = { minute, rows: [], bar: BAR_QUIET }));
    const prev = blk.rows[blk.rows.length - 1];
    if (r.k === "loot" && prev && prev.k === "loot") prev.n += r.n;
    else blk.rows.push({ ...r });
  }
  for (const blk of out) blk.bar = BAR.find(([k]) => blk.rows.some((r) => r.k === k))?.[1] ?? BAR_QUIET;
  return out;
}

// The card's sizes in pixels, as set in globals.css (.jcard and .jc-*). They are needed to know how tall a
// player's card will be before it is drawn.
const TOP_H = 42 + 48 + 18; // the tabs, the day/time/counts line, the list's own padding
const ROW_H = 28;
const BLOCK_GAP = 5;
const LOOT_PER_LINE = 9; // loot icons that fit on one line of a row
const LOOT_LINE_H = 24;
/** how tall the card of this player is, in pixels */
export function cardHeight(j: Span, events: Ev[]): number {
  let h = TOP_H;
  for (const b of byMinute(j, events)) {
    h += BLOCK_GAP;
    for (const r of b.rows) h += r.k === "loot" && r.n > LOOT_PER_LINE ? Math.max(ROW_H, Math.ceil(r.n / LOOT_PER_LINE) * LOOT_LINE_H + 4) : ROW_H;
  }
  return h;
}

/** two small grey chevrons: from the event towards the other player, or towards the death */
function Chevrons({ left }: { left?: boolean }) {
  return (
    <svg className="jc-arw" width="12" height="10" viewBox="0 0 12 10" style={left ? { transform: "scaleX(-1)" } : undefined} aria-hidden="true">
      <path d="M1.5 1.5L5 5 1.5 8.5M6.5 1.5L10 5 6.500 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** the players a drawn box selects, as the card steps through them; `loading` while the server works them out */
export interface Step {
  index: number;
  total: number;
  go: (d: 1 | -1) => void;
  loading?: boolean;
  /** what is stepped through, for the buttons' names ("user", "journey"); unset: the players of a drawn box */
  what?: string;
  /** a small picture before the numbers, telling two steppers apart */
  icon?: ReactNode;
}
/** "3/10" between two chevrons in the card's right tab; a spinner in place of the numbers while the list loads */
function Stepper({ step }: { step?: Step }) {
  if (!step) return null;
  if (step.what) {
    const w = step.what;
    return (
      <>
        <span className="jc-step" role="group" aria-label={`${w[0].toUpperCase()}${w.slice(1)}s`}>
          {step.icon}
          <button onClick={() => step.go(-1)} aria-label={`Previous ${w}`} title={`Previous ${w}`}>
            <ChevronLeftIcon />
          </button>
          <span title={step.index < 0 ? `Not one of the ${step.total}` : `${w[0].toUpperCase()}${w.slice(1)} ${step.index + 1} of ${step.total}`}>
            {step.index < 0 ? "–" : step.index + 1}/{step.total}
          </span>
          <button onClick={() => step.go(1)} aria-label={`Next ${w}`} title={`Next ${w}`}>
            <ChevronRightIcon />
          </button>
        </span>
        <i className="jc-dv" />
      </>
    );
  }
  return (
    <>
      <span className="jc-step" role="group" aria-label="Players in the selected area">
        <button onClick={() => step.go(-1)} disabled={step.loading} aria-label="Previous player in the selected area" title="Previous player in the selected area">
          <ChevronLeftIcon />
        </button>
        {step.loading ? (
          <span title="Finding the players in the selected area" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 28 }}>
            <i className="spin" role="img" aria-label="Finding the players in the selected area" />
          </span>
        ) : (
          <span title={step.index < 0 ? `This player is not one of the ${step.total} in the selected area` : `Player ${step.index + 1} of the ${step.total} in the selected area`}>
            {step.index < 0 ? "–" : step.index + 1}/{step.total}
          </span>
        )}
        <button onClick={() => step.go(1)} disabled={step.loading} aria-label="Next player in the selected area" title="Next player in the selected area">
          <ChevronRightIcon />
        </button>
      </span>
      <i className="jc-dv" />
    </>
  );
}

/**
 * The card in its place while the selected player's match (or a box's list of players) loads:
 * the same tabs, grey bars where the lines will be.
 */
export function PlayerCardWaiting({ step, onClose, label }: { step?: Step; onClose: () => void; label: string }) {
  return (
    <section className="jcard waiting" aria-label={label} aria-busy="true">
      <div className="jc-tabs">
        <div className="jc-tab l">
          <Bar w={20} h={20} round />
          <Bar w={84} h={12} />
        </div>
        <div className="jc-tab r">
          <Stepper step={step} />
          <button className="jc-x" onClick={onClose} aria-label="Clear the selected player" title="Clear the selected player (Esc)">
            <XMarkIcon />
          </button>
        </div>
      </div>
      <div className="jc-body">
        <div className="skelstack">
          <span className="sr-only">{label}</span>
          {[120, 180, 150, 90, 160].map((w, i) => (
            <div className="skelline" key={i}>
              <Bar w={28} h={10} />
              <Bar w={w} h={12} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * The selected player on the Map page: who they are, their match, and everything they did, minute by minute.
 * Events have no words: a kill is the kill icon, chevrons and the victim; a death is the death icon,
 * chevrons pointing at it and the killer. The other player's id is shown only when the data knows who it was.
 */
export default function PlayerCard({
  j,
  events,
  match,
  peers,
  onPick,
  onShowRoute,
  onLive,
  onClose,
  step,
  steps,
  mark,
  below,
  waiting,
  tallest,
  noteFor,
  endNote,
}: {
  j: Journey;
  events: Ev[];
  match: Match;
  /** every player of the same match, to look up the other side of a fight */
  peers: Journey[];
  /** select another player of this match */
  onPick: (j: number, t: number) => void;
  /** bring the whole route of this player into view */
  onShowRoute: () => void;
  onLive: () => void;
  onClose: () => void;
  /**
   * Set while a drawn box holds several players: which of them this is (0 for the first, -1 when this
   * player is not one of them), how many there are, and the way to the next (1) or the one before (-1).
   */
  step?: Step;
  /** several steppers side by side (the Users page: its users, then the user's journeys) */
  steps?: Step[];
  /** a small marker beside the id (the Users page: which group the user is in) */
  mark?: ReactNode;
  /** a stepper on its own row under the tabs, above the day and time (the Users page: the user's journeys) */
  below?: Step;
  /** the next player's match is loading: this card stays, dimmed, until it arrives */
  waiting?: boolean;
  /**
   * Set while stepping through a box's players: the height in pixels of the tallest card among them.
   * The card's top is then held where that tallest card's top is, so the buttons stay under the mouse,
   * and each card is only as tall as its own list, growing downwards.
   */
  tallest?: number;
  /** set while the inferred layer is on: a short note for a kill or death whose other side has no file */
  noteFor?: (e: Ev) => string | null;
  /** a short note on the "Last seen" row: how the journey was inferred to end (the Users page) */
  endNote?: string | null;
}) {
  const blocks = useMemo(() => byMinute(j, events), [j, events]);
  const kills = events.reduce((n, e) => n + (e.g === "kill" ? e.n : 0), 0);
  const loot = events.reduce((n, e) => n + (e.g === "loot" ? e.n : 0), 0);
  const [, dayNum, month] = dayLabel(match.day).split(" ");
  const title = j.id ? shortPlayer(j.id) : j.name;

  /** the other player of a fight: their icon, inside a pill with their id when the data knows who it was */
  const peerOf = (e: Ev) => (e.other != null ? peers.find((x) => x.j === e.other) : undefined);
  /**
   * Is the other side of this fight known at all? A bot's death row does not say whether a human or a
   * bot killed it, so without the killer's own row there is nothing true to draw.
   */
  const knowsOther = (e: Ev) => !!peerOf(e) || !(e.g === "death" && e.bot);
  const other = (e: Ev) => {
    const p = peerOf(e);
    if (!p || !p.id) return <Glyph k={p ? (p.bot ? "b" : "h") : e.otherHuman ? "h" : "b"} size={18} />;
    // the icon comes from the other player's own file, which is surer than this event's row
    const k: GlyphKey = p.bot ? "b" : "h";
    return (
      <button className="jc-who" onClick={() => onPick(p.j, e.t)} title={`Show the route of ${p.bot ? "bot" : "human"} ${shortPlayer(p.id)}`}>
        <Glyph k={k} size={18} />
        {shortPlayer(p.id)}
      </button>
    );
  };

  return (
    <section className={`jcard${tallest ? " held" : ""}`} style={tallest ? ({ "--jc-tallest": `${tallest}px` } as CSSProperties) : undefined} aria-label={`Selected player ${title}`}>
      <div className="jc-tabs">
        <div className="jc-tab l">
          <Glyph k={j.bot ? "b" : "h"} size={20} />
          <p className="jc-id" title={j.id || undefined}>
            {title}
          </p>
          <button className="jc-live" onClick={onLive} aria-label="Open this match in Live Map" title="Open in Live Map">
            <ViewIcon k="time" />
          </button>
          {mark}
        </div>
        <div className="jc-tab r">
          <Stepper step={step} />
          {steps?.map((st, i) => <Stepper key={i} step={st} />)}
          <button className="jc-x" onClick={onClose} aria-label="Clear the selected player" title="Clear the selected player (Esc)">
            <XMarkIcon />
          </button>
        </div>
      </div>
      <div className={`jc-body${waiting ? " dimmed" : ""}`}>
        {below ? (
          <div className="jc-jrow">
            <Stepper step={below} />
          </div>
        ) : null}
        <div className="jc-head">
          <span className="jc-cal" title={dayLabel(match.day)}>
            <b>{month.toUpperCase()}</b>
            <span>{dayNum}</span>
          </span>
          <span className="jc-stack">
            <span title="Match start">
              <ClockIcon />
              {clockPHT(match.start)}
            </span>
            <span title={`Match ${match.id}`}>
              <ViewIcon k="routes" />
              {shortId(match.id)}
            </span>
          </span>
          <span className="jc-counts">
            <span title="Kills">
              <Glyph k="kill" size={16} />
              {kills}
            </span>
            <span title="Loot pickups">
              <Glyph k="loot" size={16} />
              {loot}
            </span>
          </span>
        </div>
        <ol className="jc-list">
          {blocks.map((b) => (
            <li className="jc-blk" key={b.minute}>
              <span className="jc-min">{b.minute}:00</span>
              <i className="jc-bar" style={{ background: b.bar }} />
              <div>
                {b.rows.map((r, i) => {
                  // an inferred note, only for a fight whose other side the data does not know
                  const note = r.k === "last" && endNote ? endNote : r.ev && noteFor && (r.k === "kill" || r.k === "death") && !peerOf(r.ev) ? noteFor(r.ev) : null;
                  return (
                  <div className="jc-row" key={i}>
                    <button className="jc-hit" onClick={onShowRoute} aria-label={`${NAME[r.k]}${r.n > 1 ? `, ${r.n} times` : ""} at ${mmss(r.t)}. ${note ? `${note} ` : ""}Show the whole route`} title={note ? `${NAME[r.k]}. ${note}${r.k === "last" ? "" : " (inferred)"}` : NAME[r.k]} />
                    {r.k === "loot" ? (
                      <span className="jc-loots">
                        {Array.from({ length: r.n }, (_, n) => (
                          <Glyph k="loot" size={20} key={n} />
                        ))}
                      </span>
                    ) : (
                      <span className="jc-ev">
                        <Glyph k={r.k} size={20} />
                        {r.ev && r.k === "kill" ? (
                          <>
                            <Chevrons />
                            {other(r.ev)}
                          </>
                        ) : null}
                        {r.ev && r.k === "death" && knowsOther(r.ev) ? (
                          <>
                            <Chevrons left />
                            {other(r.ev)}
                          </>
                        ) : null}
                      </span>
                    )}
                    {note && r.ev ? (
                      <span className="jc-who plain" title={note}>
                        {r.ev.otherHuman ? "Untracked human" : "Untracked bot"}
                      </span>
                    ) : null}
                    {note && r.k === "last" ? <span style={END_NOTE}>{note}</span> : null}
                    <time>{mmss(r.t)}</time>
                  </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
