"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { prefetchMatch } from "@/lib/api";
import { LoadError, NumChip, SkeletonRows, type SkelCell } from "./Loading";
import { ChartBarIcon, GlobeAltIcon } from "@heroicons/react/24/outline";
import { clockPHT, dayLabel, MAP_IDS, mmss, shortId, type MapId, type Match } from "@/lib/data";
import { ALL_DAYS, DAYS } from "@/lib/store";
import { DateField } from "./picker/DateField";
import { ViewIcon } from "./Glyph";
import { Field, Select, useMetaQuery } from "./ui";
import { ScoreHow, ScoreMeter, Tip } from "./Score";
import { MultiSelect } from "./MultiSelect";

const PER_PAGE = 25;
type SortKey = "date" | "id" | "map" | "dur" | "h" | "b" | "p" | "q";
const SORTS: Record<SortKey, (m: Match) => number> = {
  date: (m) => m.start,
  id: (m) => parseInt(m.id.slice(0, 8), 16),
  map: (m) => MAP_IDS.indexOf(m.map),
  dur: (m) => m.dur,
  h: (m) => m.humans,
  b: (m) => m.bots,
  p: (m) => m.humans + m.bots,
  q: (m) => m.score,
};
const COLS: { k: SortKey; name: string; tip: string; right?: boolean }[] = [
  { k: "date", name: "Started", tip: "Date and start time, Philippine time (UTC+8)" },
  { k: "id", name: "Match", tip: "Match ID" },
  { k: "map", name: "Map", tip: "Map the match was played on" },
  { k: "dur", name: "Duration", tip: "Minutes and seconds", right: true },
  { k: "h", name: "Humans", tip: "Human players with a file", right: true },
  { k: "b", name: "Bots", tip: "Bots with a file", right: true },
  { k: "p", name: "Players", tip: "Humans plus bots", right: true },
  { k: "q", name: "Match Data Score", tip: "How much of a full match is in the data", right: true },
];

/** Match Data Score bands for the filter */
type Band = "all" | "high" | "mid" | "low";
const BANDS: { value: Band; label: string; ok: (s: number) => boolean }[] = [
  { value: "all", label: "Any score", ok: () => true },
  { value: "high", label: "Score 30% or more", ok: (s) => s >= 0.3 },
  { value: "mid", label: "Score 10% to 29%", ok: (s) => s >= 0.1 && s < 0.3 },
  { value: "low", label: "Score under 10%", ok: (s) => s < 0.1 },
];

/** the Matches table's rows while the match tables load: the same cells as a real row */
const SKELETON: SkelCell[] = [
  { th: true, bars: [38, [14, 14], 62] },
  { bars: [64] },
  { pic: 20, bars: [96] },
  { right: true, bars: [34] },
  { right: true, bars: [10] },
  { right: true, bars: [16] },
  { right: true, bars: [16] },
  { right: true, bars: [[56, 6], 30] },
];

