"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ExclamationTriangleIcon, MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { CheckIcon, ClipboardDocumentIcon, MapIcon, ShareIcon } from "@heroicons/react/24/outline";
import { openMatchInMap } from "@/lib/store";
import { clockPHT, dayLabel, matchDataOf, matchOf, mmss, scorePct, shortId, type Ev, type Journey, type MapId, type MapInfo, type Match, type MatchData } from "@/lib/data";
import { getMatch, getMeta, matchUrl, prefetchMatch, versionOf } from "@/lib/api";
import { COLOR, stamp, type GlyphKey } from "@/lib/markers";
import { routeLength } from "@/lib/playback";
import type { MapView } from "@/lib/mapview";
import { Glyph, glyphIcon, viewIcon } from "./Glyph";
import LiveMap from "./LiveMap";
import { Bar, LoadError, NumChip, SkeletonRows } from "./Loading";
import { useMapView, ZoomButtons } from "./Stage";
import { useMeta } from "./ui";
import { useQuery } from "./useApi";

type Icon = ComponentType<{ style?: CSSProperties; className?: string }>;
// the project's own icons
const KillIcon = glyphIcon("kill"),
  DeathIcon = glyphIcon("death"),
  LootIcon = glyphIcon("loot"),
  HumanIcon = glyphIcon("h"),
  BotIcon = glyphIcon("b"),
  RoutesIcon = viewIcon("routes");
