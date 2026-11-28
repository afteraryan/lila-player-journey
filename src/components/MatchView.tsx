"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { use, useCallback, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { fmtN, GROUPS, loadMeta, mmss, shortId, startLabel, type Ev, type Group, type MapInfo, type Match, type MatchData } from "@/lib/data";
import { setQuery, useMapData } from "@/lib/client";
import { eventText, GROUP_NAME, routeLength } from "@/lib/playback";
import LiveMap, { DEFAULT_SETTINGS, type LiveSettings, type Playback } from "./LiveMap";
import MapCanvas, { type MapCanvasHandle, type MapPoint, type View } from "./MapCanvas";
import { COLOR, Icon, Mark, stamp } from "./icons";

const TABS = [
  ["live", "Live map"],
  ["timeline", "Timeline"],
  ["maps", "Maps"],
  ["players", "Players"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function MatchView() {
  use(browser("The match is drawn in the browser from the data files."));
  const meta = use(loadMeta());
  const { id } = useParams<{ id: string }>();
  const q = useSearchParams();
  const match = meta.byId.get(id);
  const { data, error } = useMapData(match ? match.map : null);
  const tab: Tab = (TABS.find(([k]) => k === q.get("tab"))?.[0] as Tab) || "live";
  const [pb, setPbState] = useState<Playback>(() => ({ t: Math.max(0, Number(q.get("t")) || 0), playing: false, speed: 4, sel: null }));
  const setPb = useCallback((p: Partial<Playback> | ((p: Playback) => Partial<Playback>)) => setPbState((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) })), []);
  const [settings, setSettings] = useState<LiveSettings>(DEFAULT_SETTINGS);

  if (!match)
    return (
      <div className="content narrow">
        <h1>Match not found</h1>
        <p>
          There is no match with the ID {id}. <Link href="/matches">See all matches</Link>
        </p>
      </div>
    );
  const info = meta.mapById[match.map];
  const md = data?.byMatch.get(match.k) || null;

  const go = (t: Tab) => setQuery({ tab: t === "live" ? null : t, t: null }, true);
  const watch = (e: Ev) => {
    const i = md ? md.journeys.findIndex((j) => j.j === e.j) : -1;
    setPb({ t: e.t, playing: false, sel: i >= 0 ? i : null });
    setQuery({ tab: null, t: String(Math.floor(e.t)) }, true);
  };

  const counts = md ? GROUPS.map((g) => md.events.filter((e) => e.g === g).reduce((a, e) => a + e.n, 0)) : null;

  return (
    <div className="matchpage">
      <header className="mhead">
        <Link href="/matches" className="back">
          <Icon k="back" size={14} />
          Matches
        </Link>
        <div className="mtitle">
          <h1>
            {info.name}, {startLabel(match)}
          </h1>
          <div className="mmeta">
            <span>{mmss(match.dur)} long</span>
            <span>
              <Mark k="h" size={13} /> {match.humans} {match.humans === 1 ? "human" : "humans"}
            </span>
            <span>
              <Mark k="b" size={13} /> {match.bots} {match.bots === 1 ? "bot" : "bots"}
            </span>
            {counts && (
              <>
                <span>
                  <Mark k="kill" size={13} /> {counts[0]} kills
                </span>
                <span>
                  <Mark k="death" size={13} /> {counts[1] + counts[2]} deaths
                </span>
              </>
            )}
            <span className="faint" title={match.id}>
              ID {shortId(match.id)}
            </span>
          </div>
        </div>
        <nav className="tabs" aria-label="Match views">
          {TABS.map(([k, name]) => (
            <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>
              {name}
            </button>
          ))}
        </nav>
      </header>
      <div className="mbody">
        {error && <div className="content narrow">Could not load this match. Reload the page to try again.</div>}
        {!md && !error && <div className="content narrow faint">Loading the match</div>}
        {md && tab === "live" && <LiveMap match={match} md={md} pb={pb} setPb={setPb} settings={settings} setSettings={setSettings} />}
        {md && tab === "timeline" && <Timeline md={md} onWatch={watch} />}
        {md && tab === "maps" && <StaticMaps match={match} md={md} />}
        {md && tab === "players" && <Players md={md} info={info} />}
      </div>
    </div>
  );
}

