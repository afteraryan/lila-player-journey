"use client";

import { useRouter } from "next/navigation";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/20/solid";
import { getMatch, getMeta, matchUrl, prefetchMatch, versionOf, type ApiMatch } from "@/lib/api";
import { clockPHT, dayLabel, isoDay, MAP_IDS, matchDataOf, mmss, shortId, type Ev, type MapId, type Meta } from "@/lib/data";
import { endsOf, eventsOf, routesOf, type ApiEvents, type ApiJourneys, type ApiPaths, type End, type Route } from "@/lib/mapdata";
import { COLOR, edgeSprite, markSize } from "@/lib/markers";
import type { MapView } from "@/lib/mapview";
import { setUsers, useView, type Grp, type UMode } from "@/lib/store";
import { passesQuery } from "@/lib/userquery";
import { getAllUsers, getUserJourneys, pickedEvents, pickedJourneys, pickedPaths, pickFor, userJourneysKey, userJourneysOf, usersKey, usersOf, type Outcome, type User, type UserJourney } from "@/lib/users";
import { Glyph } from "./Glyph";
import { LoadError, LoadPill, RefreshBar, SkeletonRows, type SkelCell } from "./Loading";
import PlayerCard, { PlayerCardWaiting } from "./PlayerCard";
import QueryBuilder from "./QueryBuilder";
import { useMapView, ZoomButtons } from "./Stage";
import { PanelEdge, useMetaQuery } from "./ui";
import { useQuery } from "./useApi";

/* ---------- colours ---------- */

/**
 * The two groups: turquoise and pink, apart from each other, from the outcome colours (human yellow,
 * bot purple, storm blue) and the loot green, and readable on all three maps.
 */
const GROUP_COLOR: Record<Grp, string> = { A: "#40f0d0", B: "#ff5fd2" };
/**
 * One group of 8 users or fewer: each user gets their own colour, in the order they were ticked. None
 * is a group's colour (a pink tick beside "B 0" would read as group B) and none is white (a white box
 * reads as unticked).
 */
const OWN_COLORS = ["#ff9a3c", "#b4ec3c", "#c58cff", "#ff5c5c", "#7d9bff", "#e8c37a", "#b8f2ff", "#ffd23f"];
const OWN_MAX = OWN_COLORS.length;
/** how a journey ended: the colour of who ended it (a human, a bot, the storm), hollow when no death was logged */
const OUT_COLOR: Record<Outcome, string | null> = { killed_by_player: COLOR.human, killed_by_bot: COLOR.bot, killed_by_storm: COLOR.storm, alive_at_last_sample: null };
const OUT_NAME: Record<Outcome, string> = {
  killed_by_player: "Killed by a player",
  killed_by_bot: "Killed by a bot",
  killed_by_storm: "Died in the storm",
  alive_at_last_sample: "Last seen, no death logged",
};

/* ---------- the table ---------- */

const jkey = (j: { matchId: string; j: number }) => `${j.matchId}.${j.j}`;
const avg = (u: User) => u.seconds / Math.max(1, u.matches);
/** the outcome a column counts, and the user's count of it */
const OUT_FIELD: [Outcome, "byBot" | "byPlayer" | "byStorm" | "alive"][] = [
  ["killed_by_bot", "byBot"],
  ["killed_by_player", "byPlayer"],
  ["killed_by_storm", "byStorm"],
  ["alive_at_last_sample", "alive"],
];
/** an outcome column's heading: the site's glyph for who ended the journey, in the strip's colour for it */
const OUT_GLYPH: Record<Outcome, "b" | "h" | "storm" | "last"> = { killed_by_bot: "b", killed_by_player: "h", killed_by_storm: "storm", alive_at_last_sample: "last" };
const outKey = (o: Outcome) => <Glyph k={OUT_GLYPH[o]} size={16} className="okey" />;

/** a column that scrolls sideways: how it is headed, sorted and shown */
interface Col {
  k: string;
  head: ReactNode;
  tip: string;
  w: number;
  sort: (u: User) => number | string;
  cell: (u: User) => ReactNode;
  /** sorts oldest or smallest first on the first click */
  up?: boolean;
}
/** the most used first: matches, days, kills, time, loot, the dates, how journeys ended, then the maps */
function columns(meta: Meta | null): Col[] {
  const n = (v: number) => (v ? v : <span className="zero">0</span>);
  return [
    { k: "matches", head: "Matches", tip: "Matches played", w: 78, sort: (u) => u.matches, cell: (u) => u.matches },
    { k: "days", head: "Days", tip: "Days with a match", w: 56, sort: (u) => u.days, cell: (u) => u.days },
    { k: "kills", head: "Kills", tip: "Kills over every match", w: 56, sort: (u) => u.kills, cell: (u) => u.kills },
    { k: "time", head: "Avg time", tip: "Average time in a match", w: 80, sort: avg, cell: (u) => mmss(avg(u)) },
    { k: "loot", head: "Loot", tip: "Loot over every match", w: 60, sort: (u) => u.loot, cell: (u) => u.loot },
    { k: "first", head: "First seen", tip: "Day of the first match", w: 86, sort: (u) => u.firstDay, cell: (u) => isoDay(u.firstDay), up: true },
    { k: "last", head: "Last seen", tip: "Day of the last match", w: 84, sort: (u) => u.lastDay, cell: (u) => isoDay(u.lastDay) },
    ...OUT_FIELD.map(([o, f]): Col => ({ k: f, head: outKey(o), tip: OUT_NAME[o], w: 42, sort: (u) => u[f], cell: (u) => n(u[f]) })),
    ...MAP_IDS.map(
      (id): Col => ({
        k: `map:${id}`,
        // eslint-disable-next-line @next/next/no-img-element
        head: <img className="mthumb" src={`/maps/thumb_${id}.webp`} alt={meta?.mapById[id].name ?? id} />,
        tip: `Matches on ${meta?.mapById[id].name ?? id}`,
        w: 46,
        sort: (u) => u.perMap[id] ?? 0,
        cell: (u) => n(u.perMap[id] ?? 0),
      }),
    ),
  ];
}
/** the columns that stay on the left: tick box, user, strip */
const W_TICK = 34;
const W_USER = 78;
/**
 * The strip takes what is left beside the columns that show whole in the split view, at least this
 * wide; over the map it takes what all the columns leave.
 */
