"use client";

import type { LayerId } from "@/lib/store";
import { LoadPill, NumChip } from "../Loading";
import { NAME_OF } from "./labels";

/** the line at the foot of the map: what is loading, how many matches the data is from, and what was cut short */
export function MapStatus({
  routeProgress,
  others,
  matches,
  cutNotes,
  grouping,
}: {
  routeProgress: { loaded: number; expected: number }[];
  /** the layers that are on and still loading, routes apart */
  others: LayerId[];
  /** how many matches are chosen, undefined until the match tables are known */
  matches: number | undefined;
  cutNotes: string[];
  /** some layer is drawn as counts per place */
  grouping: boolean;
}) {
  return (
    <div className="stagestatus">
      {routeProgress.length ? (
        <LoadPill>
          {routeProgress.every((p) => p.expected)
            ? `Loading routes, ${routeProgress.reduce((n, p) => n + p.loaded, 0).toLocaleString("en-US")} of ${routeProgress.reduce((n, p) => n + p.expected, 0).toLocaleString("en-US")}`
            : "Loading routes"}
        </LoadPill>
      ) : null}
      {others.length ? <LoadPill>{others.length === 1 ? `Loading ${NAME_OF[others[0]]}` : `Loading ${others.length} layers`}</LoadPill> : null}
      <p className="datanote">
        Data from <b>{matches == null ? <NumChip w={20} /> : matches.toLocaleString("en-US")}</b> {matches === 1 ? "match" : "matches"}
        {cutNotes.map((t) => ` · ${t}`).join("")}
        {grouping ? " · Some markers are counts per place, zoom in to see each one" : ""}
      </p>
    </div>
  );
}
