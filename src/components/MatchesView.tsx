"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useMemo } from "react";
import { browser } from "react-dom";
import { clockPHT, dayLabel, fmtN, loadMeta, mmss, shortId, type MapId, type Match } from "@/lib/data";
import { daysParam, parseDays, setQuery, useAllMaps } from "@/lib/client";
import { DayChips, MapPicker } from "./Filters";

type SortKey = "start" | "map" | "dur" | "humans" | "bots" | "kills" | "deaths" | "loot";
interface Row extends Match {
  mapName: string;
  kills: number | null;
  deaths: number | null;
  loot: number | null;
}

/* compact range choices; each label is the range itself */
const DUR = [
  { id: "", label: "Any", ok: () => true },
  { id: "s", label: "0–5 min", ok: (m: Match) => m.dur < 300 },
  { id: "m", label: "5–10", ok: (m: Match) => m.dur >= 300 && m.dur < 600 },
  { id: "l", label: "10+", ok: (m: Match) => m.dur >= 600 },
];
const HUM = [
  { id: "", label: "Any", ok: () => true },
  { id: "0", label: "0", ok: (m: Match) => m.humans === 0 },
  { id: "1", label: "1", ok: (m: Match) => m.humans === 1 },
  { id: "2", label: "2+", ok: (m: Match) => m.humans >= 2 },
];
const BOT = [
  { id: "", label: "Any", ok: () => true },
  { id: "0", label: "0", ok: (m: Match) => m.bots === 0 },
  { id: "1", label: "1+", ok: (m: Match) => m.bots >= 1 },
];

