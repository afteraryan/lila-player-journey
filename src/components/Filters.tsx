"use client";

/* eslint-disable @next/next/no-img-element */
import { dayShort, fmtN, MAP_IDS, type MapId, type Meta } from "@/lib/data";
import { Mark } from "./icons";

/** The three maps as picture buttons. `counts` is shown under each name. */
export function MapPicker({ meta, value, onChange, counts }: { meta: Meta; value: MapId | null; onChange: (m: MapId) => void; counts?: Record<string, number> }) {
  return (
    <div className="mappick" role="group" aria-label="Map">
      {MAP_IDS.map((id) => (
        <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
          <img src={`/maps/thumb_${id}.webp`} alt="" width={240} height={240} />
          <b>{meta.mapById[id].name}</b>
          <span>{fmtN(counts?.[id] ?? meta.mapById[id].matches.length)} matches</span>
        </button>
      ))}
    </div>
  );
}

/** Five day buttons; the small number is matches that day. */
export function DayChips({ days, counts, onChange }: { days: boolean[]; counts: number[]; onChange: (d: boolean[]) => void }) {
  const all = days.every(Boolean);
  return (
    <div className="fgroup">
      <div className="fhead">
        <span>Date</span>
        <button className="link" disabled={all} onClick={() => onChange([true, true, true, true, true])}>
          All days
        </button>
      </div>
      <div className="chips days">
        {days.map((on, i) => (
          <button
            key={i}
            aria-pressed={on && !all}
            className={on ? "" : "off"}
            onClick={() => {
              // from "all days", a click picks that one day; after that, clicks add or remove days
              const next = all ? days.map((_, j) => j === i) : days.map((v, j) => (j === i ? !v : v));
              onChange(next.some(Boolean) ? next : [true, true, true, true, true]);
            }}
          >
            {dayShort(i)}
            <small>{counts[i]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Humans and bots on or off; one always stays on. */
export function WhoChips({ humans, bots, counts, onChange, label = "Players" }: { humans: boolean; bots: boolean; counts?: { h: number; b: number }; onChange: (h: boolean, b: boolean) => void; label?: string }) {
  return (
    <div className="fgroup">
      <div className="fhead">
        <span>{label}</span>
      </div>
      <div className="chips">
        <button aria-pressed={humans} onClick={() => (humans && !bots ? onChange(false, true) : onChange(!humans, bots))}>
          <Mark k="h" size={14} />
          Humans{counts ? <small>{fmtN(counts.h)}</small> : null}
        </button>
        <button aria-pressed={bots} onClick={() => (bots && !humans ? onChange(true, false) : onChange(humans, !bots))}>
          <Mark k="b" size={14} />
          Bots{counts ? <small>{fmtN(counts.b)}</small> : null}
        </button>
      </div>
    </div>
  );
}
