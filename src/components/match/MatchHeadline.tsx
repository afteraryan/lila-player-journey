import { clockPHT, dayLabel, mmss, scorePct, shortId, type MapInfo, type Match } from "@/lib/data";

/** the map picture, the map name and match id, and one line about the match, at the top of the match page */
export function MatchHeadline({ match, info }: { match: Match; info: MapInfo }) {
  return (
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
  );
}
