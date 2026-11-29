"use client";

import { ChevronLeftIcon, ChevronRightIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { ClockIcon } from "@heroicons/react/16/solid";
import { useMemo, type CSSProperties } from "react";
import { clockPHT, dayLabel, mmss, shortId, shortPlayer, type Ev, type Journey, type Match } from "@/lib/data";
import { COLOR, type GlyphKey } from "@/lib/markers";
import { Glyph, ViewIcon } from "./Glyph";
import { UntrackedNote } from "./Inferred";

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

/** the player's events by minute of the match, in the order they happened */
function byMinute(j: Journey, events: Ev[]): { minute: number; rows: Row[]; bar: string }[] {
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
export function cardHeight(j: Journey, events: Ev[]): number {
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
  tallest,
  noteFor,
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
  step?: { index: number; total: number; go: (d: 1 | -1) => void };
  /**
   * Set while stepping through a box's players: the height in pixels of the tallest card among them.
   * The card's top is then held where that tallest card's top is, so the buttons stay under the mouse,
   * and each card is only as tall as its own list, growing downwards.
   */
  tallest?: number;
  /** set while the inferred layer is on: a short note for a kill or death whose other side has no file */
  noteFor?: (e: Ev) => string | null;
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
        </div>
        <div className="jc-tab r">
          {step ? (
            <>
              <span className="jc-step" role="group" aria-label="Players in the selected area">
                <button onClick={() => step.go(-1)} aria-label="Previous player in the selected area" title="Previous player in the selected area">
                  <ChevronLeftIcon />
                </button>
                <span title={step.index < 0 ? `This player is not one of the ${step.total} in the selected area` : `Player ${step.index + 1} of the ${step.total} in the selected area`}>
                  {step.index < 0 ? "–" : step.index + 1}/{step.total}
                </span>
                <button onClick={() => step.go(1)} aria-label="Next player in the selected area" title="Next player in the selected area">
                  <ChevronRightIcon />
                </button>
              </span>
              <i className="jc-dv" />
            </>
          ) : null}
          <button className="jc-x" onClick={onClose} aria-label="Clear the selected player" title="Clear the selected player (Esc)">
            <XMarkIcon />
          </button>
        </div>
      </div>
      <div className="jc-body">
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
                  const note = r.ev && noteFor && (r.k === "kill" || r.k === "death") && !peerOf(r.ev) ? noteFor(r.ev) : null;
                  return (
                  <div className="jc-row" key={i}>
                    <button className="jc-hit" onClick={onShowRoute} aria-label={`${NAME[r.k]}${r.n > 1 ? `, ${r.n} times` : ""} at ${mmss(r.t)}. ${note ? `${note} ` : ""}Show the whole route`} title={note ? `${NAME[r.k]}. ${note} (inferred)` : NAME[r.k]} />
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
                    {note ? <UntrackedNote text={note} /> : null}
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
