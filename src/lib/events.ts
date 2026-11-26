/**
 * The game's raw event names, grouped the way a level designer reads them.
 * Shared by the server code and the website so both use the same grouping.
 *
 * Coordinates of an event are where the player who logged it was standing:
 * a kill is where the killer stood, a death is where the victim died.
 */

/** What one marker on the map means. Every raw event belongs to exactly one. */
export const MARKERS = {
  kill: ["Kill", "BotKill"],
  death: ["Killed", "BotKilled"],
  storm: ["KilledByStorm"],
  loot: ["Loot"],
} as const;

export type Marker = keyof typeof MARKERS;
export const MARKER_NAMES = Object.keys(MARKERS) as Marker[];

export function markerOf(kind: string): Marker | null {
  for (const name of MARKER_NAMES) {
    if ((MARKERS[name] as readonly string[]).includes(kind)) return name;
  }
  return null;
}

/** Heatmap layers, counted when the data is loaded (see pipeline/transform.py). */
export const HEAT_LAYERS = ["traffic", "kills", "deaths", "storm", "loot", "last_seen"] as const;
export type HeatLayer = (typeof HEAT_LAYERS)[number];

export const ACTORS = ["human", "bot", "all"] as const;
export type Actor = (typeof ACTORS)[number];