const TABS = [
  { slug: "live-map", name: "Live Map" },
  { slug: "statistics", name: "Statistics" },
  { slug: "leaderboard", name: "Leaderboard" },
  { slug: "maps", name: "Maps" },
];
const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${Math.round(m)}m`);
const sum = (ev: Ev[], f: (e: Ev) => boolean) => ev.reduce((a, e) => a + (f(e) ? e.n : 0), 0);

/**
 * Where the blue tab line stood when a tab was clicked. Each tab is its own page (Next keeps the old one
 * hidden), so the new page's tab row reads this to slide its line from the old spot.
 */
let lineFrom: { match: string; x: number; w: number; at: number } | null = null;

/** the row of tabs with one blue line under the open tab that slides when the tab changes */
function TabNav({ match, tab, children }: { match: string; tab: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const [line, setLine] = useState<{ x: number; w: number; move: boolean } | null>(null);
  useLayoutEffect(() => {
    const on = nav.current?.querySelector<HTMLElement>(".tab.on");
    if (!on) return;
    const to = { x: on.offsetLeft, w: on.offsetWidth };
    const from = lineFrom && lineFrom.match === match && performance.now() - lineFrom.at < 2000 ? lineFrom : null;
    if (!from || (from.x === to.x && from.w === to.w)) {
      setLine({ ...to, move: false });
      return;
    }
    // start where the line was, then slide to the open tab once that has been drawn
    setLine({ x: from.x, w: from.w, move: false });
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setLine({ ...to, move: true }));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [match, tab]);
  return (
    <nav
      ref={nav}
      aria-label="Match views"
      className={line ? "slide" : undefined}
      onClickCapture={(e) => {
        const cur = nav.current?.querySelector<HTMLElement>(".tab.on");
        if (cur && (e.target as HTMLElement).closest(".tab")) lineFrom = { match, x: cur.offsetLeft, w: cur.offsetWidth, at: performance.now() };
      }}
    >
      {children}
      {line ? <span className={`tabline${line.move ? " move" : ""}`} style={{ transform: `translateX(${line.x}px)`, width: line.w }} aria-hidden="true" /> : null}
    </nav>
  );
}

export default function MatchPage() {
  const { id, tab: rawTab } = useParams<{ id: string; tab: string }>();
  const tab = TABS.some((t) => t.slug === rawTab) ? rawTab : "live-map";
  const sp = useSearchParams();
  const router = useRouter();
  // The match itself comes in one request (/api/matches/<id>), so a link to a match opens without any
  // map-wide data. The match tables (for "Match 3 of 566" and the arrows) load beside it.
  const meta = useMeta();
  const apiMetaQ = useQuery("/api/meta", getMeta);
  const apiMeta = apiMetaQ.data;
  const version = apiMeta ? versionOf(apiMeta) : null;
  const matchQ = useQuery(version != null ? matchUrl(id, version) : null, () => getMatch(id, version ?? ""));
  // while another match loads, the last one is not shown under this one's name
  const raw = matchQ.refreshing ? undefined : matchQ.data;
  const known = meta?.byId.get(id);
  const match = known ?? (raw ? matchOf(raw.match.map as MapId, -1, { ...raw.match, dur: raw.match.durationS }) : undefined);
  const md = useMemo(() => (raw ? matchDataOf(raw, known?.k ?? -1) : null), [raw, known?.k]);
  const mapId = (match?.map ?? null) as MapId | null;
  const fromApi = apiMeta?.maps.find((m) => m.id === mapId);
  const info: MapInfo | null = mapId ? (meta?.mapById[mapId] ?? (fromApi ? { id: mapId, name: fromApi.name, scale: fromApi.scale, matches: [] } : null)) : null;

  const pRaw = sp.get("p");
  const firstHuman = md?.journeys.find((j) => !j.bot) ?? md?.journeys[0];
  const selected = pRaw === "none" ? null : pRaw != null && md?.journeys.some((j) => j.j === Number(pRaw)) ? Number(pRaw) : (firstHuman?.j ?? null);
  const q = (extra: Record<string, string | null> = {}) => {
    const p = new URLSearchParams();
    if (pRaw != null) p.set("p", pRaw);
    for (const [k, v] of Object.entries(extra)) {
      if (v == null) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const select = useCallback(
    (j: number | null) => {
      const p = new URLSearchParams(window.location.search);
      p.set("p", j == null ? "none" : String(j));
      p.delete("t");
      router.replace(`${window.location.pathname}?${p}`, { scroll: false });
    },
    [router],
  );

  const [copied, setCopied] = useState<"" | "id" | "link">("");
  const copy = (what: "id" | "link") => {
    navigator.clipboard?.writeText(what === "id" ? id : window.location.href);
    setCopied(what);
    setTimeout(() => setCopied(""), 1500);
  };

  const status = (matchQ.error as { status?: number } | null)?.status;
  if (status === 404 || status === 400)
    return (
      <main className="page">
        <div className="missing" role="alert">
          <h1>No match with that id</h1>
          <p>
            No match in the data has the id <span className="mono">{id}</span>. The link may be cut short or mistyped.
          </p>
          <Link href="/matches" className="btn">
            See all matches
          </Link>
        </div>
      </main>
    );
  if (!match || !md || !info)
    // the match is asked for only once /api/meta has given the data version, so its failure is shown here too
    return (
      <MatchWaiting
        id={id}
        tab={tab}
        match={match ?? null}
        info={info}
        error={matchQ.error ?? apiMetaQ.error}
        onRetry={() => {
          if (apiMetaQ.error) apiMetaQ.retry();
          if (matchQ.error) matchQ.retry();
        }}
        q={q()}
      />
    );

  const flow = tab === "statistics" || tab === "leaderboard";
  // the matches of this map are in start order, so the neighbours are the match before and the match after;
  // they are known once the match tables have loaded (k is -1 until then)
  const listed = match.k >= 0;
  const prev = listed ? info.matches[match.k - 1] : undefined,
    next = listed ? info.matches[match.k + 1] : undefined;
  const neighbour = (m: Match | undefined, Icon: typeof ChevronLeftIcon, word: string) =>
    m ? (
      <Link
        href={`/matches/${m.id}/${tab}`}
        aria-label={`${word} match on ${info.name}`}
        title={`${word} match on ${info.name}: ${dayLabel(m.day)}, ${clockPHT(m.start)}`}
        onMouseEnter={() => meta && prefetchMatch(m.id, meta.version)}
        onFocus={() => meta && prefetchMatch(m.id, meta.version)}
      >
        <Icon />
      </Link>
    ) : (
      <span className="off" title={`No ${word.toLowerCase()} match on ${info.name}`}>
        <Icon />
      </span>
    );
  return (
    <main className="page">
      <div className={`matchcol${flow ? " flow" : ""}`}>
        <div className="matchhead">
          <div className="who">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/maps/thumb_${match.map}.webp`} alt="" />
            <div>
              <h3 className="h3">
                {info.name} <span className="mono t12">{shortId(match.id)}</span>
              </h3>
              <p className="t12">
                {dayLabel(match.day)} · {clockPHT(match.start)} PHT · {mmss(match.dur)} · {match.humans} {match.humans === 1 ? "human" : "humans"} · {match.bots} {match.bots === 1 ? "bot" : "bots"} ·{" "}
                <span className="headscore">Match Data Score <b>{scorePct(match.score)}</b></span>
              </p>
            </div>
          </div>
          <div className="acts">
            <nav className="matchnav" aria-label="Switch match">
              {neighbour(prev, ChevronLeftIcon, "Previous")}
              <span className="pos">
                Match {listed ? <b>{match.k + 1}</b> : <NumChip w={18} />} of {listed ? info.matches.length : <NumChip w={22} />}
              </span>
              {neighbour(next, ChevronRightIcon, "Next")}
            </nav>
            <button
              className="btn"
              disabled={!listed}
              title={`Open this match alone in the Map view${selected != null ? " with this player selected" : ""}`}
              onClick={() => {
                openMatchInMap(match, selected, Number(sp.get("t")) || 0);
                router.push("/map");
              }}
            >
              <MapIcon />
              Open in Map
            </button>
            <button className="btn" onClick={() => copy("id")}>
              {copied === "id" ? <CheckIcon className="pop" /> : <ClipboardDocumentIcon />}
              {copied === "id" ? "Copied" : "Copy ID"}
            </button>
            <button className="btn primary" onClick={() => copy("link")}>
              {copied === "link" ? <CheckIcon className="pop" /> : <ShareIcon />}
              {copied === "link" ? "Link copied" : "Share"}
            </button>
          </div>
        </div>
        <div className="tabs tall">
          <TabNav match={id} tab={tab}>
            {TABS.map((t) => (
              <Link key={t.slug} href={`/matches/${id}/${t.slug}${q()}`} className={`tab${t.slug === tab ? " on" : ""}`} aria-current={t.slug === tab ? "page" : undefined}>
                <span>{t.name}</span>
              </Link>
            ))}
          </TabNav>
          <div className="side">
            <PlayerSearch md={md} selected={selected} onSelect={select} />
          </div>
        </div>
        <div className="tabbody">
          {tab === "live-map" ? <LiveMap key={match.id} match={match} info={info} md={md} selected={selected} onSelect={select} startAt={Number(sp.get("t")) || 0} startTrack={sp.get("track") === "1"}
              onOpenMap={(t) => {
                if (!listed) return;
                openMatchInMap(match, selected, t);
                router.push("/map");
              }}
            /> : null}
          {tab === "statistics" ? <Statistics match={match} info={info} md={md} /> : null}
          {tab === "leaderboard" ? <Leaderboard match={match} info={info} md={md} selected={selected} onSelect={select} /> : null}
          {tab === "maps" ? <MapsTab match={match} info={info} md={md} type={sp.get("type")} hrefFor={(type) => `/matches/${id}/maps${q({ type })}`} /> : null}
        </div>
      </div>
    </main>
  );
}

