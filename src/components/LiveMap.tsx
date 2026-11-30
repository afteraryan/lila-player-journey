"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClockIcon } from "@heroicons/react/20/solid";
import { mmss, type Ev, type Journey, type MapInfo, type Match, type MatchData } from "@/lib/data";
import { markSize, VIEW_NEAR } from "@/lib/markers";
import { posAt, routeLength, trailTo, type At } from "@/lib/playback";
import type { MapView } from "@/lib/mapview";
import { Glyph } from "./Glyph";
import { useMapView, ZoomButtons } from "./Stage";
import LivePlayerCard from "./LivePlayerCard";
import { FEED_SECONDS, SPEEDS, type Settings, type Shot } from "./live/constants";
import { drawLive } from "./live/drawLive";
import { PlayControls } from "./live/PlayControls";
import { SettingsDrawer } from "./live/SettingsDrawer";
import { Timeline } from "./live/Timeline";

export default function LiveMap({
  match,
  info,
  md,
  selected,
  onSelect,
  startAt,
  startTrack,
  onOpenMap,
}: {
  match: Match;
  info: MapInfo;
  md: MatchData;
  selected: number | null;
  onSelect: (j: number | null) => void;
  startAt: number;
  /** open with the camera already following the selected player: set when the Map page's card opened this */
  startTrack?: boolean;
  /** open this match in the Map view, at the given second of the match */
  onOpenMap: (t: number) => void;
}) {
  const [canvasRef, mv] = useMapView(match.map, info.scale, { arrowKeys: false, fit: 0.9 });
  const wrap = useRef<HTMLDivElement>(null);
  const total = Math.max(1, match.dur);
  const [t, setT] = useState(Math.min(total, Math.max(0, startAt)));
  const [playing, setPlaying] = useState(false);
  const [si, setSi] = useState(3);
  const [set, setSet] = useState<Settings>({ follow: !!startTrack, names: true, bots: true, events: true, trail: true, shots: true });
  const [drawer, setDrawer] = useState(false);
  const [keys, setKeys] = useState(false);
  const tRef = useRef(t);
  const following = useRef(true);

  // players picked on the timeline; none picked means everyone
  const [picked, setPicked] = useState<number[]>([]);
  const players = useMemo(() => md.journeys.filter((j) => (picked.length ? picked.includes(j.j) : set.bots || !j.bot)), [md, set.bots, picked]);
  const sel = md.journeys.find((j) => j.j === selected) || null;
  // whose journey is drawn as a line: the picked players, or the selected one
  const tracked = useMemo(() => (picked.length ? md.journeys.filter((j) => picked.includes(j.j)) : sel ? [sel] : []), [md, picked, sel]);
  const pick = (j: number | null) => {
    if (j == null) return setPicked([]);
    const had = picked.includes(j);
    setPicked(had ? picked.filter((x) => x !== j) : [...picked, j]);
    if (!had) onSelect(j);
  };

  const seek = useCallback(
    (v: number) => {
      const c = Math.min(total, Math.max(0, v));
      tRef.current = c;
      setT(c);
    },
    [total],
  );

  const states = useMemo(() => {
    const m = new Map<number, At | null>();
    for (const j of md.journeys) m.set(j.j, posAt(j, t));
    return m;
  }, [md, t]);
  const alive = md.journeys.filter((j) => {
    const s = states.get(j.j);
    return s && (s.state === "moving" || s.state === "gap");
  }).length;

  // the clock
  useEffect(() => {
    if (!playing) return;
    let raf = 0,
      last = performance.now();
    const step = (now: number) => {
      const next = tRef.current + ((now - last) / 1000) * SPEEDS[si];
      last = now;
      if (next >= total) {
        seek(total);
        setPlaying(false);
        return;
      }
      seek(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, si, total, seek]);

  const toggle = useCallback(() => {
    if (tRef.current >= total) seek(0);
    setPlaying((p) => !p);
  }, [total, seek]);

  // Kills as shots. The data has no shot rows, so a kill is the only moment a line can be drawn.
  // The victim's end is its death row, which exists only when the kill was paired with a tracked player.
  const shots = useMemo(() => {
    const out: Shot[] = [];
    for (const e of md.events) {
      if (e.g !== "kill") continue;
      const d = e.other == null ? undefined : md.events.find((x) => x.g === "death" && x.j === e.other && x.other === e.j);
      out.push({ t: e.t, j: e.j, bot: e.bot, other: e.other, u: e.u, v: e.v, to: d ? { u: d.u, v: d.v } : null });
    }
    return out;
  }, [md]);
  const speed = SPEEDS[si];

  // drawing
  useEffect(() => {
    if (!mv) return;
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) =>
      drawLive(ctx, m, { now: tRef.current, speed, set, shots, picked, tracked, md, players, selected });
    const near = (u: number, v: number): Journey | null => {
      let best: Journey | null = null,
        bd = Math.max(12, markSize(mv) * 0.5) / mv.k;
      for (const j of players) {
        const s = posAt(j, tRef.current);
        if (!s) continue;
        const d = Math.hypot(s.u - u, s.v - v);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      return best;
    };
    mv.on({
      draw,
      onHover: (u, v) => mv.setHot(!!near(u, v)),
      onClick: (u, v) => {
        const j = near(u, v);
        if (j) onSelect(j.j);
      },
      // dragging the map by hand ends tracking, and the switch shows it
      onUserMove: () => {
        following.current = false;
        setSet((v) => (v.follow ? { ...v, follow: false } : v));
      },
    });
  }, [mv, md, players, tracked, picked, selected, set, onSelect, shots, speed]);

  // a newly picked player is followed again
  useEffect(() => {
    following.current = true;
  }, [selected]);

  // every tick: redraw, and keep the picked player in the middle
  useEffect(() => {
    if (!mv) return;
    if (set.follow && following.current && sel) {
      const s = posAt(sel, t);
      if (s) mv.centerOn(s.u, s.v);
    }
    mv.invalidate();
  }, [mv, t, sel, set.follow]);

  // opened with tracking on: zoom in on the selected player once the map is ready
  const zoomedIn = useRef(!startTrack);
  useEffect(() => {
    if (!mv || zoomedIn.current) return;
    zoomedIn.current = true;
    const s = sel && posAt(sel, tRef.current);
    if (!s) return;
    if (mv.zoom >= VIEW_NEAR) return mv.centerOn(s.u, s.v);
    // one glide that zooms in and brings the player to the middle: a box around them as wide as the close view
    const half = Math.min(mv.w, mv.h) / (mv.fitK * VIEW_NEAR) / 2;
    mv.fitBox(s.u - half, s.v - half, s.u + half, s.v + half);
  }, [mv, sel]);

  /** camera follows the selected player: zoom in on them and keep them in the middle */
  const track = (v: boolean) => {
    setSet({ ...set, follow: v });
    if (!v) return;
    following.current = true;
    if (mv && mv.zoom < VIEW_NEAR) mv.zoomBy(VIEW_NEAR / mv.zoom);
  };
  // Focus: only the selected player is on the map and the timeline, and the camera follows them.
  // What was picked and whether the camera followed before is kept, to go back to when focus ends.
  const [focusPrev, setFocusPrev] = useState<{ picked: number[]; follow: boolean } | null>(null);
  const focused = !!focusPrev && picked.length === 1 && picked[0] === selected;
  const setFocus = (v: boolean) => {
    if (v && sel) {
      setFocusPrev({ picked, follow: set.follow });
      setPicked([sel.j]);
      track(true);
    } else if (focusPrev) {
      if (focused) {
        setPicked(focusPrev.picked);
        setSet((x) => ({ ...x, follow: focusPrev.follow }));
      }
      setFocusPrev(null);
    }
  };
  const step = useCallback(
    (d: number) => {
      const here = players.filter((j) => {
        const p = states.get(j.j);
        return p && (p.state === "moving" || p.state === "gap");
      });
      const list = here.length ? here : players;
      if (!list.length) return;
      const i = list.findIndex((j) => j.j === selected);
      onSelect(list[(i + d + list.length) % list.length].j);
    },
    [players, selected, onSelect, states],
  );
  const full = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrap.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector(".overlay")) return;
      const k = e.key;
      if (k === " ") toggle();
      else if (k === "ArrowLeft") seek(tRef.current - 5 * SPEEDS[si]);
      else if (k === "ArrowRight") seek(tRef.current + 5 * SPEEDS[si]);
      else if (k === "ArrowUp") setSi((i) => Math.min(SPEEDS.length - 1, i + 1));
      else if (k === "ArrowDown") setSi((i) => Math.max(0, i - 1));
      else if (k === "f" || k === "F") full();
      else if (k === ",") step(-1);
      else if (k === ".") step(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle, seek, si, full, step]);

  const nameOf = useMemo(() => new Map(md.journeys.map((j) => [j.j, j])), [md]);
  /** "Bot 3" when the other player could be paired from the data, else "a bot" or "a human" */
  /**
   * Players who were killed but have no file of their own are numbered in the order they were killed:
   * "Untracked bot 1", "Untracked bot 2". Each kill row is one victim, so the numbers do not repeat.
   */
  const untracked = useMemo(() => {
    const m = new Map<Ev, string>();
    let b = 0,
      h = 0;
    for (const e of md.events) if (e.g === "kill" && e.other == null) m.set(e, e.otherHuman ? `Untracked human ${++h}` : `Untracked bot ${++b}`);
    return m;
  }, [md]);
  const otherName = (e: Ev) =>
    e.other != null ? nameOf.get(e.other)?.name || "a player" : untracked.get(e) || (e.otherHuman ? "an untracked human" : "an untracked bot");
  const otherIsBot = (e: Ev) => (e.other != null ? !!nameOf.get(e.other)?.bot : !e.otherHuman);
  const what = (e: Ev) => (e.g === "kill" ? `Killed ${otherName(e)}` : e.g === "death" ? `Killed by ${otherName(e)}` : e.g === "storm" ? "Died in the storm" : `Picked up loot${e.n > 1 ? ` ×${e.n}` : ""}`);

  // the selected player's events
  const mine = sel ? md.events.filter((e) => e.j === sel.j) : [];
  const death = sel ? mine.find((e) => e.g === "death" || e.g === "storm") : undefined;
  const outcome = !sel ? "" : sel.died === 2 ? "Died in the storm" : sel.died ? (death ? what(death) : "Killed") : "Last seen, no death logged";
  const walked = sel ? trailTo(sel, t).reduce((a, sg) => a + routeLength({ ...sel, segs: [sg] }, info.scale), 0) : 0;

  // kill feed: kills of the last seconds, newest on top
  const feed = md.events.filter((e) => e.g === "kill" && e.t <= t && t - e.t < FEED_SECONDS && (picked.length ? picked.includes(e.j) : set.bots || !e.bot)).slice(-5).reverse();

  const [tlTip, setTlTip] = useState<{ row: string; left: string; text: string } | null>(null);

  return (
    <div className="livewrap" ref={wrap}>
      <div className="stage card">
        <canvas ref={canvasRef} aria-label="Live map" />
        <div className="chips">
          <div className="chip" title="Time into the match">
            <ClockIcon />
            {mmss(t)}
          </div>
          <div className="chip" title="Players alive, out of the players that have a file for this match">
            <Glyph k="h" mono />
            <span>
              {alive}
              <small>/{md.journeys.length}</small>
            </span>
          </div>
        </div>
        {feed.length ? (
          <ul className="feed" aria-label="Kill feed">
            {feed.map((e, i) => {
              const k = nameOf.get(e.j);
              return (
                <li key={`${e.t}-${e.j}-${i}`} className={e.bot ? "b" : "h"}>
                  <Glyph k={e.bot ? "b" : "h"} size={16} />
                  <b>{k?.name}</b>
                  <Glyph k="kill" size={16} />
                  <Glyph k={otherIsBot(e) ? "b" : "h"} size={16} />
                  <b>{otherName(e)}</b>
                  {e.n > 1 ? <span>×{e.n}</span> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {sel ? (
          <LivePlayerCard
            j={sel}
            events={mine}
            peers={md.journeys}
            t={t}
            scale={info.scale}
            walked={walked}
            outcome={outcome}
            otherIsBot={otherIsBot}
            track={set.follow}
            onTrack={track}
            focus={focused}
            onFocus={setFocus}
            onSeek={seek}
            onPick={(j) => {
              // in focus, the focus moves to the player picked from a fight
              if (focused) setPicked([j]);
              onSelect(j);
            }}
            onStep={step}
            onOpenMap={() => onOpenMap(tRef.current)}
            onClose={() => {
              setFocus(false);
              onSelect(null);
            }}
          />
        ) : null}
        <ZoomButtons mv={mv} />
      </div>
      <div className="playbar">
        <Timeline
          md={md}
          picked={picked}
          pick={pick}
          setPicked={setPicked}
          states={states}
          bots={set.bots}
          total={total}
          t={t}
          seek={seek}
          nameOf={nameOf}
          what={what}
          tlTip={tlTip}
          setTlTip={setTlTip}
        />
        <PlayControls t={t} total={total} tRef={tRef} playing={playing} toggle={toggle} seek={seek} si={si} setSi={setSi} onSettings={() => setDrawer(true)} full={full} />
      </div>

      {drawer ? <SettingsDrawer si={si} setSi={setSi} set={set} setSet={setSet} track={track} keys={keys} setKeys={setKeys} onClose={() => setDrawer(false)} /> : null}
    </div>
  );
}
