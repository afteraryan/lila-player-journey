"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtN, mmss, type Journey, type Match, type MatchData } from "@/lib/data";
import { posAt, trailTo, type At } from "@/lib/playback";
import MapCanvas, { type MapCanvasHandle, type MapPoint, type View } from "./MapCanvas";
import { COLOR, Icon, Mark, stamp } from "./icons";

export const SPEEDS = [1, 2, 4, 8, 16, 32];

export interface LiveSettings {
  follow: boolean;
  names: boolean;
  bots: boolean;
  trails: boolean;
  loot: boolean;
}
export const DEFAULT_SETTINGS: LiveSettings = { follow: true, names: true, bots: true, trails: true, loot: true };

export interface Playback {
  t: number;
  playing: boolean;
  speed: number;
  sel: number | null;
}

interface Props {
  match: Match;

  md: MatchData;
  pb: Playback;
  setPb: (p: Partial<Playback> | ((p: Playback) => Partial<Playback>)) => void;
  settings: LiveSettings;
  setSettings: (s: LiveSettings) => void;
}

function statusOf(j: Journey, at: At | null, t: number): { label: string; cls: string } {
  if (j.died && t >= j.endT) return j.died === 2 ? { label: `Storm death ${mmss(j.endT)}`, cls: "storm" } : { label: `Killed ${mmss(j.endT)}`, cls: "dead" };
  if (!at) return t < j.firstT ? { label: "Not in yet", cls: "wait" } : { label: "Alive", cls: "alive" };
  if (at.state === "left") return { label: `Last seen ${mmss(j.lastT)}`, cls: "left" };
  return { label: "Alive", cls: "alive" };
}

