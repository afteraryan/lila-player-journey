"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/20/solid";
import type { Journey, MatchData } from "@/lib/data";
import type { At } from "@/lib/playback";
import { Glyph } from "../Glyph";
import { Field } from "../ui";

/**
 * Picks the players shown on the timeline and the map. Made for a full lobby:
 * one button, a search box, and checkbox rows grouped into humans and bots.
 */
export function PlayerPicker({ md, picked, onToggle, onSet, states }: { md: MatchData; picked: number[]; onToggle: (j: number) => void; onSet: (list: number[]) => void; states: Map<number, At | null> }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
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
  const score = useMemo(() => {
    const m = new Map<number, { kills: number; loot: number }>();
    for (const j of md.journeys) m.set(j.j, { kills: 0, loot: 0 });
    for (const e of md.events) {
      const r = m.get(e.j);
      if (!r) continue;
      if (e.g === "kill") r.kills += e.n;
      else if (e.g === "loot") r.loot += e.n;
    }
    return m;
  }, [md]);
  const s = q.trim().toLowerCase();
  const now = (j: Journey) => {
    const p = states.get(j.j);
    return !!p && (p.state === "moving" || p.state === "gap");
  };
  // the highest score first: kills, then loot
  const byScore = (a: Journey, b: Journey) => score.get(b.j)!.kills - score.get(a.j)!.kills || score.get(b.j)!.loot - score.get(a.j)!.loot || a.j - b.j;
  const groups = [
    { name: "Humans", list: md.journeys.filter((j) => !j.bot).sort(byScore) },
    { name: "Bots", list: md.journeys.filter((j) => j.bot).sort(byScore) },
  ];
  return (
    <div className="select" ref={box}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open}>
        <span className="k">Players</span>
        <span>{picked.length ? `${picked.length} of ${md.journeys.length}` : `All ${md.journeys.length}`}</span>
        <ChevronUpDownIcon />
      </button>
      {open ? (
        <div className="ppick" role="dialog" aria-label="Choose players">
          <Field value={q} onChange={setQ} placeholder="Search players…" autoFocus />
          <div className="ppick-list">
            {groups.map((g) => {
              const list = g.list.filter((j) => !s || j.name.toLowerCase().includes(s));
              if (!list.length) return null;
              const ids = list.map((j) => j.j);
              const allOn = ids.every((id) => picked.includes(id));
              return (
                <fieldset className="fs" key={g.name}>
                  <div className="fs-head">
                    <h2>
                      {g.name} {g.list.length}
                    </h2>
                    <button className="minibtn" onClick={() => onSet(allOn ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])])}>
                      {allOn ? "Clear" : "Pick all"}
                    </button>
                  </div>
                  {list.map((j) => (
                    <label className={`row${now(j) ? "" : " away"}`} key={j.j} title={now(j) ? "On the map right now" : "Not on the map at this moment (dead, or not in yet)"}>
                      <input type="checkbox" checked={picked.includes(j.j)} onChange={() => onToggle(j.j)} />
                      <span className="cb">
                        <CheckIcon />
                      </span>
                      <Glyph k={j.bot ? "b" : "h"} size={20} />
                      <span className="name">{j.name}</span>
                      <span className="pscore" title="Kills in this match">
                        <Glyph k="kill" size={14} />
                        {score.get(j.j)!.kills}
                      </span>
                      <span className="pscore" title="Loot pickups in this match">
                        <Glyph k="loot" size={14} />
                        {score.get(j.j)!.loot}
                      </span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
            {groups.every((g) => !g.list.some((j) => !s || j.name.toLowerCase().includes(s))) ? <p className="empty-note">No player has that name.</p> : null}
          </div>
          <div className="ppick-foot">
            <span className="t12">Sorted by kills, then loot. Dimmed: not on the map now.</span>
            <button className="minibtn fill" disabled={!picked.length} onClick={() => onSet([])}>
              Show all
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