const W_STRIP = 110;
/** above this many blocks a strip packs them tighter */
const DENSE = 18;

/** one block of the strip says when, where, how it ended and how long it lasted */
function blockTitle(j: UserJourney, meta: Meta | null) {
  return `${isoDay(j.day, true)} ${clockPHT(j.start)} · ${meta?.mapById[j.map]?.name ?? j.map} · ${OUT_NAME[j.outcome]} · ${mmss(j.seconds)}`;
}

/**
 * One user: tick box, id, a block per match in time order (a gap between days), then every field.
 * Clicks and hovers are handled once by the table (data-u, data-k), so a row redraws only when its own
 * props change.
 */
const UserRow = memo(function UserRow({ u, js, color, drawn, focus, meta, cols }: { u: User; js: UserJourney[]; color: string | null; drawn: Set<string> | null; focus: string | null; meta: Meta | null; cols: Col[] }) {
  const dense = js.length > DENSE;
  return (
    <tr data-u={u.id} className={`link${color ? " on" : ""}`} style={color ? ({ "--tint": `color-mix(in oklab, ${color} 9%, transparent)` } as CSSProperties) : undefined}>
      <td className="ck s1">
        <input type="checkbox" checked={!!color} readOnly aria-label={`Tick user ${shortId(u.id)}`} style={color ? { accentColor: color } : undefined} />
      </td>
      <td className="mono strong s2" title={u.id}>
        {shortId(u.id)}
      </td>
      <td className="s3">
        <span className={`ustrip${dense ? " dense" : ""}`}>
          {js.map((j, i) => {
            const k = jkey(j);
            const c = OUT_COLOR[j.outcome];
            return (
              <Fragment key={k}>
                {i && j.day !== js[i - 1].day ? <b /> : null}
                <i
                  data-k={k}
                  className={`${c ? "" : "alive"}${drawn && !drawn.has(k) ? " faded" : ""}${focus === k ? " focus" : ""}`}
                  style={c ? { background: c } : undefined}
                  title={blockTitle(j, meta)}
                />
              </Fragment>
            );
          })}
        </span>
      </td>
      {cols.map((c) => (
        <td key={c.k} className="r">
          {c.cell(u)}
        </td>
      ))}
    </tr>
  );
});

/* ---------- what is drawn ---------- */

/** one journey on the map: its route, spawn and end, its events, and the colour of its user */
interface Drawn {
  key: string;
  uj: UserJourney;
  m: number;
  color: string;
  route: Route | null;
  path: Path2D | null;
  box: [number, number, number, number] | null;
  end: End | null;
  /** loot first, then deaths, then kills, so kills are drawn on top */
  ev: Ev[];
}
const RANK = { loot: 0, death: 1, storm: 1, kill: 2 };
const parsed = new WeakMap<object, unknown>();
function once<T>(key: object, make: () => T): T {
  let v = parsed.get(key) as T | undefined;
  if (v === undefined) parsed.set(key, (v = make()));
  return v;
}
function pathOf(segs: number[][]) {
  const p = new Path2D();
  for (const s of segs) {
    p.moveTo(s[0], s[1]);
    for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]);
  }
  return p;
}
function boxOf(segs: number[][], more: [number, number][] = []): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (u: number, v: number) => {
    if (u < b[0]) b[0] = u;
    if (v < b[1]) b[1] = v;
    if (u > b[2]) b[2] = u;
    if (v > b[3]) b[3] = v;
  };
  for (const s of segs) for (let i = 0; i < s.length; i += 2) add(s[i], s[i + 1]);
  for (const [u, v] of more) add(u, v);
  return b;
}
/** squared distance from a point to a route, in map units */
function routeDist2(segs: number[][], u: number, v: number): number {
  let best = Infinity;
  for (const s of segs) {
    if (s.length === 2) best = Math.min(best, (s[0] - u) ** 2 + (s[1] - v) ** 2);
    for (let i = 2; i < s.length; i += 2) {
      const ax = s[i - 2],
        ay = s[i - 1],
        dx = s[i] - ax,
        dy = s[i + 1] - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / len)) : 0;
      best = Math.min(best, (ax + dx * t - u) ** 2 + (ay + dy * t - v) ** 2);
    }
  }
  return best;
}
/** how near the mouse must be to a route to point at it, in pixels */
const ROUTE_REACH = 6;
/** how strongly everything else is drawn while one user or journey is pointed at */
const DIMMED = 0.12;
/** width of the player card with its gap to the edge (see .jcard) */
const CARD_W = 384;
const WHAT: Record<string, string> = { kill: "Kill", death: "Death", storm: "Death in the storm", loot: "Loot", first: "Spawn (first position logged)", last: "Last seen, no death logged" };

