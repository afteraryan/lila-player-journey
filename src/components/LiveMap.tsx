"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpDownIcon, ClockIcon, PauseIcon, PlayIcon, XMarkIcon, ArrowsPointingOutIcon as Expand20 } from "@heroicons/react/20/solid";
import { MinusIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import { mmss, type Ev, type Journey, type MapInfo, type Match, type MatchData } from "@/lib/data";
import { COLOR, MARK, markSize, stamp, VIEW_MID, VIEW_NEAR, whoOf, type GlyphKey } from "@/lib/markers";
import { posAt, routeLength, trailTo, type At } from "@/lib/playback";
import type { MapView } from "@/lib/mapview";
import { Glyph } from "./Glyph";
import { useMapView, ZoomButtons } from "./Stage";
import { CloseButton, Field, Overlay, Switch } from "./ui";

const SPEEDS = [0.5, 1, 2, 4, 8, 16];
const speedLabel = (s: number) => `${s}×`;
const MARK_SECONDS = 20; // how long an event marker stays on the live map
const FEED_SECONDS = 12; // how long a kill stays in the kill feed
const JUMP_SECONDS = 5; // how far the back and forward buttons move the match time
const SHOT_SECONDS = 2; // match seconds a shooting line stays after a kill
const SHOT_REAL = 0.7; // and never less than this many real seconds, so it is seen at high speed
/** One kill: where the shooter stood, and where the victim died when the victim has a file of its own. */
interface Shot {
  t: number;
  j: number;
  bot: boolean;
  other: number | null;
  u: number;
  v: number;
  to: { u: number; v: number } | null;
}

interface Settings {
  follow: boolean;
  names: boolean;
  bots: boolean;
  events: boolean;
  trail: boolean;
  shots: boolean;
}

export default function LiveMap({
  match,
  info,
  md,
  selected,
  onSelect,
  startAt,
  startTrack,
}: {
  match: Match;
  info: MapInfo;
  md: MatchData;
  selected: number | null;
  onSelect: (j: number | null) => void;
  startAt: number;
  /** open with the camera already following the selected player: set when the Map page's card opened this */
  startTrack?: boolean;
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
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) => {
      const now = tRef.current;
      const size = markSize(m);
      // shooting lines that are live now, with how far each has faded (1 fresh, 0 gone)
      const life = Math.max(SHOT_SECONDS, SHOT_REAL * speed);
      const live: { s: Shot; a: number }[] = [];
      if (set.shots) {
        for (const s of shots) {
          if (s.t > now) break;
          const age = now - s.t;
          if (age >= life) continue;
          if (picked.length ? !picked.includes(s.j) && (s.other == null || !picked.includes(s.other)) : s.bot && !set.bots) continue;
          live.push({ s, a: Math.pow(1 - age / life, 0.6) });
        }
      }
      if (set.trail) {
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.9;
        for (const p of tracked) {
          ctx.strokeStyle = p.bot ? COLOR.bot : COLOR.human;
          if (p.bot) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          for (const s of trailTo(p, now)) {
            ctx.moveTo(m.X(s[0]), m.Y(s[1]));
            for (let i = 2; i < s.length; i += 2) ctx.lineTo(m.X(s[i]), m.Y(s[i + 1]));
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.globalAlpha = 1;
      }
      if (set.events) {
        const mark = Math.min(MARK, size); // an event marker is never larger than a player
        for (const e of md.events) {
          if (e.t > now) break;
          const age = now - e.t;
          if (age > MARK_SECONDS || (picked.length ? !picked.includes(e.j) : e.bot && !set.bots)) continue;
          ctx.globalAlpha = Math.min(1, (MARK_SECONDS - age) / 6);
          stamp(ctx, e.g, m.X(e.u), m.Y(e.v), mark, e.g === "storm" ? undefined : whoOf(e.bot));
        }
        ctx.globalAlpha = 1;
      }
      // the line itself goes under the players: thin, in the shooter's colour, over a dark edge
      ctx.lineCap = "round";
      for (const { s, a } of live) {
        if (!s.to) continue;
        const x0 = m.X(s.u),
          y0 = m.Y(s.v),
          x1 = m.X(s.to.u),
          y1 = m.Y(s.to.v);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.globalAlpha = a;
        ctx.strokeStyle = s.bot ? COLOR.bot : COLOR.human;
        ctx.lineWidth = 1.75;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.font = "600 11px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const lift = size * 0.375 + 5; // names sit just above the glyph
      for (const j of players) {
        const s = posAt(j, now);
        if (!s) continue;
        const x = m.X(s.u),
          y = m.Y(s.v);
        const gone = s.state === "dead" || s.state === "left";
        const on = j.j === selected;
        ctx.globalAlpha = gone ? 0.45 : 1;
        if (on) {
          ctx.beginPath();
          ctx.arc(x, y, size * 0.375 + 4, 0, 6.3);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        // a player is the person or robot icon; after a death, the death or storm icon at that spot
        stamp(ctx, s.state === "dead" ? (j.died === 2 ? "storm" : "death") : j.bot ? "b" : "h", x, y, size);
        if (set.names && (!gone || on) && (on || !j.bot || m.zoom >= VIEW_MID)) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,0.85)";
          ctx.strokeText(j.name, x, y - lift);
          ctx.fillStyle = "#fff";
          ctx.fillText(j.name, x, y - lift);
        }
        ctx.globalAlpha = 1;
      }
      // the muzzle flash, on top of the shooter: a flare that points at the victim, gone well before
      // the line is. With no victim position there is no direction, so it is a small star.
      for (const { s, a } of live) {
        const f = (a - 0.6) / 0.4;
        if (f <= 0) continue;
        const x = m.X(s.u),
          y = m.Y(s.v);
        const r = Math.max(7, size * 0.36) * (0.7 + 0.3 * f);
        let dx = 0,
          dy = 0,
          far = 0;
        if (s.to) {
          dx = m.X(s.to.u) - x;
          dy = m.Y(s.to.v) - y;
          far = Math.hypot(dx, dy);
        }
        ctx.save();
        if (far > 1) {
          // at the edge of the icon, on the side of the victim
          const off = Math.min(size * 0.45, far / 2);
          ctx.translate(x + (dx / far) * off, y + (dy / far) * off);
          ctx.rotate(Math.atan2(dy, dx));
        } else ctx.translate(x, y);
        const fwd = far > 1 ? r * 2.2 : r,
          side = far > 1 ? r * 0.75 : r,
          back = far > 1 ? r * 0.5 : r,
          n = r * 0.16;
        ctx.beginPath();
        ctx.moveTo(fwd, 0);
        ctx.lineTo(n, n);
        ctx.lineTo(0, side);
        ctx.lineTo(-n, n);
        ctx.lineTo(-back, 0);
        ctx.lineTo(-n, -n);
        ctx.lineTo(0, -side);
        ctx.lineTo(n, -n);
        ctx.closePath();
        ctx.globalAlpha = f;
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(0,0,0,.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fff6cf";
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };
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

  // the selected player's events and numbers so far
  const mine = sel ? md.events.filter((e) => e.j === sel.j) : [];
  let killsBot = 0,
    killsHuman = 0,
    loot = 0;
  for (const e of mine) {
    if (e.t > t) continue;
    if (e.g === "kill") {
      if (otherIsBot(e)) killsBot += e.n;
      else killsHuman += e.n;
    } else if (e.g === "loot") loot += e.n;
  }
  const st = sel ? states.get(sel.j) : null;
  const badge = !st
    ? { cls: "", text: "Not in yet" }
    : st.state === "dead"
      ? { cls: "red", text: "Dead" }
      : st.state === "left"
        ? { cls: "", text: "No more data" }
        : { cls: "green", text: "Alive" };
  const death = sel ? mine.find((e) => e.g === "death" || e.g === "storm") : undefined;
  const outcome = !sel ? "" : sel.died === 2 ? "Died in the storm" : sel.died ? (death ? what(death) : "Killed") : "Last seen, no death logged";
  const walked = sel ? trailTo(sel, t).reduce((a, sg) => a + routeLength({ ...sel, segs: [sg] }, info.scale), 0) : 0;
  const lastMine = mine.reduce((a, e, i) => (e.t <= t ? i : a), -1);

  // kill feed: kills of the last seconds, newest on top
  const feed = md.events.filter((e) => e.g === "kill" && e.t <= t && t - e.t < FEED_SECONDS && (picked.length ? picked.includes(e.j) : set.bots || !e.bot)).slice(-5).reverse();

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
    : [{ key: "all", name: "All players", glyph: null, from: 0, to: total, end: null, endText: "", events: md.events.filter((e) => set.bots || !e.bot) }];
  const [tlTip, setTlTip] = useState<{ row: string; left: string; text: string } | null>(null);
  const tick = total > 600 ? 120 : total > 240 ? 60 : 30;
  const ticks = Array.from({ length: Math.floor(total / tick) + 1 }, (_, i) => i * tick);
  const pct = (v: number) => `${(Math.min(total, Math.max(0, v)) / total) * 100}%`;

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
          <section className="sidecard right" aria-label={`${sel.name}: numbers and events`}>
            <header>
              <Glyph k={sel.bot ? "b" : "h"} size={18} />
              <p className="t14">{sel.bot ? sel.name : sel.name.replace(/^Human\s*/, "")}</p>
              <span className={`badge ${badge.cls}`}>{badge.text}</span>
              <span className="nav">
                <button onClick={() => step(-1)} aria-label="Previous player on the map" title="Previous player on the map (,)">
                  <ChevronLeftIcon />
                </button>
                <button onClick={() => step(1)} aria-label="Next player on the map" title="Next player on the map (.)">
                  <ChevronRightIcon />
                </button>
                <button onClick={() => onSelect(null)} aria-label="Close">
                  <XMarkIcon />
                </button>
              </span>
            </header>
            <div className="trackrow">
              <Switch on={set.follow} onChange={track} title="Track player" />
            </div>
            <dl>
              <div>
                <dt>
                  <Glyph k="kill" size={16} />
                  Kills so far
                </dt>
                <dd>{killsBot + killsHuman}</dd>
              </div>
              <div className="sub">
                <dt>
                  <Glyph k="b" size={14} />
                  Bots killed
                </dt>
                <dd>{killsBot}</dd>
              </div>
              <div className="sub">
                <dt>
                  <Glyph k="h" size={14} />
                  Humans killed
                </dt>
                <dd>{killsHuman}</dd>
              </div>
              <div>
                <dt>
                  <Glyph k="loot" size={16} />
                  Loot pickups so far
                </dt>
                <dd>{loot}</dd>
              </div>
              <div>
                <dt>Distance so far</dt>
                <dd>{walked >= 1000 ? `${(walked / 1000).toFixed(2)}km` : `${Math.round(walked)}m`}</dd>
              </div>
            </dl>
            <dl className="outrow">
              <div>
                <dt>
                  <Glyph k={sel.died === 2 ? "storm" : sel.died ? "death" : "last"} size={16} />
                  {outcome}
                </dt>
                <dd>{mmss(sel.died ? sel.endT : sel.lastT)}</dd>
              </div>
            </dl>
            <p className="sub-head">
              <span>Events</span>
              <span>{mine.length}</span>
            </p>
            <ol>
              {mine.map((e, i) => (
                <li key={i}>
                  <button className={`${e.t > t ? "later" : ""}${i === lastMine ? " now" : ""}`} onClick={() => seek(Math.max(0, e.t - 2))} title="Jump to this moment">
                    <time>{mmss(e.t)}</time>
                    <Glyph k={e.g} size={16} />
                    <span>{what(e)}</span>
                  </button>
                </li>
              ))}
              {!mine.length ? <li className="empty-note">No kill, death or loot row for this player.</li> : null}
            </ol>
          </section>
        ) : null}
        <ZoomButtons mv={mv} />
      </div>
      <div className="playbar">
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
          <button className="sqbtn" onClick={() => setDrawer(true)} aria-label="Viewer settings" title="Viewer settings">
            <Cog6ToothIcon />
          </button>
          <button className="sqbtn" onClick={full} aria-label="Fullscreen" title="Fullscreen (F)">
            <Expand20 />
          </button>
        </div>
      </div>

      {drawer ? (
        <Overlay onClose={() => setDrawer(false)} align="right">
          <div className="drawer" role="dialog" aria-label="Viewer settings">
            <div className="drawer-head">
              <h2 className="h3">Viewer settings</h2>
              <CloseButton onClick={() => setDrawer(false)} />
            </div>
            <div className="drawer-body">
              <div>
                <p className="lbl">Playback</p>
                <div className="speedrow">
                  <p>Speed</p>
                  <span>{speedLabel(SPEEDS[si])}</span>
                </div>
                <input
                  className="slider"
                  type="range"
                  min={0}
                  max={SPEEDS.length - 1}
                  step={1}
                  value={si}
                  onChange={(e) => setSi(Number(e.target.value))}
                  style={{ ["--fill" as string]: `${(si / (SPEEDS.length - 1)) * 100}%` }}
                  aria-label="Speed"
                />
              </div>
              <div>
                <p className="lbl">Camera</p>
                <Switch on={set.follow} onChange={track} title="Track player" text="The camera follows the selected player, until you pan away" />
              </div>
              <div>
                <p className="lbl">Map overlay</p>
                <Switch on={set.names} onChange={(v) => setSet({ ...set, names: v })} title="Player names" text="Label every player on the map" />
                <Switch on={set.bots} onChange={(v) => setSet({ ...set, bots: v })} title="Bots" text="Show AI players on the map" />
                <Switch on={set.events} onChange={(v) => setSet({ ...set, events: v })} title="Event markers" text={`Show kills, deaths and loot pickups for ${MARK_SECONDS} seconds after they happen`} />
                <Switch on={set.trail} onChange={(v) => setSet({ ...set, trail: v })} title="Player trail" text="The path of the selected player, or of the players picked on the timeline" />
                <Switch
                  on={set.shots}
                  onChange={(v) => setSet({ ...set, shots: v })}
                  title="Shooting lines"
                  text="A line from the shooter to the player they killed, for a moment after each kill. The data has kills only, no single shots"
                />
              </div>
            </div>
            <div className="drawer-foot">
              <button className="btn soft" onClick={() => setKeys(true)}>
                Keyboard shortcuts
              </button>
            </div>
          </div>
          {keys ? (
            <Overlay onClose={() => setKeys(false)}>
              <div className="modal keys" role="dialog" aria-label="Keyboard shortcuts">
                <div className="keys-head">
                  <h2 className="h3" style={{ paddingTop: 6 }}>
                    Keyboard shortcuts
                  </h2>
                  <CloseButton big onClick={() => setKeys(false)} />
                </div>
                <div className="keys-cols">
                  <div>
                    <p className="lbl">Playback</p>
                    <div className="keyrow">
                      Play / pause
                      <span>
                        <kbd>SPACE</kbd>
                      </span>
                    </div>
                    <div className="keyrow">
                      <div>
                        Seek back / forward<small>5s, scaled by speed</small>
                      </div>
                      <span>
                        <kbd>←</kbd>
                        <kbd>→</kbd>
                      </span>
                    </div>
                    <div className="keyrow">
                      Slower / faster
                      <span>
                        <kbd>↓</kbd>
                        <kbd>↑</kbd>
                      </span>
                    </div>
                    <p className="lbl">View</p>
                    <div className="keyrow">
                      Fullscreen
                      <span>
                        <kbd>F</kbd>
                      </span>
                    </div>
                    <div className="keyrow">
                      Zoom in / out
                      <span>
                        <kbd>+</kbd>
                        <kbd>-</kbd>
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="lbl">Players</p>
                    <div className="keyrow">
                      <div>
                        Previous / next player<small>Every player with a file in this match</small>
                      </div>
                      <span>
                        <kbd>,</kbd>
                        <kbd>.</kbd>
                      </span>
                    </div>
                    <div className="keyrow">
                      Fit the whole map
                      <span>
                        <kbd>HOME</kbd>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Overlay>
          ) : null}
        </Overlay>
      ) : null}
    </div>
  );
}

/**
 * Picks the players shown on the timeline and the map. Made for a full lobby:
 * one button, a search box, and checkbox rows grouped into humans and bots.
 */
function PlayerPicker({ md, picked, onToggle, onSet, states }: { md: MatchData; picked: number[]; onToggle: (j: number) => void; onSet: (list: number[]) => void; states: Map<number, At | null> }) {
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
