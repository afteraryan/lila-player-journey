"use client";

import { CheckIcon } from "@heroicons/react/16/solid";
import type { InfState } from "@/lib/inferred";
import type { ApiInferences } from "@/lib/mapdata";
import { LAYERS, setLayer, setLayers, type LayerId } from "@/lib/store";
import { InferredPanel } from "../Inferred";
import { CheckRow } from "../ui";
import type { Wide } from "../useMapLayers";
import { GROUPS } from "./constants";

/** the Map page's layer toggles, category by category, with the Inferred group last */
export function LayerPanel({
  on,
  onStore,
  counts,
  busy,
  warmLayer,
  card,
  ist,
  infOn,
  infL,
}: {
  /** the layers shown: the stored choice, with the spawn areas off while the Inferred switch is off */
  on: Record<LayerId, boolean>;
  /** the stored choice, which the spawn area rows show */
  onStore: Record<LayerId, boolean>;
  counts: Record<string, number> | null;
  busy: (id: LayerId) => boolean;
  warmLayer: (id: LayerId) => void;
  /** the selected player's card, when one is open: the layers cannot change while it is */
  card: object | null;
  ist: InfState;
  infOn: boolean;
  infL: Wide<ApiInferences>;
}) {
  const group = (g: string) => LAYERS.filter((l) => l.group === g);
  /** one category: its heading with the checkbox for all of it, then its layers */
  const category = (g: string) => (
    <fieldset className="fs" key={g} aria-label={g} disabled={!!card}>
      {catHead(g, group(g))}
      {group(g).map((l) => (
        <CheckRow
          key={l.id}
          checked={on[l.id]}
          onChange={(val) => setLayer(l.id, val)}
          icon={l.id}
          name={l.name}
          count={counts?.[l.id] ?? null}
          busy={busy(l.id)}
          onWarm={() => warmLayer(l.id)}
        />
      ))}
    </fieldset>
  );
  /** the heading of a category with one checkbox for all of its layers: ticked when all are on, a dash when some are */
  const catHead = (name: string, list: readonly { id: LayerId }[]) => {
    const ids = list.map((l) => l.id);
    const allOn = ids.every((id) => on[id]),
      some = !allOn && ids.some((id) => on[id]);
    return (
      <label className={`cathead${some ? " some" : ""}`} title={allOn ? `Hide all of ${name}` : `Show all of ${name}`}>
        <input
          type="checkbox"
          checked={allOn}
          aria-checked={some ? "mixed" : allOn}
          aria-label={`All of ${name}`}
          onChange={() => setLayers(ids, !allOn)}
        />
        <span className="cb">
          <CheckIcon />
        </span>
        <span>{name}</span>
      </label>
    );
  };

  return (
    <div className={`panel-scroll${card ? " layers-off" : ""}`} title={card ? "Clear the selected player to change the layers" : undefined}>
      {category("Spawn")}
      {GROUPS.map((g) => category(g))}
      {category("Last seen")}
      {category("Routes")}
      <InferredPanel
        st={ist}
        lead={group("Inferred").map((l) => (
          <CheckRow key={l.id} checked={onStore[l.id]} onChange={(val) => setLayer(l.id, val)} icon={l.id} name={l.name} count={counts?.[l.id] ?? null} busy={busy(l.id)} onWarm={() => warmLayer(l.id)} wrap />
        ))}
        counts={counts}
        busy={infOn && infL.loading}
        error={infOn ? infL.error : null}
        onRetry={infL.retry}
        disabled={!!card}
      />
    </div>
  );
}