/** the user or journey under the mouse, in the table or on the map */
interface Hot {
  user: string;
  key?: string;
}

export default function UsersPage() {
  const metaQ = useMetaQuery();
  const meta = metaQ.data ?? null;
  const apiMeta = useQuery("/api/meta", getMeta);
  const v = apiMeta.data ? versionOf(apiMeta.data) : null;
  const uv = useView((s) => s.users);
  const router = useRouter();

  const usersQ = useQuery(v != null ? usersKey(v) : null, () => getAllUsers(v!));
  const journeysQ = useQuery(v != null ? userJourneysKey(v) : null, () => getUserJourneys(v!));
  const users = useMemo(() => (usersQ.data ? usersOf(usersQ.data) : null), [usersQ.data]);
  const byUser = useMemo(() => {
    const out = new Map<string, UserJourney[]>();
    if (!journeysQ.data) return out;
    for (const j of userJourneysOf(journeysQ.data)) {
      const l = out.get(j.user);
      if (l) l.push(j);
      else out.set(j.user, [j]);
    }
    return out;
  }, [journeysQ.data]);
  const byKey = useMemo(() => {
    const out = new Map<string, UserJourney>();
    for (const l of byUser.values()) for (const j of l) out.set(jkey(j), j);
    return out;
  }, [byUser]);

  /* ---------- groups and colours ---------- */

  const ticked = useMemo(() => Object.keys(uv.groups), [uv.groups]);
  const count = { A: 0, B: 0 };
  for (const id of ticked) count[uv.groups[id]]++;
  const own = (count.A === 0) !== (count.B === 0) && ticked.length <= OWN_MAX;
  // own colours follow each user's kept slot (src/lib/store.ts), so unticking one never recolours another;
  // a slot past the list (after many ticks and unticks) takes the first colour no one else holds
  const colorOf = useMemo(() => {
    const own_: Record<string, string> = {};
    if (own) {
      const taken = new Set<number>();
      const later: string[] = [];
      for (const id of ticked) {
        const k = uv.slots[id];
        if (k != null && k < OWN_MAX && !taken.has(k)) {
          own_[id] = OWN_COLORS[k];
          taken.add(k);
        } else later.push(id);
      }
      let k = 0;
      for (const id of later) {
        while (taken.has(k)) k++;
        own_[id] = OWN_COLORS[k];
        taken.add(k);
      }
    }
    return (id: string): string | null => {
      const g = uv.groups[id];
      if (!g) return null;
      return own ? own_[id] : GROUP_COLOR[g];
    };
  }, [ticked, uv.groups, uv.slots, own]);

  /* ---------- the table's rows ---------- */

  const cols = useMemo(() => columns(meta), [meta]);
  const firstStart = useCallback((u: User) => byUser.get(u.id)?.[0]?.start ?? 0, [byUser]);
  const { query, only, groups, sort } = uv;
  const rows = useMemo(() => {
    if (!users) return [];
    const list = only ? users.filter((u) => groups[u.id]) : users.filter((u) => passesQuery(query, u));
    const key = sort.k === "user" ? (u: User) => u.id : (cols.find((c) => c.k === sort.k) ?? cols[0]).sort;
    return list.sort((x, y) => {
      const a = key(x),
        b = key(y);
      const d = typeof a === "string" ? a.localeCompare(b as string) : a - (b as number);
      return d * sort.dir || firstStart(x) - firstStart(y) || x.id.localeCompare(y.id);
    });
  }, [users, query, only, groups, sort, cols, firstStart]);
  /** the condition just added: its value box takes the focus */
  const [fresh, setFresh] = useState<number | null>(null);

  // Only the rows in view (and a margin) are in the page: at a month's 1,500 users every row has 17
  // cells, and putting them all in the page made clearing a filter take a second. Rows have one height.
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, h: 900, rowH: 33, w: 0, more: false });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const tr = el.querySelector<HTMLElement>("tbody tr[data-u]");
    const rowH = tr ? tr.getBoundingClientRect().height || 33 : 33;
    // more columns hidden to the right: the edge fades
    const more = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setView((o) =>
      o.top === el.scrollTop && o.h === el.clientHeight && o.rowH === rowH && o.w === el.clientWidth && o.more === more ? o : { top: el.scrollTop, h: el.clientHeight, rowH, w: el.clientWidth, more },
    );
  }, []);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", on, { passive: true });
    const ro = new ResizeObserver(on);
    ro.observe(el);
    on();
    return () => {
      el.removeEventListener("scroll", on);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [measure, users]);
  const MARGIN = 12;
  // a new query, "Only ticked" or sort starts at the top; the first row is also kept within the rows,
  // so a scroll position from a longer list never shows an empty table
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = 0;
    measure();
  }, [query, only, sort, measure]);
  const first = Math.min(Math.max(0, Math.floor(view.top / view.rowH) - MARGIN), Math.max(0, rows.length - Math.ceil(view.h / view.rowH) - MARGIN));
  const last = Math.min(rows.length, Math.ceil((view.top + view.h) / view.rowH) + MARGIN);

  /** a tick puts the user in the active group; ticking them again takes them out */
  const tick = useCallback(
    (id: string) =>
      setUsers((s) => {
        const groups = { ...s.groups };
        if (groups[id] === s.active) delete groups[id];
        else groups[id] = s.active;
        return { groups };
      }),
    [],
  );
  const inActive = rows.filter((u) => uv.groups[u.id] === uv.active).length;
  const free = rows.filter((u) => !uv.groups[u.id]).length;
  /** the header box: ticks every free row into the active group, or, when none is free, unticks the active group's rows */
  const tickAll = () =>
    setUsers((s) => {
      const groups = { ...s.groups };
      if (free) for (const u of rows) groups[u.id] ??= s.active;
      else for (const u of rows) if (groups[u.id] === s.active) delete groups[u.id];
      return { groups };
    });
  const clearGroup = (g: Grp) => setUsers((s) => ({ groups: Object.fromEntries(Object.entries(s.groups).filter(([, x]) => x !== g)) }));

  /* ---------- what goes on the map ---------- */

  const [focus, setFocus] = useState<UserJourney | null>(null);
  const [card, setCard] = useState<{ matchId: string; j: number; t: number } | null>(null);
  /** each ticked user's journeys, all of them or only the first or the last */
  const chosen = useMemo(() => {
    const out: UserJourney[] = [];
    for (const id of ticked) {
      const l = byUser.get(id);
      if (!l?.length) continue;
      if (uv.mode === "all") out.push(...l);
      else out.push(uv.mode === "first" ? l[0] : l[l.length - 1]);
    }
    return out;
  }, [ticked, byUser, uv.mode]);
  const perMap = useMemo(() => {
    const n = Object.fromEntries(MAP_IDS.map((id) => [id, 0])) as Record<MapId, number>;
    for (const j of chosen) n[j.map]++;
    return n;
  }, [chosen]);
  const most = MAP_IDS.reduce((a, b) => (perMap[b] > perMap[a] ? b : a), MAP_IDS[0]);
  const map: MapId = focus ? focus.map : uv.map && perMap[uv.map] ? uv.map : chosen.length ? most : (uv.map ?? MAP_IDS[0]);
  const onMap = useMemo(() => chosen.filter((j) => j.map === map), [chosen, map]);
  // a journey clicked in the strip: drawn alone, from the answer already here when it is part of it
  const asked = focus && !onMap.some((j) => jkey(j) === jkey(focus)) ? [focus] : onMap;
  const wanted = useMemo(() => new Set((focus ? [focus] : onMap).map(jkey)), [focus, onMap]);
  const pick = meta && asked.length ? pickFor(meta, map, asked) : "";
  const pk = pick && v != null ? `${map}|${v}|${pick}` : null;
  const wait = { debounce: 250, debounceFirst: true };
  const pathsQ = useQuery<ApiPaths[]>(pk && `users-paths|${pk}`, () => pickedPaths(map, pick, v!), wait);
  const endsQ = useQuery<ApiJourneys>(pk && `users-ends|${pk}`, () => pickedJourneys(map, pick, v!), wait);
  // only the marker groups that are on; deaths and storm deaths are the ends of the journeys, not asked
  const marks = uv.marks;
  const groupsOn = [uv.marks.kill ? "kill" : "", uv.marks.loot ? "loot" : ""].filter(Boolean).join(",");
  const evQ = useQuery<ApiEvents>(pk && groupsOn ? `users-events|${groupsOn}|${pk}` : null, () => pickedEvents(map, pick, v!, groupsOn), wait);

  const drawn = useMemo(() => {
    const out = new Map<string, Drawn>();
    const info = meta?.mapById[map];
    if (!meta || !info || !wanted.size) return [];
    const get = (m: number, j: number): Drawn | null => {
      const id = info.matches[m]?.id;
      if (!id) return null;
      const key = `${id}.${j}`;
      if (!wanted.has(key)) return null;
      let d = out.get(key);
      if (!d) {
        const uj = byKey.get(key);
        if (!uj) return null;
        out.set(key, (d = { key, uj, m, color: colorOf(uj.user) ?? GROUP_COLOR[uv.active], route: null, path: null, box: null, end: null, ev: [] }));
      }
      return d;
    };
    for (const p of pathsQ.data ?? [])
      if (p.map === map)
        for (const r of once(p, () => routesOf(meta, p))) {
          const d = get(r.m, r.j);
          if (d) [d.route, d.path] = [r, once(r, () => pathOf(r.segs))];
        }
    const ea = endsQ.data;
    if (ea && ea.map === map)
      for (const e of once(ea, () => endsOf(meta, ea))) {
        const d = get(e.m, e.j);
        if (d) d.end = e;
      }
    const va = evQ.data;
    if (va && va.map === map) for (const e of once(va, () => eventsOf(meta, va))) if ((e.g === "kill" && marks.kill) || (e.g === "loot" && marks.loot)) get(e.m, e.j)?.ev.push(e);
    for (const d of out.values()) {
      d.ev.sort((a, b) => RANK[a.g] - RANK[b.g]);
      d.box = boxOf(d.route?.segs ?? [], d.end ? [[d.end.fu, d.end.fv], [d.end.endU, d.end.endV]] : []);
    }
    return [...out.values()];
  }, [meta, map, wanted, byKey, colorOf, uv.active, pathsQ.data, endsQ.data, evQ.data, marks]);

  /* ---------- the selected journey's card ---------- */

  const cardMatch = card && meta ? meta.byId.get(card.matchId) : undefined;
  const cardOn = !!cardMatch && cardMatch.map === map;
  const cardQ = useQuery<ApiMatch>(cardOn && v != null ? matchUrl(card!.matchId, v) : null, () => getMatch(card!.matchId, v!));
  const sel = useMemo(() => {
    if (!card || !cardOn || !cardMatch || !cardQ.data || cardQ.data.match.id !== card.matchId) return null;
    const md = once(cardQ.data, () => matchDataOf(cardQ.data!, cardMatch.k, true));
    const j = md.journeys.find((x) => x.j === card.j);
    if (!j) return null;
    const events = md.events.filter((e) => e.j === card.j).sort((a, b) => RANK[a.g] - RANK[b.g]);
    return { j, events, peers: md.journeys, match: cardMatch, t: card.t, path: pathOf(j.segs), key: `${card.matchId}.${card.j}` };
  }, [card, cardOn, cardMatch, cardQ.data]);

  /* ---------- the map ---------- */

  const mapMeta = apiMeta.data?.maps.find((m) => m.id === map);
  const [canvasRef, mv] = useMapView(mapMeta || meta ? map : null, mapMeta?.scale ?? meta?.mapById[map]?.scale ?? 1000);
  const hot = useRef<Hot | null>(null);
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; line: string } | null>(null);
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** marks the row and block of what the mouse points at on the map */
  const marked = useRef<Element[]>([]);
  const markDom = useCallback((h: Hot | null) => {
    for (const el of marked.current) el.classList.remove("hot");
    marked.current = [];
    const body = tableRef.current;
    if (!h || !body) return;
    for (const el of [body.querySelector(`tr[data-u="${h.user}"]`), h.key ? body.querySelector(`[data-k="${h.key}"]`) : null])
      if (el) {
        el.classList.add("hot");
        marked.current.push(el);
      }
  }, []);

  const fitTo = useCallback(
    (b: [number, number, number, number] | null) => {
      if (!mv || !b || !Number.isFinite(b[0])) return;
      const beside = mv.w - CARD_W - 80 >= 200;
      mv.fitBox(b[0], b[1], b[2], b[3], { l: 40, t: 48, b: 72, r: card && beside ? CARD_W + 40 : 40 });
    },
    [mv, card],
  );
  // a journey clicked in the strip: the map goes to it once it has arrived
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    if (!focus) {
      fitted.current = null;
      return;
    }
    const d = drawn.find((x) => x.key === jkey(focus));
    if (!d || fitted.current === d.key || (!d.route && !d.end)) return;
    fitted.current = d.key;
    // with the card open, the card's journey is fitted beside it (below)
    if (!card) fitTo(d.box);
  }, [focus, drawn, fitTo, card]);
  // the card's journey goes into the free part of the map beside the card, as its "show route" does
  const fittedCard = useRef<string | null>(null);
  useEffect(() => {
    if (!sel) {
      if (!card) fittedCard.current = null;
      return;
    }
    if (fittedCard.current === sel.key) return;
    fittedCard.current = sel.key;
    fitTo(boxOf(sel.j.segs, [[sel.j.fu, sel.j.fv], [sel.j.endU, sel.j.endV]]));
  }, [sel, card, fitTo]);

  useEffect(() => {
    if (!mv) return;
    const version = v;
    const many = drawn.length;
    // each colour (a group, or a user) is drawn as strong as its own number of journeys allows, and the
    // colour with fewer journeys goes on top, so a small group is not buried under a big one
    const perColor = new Map<string, number>();
    for (const d of drawn) perColor.set(d.color, (perColor.get(d.color) ?? 0) + 1);
    const byCount = [...drawn].sort((a, b) => perColor.get(b.color)! - perColor.get(a.color)!);
    /** a journey pointed at in the strip that is not drawn points at its user instead */
    const keys = new Set(drawn.map((d) => d.key));
    /** a journey pointed at in the strip that is not drawn points at its user instead (worked out once per hover, not per journey) */
    const isHot = (d: Drawn, h: Hot) => (h.key && keys.has(h.key) ? d.key === h.key : d.uj.user === h.user);
    const draw = (ctx: CanvasRenderingContext2D, m: MapView) => {
      if (!drawn.length && !sel) return;
      const h = hot.current;
      const lit = h && ((h.key && keys.has(h.key)) || drawn.some((d) => d.uj.user === h.user)) ? h : null;
      // fewer routes are drawn stronger; zooming in makes crowded routes stronger too
      const strength = (n: number) => (n <= 8 ? 0.95 : Math.min(0.85, Math.max(0.28, 14 / n) + m.zoom * 0.05));
      const alpha = (d: Drawn) => (lit ? (isHot(d, lit) ? 1 : DIMMED) : strength(perColor.get(d.color)!));
      const order = lit ? [...byCount.filter((d) => !isHot(d, lit)), ...byCount.filter((d) => isHot(d, lit))] : byCount;
      const route = (path: Path2D, color: string, a: number, w: number) => {
        ctx.save();
        ctx.translate(m.X(0), m.Y(0));
        ctx.scale(m.k, m.k);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        // a dark edge under the colour, so a route reads on every map
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = "#000";
        ctx.lineWidth = (w + 2) / m.k;
        ctx.stroke(path);
        ctx.globalAlpha = a;
        ctx.strokeStyle = color;
        ctx.lineWidth = w / m.k;
        ctx.stroke(path);
        ctx.restore();
      };
      for (const d of order) if (d.path) route(d.path, d.color, alpha(d), lit && isHot(d, lit) ? 2.6 : many <= 8 ? 2 : 1.5);
      // many journeys: smaller markers, so the routes still read
      const size = markSize(m) * (many > 20 ? 0.7 : 1);
      const vis = m.visible();
      const pad = size / m.k;
      const off = (u: number, v: number) => u < vis.u0 - pad || u > vis.u1 + pad || v < vis.v0 - pad || v > vis.v1 + pad;
      const put = (k: Parameters<typeof edgeSprite>[0], color: string, u: number, v: number, s: number) => {
        if (!off(u, v)) ctx.drawImage(edgeSprite(k, color), m.X(u) - s / 2, m.Y(v) - s / 2, s, s);
      };
      for (const d of order) {
        ctx.globalAlpha = lit ? alpha(d) : Math.max(0.55, strength(perColor.get(d.color)!));
        for (const e of d.ev) put(e.g, d.color, e.u, e.v, e.g === "loot" ? size * 0.75 : size);
        if (d.end) {
          put("first", d.color, d.end.fu, d.end.fv, size);
          if (!d.end.died) put("last", d.color, d.end.endU, d.end.endV, size);
          else if (marks.death) put(d.end.died === 2 ? "storm" : "death", d.color, d.end.endU, d.end.endV, size);
        }
      }
      ctx.globalAlpha = 1;
      // the journey of the open card goes on top, also when it is another player of that match
      if (sel) {
        const mine = drawn.find((d) => d.key === sel.key);
        const color = mine?.color ?? "#eceef5";
        route(sel.path, color, 1, 3);
        const s = Math.max(22, size * 1.15);
        for (const e of sel.events) if ((e.g === "kill" && marks.kill) || (e.g === "loot" && marks.loot)) put(e.g, color, e.u, e.v, e.g === "loot" ? s * 0.8 : s);
        put("first", color, sel.j.fu, sel.j.fv, s);
        if (!sel.j.died) put("last", color, sel.j.endU, sel.j.endV, s);
        else if (marks.death) put(sel.j.died === 2 ? "storm" : "death", color, sel.j.endU, sel.j.endV, s);
      }
    };
    /** the marker or route under the mouse */
    const near = (u: number, v: number): { d: Drawn; title: string; t: number } | null => {
      const reach = Math.max(8, markSize(mv) * 0.45) / mv.k;
      let best: { d: Drawn; title: string; t: number } | null = null,
        bd = reach;
      const at = (pu: number, pv: number, d: Drawn, title: string, t: number) => {
        const dist = Math.hypot(pu - u, pv - v);
        if (dist <= bd) {
          bd = dist;
          best = { d, title, t };
        }
      };
      for (const d of drawn) {
        for (const e of d.ev) at(e.u, e.v, d, WHAT[e.g], e.t);
        if (d.end) {
          at(d.end.fu, d.end.fv, d, WHAT.first, d.end.firstT);
          if (!d.end.died || marks.death) at(d.end.endU, d.end.endV, d, WHAT[d.end.died === 2 ? "storm" : d.end.died ? "death" : "last"], d.end.lastT);
        }
      }
      if (best) return best;
      const r = ROUTE_REACH / mv.k;
      let rd = r * r;
      for (const d of drawn) {
        if (!d.route || !d.box) continue;
        const b = d.box;
        if (u < b[0] - r || u > b[2] + r || v < b[1] - r || v > b[3] + r) continue;
        const dist = routeDist2(d.route.segs, u, v);
        if (dist <= rd) {
          rd = dist;
          best = { d, title: "", t: -1 };
        }
      }
      return best;
    };
    mv.on({
      draw,
      onHover: (u, w) => {
        const b = near(u, w);
        mv.setHot(!!b);
        const info = meta?.mapById[map];
        const match = b && info ? info.matches[b.d.m] : null;
        setTip(b && match ? { x: mv.X(u), y: mv.Y(w), title: b.title, line: `Match ${shortId(match.id)}${b.t >= 0 ? ` at ${mmss(b.t)}` : ""} · ${dayLabel(match.day)} ${clockPHT(match.start)}` } : null);
        const next: Hot | null = b ? { user: b.d.uj.user, key: b.d.key } : null;
        if (next?.key !== hot.current?.key) {
          hot.current = next;
          markDom(next);
          mv.invalidate();
          if (warmTimer.current) clearTimeout(warmTimer.current);
          if (b && version != null) warmTimer.current = setTimeout(() => prefetchMatch(b.d.uj.matchId, version), 150);
        }
      },
      onLeave: () => {
        mv.setHot(false);
        setTip(null);
        if (warmTimer.current) clearTimeout(warmTimer.current);
        if (hot.current) {
          hot.current = null;
          markDom(null);
          mv.invalidate();
        }
      },
      // a click on a route or marker opens that journey's card; on empty ground it closes the card
      onClick: (u, w) => {
        const b = near(u, w);
        setCard(b ? { matchId: b.d.uj.matchId, j: b.d.uj.j, t: Math.max(0, b.t) } : null);
      },
    });
    mv.invalidate();
  }, [mv, drawn, sel, meta, map, v, markDom, marks]);

  // Esc closes the card, then lets go of a journey clicked in the strip
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".overlay, .cal")) return;
      if (card) setCard(null);
      else if (focus) {
        setFocus(null);
        mv?.fit();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [card, focus, mv]);

  /* ---------- the table's clicks and hovers, in one place ---------- */

  const onTableClick = (e: ReactMouseEvent) => {
    const t = e.target as HTMLElement;
    const blk = t.closest<HTMLElement>("[data-k]");
    if (blk) {
      const j = byKey.get(blk.dataset.k!);
      if (!j) return;
      if (focus && jkey(focus) === jkey(j)) {
        setFocus(null);
        mv?.fit();
      } else {
        setFocus(j);
        // an open card follows to the clicked journey
        setCard(card ? { matchId: j.matchId, j: j.j, t: 0 } : null);
        if (j.map !== map) setUsers({ map: j.map });
      }
      return;
    }
    const row = t.closest<HTMLElement>("tr[data-u]");
    if (row) tick(row.dataset.u!);
  };
  const onTableOver = (e: ReactMouseEvent) => {
    const t = e.target as HTMLElement;
    const blk = t.closest<HTMLElement>("[data-k]");
    const row = t.closest<HTMLElement>("tr[data-u]");
    const next: Hot | null = row ? { user: row.dataset.u!, key: blk?.dataset.k } : null;
    if (next?.user === hot.current?.user && next?.key === hot.current?.key) return;
    hot.current = next;
    markDom(null);
    mv?.invalidate();
  };
  const onTableLeave = () => {
    if (!hot.current) return;
    hot.current = null;
    mv?.invalidate();
  };

  /* ---------- loading and errors ---------- */

  const parts = [pathsQ, endsQ, evQ];
  const firstLoad = !!pk && parts.some((q) => q.loading);
  const refreshing = !!pk && parts.some((q) => q.refreshing);
  const fails: { what: string; error: Error; retry: () => void }[] = [];
  const fail = (what: string, q: { error: Error | null; retry: () => void }) => q.error && fails.push({ what, error: q.error, retry: q.retry });
  fail("The maps", apiMeta);
  fail("The matches", metaQ);
  fail("The routes", pathsQ);
  fail("The spawns and ends", endsQ);
  fail("The kills and loot", evQ);
  fail("The selected player's match", cardQ);

  const drawnKeys = wanted.size ? wanted : null;
  const focusKey = focus ? jkey(focus) : null;
  const shownN = rows.length;

  const panel = uv.panel;
  // the split view shows whole columns: the strip widens to end the visible part on a column's edge
  const avail = view.w - W_TICK - W_USER;
  let shown = 0;
  for (const c of cols) {
    if (avail - shown - c.w < W_STRIP) break;
    shown += c.w;
  }
  const stripW = view.w ? Math.max(W_STRIP, avail - shown) : W_STRIP + 60;
  const tableW = W_TICK + W_USER + stripW + cols.reduce((n, c) => n + c.w, 0);
  useEffect(measure, [measure, tableW, panel, rows.length]);
  const skeleton: SkelCell[] = useMemo(() => [{ bars: [[14, 14]] }, { bars: [60] }, { bars: [[90, 12]] }, ...cols.map((): SkelCell => ({ right: true, bars: [16] }))], [cols]);
  const sortBy = (k: string, up?: boolean) => setUsers({ sort: { k, dir: uv.sort.k === k ? -uv.sort.dir : up ? 1 : -1 } });
  const head = (k: string, label: ReactNode, tip: string, cls: string, up?: boolean) => (
    <th key={k} className={cls} aria-sort={uv.sort.k === k ? (uv.sort.dir > 0 ? "ascending" : "descending") : "none"}>
      <button className="thsort" title={tip} aria-label={tip} onClick={() => sortBy(k, up)}>
        {label}
        <i>{uv.sort.k === k ? (uv.sort.dir > 0 ? "↑" : "↓") : ""}</i>
      </button>
    </th>
  );

  return (
    <main className="split">
      <div className={`panel upanel ${panel}`}>
        <PanelEdge
          {...(panel === "split"
            ? { left: { title: "Hide the panel", go: () => setUsers({ panel: "hidden" }) }, right: { title: "Show the whole table", go: () => setUsers({ panel: "full" }) } }
            : panel === "full"
              ? { left: { title: "Show the map", go: () => setUsers({ panel: "split" }) } }
              : { right: { title: "Show the panel", go: () => setUsers({ panel: "split" }) } })}
        />
        <div className="uhead">
          <h3>Users</h3>
          <span className="t12">
            <b>{users ? shownN : "–"}</b> of {users ? users.length : "–"}
          </span>
        </div>
        <div className="ubody">
          <QueryBuilder q={uv.query} set={(query) => setUsers({ query })} meta={meta} days={apiMeta.data?.localDays ?? []} fresh={fresh} onAdd={setFresh} />
          <div className="ubar">
            <div className="seg" role="group" aria-label="Groups">
              {(["A", "B"] as const).map((g) => (
                <span key={g} className={`gchip${uv.active === g ? " on" : ""}`}>
                  <button aria-pressed={uv.active === g} onClick={() => setUsers({ active: g })} title={`Ticks go to group ${g}`}>
                    <i style={{ background: GROUP_COLOR[g] }} />
                    {g}
                    <small>{count[g]}</small>
                  </button>
                  {count[g] ? (
                    <button className="cx" onClick={() => clearGroup(g)} aria-label={`Untick group ${g}`} title={`Untick group ${g}`}>
                      <XMarkIcon />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
            <span style={{ flex: 1 }} />
            <button className={`minibtn fill${uv.only ? " on" : ""}`} aria-pressed={uv.only} onClick={() => setUsers({ only: !uv.only })}>
              Only ticked
            </button>
          </div>
          <div className={`utwrap${view.more ? " more" : ""}`}>
          <div className="utable" ref={scroller}>
            <table style={panel === "full" ? { width: "100%", minWidth: tableW } : { width: tableW }}>
              <colgroup>
                <col style={{ width: W_TICK }} />
                <col style={{ width: W_USER }} />
                <col style={panel === "full" ? undefined : { width: stripW }} />
                {cols.map((c) => (
                  <col key={c.k} style={{ width: c.w }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="ck s1">
                    <input
                      type="checkbox"
                      aria-label={`Tick every user in the list into group ${uv.active}`}
                      title={`Tick every user in the list into group ${uv.active}`}
                      checked={!free && inActive > 0}
                      ref={(el) => {
                        if (el) el.indeterminate = inActive > 0 && free > 0;
                      }}
                      disabled={!rows.length}
                      style={{ accentColor: GROUP_COLOR[uv.active] }}
                      onChange={tickAll}
                    />
                  </th>
                  {head("user", "User", "User ID", "s2", true)}
                  <th className="s3">Journeys</th>
                  {cols.map((c) => head(c.k, c.head, c.tip, "r", c.up))}
                </tr>
              </thead>
              <tbody ref={tableRef} onClick={onTableClick} onMouseOver={onTableOver} onMouseLeave={onTableLeave}>
                {users && byUser.size && first > 0 ? <tr className="gap" style={{ height: first * view.rowH }} aria-hidden="true" /> : null}
                {users && byUser.size
                  ? rows.slice(first, last).map((u) => {
                      const color = colorOf(u.id);
                      return <UserRow key={u.id} u={u} js={byUser.get(u.id) ?? []} color={color} drawn={color ? drawnKeys : null} focus={focus?.user === u.id ? focusKey : null} meta={meta} cols={cols} />;
                    })
                  : null}
                {users && byUser.size && last < rows.length ? <tr className="gap" style={{ height: (rows.length - last) * view.rowH }} aria-hidden="true" /> : null}
                {users && byUser.size && !rows.length ? (
                  <tr>
                    <td colSpan={3 + cols.length} className="empty">
                      {uv.only ? "No user is ticked." : "No user fits these filters."}
                    </td>
                  </tr>
                ) : null}
                {(usersQ.loading || journeysQ.loading) && !usersQ.error && !journeysQ.error ? <SkeletonRows cells={skeleton} rows={14} label="Loading the users" /> : null}
                {usersQ.error || journeysQ.error ? (
                  <tr>
                    <td colSpan={3 + cols.length} className="errcell">
                      {usersQ.error ? <LoadError what="The users" error={usersQ.error} onRetry={usersQ.retry} /> : <LoadError what="The journeys" error={journeysQ.error!} onRetry={journeysQ.retry} />}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      </div>
      <div className="stage ustage" aria-busy={firstLoad}>
        <canvas ref={canvasRef} aria-label="Map" />
        <RefreshBar on={refreshing} label="Loading the journeys" />
        {!ticked.length && !focus ? <div className="hint uhint">Tick users to see their journeys</div> : null}
        {fails.length ? <LoadError what={fails[0].what} error={fails[0].error} onRetry={() => fails.forEach((f) => f.retry())} boxed /> : null}
        {tip ? (
          <div className="maptip" style={{ left: tip.x, top: tip.y }}>
            {tip.title ? <p className="t14">{tip.title}</p> : null}
            <p className="t12">{tip.line}</p>
          </div>
        ) : null}
        {sel ? (
          <PlayerCard
            j={sel.j}
            events={sel.events}
            match={sel.match}
            peers={sel.peers}
            onPick={(j, t) => setCard({ matchId: sel.match.id, j, t })}
            onShowRoute={() => fitTo(boxOf(sel.j.segs, [[sel.j.fu, sel.j.fv], [sel.j.endU, sel.j.endV]]))}
            waiting={card?.j !== sel.j.j}
            onLive={() => router.push(`/matches/${sel.match.id}/live-map?t=${Math.max(0, sel.t - 3)}&p=${sel.j.j}&track=1`)}
            onClose={() => setCard(null)}
          />
        ) : cardOn ? (
          <PlayerCardWaiting onClose={() => setCard(null)} label="Loading the selected player" />
        ) : null}
        <ZoomButtons mv={mv} />
        {ticked.length || focus ? (
          <div className="toolbar umaps" role="toolbar" aria-label="Map, journeys and markers">
            {(meta?.maps ?? []).map((m) => (
              <button
                key={m.id}
                className={`umap${map === m.id ? " on" : ""}`}
                disabled={!perMap[m.id] && map !== m.id}
                aria-pressed={map === m.id}
                title={m.name}
                onClick={() => {
                  setFocus(null);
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
                  setFocus(null);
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
          </div>
        ) : null}
        <div className="stagestatus">
          {firstLoad ? <LoadPill>Loading journeys</LoadPill> : null}
          {/* over the events cap the answer is counts per place, which this page does not draw */}
          {evQ.data && evQ.data.map === map && !evQ.data.complete ? <p className="datanote">Too many kills and loot to draw · pick fewer journeys</p> : null}
        </div>
      </div>
    </main>
  );
}
