"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { clockPHT, dayLabel, dayShort, MAP_IDS, mmss, shortId, type MapId, type Match } from "@/lib/data";
import { DAYS } from "@/lib/store";
import { ViewIcon } from "./Glyph";
import { Field, Select, useMeta } from "./ui";

const PER_PAGE = 25;
type SortKey = "date" | "id" | "map" | "dur" | "h" | "b" | "p";
const SORTS: Record<SortKey, (m: Match) => number> = {
  date: (m) => m.start,
  id: (m) => parseInt(m.id.slice(0, 8), 16),
  map: (m) => MAP_IDS.indexOf(m.map),
  dur: (m) => m.dur,
  h: (m) => m.humans,
  b: (m) => m.bots,
  p: (m) => m.humans + m.bots,
};
const COLS: { k: SortKey; name: string; tip: string; right?: boolean }[] = [
  { k: "date", name: "Started", tip: "Date and start time, Philippine time (UTC+8)" },
  { k: "id", name: "Match", tip: "Match ID" },
  { k: "map", name: "Map", tip: "Map the match was played on" },
  { k: "dur", name: "Duration", tip: "Minutes and seconds", right: true },
  { k: "h", name: "Humans", tip: "Human players with a file", right: true },
  { k: "b", name: "Bots", tip: "Bots with a file", right: true },
  { k: "p", name: "Players", tip: "Humans plus bots", right: true },
];

export default function MatchesPage() {
  const meta = useMeta();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [map, setMap] = useState<MapId | "all">("all");
  const [day, setDay] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ k: SortKey; dir: number }>({ k: "date", dir: -1 });

  const base = useMemo(() => {
    if (!meta) return [];
    const s = q.trim().toLowerCase();
    return meta.maps
      .flatMap((m) => (map === "all" || map === m.id ? m.matches : []))
      .filter((m) => !s || m.id.toLowerCase().includes(s))
      .sort((a, b) => (SORTS[sort.k](a) - SORTS[sort.k](b)) * sort.dir || a.start - b.start);
  }, [meta, q, map, sort]);
  const rows = day == null ? base : base.filter((m) => m.day === day);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PER_PAGE, (at + 1) * PER_PAGE);
  const tabs: { day: number | null; name: string; n: number }[] = [{ day: null, name: "All dates", n: base.length }, ...DAYS.map((d) => ({ day: d, name: dayShort(d), n: base.filter((m) => m.day === d).length }))];

  return (
    <main className="page">
      <div className="col">
        <div className="pagehead">
          <h1>Matches</h1>
          <div className="tools">
            <Field
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(0);
              }}
              placeholder="Search matches by ID…"
            />
            <Select
              icon={<GlobeAltIcon />}
              value={map}
              onChange={(v) => {
                setMap(v);
                setPage(0);
              }}
              options={[{ value: "all" as const, label: "All maps" }, ...(meta?.maps ?? []).map((m) => ({ value: m.id, label: m.name }))]}
            />
          </div>
        </div>
        <div>
          <div className="tabs">
            <nav aria-label="Dates">
              {tabs.map((t) => (
                <button
                  key={String(t.day)}
                  className={`tab${t.day === day ? " on" : ""}`}
                  onClick={() => {
                    setDay(t.day);
                    setPage(0);
                  }}
                >
                  <span>
                    {t.name}
                    <span className="badge">{t.n}</span>
                  </span>
                </button>
              ))}
            </nav>
          </div>
          <div className="tablecard" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.k} className={c.right ? "r" : ""} style={c.k === "date" ? { width: 200 } : undefined} aria-sort={sort.k === c.k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
                      <button
                        className="thsort"
                        title={`${c.tip}. Click to sort.`}
                        onClick={() => {
                          setSort({ k: c.k, dir: sort.k === c.k ? -sort.dir : c.k === "date" || c.k === "id" || c.k === "map" ? 1 : -1 });
                          setPage(0);
                        }}
                      >
                        {c.name}
                        <i>{sort.k === c.k ? (sort.dir > 0 ? "↑" : "↓") : ""}</i>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="link" onClick={() => router.push(`/matches/${m.id}/live-map`)}>
                    <th>
                      <span className="started">
                        {clockPHT(m.start)}
                        <ViewIcon k="time" />
                        <span className="t12" style={{ fontWeight: 400 }}>
                          {dayLabel(m.day)}
                        </span>
                      </span>
                    </th>
                    <td className="strong mono" title={m.id}>{shortId(m.id)}</td>
                    <td>
                      <span className="cellmap">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/maps/thumb_${m.map}.webp`} alt="" />
                        {meta?.mapById[m.map].name}
                      </span>
                    </td>
                    <td className="r">{mmss(m.dur)}</td>
                    <td className="r">{m.humans}</td>
                    <td className="r">{m.bots}</td>
                    <td className="r">{m.humans + m.bots}</td>
                  </tr>
                ))}
                {meta && !shown.length ? (
                  <tr>
                    <td colSpan={7}>No match fits this search.</td>
                  </tr>
                ) : null}
                {!meta ? (
                  <tr>
                    <td colSpan={7}>Loading the matches</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            <div className="tablefoot">
              <span>
                Page {at + 1} of {pages}
                <span className="dot">·</span>
                {rows.length.toLocaleString("en-US")} {rows.length === 1 ? "match" : "matches"}
                <span className="dot">·</span>
                times in Philippine time (UTC+8)
              </span>
              <div>
                <button className="minibtn fill" disabled={at === 0} onClick={() => setPage(at - 1)}>
                  Previous
                </button>
                <button className="minibtn fill" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
