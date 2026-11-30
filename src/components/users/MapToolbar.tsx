"use client";

import { QueueListIcon } from "@heroicons/react/20/solid";
import type { MapId, Meta } from "@/lib/data";
import { setUsers, type UMode, type UsersView } from "@/lib/store";
import type { User, UserJourney } from "@/lib/users";
import { Glyph } from "../Glyph";

/** the bar over the Users page's map: which map, which journeys of each user, which markers, and the journey card */
export function MapToolbar({
  meta,
  map,
  perMap,
  uv,
  marks,
  card,
  setCard,
  openOn,
  stepList,
  tickedOrder,
}: {
  meta: Meta | null;
  /** the map shown */
  map: MapId;
  /** how many of the chosen journeys are on each map */
  perMap: Record<MapId, number>;
  uv: UsersView;
  marks: UsersView["marks"];
  /** the journey whose card is open */
  card: { matchId: string; j: number; t: number } | null;
  setCard: (card: null) => void;
  openOn: (j: UserJourney | null | undefined) => void;
  /** a user's journeys on the map shown, as the card steps through them */
  stepList: (user: string) => UserJourney[];
  /** the selected and grouped users with a journey on the map shown, in the table's order */
  tickedOrder: User[];
}) {
  return (
    <div className="toolbar umaps" role="toolbar" aria-label="Map, journeys and markers">
      {(meta?.maps ?? []).map((m) => (
        <button
          key={m.id}
          className={`umap${map === m.id ? " on" : ""}`}
          disabled={!perMap[m.id] && map !== m.id}
          aria-pressed={map === m.id}
          title={m.name}
          onClick={() => {
            setCard(null);
            setUsers({ map: m.id });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/maps/thumb_${m.id}.webp`} alt="" />
          {perMap[m.id]}
        </button>
      ))}
      <i />
      {(["all", "first", "last"] as UMode[]).map((md) => (
        <button
          key={md}
          className={`umode${uv.mode === md ? " on" : ""}`}
          aria-pressed={uv.mode === md}
          title={md === "all" ? "Every match" : md === "first" ? "Each user's first match" : "Each user's last match"}
          onClick={() => {
            setCard(null);
            setUsers({ mode: md });
          }}
        >
          {md === "all" ? "All" : md === "first" ? "First" : "Last"}
        </button>
      ))}
      <i />
      {(
        [
          ["kill", "Kills"],
          ["death", "Deaths"],
          ["loot", "Loot"],
        ] as const
      ).map(([k, name]) => (
        <button key={k} className={`umark${marks[k] ? " lit" : ""}`} aria-pressed={marks[k]} aria-label={name} title={name} onClick={() => setUsers({ marks: { ...marks, [k]: !marks[k] } })}>
          <Glyph k={k} size={20} />
        </button>
      ))}
      <i />
      {/* not a marker toggle: off is a plain button at full strength, open is the site's selected look */}
      <button
        className={`ucard${card ? " on" : ""}`}
        aria-pressed={!!card}
        aria-label={card ? "Close the journey card" : "Open the journey card"}
        title={card ? "Close the journey card" : "Open the journey card"}
        disabled={!tickedOrder.length && !card}
        onClick={() => (card ? setCard(null) : openOn(tickedOrder[0] ? stepList(tickedOrder[0].id)[0] : null))}
      >
        <QueueListIcon />
      </button>
    </div>
  );
}
