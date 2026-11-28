"use client";

import { useEffect, useState } from "react";
import { loadMap, MAP_IDS, type MapData, type MapId } from "./data";

/** Change the query string without a page load (Next.js keeps useSearchParams in step). */
export function setQuery(patch: Record<string, string | null>, push = false) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || v === "") p.delete(k);
    else p.set(k, v);
  }
  const s = p.toString();
  const url = s ? `${window.location.pathname}?${s}` : window.location.pathname;
  if (push) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export const asMap = (s: string | null): MapId => (MAP_IDS as readonly string[]).includes(s || "") ? (s as MapId) : "AmbroseValley";

/** Selected days from "0,2,3"; all five when missing. */
export function parseDays(s: string | null): boolean[] {
  if (!s) return [true, true, true, true, true];
  const on = new Set(s.split(",").map(Number));
  const d = [0, 1, 2, 3, 4].map((i) => on.has(i));
  return d.some(Boolean) ? d : [true, true, true, true, true];
}
export const daysParam = (d: boolean[]) => (d.every(Boolean) ? null : d.map((v, i) => (v ? i : -1)).filter((i) => i >= 0).join(","));

const loaded: Partial<Record<MapId, MapData>> = {};
const failed: Partial<Record<MapId, boolean>> = {};
/** The map's paths and events, or null while they load. */
export function useMapData(id: MapId | null): { data: MapData | null; error: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id || loaded[id]) return;
    let live = true;
    loadMap(id).then(
      (d) => {
        loaded[id] = d;
        delete failed[id];
        if (live) bump((n) => n + 1);
      },
      () => {
        failed[id] = true;
        if (live) bump((n) => n + 1);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);
  return { data: id ? loaded[id] || null : null, error: !!(id && failed[id]) };
}

/** All three maps, or null until every one has loaded. */
export function useAllMaps(): Record<MapId, MapData> | null {
  const a = useMapData("AmbroseValley").data,
    g = useMapData("GrandRift").data,
    l = useMapData("Lockdown").data;
  return a && g && l ? { AmbroseValley: a, GrandRift: g, Lockdown: l } : null;
}
