"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PlayCircleIcon } from "@heroicons/react/24/solid";
import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { clockPHT, dayLabel, dayShort, mmss, type MapId } from "@/lib/data";
import { DAYS } from "@/lib/store";
import { Field, Select, useMeta } from "./ui";

const PER_PAGE = 25;

export default function MatchesPage() {
  const meta = useMeta();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [map, setMap] = useState<MapId | "all">("all");
  const [day, setDay] = useState<number | null>(null);
  const [page, setPage] = useState(0);

  const base = useMemo(() => {
    if (!meta) return [];
    const s = q.trim().toLowerCase();
    return meta.maps
      .flatMap((m) => (map === "all" || map === m.id ? m.matches : []))
      .filter((m) => !s || m.id.toLowerCase().includes(s))
      .sort((a, b) => b.start - a.start);
  }, [meta, q, map]);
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
                  <th style={{ width: 200 }}>Started</th>
                  <th>Match</th>
                  <th>Map</th>
                  <th className="r">Duration</th>
                  <th className="r">Humans</th>
                  <th className="r">Bots</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="link" onClick={() => router.push(`/matches/${m.id}/live-map`)}>
                    <th>
                      <span className="started">
                        {clockPHT(m.start)}
                        <PlayCircleIcon />
                        <span className="t12" style={{ fontWeight: 400 }}>
                          {dayLabel(m.day)}
                        </span>
                      </span>
                    </th>
                    <td className="strong mono">{m.id}</td>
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
                  </tr>
                ))}
                {meta && !shown.length ? (
                  <tr>
                    <td colSpan={6}>No match fits this search.</td>
                  </tr>
                ) : null}
                {!meta ? (
                  <tr>
                    <td colSpan={6}>Loading the matches</td>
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
