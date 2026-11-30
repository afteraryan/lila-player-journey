"use client";

import { useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import type { MatchData } from "@/lib/data";
import { BotIcon, HumanIcon } from "./icons";

export function PlayerSearch({ md, selected, onSelect }: { md: MatchData; selected: number | null; onSelect: (j: number | null) => void }) {
  const [q, setQ] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cur = md.journeys.find((j) => j.j === selected);
  const s = (q || "").trim().toLowerCase();
  const hits = md.journeys.filter((j) => !s || j.name.toLowerCase().includes(s));
  useEffect(() => {
    if (q == null) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setQ(null);
    };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [q]);
  return (
    <div className="select" ref={box} style={{ width: "100%" }}>
      <label className="field">
        <MagnifyingGlassIcon />
        <input
          value={q ?? cur?.name ?? ""}
          placeholder="Search players…"
          aria-label="Search players"
          onFocus={(e) => {
            setQ("");
            e.target.select();
          }}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) {
              onSelect(hits[0].j);
              setQ(null);
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setQ(null);
              e.currentTarget.blur();
            }
          }}
        />
      </label>
      {q != null ? (
        <div className="menu down" style={{ left: 0 }}>
          {hits.map((j) => (
            <button
              key={j.j}
              className={j.j === selected ? "on" : ""}
              onClick={() => {
                onSelect(j.j);
                setQ(null);
              }}
            >
              <i>{j.bot ? <BotIcon style={{ width: 12, height: 12 }} /> : <HumanIcon style={{ width: 12, height: 12 }} />}</i>
              {j.name}
            </button>
          ))}
          {!hits.length ? <p className="empty-note">No player has that name.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