export default function MatchesPage() {
  const metaQ = useMetaQuery();
  const meta = metaQ.data ?? null;
  const router = useRouter();
  // a match starts loading when the mouse rests on its row, so opening it is quicker
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warm = (id: string) => {
    if (rest.current) clearTimeout(rest.current);
    if (meta) rest.current = setTimeout(() => prefetchMatch(id, meta.version), 120);
  };
  const cool = () => {
    if (rest.current) clearTimeout(rest.current);
  };
  const [q, setQ] = useState("");
  const [maps, setMaps] = useState<MapId[]>(() => [...MAP_IDS]);
  const [days, setDays] = useState<boolean[]>(ALL_DAYS);
  const [band, setBand] = useState<Band>("all");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ k: SortKey; dir: number }>({ k: "date", dir: -1 });

  const base = useMemo(() => {
    if (!meta) return [];
    const s = q.trim().toLowerCase();
    return meta.maps
      .flatMap((m) => m.matches)
      .filter((m) => !s || m.id.toLowerCase().includes(s))
      .filter((m) => BANDS.find((b) => b.value === band)!.ok(m.score))
      .sort((a, b) => (SORTS[sort.k](a) - SORTS[sort.k](b)) * sort.dir || a.start - b.start);
  }, [meta, q, band, sort]);
  // the map counts follow the other filters; the day counts follow the maps
  const onMaps = base.filter((m) => maps.includes(m.map));
  const rows = onMaps.filter((m) => days[m.day]);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PER_PAGE, (at + 1) * PER_PAGE);

  return (
    <main className="page">
      <div className="col">
        <div className="pagehead">
          <h1>Matches</h1>
          <div className="tools">
            <DateField
              days={days}
              counts={DAYS.map((d) => onMaps.filter((m) => m.day === d).length)}
              onChange={(v) => {
                setDays(v);
                setPage(0);
              }}
            />
            <Field
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(0);
              }}
              placeholder="Search matches by ID…"
            />
            <MultiSelect
              icon={<GlobeAltIcon />}
              allLabel="All maps"
              value={maps}
              onChange={(v) => {
                setMaps(v);
                setPage(0);
              }}
              options={(meta?.maps ?? []).map((m) => ({ value: m.id, label: m.name, pic: `/maps/thumb_${m.id}.webp`, count: base.filter((x) => x.map === m.id && days[x.day]).length }))}
            />
            <Select
              icon={<ChartBarIcon />}
              value={band}
              onChange={(v) => {
                setBand(v);
                setPage(0);
              }}
              options={BANDS.map(({ value, label }) => ({ value, label }))}
            />
          </div>
        </div>
        <div>
          <div className="tablecard">
            <table>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.k} className={c.right ? "r" : ""} style={c.k === "date" ? { width: 200 } : undefined} aria-sort={sort.k === c.k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
                      <SortButton tip={c.k === "q" ? <ScoreHow /> : null}>
                      <button
                        className="thsort"
                        title={c.k === "q" ? undefined : `${c.tip}. Click to sort.`}
                        onClick={() => {
                          setSort({ k: c.k, dir: sort.k === c.k ? -sort.dir : c.k === "date" || c.k === "id" || c.k === "map" ? 1 : -1 });
                          setPage(0);
                        }}
                      >
                        {c.k === "map" ? <GlobeAltIcon /> : c.k === "q" ? <ChartBarIcon /> : null}
                        {c.name}
                        <i>{sort.k === c.k ? (sort.dir > 0 ? "↑" : "↓") : ""}</i>
                      </button>
                      </SortButton>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="link" onClick={() => router.push(`/matches/${m.id}/live-map`)} onMouseEnter={() => warm(m.id)} onMouseLeave={cool}>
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
                    <td className="r">
                      <ScoreMeter score={m.score} />
                    </td>
                  </tr>
                ))}
                {meta && !shown.length ? (
                  <tr>
                    <td colSpan={8}>No match fits this search.</td>
                  </tr>
                ) : null}
                {metaQ.loading ? <SkeletonRows cells={SKELETON} rows={PER_PAGE} label="Loading the matches" /> : null}
                {metaQ.error ? (
                  <tr>
                    <td colSpan={8} className="errcell">
                      <LoadError what="The matches" error={metaQ.error} onRetry={metaQ.retry} />
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            <div className="tablefoot">
              <span>
                Page {at + 1} of {metaQ.loading ? <NumChip w={14} /> : pages}
                <span className="dot">·</span>
                {metaQ.loading ? <NumChip w={24} /> : rows.length.toLocaleString("en-US")} {rows.length === 1 ? "match" : "matches"}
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

/** the score heading shows how the score is worked out while the pointer is on it */
function SortButton({ tip, children }: { tip: ReactNode; children: ReactNode }) {
  return tip ? <Tip tip={tip}>{children}</Tip> : <>{children}</>;
}
