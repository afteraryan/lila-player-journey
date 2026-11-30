"use client";

import type { MapId, MapInfo, Match } from "@/lib/data";
import { Bar, LoadError, NumChip } from "../Loading";
import { useMapView, ZoomButtons } from "../Stage";
import { MatchHeadline } from "./MatchHeadline";
import { MatchTabs } from "./MatchTabs";

/**
 * The match page before its match has arrived: the header as far as it is known (the match tables
 * may already be in memory), the tabs, and the tab's own shape in grey. The Live Map shows the map
 * picture as soon as the map is known.
 */
export function MatchWaiting({ id, tab, match, info, error, onRetry, q }: { id: string; tab: string; match: Match | null; info: MapInfo | null; error: Error | null; onRetry: () => void; q: string }) {
  return (
    <main className="page">
      <div className="matchcol" aria-busy={!error}>
        <div className="matchhead">
          {match && info ? (
            <MatchHeadline match={match} info={info} />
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
          <MatchTabs id={id} tab={tab} q={q} />
        </div>
        <div className="tabbody">
          {error ? (
            <div className="stage card">
              <LoadError what="This match" error={error} onRetry={onRetry} boxed />
            </div>
          ) : tab === "live-map" ? (
            <LiveMapWaiting map={(match?.map as MapId) ?? null} scale={info?.scale ?? 1000} />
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
