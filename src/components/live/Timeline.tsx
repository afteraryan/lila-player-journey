"use client";

import { XMarkIcon } from "@heroicons/react/20/solid";
import { mmss, type Ev, type Journey, type MatchData } from "@/lib/data";
import type { GlyphKey } from "@/lib/markers";
import type { At } from "@/lib/playback";
import { Glyph } from "../Glyph";
import { PlayerPicker } from "./PlayerPicker";

/** a tooltip on a timeline row: the event, or the end of the player, under the mouse */
export type TimelineTip = { row: string; left: string; text: string } | null;

/** the match timeline: the player picker, the time axis, and one row for everyone or one per picked player */
export function Timeline({
  md,
  picked,
  pick,
  setPicked,
  states,
  bots,
  total,
  t,
  seek,
  nameOf,
  what,
  tlTip,
  setTlTip,
}: {
  md: MatchData;
  picked: number[];
  pick: (j: number | null) => void;
  setPicked: (list: number[]) => void;
  states: Map<number, At | null>;
  bots: boolean;
  total: number;
  t: number;
  seek: (v: number) => void;
  nameOf: Map<number, Journey>;
  what: (e: Ev) => string;
  tlTip: TimelineTip;
  setTlTip: (tip: TimelineTip) => void;
}) {
  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * total);
  };
  const scrubStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub(e);
  };
  const scrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons & 1) scrub(e);
  };

  // timeline rows: one for everyone, or one per picked player
  const rows = picked.length
    ? md.journeys
        .filter((j) => picked.includes(j.j))
        .map((j) => ({
          key: String(j.j),
          name: j.name,
          glyph: (j.bot ? "b" : "h") as GlyphKey,
          from: j.firstT,
          to: j.endT,
          end: (j.died === 2 ? "storm" : j.died ? "death" : "last") as GlyphKey,
          endText: j.died === 2 ? "died in the storm" : j.died ? "was killed" : "last position sample, no death logged",
          events: md.events.filter((e) => e.j === j.j && e.g !== "death" && e.g !== "storm"),
        }))
    : [{ key: "all", name: "All players", glyph: null, from: 0, to: total, end: null, endText: "", events: md.events.filter((e) => bots || !e.bot) }];
  const tick = total > 600 ? 120 : total > 240 ? 60 : 30;
  const ticks = Array.from({ length: Math.floor(total / tick) + 1 }, (_, i) => i * tick);
  const pct = (v: number) => `${(Math.min(total, Math.max(0, v)) / total) * 100}%`;

  return (
    <div className="tline" aria-label="Match timeline">
      <div className="tl-bar">
        <PlayerPicker md={md} picked={picked} onToggle={pick} onSet={setPicked} states={states} />
        <span className="t12">{picked.length ? "Only the picked players are on the map, each with its route" : "Every player is on the map"}</span>
      </div>
      <div className="tl-rows">
        <div className="tl-row axis">
          <span className="tl-name" />
          <div className="tl-track" onPointerDown={scrubStart} onPointerMove={scrubMove}>
            {ticks.map((v) => (
              <span key={v} className="tl-tick" style={{ left: pct(v) }}>
                {mmss(v)}
              </span>
            ))}
            <i className="tl-knob" style={{ left: pct(t) }} />
          </div>
        </div>
        {rows.map((r) => (
          <div className="tl-row" key={r.key}>
            <span className="tl-name">
              {r.glyph ? <Glyph k={r.glyph} size={14} /> : null}
              <span>{r.name}</span>
              {r.glyph ? (
                <button onClick={() => pick(Number(r.key))} aria-label={`Remove ${r.name} from the timeline`} title="Remove from the timeline">
                  <XMarkIcon />
                </button>
              ) : null}
            </span>
            <div
              className="tl-track"
              role="slider"
              aria-label={`Match time, ${r.name}`}
              aria-valuemin={0}
              aria-valuemax={Math.round(total)}
              aria-valuenow={Math.round(t)}
              tabIndex={0}
              onPointerDown={scrubStart}
              onPointerMove={(ev) => {
                scrubMove(ev);
                // the event icon under the mouse, if one is within 8 pixels
                const box = ev.currentTarget.getBoundingClientRect();
                const x = ev.clientX - box.left;
                let best: Ev | null = null,
                  bd = 8;
                for (const e of r.events) {
                  const d = Math.abs((e.t / total) * box.width - x);
                  if (d <= bd) {
                    bd = d;
                    best = e;
                  }
                }
                const hit = best as Ev | null;
                if (hit) setTlTip({ row: r.key, left: pct(hit.t), text: `${mmss(hit.t)}  ${nameOf.get(hit.j)?.name ?? "A player"}: ${what(hit)}` });
                else if (r.end && Math.abs((r.to / total) * box.width - x) <= 8) setTlTip({ row: r.key, left: pct(r.to), text: `${mmss(r.to)}  ${r.name}: ${r.endText}` });
                else if (tlTip) setTlTip(null);
              }}
              onPointerLeave={() => setTlTip(null)}
            >
              {tlTip && tlTip.row === r.key ? (
                <span className="tl-tip" style={{ left: tlTip.left }}>
                  {tlTip.text}
                </span>
              ) : null}
              <i className="tl-span" style={{ left: pct(r.from), width: `calc(${pct(r.to)} - ${pct(r.from)})` }} />
              <i className="tl-done" style={{ left: pct(r.from), width: `calc(${pct(Math.min(t, r.to))} - ${pct(Math.min(t, r.from))})` }} />
              {r.events.map((e, i) => (
                <Glyph key={i} k={e.g} size={14} className={`tl-ev${e.t > t ? " later" : ""}`} style={{ left: pct(e.t) }} />
              ))}
              {r.end ? <Glyph k={r.end} size={16} className={`tl-ev${r.to > t ? " later" : ""}`} style={{ left: pct(r.to) }} /> : null}
              <i className="tl-head" style={{ left: pct(t) }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