/* ---------- Timeline: every event, each with a button that opens the live map at that second ---------- */
function Timeline({ md, onWatch }: { md: MatchData; onWatch: (e: Ev) => void }) {
  const [on, setOn] = useState<Record<Group, boolean>>({ kill: true, death: true, storm: true, loot: true });
  const name = (e: Ev) => md.journeys.find((j) => j.j === e.j)?.name || (e.bot ? "Bot" : "Human");
  const list = md.events.filter((e) => on[e.g]);
  return (
    <div className="content timeline">
      <div className="chead">
        <h2>{fmtN(list.length)} events</h2>
        <div className="chips">
          {GROUPS.map((g) => {
            const n = md.events.filter((e) => e.g === g).length;
            return (
              <button key={g} aria-pressed={on[g]} disabled={!n} onClick={() => setOn({ ...on, [g]: !on[g] })}>
                <Mark k={g} size={14} />
                {GROUP_NAME[g]}
                <small>{n}</small>
              </button>
            );
          })}
        </div>
      </div>
      {!list.length && <p className="faint">No events of these kinds in this match.</p>}
      <ol className="evlist">
        {list.map((e, i) => (
          <li key={i} className={`ev ${e.g}`}>
            <span className="evt">{mmss(e.t)}</span>
            <Mark k={e.g} size={18} />
            <span className="evtext">
              <b>{eventText(e, name(e))}</b>
            </span>
            <button className="iconbtn play" onClick={() => onWatch(e)} aria-label={`Watch at ${mmss(e.t)}`} title={`Watch on the live map at ${mmss(e.t)}`}>
              <Icon k="play" size={12} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- Maps: still layers for the whole match ---------- */
const ONE_NAME = { kill: "Kill", death: "Death", storm: "Storm death", loot: "Loot pickup" } as const;
type LayerK = "h" | "b" | Group;
const LAYER_ROWS: { k: LayerK; name: string; head: string }[] = [
  { k: "h", name: "Human routes", head: "Routes" },
  { k: "b", name: "Bot routes", head: "Routes" },
  { k: "kill", name: "Kills", head: "Events" },
  { k: "death", name: "Deaths", head: "Events" },
  { k: "storm", name: "Storm deaths", head: "Events" },
  { k: "loot", name: "Loot pickups", head: "Events" },
];
function StaticMaps({ match, md }: { match: Match; md: MatchData }) {
  const [on, setOn] = useState<Record<LayerK, boolean>>({ h: true, b: true, kill: true, death: true, storm: true, loot: false });
  const [hover, setHover] = useState<{ e: Ev; sx: number; sy: number } | null>(null);
  const cv = useRef<MapCanvasHandle>(null);
  const count = (k: LayerK) => (k === "h" ? md.journeys.filter((j) => !j.bot).length : k === "b" ? md.journeys.filter((j) => j.bot).length : md.events.filter((e) => e.g === k).reduce((a, e) => a + e.n, 0));
  const shownEv = useMemo(() => md.events.filter((e) => on[e.g]), [md, on]);

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, v: View) => {
      const X = (u: number) => v.x + u * v.k,
        Y = (w: number) => v.y + w * v.k;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const j of md.journeys) {
        if (!(j.bot ? on.b : on.h)) continue;
        ctx.beginPath();
        for (const sg of j.segs) {
          ctx.moveTo(X(sg[0]), Y(sg[1]));
          for (let i = 2; i < sg.length; i += 2) ctx.lineTo(X(sg[i]), Y(sg[i + 1]));
        }
        ctx.setLineDash(j.bot ? [5, 4] : []);
        ctx.strokeStyle = "rgba(0,0,0,.55)";
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = j.bot ? COLOR.b : COLOR.h;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const g of ["loot", "kill", "death", "storm"] as const) for (const e of shownEv) if (e.g === g) stamp(ctx, g, X(e.u), Y(e.v), g === "loot" ? 12 : 18);
      if (hover) {
        ctx.beginPath();
        ctx.arc(X(hover.e.u), Y(hover.e.v), 13, 0, Math.PI * 2);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    },
    [md, on, shownEv, hover],
  );
  const hit = (p: MapPoint): Ev | null => {
    const view = cv.current?.view();
    if (!view) return null;
    let best: Ev | null = null,
      bd = 12 * 12;
    for (const e of shownEv) {
      const d = (view.x + e.u * view.k - p.sx) ** 2 + (view.y + e.v * view.k - p.sy) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  };
  const name = (e: Ev) => md.journeys.find((j) => j.j === e.j)?.name || "";
  const heads = [...new Set(LAYER_ROWS.map((r) => r.head))];
  return (
    <div className="page inner">
      <aside className="side">
        <section className="sblock layers">
          {heads.map((h) => (
            <div key={h} className="lgroup">
              <h3 className="ghead">{h}</h3>
              {LAYER_ROWS.filter((r) => r.head === h).map((r) => {
                const n = count(r.k);
                return (
                  <label key={r.k} className={`lrow check ${n ? "" : "none"}`}>
                    <input type="checkbox" checked={on[r.k]} disabled={!n} onChange={(e) => setOn({ ...on, [r.k]: e.target.checked })} />
                    <Mark k={r.k} size={16} />
                    <span className="lname">{r.name}</span>
                    <span className="lcount">{fmtN(n)}</span>
                  </label>
                );
              })}
            </div>
          ))}
          <div className="lgroup links">
            <button className="link" onClick={() => setOn({ h: true, b: true, kill: true, death: true, storm: true, loot: true })}>
              Show all
            </button>
            <button className="link" onClick={() => setOn({ h: false, b: false, kill: false, death: false, storm: false, loot: false })}>
              Hide all
            </button>
          </div>
        </section>
      </aside>
      <main className="stage">
        <MapCanvas
          ref={cv}
          mapId={match.map}
          dim={0.35}
          paint={paint}
          isClickable={() => false}
          onHover={(p) => {
            const e = p ? hit(p) : null;
            setHover(e && p ? { e, sx: p.sx, sy: p.sy } : null);
          }}
        >
          {hover && (
            <div className="tip" style={{ left: hover.sx + 16, top: hover.sy + 16 }}>
              <div className="tiphead">
                <Mark k={hover.e.g} size={14} />
                {ONE_NAME[hover.e.g]}
              </div>
              <div className="tipsub strong">{eventText(hover.e, name(hover.e))}</div>
              <div className="tipsub">{mmss(hover.e.t)} into the match</div>
            </div>
          )}
          <div className="legend maplegend">
            {LAYER_ROWS.filter((r) => on[r.k] && count(r.k)).map((r) => (
              <span key={r.k}>
                {r.k === "h" || r.k === "b" ? <i className={`ln ${r.k}`} /> : <Mark k={r.k} size={14} />}
                {r.name}
              </span>
            ))}
          </div>
        </MapCanvas>
      </main>
    </div>
  );
}

/* ---------- Players: one row per player ---------- */
function Players({ md, info }: { md: MatchData; info: MapInfo }) {
  const rows = md.journeys.map((j) => {
    const ev = md.events.filter((e) => e.j === j.j);
    const sum = (g: Group) => ev.filter((e) => e.g === g).reduce((a, e) => a + e.n, 0);
    return { j, kills: sum("kill"), loot: sum("loot"), dist: routeLength(j, info.scale) };
  });
  return (
    <div className="content">
      <div className="tablewrap">
        <table className="mtable static">
          <thead>
            <tr>
              <th>Player</th>
              <th>How it ended</th>
              <th className="n">First seen</th>
              <th className="n">Ended</th>
              <th className="n">Kills</th>
              <th className="n">Loot</th>
              <th className="n">Distance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ j, kills, loot, dist }) => (
              <tr key={j.j}>
                <td>
                  <span className="pcell">
                    <Mark k={j.bot ? "b" : "h"} size={14} />
                    {j.name}
                  </span>
                </td>
                <td>
                  <span className={`badge ${j.died === 2 ? "storm" : j.died ? "dead" : "left"}`}>{j.died === 2 ? "Killed by the storm" : j.died ? "Killed" : "No death recorded"}</span>
                </td>
                <td className="n">{mmss(j.firstT)}</td>
                <td className="n">{mmss(j.endT)}</td>
                <td className="n">{kills}</td>
                <td className="n">{fmtN(loot)}</td>
                <td className="n">{fmtN(Math.round(dist))} m</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="faint note">Names are given in order of the files: the data has no player names. A player with no death recorded most likely extracted or left.</p>
    </div>
  );
}
