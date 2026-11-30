import type { Group } from "@/lib/data";
import { EVENT_LAYERS, type LayerId } from "@/lib/store";
import type { EventSpec } from "../useMapLayers";

export const EVENT_IDS = EVENT_LAYERS.map((l) => l.id);
export type EventId = (typeof EVENT_IDS)[number];
export const GROUPS = ["Kills", "Deaths", "Loot"] as const;
export const DRAW_ORDER: LayerId[] = ["lootB", "lootH", "deathB", "deathH", "killB", "killH", "storm"];
/** what each event layer asks /api/events for: one group, and who logged the rows */
export const SPEC: Record<EventId, EventSpec> = {
  killH: { groups: "kill", actor: "human" },
  killB: { groups: "kill", actor: "bot" },
  deathH: { groups: "death", actor: "human" },
  deathB: { groups: "death", actor: "bot" },
  storm: { groups: "storm", actor: "all" },
  lootH: { groups: "loot", actor: "human" },
  lootB: { groups: "loot", actor: "bot" },
};
/** the group and the edge colour of an event layer's icon */
export const GLYPH_OF: Record<EventId, [Group, "h" | "b" | undefined]> = {
  killH: ["kill", "h"],
  killB: ["kill", "b"],
  deathH: ["death", "h"],
  deathB: ["death", "b"],
  storm: ["storm", undefined],
  lootH: ["loot", "h"],
  lootB: ["loot", "b"],
};
/** the layers a drawn box can select players by (spawn areas are map-wide and select nobody) */
export const BOX_LAYERS: LayerId[] = ["spawnH", "spawnB", "killH", "killB", "deathH", "deathB", "storm", "lootH", "lootB", "lastH", "lastB", "routeH", "routeB"];
// Kills, deaths and loot are grouped so a busy place is one icon with a count. The map has three
// views and the grouping changes only between them:
//   far  (below VIEW_MID):        everything within WIDE_RADIUS pixels is one group
//   mid  (VIEW_MID to VIEW_NEAR): only events within CLOSE_RADIUS pixels of each other are grouped.
//        From FINE_ZOOM on, halfway through the mid view, the groups are split once more into smaller
//        ones (FINE_RADIUS), so the step to single markers at VIEW_NEAR is not a sudden one.
//   near (VIEW_NEAR and up):      nothing is grouped, every event has its own marker
// The groups of a view are worked out once, at the zoom where the view begins. Inside the view they
// stay the same and only spread apart as the map is zoomed.
// A layer whose answer was cut short comes as counts per cell from the server; those are grouped the
// same way at every zoom, until a closer look brings its single events.
export const WIDE_RADIUS = 52;
/** how long a map layer takes to fade in or out when its box is ticked */
export const LAYER_FADE_MS = 180;
export const CLOSE_RADIUS = 46;
export const FINE_ZOOM = 3;
export const FINE_RADIUS = 30;
/** a grouped icon is drawn larger than a single marker, so a group is told apart at a glance */
export const groupSize = (size: number, wide: boolean) => (wide ? Math.max(26, size * 1.3) : Math.max(18, size * 1.4));
/** groups of different event types often share a spot, so each type leans a little its own way */
export const LEAN: Record<string, [number, number]> = { kill: [-8, -5], death: [8, -5], loot: [0, 9] };
/** a layer old content of which is dimmed while a new answer loads */
export const DIM = 0.45;

/**
 * While a player is selected, everything else is painted on a layer of its own and that layer is put
 * on the map this faint. Fading it as one picture keeps a pile of icons as faint as a single one.
 */
export const FADE = 0.2;
// How strongly the players a box selected are shown while they are not the active one (1 is full strength).
/** their icons: loot, kills, deaths, spawn and last position */
export const BOX_ICONS = 0.34;
/** their routes: the same strength however many players the box holds */
export const BOX_PATHS = 0.22;
/** how near the mouse must be to a route line to point at it, in pixels */
export const ROUTE_REACH = 6;
/** width of the selected player's card with its gap to the edge, in pixels (see .jcard in src/app/styles/18-map-player-card.css) */
export const CARD_W = 384;
/** how long the mouse rests on a player before their match starts loading, in ms */
export const HOVER_PREFETCH_MS = 150;

/** drawing order of events: loot at the bottom, kills on top */
export const RANK = { loot: 0, death: 1, storm: 1, kill: 2 };
