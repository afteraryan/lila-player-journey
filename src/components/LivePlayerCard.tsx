"use client";

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { MapIcon } from "@heroicons/react/24/outline";
import { useMemo, type ReactNode } from "react";
import { mmss, shortPlayer, type Ev, type Journey } from "@/lib/data";
import { COLOR, type GlyphKey } from "@/lib/markers";
import { routeLength } from "@/lib/playback";
import { Glyph, ViewIcon } from "./Glyph";

/** one row of the list: a kill, a death, or the loot pickups of one minute that came one after the other */
interface Row {
  t: number;
  k: Ev["g"];
  n: number;
  ev: Ev;
}
const NAME: Record<Ev["g"], string> = { kill: "Kill", death: "Death", storm: "Death in the storm", loot: "Loot" };
const DIST_COLOR = "#8fb4ff";

/** the player's events in the order they happened */
function rowsOf(events: Ev[]): Row[] {
  const out: Row[] = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    // identical rows of the same second were merged in the data: loot keeps its count, a fight gets its rows back
    if (e.g !== "loot") {
      for (let i = 0; i < e.n; i++) out.push({ t: e.t, k: e.g, n: 1, ev: e });
      continue;
    }
    const prev = out[out.length - 1];
    if (prev && prev.k === "loot" && Math.floor(prev.t / 60) === Math.floor(e.t / 60)) prev.n += e.n;
    else out.push({ t: e.t, k: "loot", n: e.n, ev: e });
  }
  return out;
}