/**
 * The match page before its match has arrived: the header as far as it is known (the match tables
 * may already be in memory), the tabs, and the tab's own shape in grey. The Live Map shows the map
 * picture as soon as the map is known.
 */
function MatchWaiting({ id, tab, match, info, error, onRetry, q }: { id: string; tab: string; match: Match | null; info: MapInfo | null; error: Error | null; onRetry: () => void; q: string }) {
  return (
    <main className="page">
      <div className={`matchcol${tab === "statistics" || tab === "leaderboard" ? " flow" : ""}`} aria-busy={!error}>
        <div className="matchhead">
          {match && info ? (
            <div className="who">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/maps/thumb_${match.map}.webp`} alt="" />
              <div>
                <h3 className="h3">
                  {info.name} <span className="mono t12">{shortId(match.id)}</span>
                </h3>
                <p className="t12">
                  {dayLabel(match.day)} · {clockPHT(match.start)} PHT · {mmss(match.dur)} · {match.humans} {match.humans === 1 ? "human" : "humans"} · {match.bots} {match.bots === 1 ? "bot" : "bots"} ·{" "}
                  <span className="headscore">Match Data Score <b>{scorePct(match.score)}</b></span>
                </p>
              </div>
            </div>
          ) : (
            <div className="skelhead" aria-label="Loading the match">
              <Bar w={85} h={48} />
              <div>
                <Bar w={180} h={14} />
                <Bar w={320} h={10} />
              </div>
            </div>
          )}
        </div>
        <div className="tabs tall">
          <TabNav match={id} tab={tab}>
            {TABS.map((t) => (
              <Link key={t.slug} href={`/matches/${id}/${t.slug}${q}`} className={`tab${t.slug === tab ? " on" : ""}`} aria-current={t.slug === tab ? "page" : undefined}>
                <span>{t.name}</span>
              </Link>
            ))}
          </TabNav>
        </div>
        <div className="tabbody">
          {error ? (
            <div className="stage card">
              <LoadError what="This match" error={error} onRetry={onRetry} boxed />
            </div>
          ) : tab === "live-map" ? (
            <LiveMapWaiting map={(match?.map as MapId) ?? null} scale={info?.scale ?? 1000} />
          ) : tab === "leaderboard" ? (
            <div className="tablecard">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 56 }}>#</th>
                    <th>Players</th>
                    <th className="r">Kills</th>
                    <th className="r">Loot</th>
                    <th className="r">Distance</th>
                    <th className="r">Last seen</th>
                    <th className="r">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  <SkeletonRows
                    rows={8}
                    label="Loading the players"
                    cells={[{ bars: [12] }, { th: true, bars: [64, [44, 16]] }, { right: true, bars: [12] }, { right: true, bars: [16] }, { right: true, bars: [40] }, { right: true, bars: [30] }, { right: true, bars: [96] }]}
                  />
                </tbody>
              </table>
            </div>
          ) : (
            <div className="tablecard skelstack" aria-label="Loading the match">
              {[220, 160, 260, 190].map((w, i) => (
                <div className="skelline" key={i}>
                  <Bar w={20} h={20} />
                  <Bar w={w} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

/** the Live Map's frame while the match loads: the map picture, and the timeline and buttons in grey */
function LiveMapWaiting({ map, scale }: { map: MapId | null; scale: number }) {
  const [canvasRef, mv] = useMapView(map, scale, { arrowKeys: false, fit: 0.9 });
  return (
    <div className="livewrap">
      <div className="stage card waiting">
        <canvas ref={canvasRef} aria-label="Live map" />
        <div className="chips">
          <div className="chip">
            <NumChip w={30} />
          </div>
          <div className="chip">
            <NumChip w={34} />
          </div>
        </div>
        <ZoomButtons mv={mv} />
      </div>
      <div className="playbar waiting" aria-label="Loading the match timeline">
        <div className="tline">
          <div className="tl-bar">
            <Bar w={112} h={32} />
            <Bar w={180} />
          </div>
          <div className="tl-rows">
            <div className="tl-row axis">
              <span className="tl-name" />
              <Bar w="auto" h={6} style={{ flex: 1, flexShrink: 1 }} />
            </div>
            <div className="tl-row">
              <span className="tl-name">
                <Bar w={70} />
              </span>
              <Bar w="auto" h={8} style={{ flex: 1, flexShrink: 1 }} />
            </div>
          </div>
        </div>
        <div className="playrow">
          <Bar w={36} h={36} />
          <Bar w={44} h={36} />
          <Bar w={36} h={36} />
          <Bar w={44} h={36} />
          <Bar w={70} />
          <span className="grow" />
          <Bar w={96} h={36} />
          <Bar w={36} h={36} />
          <Bar w={36} h={36} />
        </div>
      </div>
    </div>
  );
}

/** what the data says when the files of a match do not add up */
function DataNote({ match, md }: { match: Match; md: MatchData }) {
  const kills = sum(md.events, (e) => e.g === "kill");
  const deaths = sum(md.events, (e) => e.g === "death");
  let text = "";
  if (match.humans === 0) text = `This match has no human file. It has ${match.bots} bot ${match.bots === 1 ? "file" : "files"} only.`;
  else if (kills > deaths)
    text = `${kills} ${kills === 1 ? "kill was" : "kills were"} logged in this match but only ${deaths} ${deaths === 1 ? "player was" : "players were"} killed by a player or bot. The other ${kills - deaths} killed ${kills - deaths === 1 ? "player has" : "players have"} no file of their own in the data (the match has ${match.humans} human ${match.humans === 1 ? "file" : "files"} and ${match.bots} bot ${match.bots === 1 ? "file" : "files"}).`;
  if (!text) return null;
  return (
    <p className="note">
      <ExclamationTriangleIcon />
      <span>{text}</span>
    </p>
  );
}

function PlayerSearch({ md, selected, onSelect }: { md: MatchData; selected: number | null; onSelect: (j: number | null) => void }) {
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

/* ---------- Statistics ---------- */

function StepChart({ times, total, color }: { times: number[]; total: number; color: string }) {
  const W = 400,
    H = 96;
  const n = times.length || 1;
  let d = `M0 ${H - 2}`;
  times.forEach((t, i) => {
    const x = (t / total) * W;
    d += ` H${x.toFixed(1)} V${(H - 2 - ((i + 1) / n) * (H - 14)).toFixed(1)}`;
  });
  d += ` H${W}`;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} V${H} H0 Z`} fill={color} opacity="0.12" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const STAT_TABS: { slug: string; name: string; Icon: Icon; text: string }[] = [
  { slug: "combat", name: "Combat", Icon: KillIcon, text: "Kills and deaths logged over the match" },
  { slug: "loot", name: "Loot", Icon: LootIcon, text: "Loot pickups logged over the match" },
  { slug: "movement", name: "Movement", Icon: RoutesIcon, text: "Routes built from position samples, about one every 5 seconds" },
];

function Statistics({ match, info, md }: { match: Match; info: MapInfo; md: MatchData }) {
  const [view, setView] = useState("combat");
  const def = STAT_TABS.find((t) => t.slug === view)!;
  const ev = md.events;
  const k = { all: sum(ev, (e) => e.g === "kill"), h: sum(ev, (e) => e.g === "kill" && !e.bot), b: sum(ev, (e) => e.g === "kill" && e.bot), pvp: sum(ev, (e) => e.g === "kill" && e.otherHuman) };
  const d = { all: sum(ev, (e) => e.g === "death"), h: sum(ev, (e) => e.g === "death" && !e.bot), b: sum(ev, (e) => e.g === "death" && e.bot) };
  const storm = sum(ev, (e) => e.g === "storm");
  const l = { all: sum(ev, (e) => e.g === "loot"), h: sum(ev, (e) => e.g === "loot" && !e.bot), b: sum(ev, (e) => e.g === "loot" && e.bot) };
  const timesOf = (g: string) => ev.filter((e) => e.g === g).flatMap((e) => Array(e.n).fill(e.t) as number[]);
  const humans = md.journeys.filter((j) => !j.bot),
    bots = md.journeys.filter((j) => j.bot);
  const len = (js: Journey[]) => js.reduce((a, j) => a + routeLength(j, info.scale), 0);
  const longest = md.journeys.reduce<Journey | null>((a, j) => (!a || routeLength(j, info.scale) > routeLength(a, info.scale) ? j : a), null);
  const minutes = Math.max(1 / 60, match.dur / 60);
  const pct = (a: number, b: number) => (a + b ? (a / (a + b)) * 100 : 0);

  return (
    <div className="twocol narrow">
      <nav className="pick" aria-label="Statistics">
        <div className="pick-group">
          {STAT_TABS.map((t) => (
            <button key={t.slug} className={`pick-item${t.slug === view ? " on" : ""}`} onClick={() => setView(t.slug)} style={{ fontWeight: 500, height: 32, borderRadius: 8 }}>
              <t.Icon />
              <span>{t.name}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className="stats">
        <h2>{def.name}</h2>
        <p>{def.text}</p>
        <div style={{ marginBottom: 12 }}>
          <DataNote match={match} md={md} />
        </div>
        {view === "combat" ? (
          <div className="statgrid">
            <div className="stat w2">
              <p className="lab">Kills</p>
              <p className="big">{k.all}</p>
              <div className="keyline">
                <span>
                  <i style={{ background: COLOR.kill }} />
                  Cumulative over the match
                </span>
              </div>
              <StepChart times={timesOf("kill")} total={match.dur || 1} color={COLOR.kill} />
            </div>
            <div className="stat w2">
              <p className="lab">Who logged the kills</p>
              <p className="big">
                {k.h}
                <small>by humans</small>
              </p>
              <div className="bar">
                <div style={{ width: `${pct(k.h, k.b)}%`, background: COLOR.human }} />
                <div style={{ width: `${pct(k.b, k.h)}%`, background: COLOR.bot }} />
              </div>
              <div className="keyline">
                <span>
                  <i style={{ background: COLOR.human }} />
                  Humans {k.h}
                </span>
                <span>
                  <i style={{ background: COLOR.bot }} />
                  Bots {k.b}
                </span>
              </div>
              <div className="foot">
                <span>Kills where the victim was a human</span>
                <b>{k.pvp}</b>
              </div>
            </div>
            <div className="stat">
              {/* deaths by a player or bot only; storm deaths are the next card, and "all deaths" there is the two added up */}
              <p className="lab">Killed by players or bots</p>
              <p className="big">{d.all}</p>
              <div className="foot">
                <span>Humans / bots</span>
                <b>
                  {d.h} / {d.b}
                </b>
              </div>
            </div>
            <div className="stat">
              <p className="lab">Died in the storm</p>
              <p className="big">{storm}</p>
              <div className="foot">
                <span>{d.all + storm === 1 ? "Share of the 1 death" : `Share of all ${d.all + storm} deaths`}</span>
                <b>{d.all + storm ? Math.round((storm / (d.all + storm)) * 100) : 0}%</b>
              </div>
            </div>
            <div className="stat">
              <p className="lab">Kills per minute</p>
              <p className="big">{(k.all / minutes).toFixed(1)}</p>
              <div className="foot">
                <span>Match length</span>
                <b>{mmss(match.dur)}</b>
              </div>
            </div>
            <div className="stat">
              <p className="lab">Players with a file</p>
              <p className="big">{md.journeys.length}</p>
              <div className="foot">
                <span>Humans / bots</span>
                <b>
                  {humans.length} / {bots.length}
                </b>
              </div>
            </div>
          </div>
        ) : view === "loot" ? (
          <div className="statgrid">
            <div className="stat w2">
              <p className="lab">Loot pickups</p>
              <p className="big">{l.all}</p>
              <div className="keyline">
                <span>
                  <i style={{ background: COLOR.loot }} />
                  Cumulative over the match
                </span>
              </div>
              <StepChart times={timesOf("loot")} total={match.dur || 1} color={COLOR.loot} />
            </div>
            <div className="stat w2">
              <p className="lab">Who logged the pickups</p>
              <p className="big">
                {l.h}
                <small>by humans</small>
              </p>
              <div className="bar">
                <div style={{ width: `${pct(l.h, l.b)}%`, background: COLOR.human }} />
                <div style={{ width: `${pct(l.b, l.h)}%`, background: COLOR.bot }} />
              </div>
              <div className="keyline">
                <span>
                  <i style={{ background: COLOR.human }} />
                  Humans {l.h}
                </span>
                <span>
                  <i style={{ background: COLOR.bot }} />
                  Bots {l.b}
                </span>
              </div>
              <div className="foot">
                <span>Pickups per minute</span>
                <b>{(l.all / minutes).toFixed(1)}</b>
              </div>
            </div>
          </div>
        ) : (
          <div className="statgrid">
            <div className="stat w2">
              <p className="lab">Distance covered by humans</p>
              <p className="big">{metres(len(humans))}</p>
              <div className="foot">
                <span>Per human</span>
                <b>{humans.length ? metres(len(humans) / humans.length) : "0m"}</b>
              </div>
            </div>
            <div className="stat w2">
              <p className="lab">Distance covered by bots</p>
              <p className="big">{metres(len(bots))}</p>
              <div className="foot">
                <span>Per bot</span>
                <b>{bots.length ? metres(len(bots) / bots.length) : "0m"}</b>
              </div>
            </div>
            <div className="stat w2">
              <p className="lab">Longest route</p>
              <p className="big">
                {longest ? metres(routeLength(longest, info.scale)) : "0m"}
                <small>{longest?.name}</small>
              </p>
              <div className="foot">
                <span>Map width</span>
                <b>{info.scale}m</b>
              </div>
            </div>
            <div className="stat w2">
              <p className="lab">Match length</p>
              <p className="big">{mmss(match.dur)}</p>
              <div className="foot">
                <span>Started</span>
                <b>
                  {dayLabel(match.day)} {clockPHT(match.start)} PHT
                </b>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Leaderboard ---------- */

function Leaderboard({ match, info, md, selected, onSelect }: { match: Match; info: MapInfo; md: MatchData; selected: number | null; onSelect: (j: number) => void }) {
  const rows = useMemo(
    () =>
      md.journeys
        .map((j) => ({
          j,
          kills: sum(md.events, (e) => e.j === j.j && e.g === "kill"),
          loot: sum(md.events, (e) => e.j === j.j && e.g === "loot"),
          dist: routeLength(j, info.scale),
        }))
        .sort((a, b) => Number(a.j.bot) - Number(b.j.bot) || b.kills - a.kills || b.j.endT - a.j.endT),
    [md, info],
  );
  return (
    <>
      <DataNote match={match} md={md} />
      <div className="tablecard">
        <table>
          <thead>
            <tr>
              <th style={{ width: 56 }}>#</th>
              <th>Players</th>
              <th className="r">Kills</th>
              <th className="r">Loot</th>
              <th className="r">Distance</th>
              <th className="r">Last seen</th>
              <th className="r">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.j.j} className={`link${r.j.j === selected ? " sel" : ""}`} onClick={() => onSelect(r.j.j)}>
                <td>{i + 1}</td>
                <th>
                  {r.j.name} <span className="badge" style={{ marginLeft: 6 }}>{r.j.bot ? "Bot" : "Human"}</span>
                </th>
                <td className="r bold">{r.kills}</td>
                <td className="r">{r.loot}</td>
                <td className="r">{metres(r.dist)}</td>
                <td className="r">{mmss(r.j.endT)}</td>
                <td className="r">{r.j.died === 2 ? "Died in the storm" : r.j.died === 1 ? "Killed" : "No death logged"}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={7}>This match has no player files.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------- Maps ---------- */

type LegendItem = { glyph?: GlyphKey; line?: string; name: string };
const ROUTE_LEGEND = (line: string): LegendItem[] => [
  { line, name: "Route" },
  { glyph: "first", name: "First position sample" },
  { glyph: "death", name: "Killed" },
  { glyph: "storm", name: "Died in the storm" },
  { glyph: "last", name: "Last position sample, no death logged" },
];
const MAP_LAYERS: { slug: string; name: string; group: string; Icon: Icon; legend: LegendItem[] }[] = [
  { slug: "human-routes", name: "Human Routes", group: "Routes", Icon: HumanIcon, legend: ROUTE_LEGEND(COLOR.human) },
  { slug: "bot-routes", name: "Bot Routes", group: "Routes", Icon: BotIcon, legend: ROUTE_LEGEND(COLOR.bot) },
  { slug: "kills", name: "Kills", group: "Combat", Icon: KillIcon, legend: [{ glyph: "kill", name: "Kill" }] },
  { slug: "deaths", name: "Deaths", group: "Combat", Icon: DeathIcon, legend: [{ glyph: "death", name: "Killed" }, { glyph: "storm", name: "Died in the storm" }] },
  { slug: "loot", name: "Loot Pickups", group: "Loot", Icon: LootIcon, legend: [{ glyph: "loot", name: "Loot pickup" }] },
];

function MapsTab({ match, info, md, type, hrefFor }: { match: Match; info: MapInfo; md: MatchData; type: string | null; hrefFor: (type: string) => string }) {
  const layer = MAP_LAYERS.find((l) => l.slug === type) || MAP_LAYERS[0];
  const [canvasRef, mv] = useMapView(match.map, info.scale, { fit: 0.9 });
  useEffect(() => {
    if (!mv) return;
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) => {
      if (layer.group === "Routes") {
        const bot = layer.slug === "bot-routes";
        const js = md.journeys.filter((j) => j.bot === bot);
        ctx.strokeStyle = bot ? COLOR.bot : COLOR.human;
        ctx.lineWidth = bot ? 2 : 2.5;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        if (bot) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const j of js)
          for (const s of j.segs) {
            ctx.moveTo(m.X(s[0]), m.Y(s[1]));
            for (let i = 2; i < s.length; i += 2) ctx.lineTo(m.X(s[i]), m.Y(s[i + 1]));
          }
        ctx.stroke();
        ctx.setLineDash([]);
        for (const j of js) {
          const s = j.segs[0];
          // the pins point at the spot with their tip, so they are lifted by half their height
          if (s) stamp(ctx, "first", m.X(s[0]), m.Y(s[1]) - 9);
          if (j.died) stamp(ctx, j.died === 2 ? "storm" : "death", m.X(j.endU), m.Y(j.endV));
          else stamp(ctx, "last", m.X(j.endU), m.Y(j.endV) - 9);
        }
      } else {
        for (const e of md.events) {
          const hit = layer.slug === "kills" ? e.g === "kill" : layer.slug === "deaths" ? e.g === "death" || e.g === "storm" : e.g === "loot";
          if (hit) stamp(ctx, e.g, m.X(e.u), m.Y(e.v));
        }
      }
    };
    mv.on({ draw });
  }, [mv, md, layer]);
  const groups = ["Routes", "Combat", "Loot"];
  return (
    <div className="twocol">
      <nav className="pick tight" aria-label="Map layer">
        {groups.map((g) => (
          <div className="pick-group" key={g}>
            <p className="group-label">{g}</p>
            {MAP_LAYERS.filter((l) => l.group === g).map((l) => (
              <Link key={l.slug} href={hrefFor(l.slug)} replace scroll={false} className={`pick-item${l.slug === layer.slug ? " on" : ""}`}>
                <l.Icon />
                <span>{l.name}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mapside">
        <div className="stage card">
          <canvas ref={canvasRef} aria-label={layer.name} />
          <ZoomButtons mv={mv} />
        </div>
        <div className="legend">
          {layer.legend.map((l) => (
            <span key={l.name}>
              {l.glyph ? <Glyph k={l.glyph} size={16} /> : <i style={{ background: l.line, height: 3, borderRadius: 2 }} />}
              {l.name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