export default function LiveMap({ match, md, pb, setPb, settings, setSettings }: Props) {
  const cv = useRef<MapCanvasHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState(false);
  const [following, setFollowing] = useState(pb.sel != null);
  const [hoverP, setHoverP] = useState<number | null>(null);
  const T = Math.max(1, match.dur, ...md.journeys.map((j) => j.endT));
  const { t, playing, speed, sel } = pb;
  const players = md.journeys;
  const visible = (j: Journey) => !j.bot || settings.bots;

  /* the clock */
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setPb((p) => {
        const nt = Math.min(T, p.t + dt * p.speed);
        return nt >= T ? { t: T, playing: false } : { t: nt };
      });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, T, setPb]);

  const positions = players.map((j) => posAt(j, t));
  const alive = players.filter((j) => !(j.died && t >= j.endT)).length;

  /* follow the selected player */
  useEffect(() => {
    if (!settings.follow || !following || sel == null) return;
    const p = positions[sel];
    if (p && p.state !== "dead") cv.current?.centerOn(p.u, p.v, undefined, true);
  });
  /* arriving from the Timeline with a player picked: show where it happened */
  useEffect(() => {
    if (sel == null) return;
    const j = players[sel];
    const p = posAt(j, t) || { u: j.endU, v: j.endV };
    cv.current?.centerOn(p.u, p.v, 3, true);
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const screenPos = (v: View, p: At) => [v.x + p.u * v.k, v.y + p.v * v.k];
  const hitPlayer = (pt: MapPoint): number | null => {
    const v = cv.current?.view();
    if (!v) return null;
    let best: number | null = null,
      bd = 14 * 14;
    players.forEach((j, i) => {
      const p = positions[i];
      if (!p || p.state === "dead" || !visible(j)) return;
      const [x, y] = screenPos(v, p);
      const d = (x - pt.sx) ** 2 + (y - pt.sy) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, v: View) => {
      const X = (u: number) => v.x + u * v.k,
        Y = (w: number) => v.y + w * v.k;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      /* trails */
      players.forEach((j, i) => {
        if (!visible(j)) return;
        const mine = i === sel;
        if (!settings.trails && !mine) return;
        const segs = trailTo(j, Math.min(t, j.died ? j.endT : t));
        ctx.beginPath();
        for (const sg of segs) {
          ctx.moveTo(X(sg[0]), Y(sg[1]));
          for (let k = 2; k < sg.length; k += 2) ctx.lineTo(X(sg[k]), Y(sg[k + 1]));
        }
        ctx.setLineDash(j.bot ? [4, 4] : []);
        ctx.strokeStyle = j.bot ? "rgba(180,180,180,.55)" : "rgba(136,181,255,.6)";
        ctx.lineWidth = 1.6;
        if (mine) {
          ctx.strokeStyle = "rgba(0,0,0,.6)";
          ctx.lineWidth = 5;
          ctx.setLineDash([]);
          ctx.stroke();
          ctx.strokeStyle = j.bot ? COLOR.b : COLOR.h;
          ctx.lineWidth = 2.6;
          ctx.setLineDash(j.bot ? [6, 4] : []);
        }
        ctx.stroke();
      });
      ctx.setLineDash([]);
      /* events so far; the newest ones get a ring */
      for (const e of md.events) {
        if (e.t > t) break;
        if (e.g === "loot" && !settings.loot) continue;
        const j = players.find((p) => p.j === e.j);
        if (j && !visible(j)) continue;
        const x = X(e.u),
          y = Y(e.v);
        const age = t - e.t;
        if (age < 3) {
          ctx.beginPath();
          ctx.arc(x, y, 10 + age * 6, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - age / 3)})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        stamp(ctx, e.g, x, y, e.g === "loot" ? 12 : 18);
      }
      /* players */
      ctx.font = "500 12px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      players.forEach((j, i) => {
        const p = positions[i];
        if (!p || p.state === "dead" || !visible(j)) return;
        const x = X(p.u),
          y = Y(p.v);
        const faded = p.state === "left" || p.state === "gap";
        ctx.globalAlpha = faded ? 0.45 : 1;
        const r = i === sel ? 7 : 5.5;
        ctx.beginPath();
        if (j.bot) {
          ctx.moveTo(x, y - r * 1.25);
          ctx.lineTo(x + r * 1.25, y);
          ctx.lineTo(x, y + r * 1.25);
          ctx.lineTo(x - r * 1.25, y);
          ctx.closePath();
        } else ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = j.bot ? COLOR.b : COLOR.h;
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fill();
        if (i === sel || i === hoverP) {
          ctx.beginPath();
          ctx.arc(x, y, r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        if (settings.names || i === sel) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,.85)";
          ctx.strokeText(j.name, x + r + 6, y);
          ctx.fillStyle = "#eee";
          ctx.fillText(j.name, x + r + 6, y);
        }
        ctx.globalAlpha = 1;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, sel, hoverP, settings, md, positions],
  );

  const s = sel != null ? players[sel] : null;
  const sAt = sel != null ? positions[sel] : null;
  const sKills = s ? md.events.filter((e) => e.j === s.j && e.g === "kill" && e.t <= t).reduce((a, e) => a + e.n, 0) : 0;
  const sLoot = s ? md.events.filter((e) => e.j === s.j && e.g === "loot" && e.t <= t).reduce((a, e) => a + e.n, 0) : 0;
  const pick = (i: number | null) => {
    setPb({ sel: i });
    setFollowing(i != null);
    if (i != null) {
      const p = positions[i] || posAt(players[i], players[i].firstT + 0.01);
      if (p) cv.current?.centerOn(p.u, p.v, Math.max(2.5, (cv.current.view().k / cv.current.view().fk) || 1), true);
    }
  };
  const step = (d: number) => {
    const vis = players.map((j, i) => (visible(j) ? i : -1)).filter((i) => i >= 0);
    if (!vis.length) return;
    const at = sel == null ? -1 : vis.indexOf(sel);
    pick(vis[(at + d + vis.length) % vis.length]);
  };

  /* space plays and pauses */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== " " || (e.target as HTMLElement).closest("input,button,select,textarea")) return;
      e.preventDefault();
      setPb((p) => ({ playing: !p.playing, t: p.t >= T ? 0 : p.t }));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [T, setPb]);

  const scrub = useRef<HTMLDivElement>(null);
  const seek = (clientX: number) => {
    const r = scrub.current!.getBoundingClientRect();
    setPb({ t: Math.min(T, Math.max(0, ((clientX - r.left) / r.width) * T)) });
  };
  const si = SPEEDS.indexOf(speed);
  const marks = md.events.filter((e) => e.g !== "loot");

  return (
    <div className="live" ref={wrap}>
      <div className="livemap">
        <MapCanvas
          ref={cv}
          mapId={match.map}
          dim={0.35}
          paint={paint}
          isClickable={(p) => hitPlayer(p) != null}
          onHover={(p) => setHoverP(p ? hitPlayer(p) : null)}
          onClick={(p) => {
            const i = hitPlayer(p);
            if (i != null) pick(i);
          }}
          onUserMove={() => setFollowing(false)}
        >
          <div className="float plist" aria-label="Players">
            <div className="ghead">Players</div>
            {players.map((j, i) =>
              visible(j) ? (
                <button key={j.j} className="prow" aria-pressed={sel === i} onClick={() => pick(sel === i ? null : i)}>
                  <Mark k={j.bot ? "b" : "h"} size={14} />
                  <span>{j.name}</span>
                  <span className={`badge ${statusOf(j, positions[i], t).cls}`}>{statusOf(j, positions[i], t).label}</span>
                </button>
              ) : null,
            )}
          </div>
          <div className="chipsbar">
            <span className="chip">{mmss(t)}</span>
            <span className="chip" title="Players not yet killed">
              Alive {alive}/{players.length}
            </span>
          </div>
          {s && (
            <div className="float pcard">
              <div className="fhd">
                <button className="iconbtn" onClick={() => step(-1)} aria-label="Previous player" title="Previous player">
                  <Icon k="prev" size={12} />
                </button>
                <div className="pname">
                  <Mark k={s.bot ? "b" : "h"} size={16} />
                  <b>{s.name}</b>
                </div>
                <button className="iconbtn" onClick={() => step(1)} aria-label="Next player" title="Next player">
                  <Icon k="next" size={12} />
                </button>
                <button className="iconbtn" onClick={() => pick(null)} aria-label="Close player card" title="Close">
                  <Icon k="close" size={11} />
                </button>
              </div>
              <span className={`badge ${statusOf(s, sAt, t).cls}`}>{statusOf(s, sAt, t).label}</span>
              <dl className="pstats">
                <div>
                  <dt>Kills</dt>
                  <dd>{sKills}</dd>
                </div>
                <div>
                  <dt>Loot</dt>
                  <dd>{fmtN(sLoot)}</dd>
                </div>
                <div>
                  <dt>First seen</dt>
                  <dd>{mmss(s.firstT)}</dd>
                </div>
              </dl>
              {settings.follow && !following && (
                <button className="btn subtle" onClick={() => pick(sel)}>
                  Follow again
                </button>
              )}
            </div>
          )}
          {drawer && (
            <div className="float drawer">
              <div className="fhd">
                <b>Viewer settings</b>
                <button className="iconbtn" onClick={() => setDrawer(false)} aria-label="Close settings">
                  <Icon k="close" size={11} />
                </button>
              </div>
              <label className="srow">
                <span>
                  <b>Speed</b>
                  <small>{speed}x real time</small>
                </span>
                <input type="range" min={0} max={SPEEDS.length - 1} step={1} value={si} onChange={(e) => setPb({ speed: SPEEDS[+e.target.value] })} />
              </label>
              {(
                [
                  ["follow", "Follow selected player", "Keep the map centred on the player you pick, until you pan away"],
                  ["names", "Player names", "Show a name next to each player"],
                  ["bots", "Bots", "Show AI players on the map"],
                  ["trails", "Player trails", "Each player's path since they first appeared"],
                  ["loot", "Loot pickups", "Show where items were picked up"],
                ] as const
              ).map(([k, name, desc]) => (
                <label key={k} className="srow">
                  <span>
                    <b>{name}</b>
                    <small>{desc}</small>
                  </span>
                  <input type="checkbox" className="switch" checked={settings[k]} onChange={(e) => setSettings({ ...settings, [k]: e.target.checked })} />
                </label>
              ))}
            </div>
          )}
        </MapCanvas>
      </div>
      <div className="pbar">
        <button className="pbtn" onClick={() => setPb({ playing: !playing, t: t >= T ? 0 : t })} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (space)" : "Play (space)"}>
          <Icon k={playing ? "pause" : "play"} />
        </button>
        <span className="ptime">
          {mmss(t)} / {mmss(T)}
        </span>
        <div
          className="scrub"
          ref={scrub}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e.clientX);
          }}
          role="slider"
          aria-label="Match time"
          aria-valuemin={0}
          aria-valuemax={Math.round(T)}
          aria-valuenow={Math.round(t)}
          aria-valuetext={mmss(t)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setPb({ t: Math.min(T, t + 5) });
            else if (e.key === "ArrowLeft") setPb({ t: Math.max(0, t - 5) });
          }}
        >
          <div className="strack">
            <div className="sfill" style={{ width: `${(t / T) * 100}%` }} />
          </div>
          {marks.map((e, i) => (
            <span key={i} className="smark" style={{ left: `${(e.t / T) * 100}%` }} title={`${mmss(e.t)}`}>
              <Mark k={e.g} size={12} />
            </span>
          ))}
          <div className="sknob" style={{ left: `${(t / T) * 100}%` }} />
        </div>
        <div className="speed">
          <button className="iconbtn" disabled={si <= 0} onClick={() => setPb({ speed: SPEEDS[si - 1] })} aria-label="Slower">
            <Icon k="minus" size={12} />
          </button>
          <span>{speed}x</span>
          <button className="iconbtn" disabled={si >= SPEEDS.length - 1} onClick={() => setPb({ speed: SPEEDS[si + 1] })} aria-label="Faster">
            <Icon k="plus" size={12} />
          </button>
        </div>
        <button className="iconbtn big" aria-pressed={drawer} onClick={() => setDrawer(!drawer)} aria-label="Viewer settings" title="Viewer settings">
          <Icon k="gear" />
        </button>
        <button
          className="iconbtn big"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}
          aria-label="Full screen"
          title="Full screen"
        >
          <Icon k="full" />
        </button>
      </div>
    </div>
  );
}
