import type { Journey, MatchData } from "@/lib/data";
import { COLOR, MARK, markSize, stamp, VIEW_MID, whoOf } from "@/lib/markers";
import { posAt, trailTo } from "@/lib/playback";
import type { MapView } from "@/lib/mapview";
import { MARK_SECONDS, SHOT_REAL, SHOT_SECONDS, type Settings, type Shot } from "./constants";

/** what one frame of the live map is drawn from */
export interface LiveFrame {
  /** the match time to draw, in seconds */
  now: number;
  speed: number;
  set: Settings;
  shots: Shot[];
  picked: number[];
  tracked: Journey[];
  md: MatchData;
  players: Journey[];
  selected: number | null;
}

/** draws one frame of the live map over the map picture: trails, event markers, shooting lines, players and names */
export function drawLive(ctx: CanvasRenderingContext2D, m: MapView, { now, speed, set, shots, picked, tracked, md, players, selected }: LiveFrame) {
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
}
