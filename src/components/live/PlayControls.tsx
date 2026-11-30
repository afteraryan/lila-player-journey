"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import { PauseIcon, PlayIcon, ArrowsPointingOutIcon as Expand20 } from "@heroicons/react/20/solid";
import { MinusIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import { mmss } from "@/lib/data";
import { JUMP_SECONDS, SPEEDS, speedLabel } from "./constants";

/** the row of buttons under the timeline: go to the start, jump back, play, jump forward, the time, speed, settings and fullscreen */
export function PlayControls({
  t,
  total,
  tRef,
  playing,
  toggle,
  seek,
  si,
  setSi,
  onSettings,
  full,
}: {
  t: number;
  total: number;
  /** the match time, read when a jump button is clicked */
  tRef: RefObject<number>;
  playing: boolean;
  toggle: () => void;
  seek: (v: number) => void;
  si: number;
  setSi: Dispatch<SetStateAction<number>>;
  onSettings: () => void;
  full: () => void;
}) {
  return (
    <div className="playrow">
      <button className="sqbtn" onClick={() => seek(0)} aria-label="Go to the start of the match" title="Go to the start of the match">
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M4 4h2.2v12H4z M16 4.6v10.8a.6.6 0 0 1-.93.5L7.4 10.5a.6.6 0 0 1 0-1l7.67-5.4a.6.6 0 0 1 .93.5z" />
        </svg>
      </button>
      <button className="sqbtn jump" onClick={() => seek(tRef.current - JUMP_SECONDS)} aria-label={`Back ${JUMP_SECONDS} seconds`} title={`Back ${JUMP_SECONDS} seconds`}>
        {`−${JUMP_SECONDS}s`}
      </button>
      <button className="playbtn" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title="Play or pause (Space)">
        {playing ? <PauseIcon key="pause" className="pop" /> : <PlayIcon key="play" className="pop" />}
      </button>
      <button className="sqbtn jump" onClick={() => seek(tRef.current + JUMP_SECONDS)} aria-label={`Forward ${JUMP_SECONDS} seconds`} title={`Forward ${JUMP_SECONDS} seconds`}>
        {`+${JUMP_SECONDS}s`}
      </button>
      <span className="time">
        {mmss(t)} / {mmss(total)}
      </span>
      <span className="grow" />
      <div className="speed">
        <button onClick={() => setSi((i) => Math.max(0, i - 1))} disabled={si === 0} aria-label="Slower">
          <MinusIcon />
        </button>
        <span>{speedLabel(SPEEDS[si])}</span>
        <button onClick={() => setSi((i) => Math.min(SPEEDS.length - 1, i + 1))} disabled={si === SPEEDS.length - 1} aria-label="Faster">
          <PlusIcon />
        </button>
      </div>
      <button className="sqbtn" onClick={onSettings} aria-label="Viewer settings" title="Viewer settings">
        <Cog6ToothIcon />
      </button>
      <button className="sqbtn" onClick={full} aria-label="Fullscreen" title="Fullscreen (F)">
        <Expand20 />
      </button>
    </div>
  );
}
