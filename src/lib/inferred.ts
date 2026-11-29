"use client";
/**
 * The inferred layer: things worked out from LILA's rows that the data does not say directly
 * (exit zones, who reached an exit, who disappeared, likely fall deaths, bots with human-style rows,
 * kills with no file for the other side). pipeline/infer.py writes it to public/data/inferred_<Map>.json.
 * It is kept apart from LILA's data, shown in its own style, and can be switched off as a whole.
 * Every item points at a journey by its real ids (match_id, user_id) and the journey number j.
 * If the file does not load, the Map page works as it does without it.
 */
import { useSyncExternalStore } from "react";
import type { Ev, MapId, Meta } from "./data";

export type Confidence = "sure" | "likely" | "assumption";
export const CONFIDENCE_WORDS: Record<Confidence, string> = { sure: "Sure", likely: "Likely", assumption: "Our assumption" };

export const ITEM_TYPES = ["extracted", "disappeared", "likely_fall_death", "kill_and_died_same_moment", "human_like_bot", "untracked_opponent"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export interface Rule {
  name: string;
  how: string;
  confidence: Confidence;
}

export interface Zone {
  id: string;
  confidence: Confidence;
  /** "likely exit" or "possible exit" */
  name: string;
  /** minimap position times 10000, as in m_<Map>.json */
  u: number;
  v: number;
  journeys: number;
  median_minute: number;
  days: number;
  /** world units from the centre to the furthest journey end in the zone */
  spread: number;
}

export interface Item {
  type: ItemType;
  match_id: string;
  user_id: string;
  j: number;
  t: number;
  u: number;
  v: number;
  confidence: Confidence;
  evidence: Record<string, string | number | boolean | null>;
  text: string;
  /** the index of the match in its map's list, filled in on load from Meta.byId; -1 if the match is unknown */
  m: number;
}

export interface Inferred {
  map: MapId;
  rules: Record<ItemType | "exit_zone", Rule>;
  zones: Zone[];
  items: Item[];
  byType: Record<ItemType, Item[]>;
  /** items of one journey, by `${m}:${j}` */
  byJourney: Map<string, Item[]>;
}

const cache: Partial<Record<MapId, Promise<Inferred | null>>> = {};
/** the inferred layer of a map, or null when its file is missing or not readable */
export function loadInferred(id: MapId, meta: Meta): Promise<Inferred | null> {
  let p = cache[id];
  if (!p) {
    p = fetch(`/data/inferred_${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`inferred_${id}.json ${r.status}`);
        return r.json() as Promise<{ version: number; rules: Inferred["rules"]; zones: Zone[]; items: Omit<Item, "m">[] }>;
      })
      .then((raw) => {
        if (raw.version !== 2 || !Array.isArray(raw.items)) return null;
        const byType = Object.fromEntries(ITEM_TYPES.map((t) => [t, [] as Item[]])) as Record<ItemType, Item[]>;
        const byJourney = new Map<string, Item[]>();
        const items: Item[] = [];
        for (const r of raw.items) {
          const match = meta.byId.get(r.match_id);
          if (!match || match.map !== id) continue;
          const it: Item = { ...r, m: match.k };
          items.push(it);
          byType[it.type]?.push(it);
          const key = `${it.m}:${it.j}`;
          const list = byJourney.get(key);
          if (list) list.push(it);
          else byJourney.set(key, [it]);
        }
        return { map: id, rules: raw.rules, zones: raw.zones || [], items, byType, byJourney };
      })
      .catch(() => null);
    cache[id] = p;
  }
  return p;
}

/** the kind of combat row an untracked_opponent item is about, from a viewer event */
export function combatKind(e: Ev): string | null {
  if (e.g === "kill") return e.otherHuman ? "Kill" : "BotKill";
  if (e.g === "death") return e.otherHuman ? "Killed" : "BotKilled";
  return null;
}
/** the note for an event whose other side has no file, or null */
export function untrackedNote(inf: Inferred | null | undefined, e: Ev): string | null {
  const kind = combatKind(e);
  if (!inf || !kind) return null;
  const it = inf.byJourney.get(`${e.m}:${e.j}`)?.find((i) => i.type === "untracked_opponent" && i.t === e.t && i.evidence.event === kind);
  return it ? it.text : null;
}

/* ---------- which inferred layers are on ---------- */

export const INF_LAYERS = [
  { id: "zones", name: "Exit zones" },
  { id: "extracted", name: "Reached an exit" },
  { id: "disappeared", name: "Disappeared" },
  { id: "likely_fall_death", name: "Likely fall deaths" },
  { id: "human_like_bot", name: "Bots with human-style rows" },
  { id: "kill_and_died_same_moment", name: "Killed and died in the same moment" },
] as const;
export type InfLayerId = (typeof INF_LAYERS)[number]["id"];
/** the inferred layers drawn as markers, in drawing order (lowest first) */
export const INF_MARKERS = ["human_like_bot", "disappeared", "extracted", "likely_fall_death", "kill_and_died_same_moment"] as const;
export type InfMarker = (typeof INF_MARKERS)[number];

export interface InfState {
  /** the master switch for the whole group */
  all: boolean;
  on: Record<InfLayerId, boolean>;
}
const DEFAULT: InfState = {
  all: true,
  on: { zones: true, extracted: false, disappeared: false, likely_fall_death: false, human_like_bot: false, kill_and_died_same_moment: false },
};
let state: InfState = DEFAULT;
let loaded = false;
const subs = new Set<() => void>();
const KEY = "lila-inferred-1";
function emit() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  subs.forEach((f) => f());
}
/** read the saved choices once, after the first paint */
export function loadInfSaved() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    const s = JSON.parse(raw) as InfState;
    state = { all: s.all !== false, on: { ...DEFAULT.on, ...s.on } };
    subs.forEach((f) => f());
  } catch {}
}
export function setInfAll(v: boolean) {
  state = { ...state, all: v };
  emit();
}
export function setInfLayer(id: InfLayerId, v: boolean) {
  state = { ...state, on: { ...state.on, [id]: v } };
  emit();
}
const sub = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function useInfView(): InfState {
  return useSyncExternalStore(
    sub,
    () => state,
    () => DEFAULT,
  );
}
/** is this inferred layer drawn: its own box and the master switch */
export const infShown = (s: InfState, id: InfLayerId) => s.all && s.on[id];

/* ---------- how inferred things look ---------- */

/**
 * Everything inferred is drawn hollow with a dashed ring, so it never reads as a logged event.
 * Inside the ring is a small sign in the colour of what it is about: orange for exits (a colour no
 * logged layer uses), grey for a record that stops, white for a death, red for a kill, purple for a bot.
 */
export const INF_COLOR = {
  exit: "#ffa94d",
  gone: "#b4b8c4",
  death: "#eceef5",
  kill: "#ff5c5c",
  bot: "#a9a5f3",
} as const;
export const MARKER_COLOR: Record<InfMarker, string> = {
  extracted: INF_COLOR.exit,
  disappeared: INF_COLOR.gone,
  likely_fall_death: INF_COLOR.death,
  kill_and_died_same_moment: INF_COLOR.kill,
  human_like_bot: INF_COLOR.bot,
};
/** the sign inside each marker's ring, on a 24 grid centred on 12, 12 */
export const MARKER_SIGN: Record<InfMarker, string> = {
  // an arrow up and out
  extracted: "M12 6.2l5 5.3h-3.1V17h-3.8v-5.5H7z",
  // a short dash: the record just stops
  disappeared: "M7.5 10.6h9v2.8h-9z",
  // an arrow down
  likely_fall_death: "M12 17.8l-5-5.3h3.1V7h3.8v5.5H17z",
  // a cross: two things at once
  kill_and_died_same_moment: "M8.3 6.4L12 10.1l3.7-3.7 1.9 1.9-3.7 3.7 3.7 3.7-1.9 1.9-3.7-3.7-3.7 3.7-1.9-1.9 3.7-3.7-3.7-3.7z",
  // a person's head and shoulders: a bot that looks human
  human_like_bot: "M12 6.3a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 0 0 0-5.2z M7.4 17.6c0-2.9 2-5 4.6-5s4.6 2.1 4.6 5z",
};
/** the dashed ring: radius and dash, in the 24 grid */
export const RING_R = 9.6;
export const RING_DASH = [3.2, 2.2];

const SPR: Partial<Record<InfMarker, HTMLCanvasElement>> = {};
/** a marker painted once to a small canvas, then stamped: 32 units wide like the logged markers */
export function infSprite(k: InfMarker): HTMLCanvasElement {
  const hit = SPR[k];
  if (hit) return hit;
  const S = 96,
    c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.setTransform(S / 32, 0, 0, S / 32, S / 8, S / 8);
  const col = MARKER_COLOR[k];
  // hollow: a dark edge under the dashed ring so it reads on any ground, nothing filled inside
  x.beginPath();
  x.arc(12, 12, RING_R, 0, Math.PI * 2);
  x.lineWidth = 4.2;
  x.strokeStyle = "rgba(0,0,0,.85)";
  x.stroke();
  x.setLineDash(RING_DASH);
  x.lineWidth = 2;
  x.strokeStyle = col;
  x.stroke();
  x.setLineDash([]);
  const P = new Path2D(MARKER_SIGN[k]);
  x.lineJoin = "round";
  x.lineWidth = 2;
  x.strokeStyle = "rgba(0,0,0,.9)";
  x.stroke(P);
  x.fillStyle = col;
  x.fill(P, "evenodd");
  SPR[k] = c;
  return c;
}

/** labels for evidence keys, in plain words; keys not listed are shown with underscores as spaces */
const EVIDENCE_LABEL: Record<string, string> = {
  zone: "Exit zone",
  nearest_zone: "Nearest exit zone",
  distance: "Distance to zone centre (units)",
  minute: "Minute",
  last_event: "Last row",
  last_gap_s: "Seconds since the row before",
  from_y: "Height before",
  to_y: "Height after",
  drop: "Drop (units)",
  seconds: "Seconds",
  others_same_drop_kept_playing: "Others made this drop and played on",
  other_files_in_match: "Other files in the match",
  other_human_files_in_match: "Other human files in the match",
  rows_after: "Rows after it",
  user_id: "Bot id",
  position_rows: "Position rows",
  bot_position_rows: "BotPosition rows",
  loot_rows: "Loot rows",
  lowest_bot_id_on_map: "Lowest bot id on this map",
  event: "Event",
  bot_files_in_match: "Bot files in the match",
  human_files_in_match: "Human files in the match",
  n: "Rows in the same second",
};
export function evidencePairs(ev: Item["evidence"]): [string, string][] {
  return Object.entries(ev)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => [EVIDENCE_LABEL[k] || k.replace(/_/g, " "), typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)]);
}
