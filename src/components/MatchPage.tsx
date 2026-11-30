"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { CheckIcon, ClipboardDocumentIcon, MapIcon, ShareIcon } from "@heroicons/react/24/outline";
import { openMatchInMap } from "@/lib/store";
import { clockPHT, dayLabel, matchDataOf, matchOf, type MapId, type MapInfo, type Match } from "@/lib/data";
import { getMatch, getMeta, matchUrl, prefetchMatch, versionOf } from "@/lib/api";
import LiveMap from "./LiveMap";
import { NumChip } from "./Loading";
import { MapsTab } from "./match/MapsTab";
import { MatchHeadline } from "./match/MatchHeadline";
import { MatchTabs, TABS } from "./match/MatchTabs";
import { MatchWaiting } from "./match/MatchWaiting";
import { PlayerSearch } from "./match/PlayerSearch";
import { useMeta } from "./ui";
import { useQuery } from "./useApi";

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
  const md = useMemo(() => (raw ? matchDataOf(raw, known?.k ?? -1, true) : null), [raw, known?.k]);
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
      <div className="matchcol">
        <div className="matchhead">
          <MatchHeadline match={match} info={info} />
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
          <MatchTabs id={id} tab={tab} q={q()} />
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
          {tab === "maps" ? <MapsTab match={match} info={info} md={md} type={sp.get("type")} hrefFor={(type) => `/matches/${id}/maps${q({ type })}`} /> : null}
        </div>
      </div>
    </main>
  );
}