/** a ring that closes as `a` reaches `b`, with an icon in the middle */
function Ring({ a, b, color, children }: { a: number; b: number; color: string; children: ReactNode }) {
  const C = 2 * Math.PI * 22;
  const part = b > 0 ? Math.min(1, a / b) : 0;
  return (
    <span className="lc-rg">
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="22" fill="none" stroke="rgb(255 255 255 / 0.106)" strokeWidth="5" />
        {part > 0 ? <circle cx="26" cy="26" r="22" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${part * C} ${C}`} /> : null}
      </svg>
      {children}
    </span>
  );
}
const Frac = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <b className="lc-frac">
    {a}
    <small>/{b}</small>
  </b>
);

function Chevrons({ left }: { left?: boolean }) {
  return (
    <svg className="jc-arw" width="12" height="10" viewBox="0 0 12 10" style={left ? { transform: "scaleX(-1)" } : undefined} aria-hidden="true">
      <path d="M1.5 1.5L5 5 1.5 8.5M6.5 1.5L10 5 6.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/** a film camera from the side: the body with a round lens cut out, and the lens hood */
const CameraIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M3.5 5.5h8A1.5 1.5 0 0 1 13 7v6a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 2 13V7a1.5 1.5 0 0 1 1.5-1.5z M7.5 7.6a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 0 0 0-4.8z M14 8.7l3.3-2.1a.45.45 0 0 1 .7.38v6.04a.45.45 0 0 1-.7.38L14 11.3z" />
  </svg>
);
/** the four corners of a viewfinder around a dot */
const FocusIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 7V4.5a1 1 0 0 1 1-1H7M13 3.5h2.5a1 1 0 0 1 1 1V7M16.5 13v2.5a1 1 0 0 1-1 1H13M7 16.5H4.5a1 1 0 0 1-1-1V13M10 8.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z" />
  </svg>
);

/**
 * The selected player on the Live Map. Down the left: jump to the previous or next event, the camera
 * that follows the player, and focus. On the right: how far the player has come by now out of their
 * whole match (kills, loot, distance), how they ended, and every event they have.
 */
export default function LivePlayerCard({
  j,
  events,
  peers,
  t,
  scale,
  walked,
  outcome,
  otherIsBot,
  track,
  onTrack,
  focus,
  onFocus,
  onSeek,
  onPick,
  onStep,
  onOpenMap,
  onClose,
}: {
  j: Journey;
  /** every event of this player in the match */
  events: Ev[];
  /** every player of the match, to look up the other side of a fight */
  peers: Journey[];
  /** seconds into the match */
  t: number;
  /** metres across the map */
  scale: number;
  /** metres this player has covered by now */
  walked: number;
  /** how the player ended, in words */
  outcome: string;
  otherIsBot: (e: Ev) => boolean;
  track: boolean;
  onTrack: (v: boolean) => void;
  /** only this player is on the map and the timeline, and the camera follows them */
  focus: boolean;
  onFocus: (v: boolean) => void;
  onSeek: (t: number) => void;
  /** select another player of the match */
  onPick: (j: number) => void;
  /** the player before (-1) or after (1) this one on the map */
  onStep: (d: number) => void;
  onOpenMap: () => void;
  onClose: () => void;
}) {
  const rows = useMemo(() => rowsOf(events), [events]);
  const all = useMemo(() => {
    let bots = 0,
      humans = 0,
      loot = 0;
    for (const e of events) {
      if (e.g === "kill") {
        if (otherIsBot(e)) bots += e.n;
        else humans += e.n;
      } else if (e.g === "loot") loot += e.n;
    }
    return { bots, humans, loot, dist: routeLength(j, scale) };
    // otherIsBot reads the same match data the events come from
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, j, scale]);
  let bots = 0,
    humans = 0,
    loot = 0;
  for (const e of events) {
    if (e.t > t) continue;
    if (e.g === "kill") {
      if (otherIsBot(e)) bots += e.n;
      else humans += e.n;
    } else if (e.g === "loot") loot += e.n;
  }
  const km = all.dist >= 1000;
  const dist = (m: number) => (km ? (m / 1000).toFixed(2) : String(Math.round(m)));

  const prev = [...rows].reverse().find((r) => r.t < t - 0.05);
  const next = rows.find((r) => r.t > t + 0.05);
  const title = j.id ? shortPlayer(j.id) : j.name;

  const peerOf = (e: Ev) => (e.other != null ? peers.find((x) => x.j === e.other) : undefined);
  // a bot's death row does not say who killed it, so without the killer's own row there is nothing true to draw
  const knowsOther = (e: Ev) => !!peerOf(e) || !(e.g === "death" && e.bot);
  const other = (e: Ev) => {
    const p = peerOf(e);
    const k: GlyphKey = (p ? p.bot : otherIsBot(e)) ? "b" : "h";
    if (!p || !p.id) return <Glyph k={k} size={18} />;
    return (
      <button className="jc-who" onClick={() => onPick(p.j)} title={`Select ${p.bot ? "bot" : "human"} ${shortPlayer(p.id)}`}>
        <Glyph k={k} size={18} />
        {shortPlayer(p.id)}
      </button>
    );
  };

  return (
    <section className="jcard lcard" aria-label={`Selected player ${title}`}>
      <div className="jc-tabs">
        <div className="jc-tab l">
          <Glyph k={j.bot ? "b" : "h"} size={20} />
          <p className="jc-id" title={j.id || undefined}>
            {title}
          </p>
          <button className="jc-live" onClick={onOpenMap} aria-label="Open this player in the Map view" title="Open in Map">
            <MapIcon />
          </button>
        </div>
        <div className="jc-tab r">
          <button className="jc-x" onClick={() => onStep(-1)} aria-label="Previous player on the map" title="Previous player on the map (,)">
            <ChevronLeftIcon />
          </button>
          <button className="jc-x" onClick={() => onStep(1)} aria-label="Next player on the map" title="Next player on the map (.)">
            <ChevronRightIcon />
          </button>
          <i className="jc-dv" />
          <button className="jc-x" onClick={onClose} aria-label="Clear the selected player" title="Clear the selected player">
            <XMarkIcon />
          </button>
        </div>
      </div>
      <div className="jc-body">
        <div className="lc-wrap">
          <div className="lc-rail">
            <span className="lc-step" role="group" aria-label="Jump between this player's events">
              <button onClick={() => prev && onSeek(prev.t)} disabled={!prev} aria-label="Previous event" title="Previous event">
                <ChevronUpIcon />
              </button>
              <span title={next ? `Next event: ${NAME[next.k]} at ${mmss(next.t)}` : "No more events"}>{next ? <Glyph k={next.k} size={16} /> : <i />}</span>
              <button onClick={() => next && onSeek(next.t)} disabled={!next} aria-label="Next event" title="Next event">
                <ChevronDownIcon />
              </button>
            </span>
            <i className="lc-dv" />
            <button className="lc-btn" onClick={() => onTrack(!track)} aria-pressed={track} aria-label="Track player" title="Track player: the camera follows this player">
              <CameraIcon />
            </button>
            <button
              className="lc-btn"
              onClick={() => onFocus(!focus)}
              aria-pressed={focus}
              aria-label="Focus on this player"
              title="Focus: track this player and show only them on the map and the timeline"
            >
              <FocusIcon />
            </button>
          </div>
          <div className="lc-main">
            <div className="lc-rings">
              <div title="Kills so far, out of this player's kills in the match">
                <Ring a={bots + humans} b={all.bots + all.humans} color={COLOR.kill}>
                  <Glyph k="kill" size={20} />
                </Ring>
                <Frac a={bots + humans} b={all.bots + all.humans} />
                <span className="lc-mini">
                  <span title="Bots killed so far">
                    <Glyph k="b" size={13} />
                    {bots}/{all.bots}
                  </span>
                  <span title="Humans killed so far">
                    <Glyph k="h" size={13} />
                    {humans}/{all.humans}
                  </span>
                </span>
              </div>
              <div title="Loot pickups so far, out of this player's pickups in the match">
                <Ring a={loot} b={all.loot} color={COLOR.loot}>
                  <Glyph k="loot" size={20} />
                </Ring>
                <Frac a={loot} b={all.loot} />
              </div>
              <div title="Distance so far, out of this player's distance in the match">
                <Ring a={walked} b={all.dist} color={DIST_COLOR}>
                  <ViewIcon k="routes" style={{ width: 18, height: 18, color: DIST_COLOR }} />
                </Ring>
                <Frac a={dist(Math.min(walked, all.dist))} b={`${dist(all.dist)}${km ? "km" : "m"}`} />
              </div>
            </div>
            <div className="lc-out">
              <Glyph k={j.died === 2 ? "storm" : j.died ? "death" : "last"} size={16} />
              <span>{outcome}</span>
              <b>{mmss(j.died ? j.endT : j.lastT)}</b>
            </div>
            <p className="lc-sub">
              <span>Events</span>
              <span>{events.reduce((n, e) => n + e.n, 0)}</span>
            </p>
            <div className="lc-evs">
              {rows.map((r, i) => (
                <div className="jc-row" key={i}>
                  <button className="jc-hit" onClick={() => onSeek(Math.max(0, r.t - 2))} aria-label={`${NAME[r.k]}${r.n > 1 ? `, ${r.n} times` : ""} at ${mmss(r.t)}. Jump to this moment`} title={`${NAME[r.k]}. Jump to this moment`} />
                  <time>{mmss(r.t)}</time>
                  {r.k === "loot" ? (
                    <span className="jc-loots">
                      {Array.from({ length: r.n }, (_, n) => (
                        <Glyph k="loot" size={20} key={n} />
                      ))}
                    </span>
                  ) : (
                    <span className="jc-ev">
                      <Glyph k={r.k} size={20} />
                      {r.k === "kill" ? (
                        <>
                          <Chevrons />
                          {other(r.ev)}
                        </>
                      ) : null}
                      {r.k === "death" && knowsOther(r.ev) ? (
                        <>
                          <Chevrons left />
                          {other(r.ev)}
                        </>
                      ) : null}
                    </span>
                  )}
                </div>
              ))}
              {!rows.length ? <p className="empty-note">No kill, death or loot row for this player.</p> : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