function Choice<T extends { id: string; label: string }>({ label, opts, value, onChange }: { label: string; opts: T[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="fgroup">
      <div className="fhead">
        <span>{label}</span>
      </div>
      <div className="chips seg">
        {opts.map((o) => (
          <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function MatchesView() {
  use(browser("The match list is built in the browser from the data files."));
  const meta = use(loadMeta());
  const q = useSearchParams();
  const router = useRouter();
  const maps = useAllMaps();
  const mapF = (q.get("map") as MapId | null) || null;
  const days = parseDays(q.get("days"));
  const dur = DUR.find((o) => o.id === (q.get("dur") || "")) || DUR[0];
  const hum = HUM.find((o) => o.id === (q.get("humans") || "")) || HUM[0];
  const bot = BOT.find((o) => o.id === (q.get("bots") || "")) || BOT[0];
  const sortK = (q.get("sort") as SortKey) || "start";
  const dir = q.get("dir") === "desc" ? -1 : q.get("dir") === "asc" ? 1 : sortK === "start" || sortK === "map" ? 1 : -1;

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const mp of meta.maps)
      for (const m of mp.matches) {
        let kills: number | null = null,
          deaths: number | null = null,
          loot: number | null = null;
        const md = maps?.[mp.id].byMatch.get(m.k);
        if (maps) {
          kills = deaths = loot = 0;
          for (const e of md?.events || []) {
            if (e.g === "kill") kills += e.n;
            else if (e.g === "loot") loot += e.n;
            else deaths += e.n;
          }
        }
        out.push({ ...m, mapName: mp.name, kills, deaths, loot });
      }
    return out;
  }, [meta, maps]);

  const shown = rows.filter((m) => (!mapF || m.map === mapF) && days[m.day] && dur.ok(m) && hum.ok(m) && bot.ok(m));
  const key: Record<SortKey, (r: Row) => number | string> = {
    start: (r) => r.start,
    map: (r) => r.mapName,
    dur: (r) => r.dur,
    humans: (r) => r.humans,
    bots: (r) => r.bots,
    kills: (r) => r.kills ?? 0,
    deaths: (r) => r.deaths ?? 0,
    loot: (r) => r.loot ?? 0,
  };
  const kf = key[sortK] || key.start;
  shown.sort((a, b) => {
    const x = kf(a),
      y = kf(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.start - b.start;
  });

  const mapCounts = Object.fromEntries(meta.maps.map((mp) => [mp.id, mp.matches.filter((m) => days[m.day] && dur.ok(m) && hum.ok(m) && bot.ok(m)).length]));
  const dayCounts = [0, 1, 2, 3, 4].map((d) => rows.filter((m) => m.day === d && (!mapF || m.map === mapF)).length);
  const filtered = !!(mapF || q.get("days") || q.get("dur") || q.get("humans") || q.get("bots"));

  const head = (k: SortKey, label: string, num = false) => (
    <th className={num ? "n" : ""} aria-sort={sortK === k ? (dir > 0 ? "ascending" : "descending") : undefined}>
      <button
        onClick={() => {
          const nd = sortK === k ? -dir : k === "start" || k === "map" ? 1 : -1;
          setQuery({ sort: k === "start" ? null : k, dir: nd > 0 ? "asc" : "desc" });
        }}
      >
        {label}
        <span className="ar">{sortK === k ? (dir > 0 ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );
  const cell = (v: number | null) => (v == null ? <span className="faint">…</span> : v ? fmtN(v) : <span className="faint">0</span>);

  return (
    <div className="page">
      <aside className="side">
        <section className="sblock">
          <div className="fhead">
            <span>Map</span>
            <button className="link" disabled={!mapF} onClick={() => setQuery({ map: null })}>
              All maps
            </button>
          </div>
          <MapPicker meta={meta} value={mapF} counts={mapCounts} onChange={(m) => setQuery({ map: m === mapF ? null : m })} />
        </section>
        <section className="sblock">
          <DayChips days={days} counts={dayCounts} onChange={(d) => setQuery({ days: daysParam(d) })} />
          <Choice label="Duration" opts={DUR} value={dur.id} onChange={(v) => setQuery({ dur: v })} />
          <Choice label="Humans" opts={HUM} value={hum.id} onChange={(v) => setQuery({ humans: v })} />
          <Choice label="Bots" opts={BOT} value={bot.id} onChange={(v) => setQuery({ bots: v })} />
          <button className="btn subtle" disabled={!filtered} onClick={() => setQuery({ map: null, days: null, dur: null, humans: null, bots: null })}>
            Reset filters
          </button>
        </section>
      </aside>
      <main className="content">
        <div className="chead">
          <h1>Matches</h1>
          <span className="count">
            {fmtN(shown.length)} of {fmtN(rows.length)}
          </span>
          <span className="hint">Times are Philippine time (UTC+8)</span>
        </div>
        <div className="tablewrap">
          <table className="mtable">
            <thead>
              <tr>
                {head("start", "Start")}
                {head("map", "Map")}
                {head("dur", "Duration", true)}
                {head("humans", "Humans", true)}
                {head("bots", "Bots", true)}
                {head("kills", "Kills", true)}
                {head("deaths", "Deaths", true)}
                {head("loot", "Loot", true)}
                <th className="idh">ID</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.id} onClick={() => router.push(`/matches/${m.id}`)}>
                  <td>
                    <Link href={`/matches/${m.id}`} className="rowlink" onClick={(e) => e.stopPropagation()}>
                      {dayLabel(m.day)}, {clockPHT(m.start)}
                    </Link>
                  </td>
                  <td>{m.mapName}</td>
                  <td className="n">{mmss(m.dur)}</td>
                  <td className="n">{m.humans}</td>
                  <td className="n">{m.bots || <span className="faint">0</span>}</td>
                  <td className="n">{cell(m.kills)}</td>
                  <td className="n">{cell(m.deaths)}</td>
                  <td className="n">{cell(m.loot)}</td>
                  <td className="id">{shortId(m.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <div className="empty">
              No matches fit these filters.
              <button className="btn subtle" onClick={() => setQuery({ map: null, days: null, dur: null, humans: null, bots: null })}>
                Reset filters
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
