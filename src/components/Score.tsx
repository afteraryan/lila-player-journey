"use client";

import { useRef, useState, type ReactNode } from "react";
import { FULL_MATCH_FILES, scorePct, type Match } from "@/lib/data";

/**
 * Shows a box under its children while the pointer is on them. The box is fixed to the window,
 * so a table card with its own scrolling does not cut it off.
 */
export function Tip({ tip, children, className }: { tip: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const W = 360;
    setAt({ x: Math.max(12, Math.min(r.left, window.innerWidth - W - 12)), y: r.bottom + 8 });
  };
  return (
    <span ref={ref} className={`tipwrap${className ? " " + className : ""}`} onPointerEnter={show} onPointerLeave={() => setAt(null)} onFocus={show} onBlur={() => setAt(null)}>
      {children}
      {at ? (
        <span className="tipbox" role="tooltip" style={{ left: at.x, top: at.y }}>
          {tip}
        </span>
      ) : null}
    </span>
  );
}

/** what the score measures and how it is worked out */
export function ScoreHow({ match }: { match?: Match }) {
  return (
    <>
      <b className="tiptitle">Match Data Score: how much of a full match is in the data</b>
      <span>
        A full match has {FULL_MATCH_FILES} player files (10 humans, 40 bots) and every fight logged by both players. That is 100%.
      </span>
      <span className="formula">
        Score = 75% × (player files ÷ {FULL_MATCH_FILES}) + 25% × (fights logged by both sides ÷ all fights)
      </span>
      <span>
        Player files count most, because a fight can only be logged by both sides when the other player has a file. Only fights a human logged
        count. A match with no such fight uses the player files share for both parts.
      </span>
      {match ? <ScoreThis match={match} /> : null}
    </>
  );
}

function ScoreThis({ match: m }: { match: Match }) {
  return (
    <span className="this">
      This match: {Math.min(m.files, FULL_MATCH_FILES)} of {FULL_MATCH_FILES} player files,{" "}
      {m.fights ? `${m.both} of ${m.fights} ${m.fights === 1 ? "fight" : "fights"} logged by both sides` : "no fight logged by a human"} ={" "}
      <b>{scorePct(m.score)}</b>
    </span>
  );
}

/** the score as a number with a short bar; the bar is full at 100% */
export function ScoreMeter({ score }: { score: number }) {
  return (
    <span className="score">
      <span className="meter" aria-hidden="true">
        <i style={{ width: `${Math.max(2, score * 100)}%` }} />
      </span>
      <span className="num">{scorePct(score)}</span>
    </span>
  );
}
