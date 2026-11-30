"use client";

import { useRouter } from "next/navigation";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { QueueListIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { getMatch, getMeta, matchUrl, prefetchMatch, versionOf, type ApiMatch } from "@/lib/api";
import { clockPHT, dayLabel, isoDay, MAP_IDS, matchDataOf, mmss, shortId, type Ev, type MapId, type Meta } from "@/lib/data";
import { CONFIDENCE_WORDS, untrackedNote } from "@/lib/inferred";
import { endsOf, eventsOf, matchInferredOf, routesOf, type ApiEvents, type ApiJourneys, type ApiPaths, type End, type Route } from "@/lib/mapdata";
import { COLOR, edgeSprite, markSize } from "@/lib/markers";
import type { MapView } from "@/lib/mapview";
import { setUsers, useView, type Grp, type UMode } from "@/lib/store";
import { passesQuery } from "@/lib/userquery";
import { getAllUsers, getUserJourneys, pickedEvents, pickedJourneys, pickedPaths, pickFor, userJourneysKey, userJourneysOf, usersKey, usersOf, type User, type UserJourney } from "@/lib/users";
import { Glyph, ViewIcon } from "./Glyph";
import { InfIcon } from "./Inferred";
import { LoadError, LoadPill, RefreshBar, SkeletonRows, type SkelCell } from "./Loading";
import PlayerCard, { PlayerCardWaiting, type Step } from "./PlayerCard";
import QueryBuilder from "./QueryBuilder";
import { useMapView, ZoomButtons } from "./Stage";
import { PanelEdge, useMetaQuery } from "./ui";
import { useQuery } from "./useApi";

/* ---------- colours ---------- */

/**
 * The two groups: turquoise and pink, apart from each other, from the strip's five end colours and from
 * the markers, and readable on all three maps.
 */
const GROUP_COLOR: Record<Grp, string> = { A: "#40f0d0", B: "#ff5fd2" };
/**
 * One group of 8 users or fewer: each user gets their own colour, kept while they stay ticked. None is a
 * group's colour, none is white (a white box reads as unticked), none is the strip's green or red.
 */
const OWN_COLORS = ["#ff9a3c", "#c58cff", "#7d9bff", "#e8c37a", "#b8f2ff", "#ffd23f", "#c97b4a", "#9fe870"];
const OWN_MAX = OWN_COLORS.length;

/**
 * How a journey ended, five ways: a death in the colour of who ended it (a player in the human yellow, a
 * bot in the bot purple, the storm in its blue), and, inferred for the journeys with no death logged,
 * extracted (green), dropped off (red) and fell (white, the colour of the death glyph).
 */
type End5 = "byPlayer" | "byBot" | "byStorm" | "extracted" | "droppedOff" | "fell";
const END_COLOR: Record<End5, string> = { byPlayer: COLOR.human, byBot: COLOR.bot, byStorm: COLOR.storm, extracted: "#4fd66a", droppedOff: "#ff4d4d", fell: "#eceef5" };
const END_NAME: Record<End5, string> = {
  byPlayer: "Killed by a player",
  byBot: "Killed by a bot",
  byStorm: "Died in the storm",
  extracted: "Extracted",
  droppedOff: "Dropped off",
  fell: "Fell",
};
/** the inferred ends say they are inferred; a fall is the weakest inference, and says how sure */
const INFERRED_NOTE: Partial<Record<End5, string>> = {
  extracted: "inferred, not logged",
  droppedOff: "inferred, not logged",
  fell: `inferred, not logged · ${CONFIDENCE_WORDS.assumption.toLowerCase()}`,
};
function endOf(j: UserJourney): End5 {
  if (j.outcome === "killed_by_player") return "byPlayer";
  if (j.outcome === "killed_by_bot") return "byBot";
  if (j.outcome === "killed_by_storm") return "byStorm";
  return j.inferred === "extracted" ? "extracted" : j.inferred === "fell" ? "fell" : "droppedOff";
}
const endText = (e: End5) => (INFERRED_NOTE[e] ? `${END_NAME[e]} · ${INFERRED_NOTE[e]}` : END_NAME[e]);

/* ---------- the columns ---------- */

const jkey = (j: { matchId: string; j: number }) => `${j.matchId}.${j.j}`;
const avg = (u: User) => u.seconds / Math.max(1, u.matches);
const avgLoot = (u: User) => u.loot / Math.max(1, u.matches);

/**
 * A column of the table. One width, from `w` (or the person's resize), sets the <col>, so the heading
 * and every cell of a column share it; heading and cells also share one padding and one alignment, and
 * a right-aligned heading keeps its sort arrow on the left, so its label ends where the numbers end.
 */
interface Col {
  k: string;
  head: ReactNode;
  tip: string;
  w: number;
  min: number;
  align: "l" | "r";
  sort?: (u: User) => number | string;
  /** sorts oldest or smallest first on the first click */
  up?: boolean;
}
const pair = (a: ReactNode, b: ReactNode) => (
  <span className="hpair">
    {a}
    {b}
  </span>
);
/** the strip; it can move like any field column */
const STRIP: Col = { k: "strip", head: "Journeys", tip: "One block per match, oldest first", w: 140, min: 80, align: "l" };
/** the default order of the columns before Fell moved up beside the storm; a saved order equal to it was never a choice */
const OLD_ORDER = ["strip", "matches", "days", "kills", "time", "avgLoot", "loot", "first", "last", "byBot", "byPlayer", "byStorm", "extracted", "droppedOff", "fell", ...MAP_IDS.map((id) => `map:${id}`)].join();
/** User always comes first after the tick box */
const USER: Col = { k: "user", head: "User", tip: "User ID", w: 78, min: 64, align: "l", sort: (u) => u.id, up: true };
function fields(meta: Meta | null): Col[] {
  const num = (k: keyof User & string, head: ReactNode, tip: string, w: number, min = 44): Col => ({ k, head, tip, w, min, align: "r", sort: (u) => u[k] as number });
  const ends: Col[] = (
    [
      ["byBot", pair(<Glyph k="death" size={14} />, <Glyph k="b" size={14} />), 60],
      ["byPlayer", pair(<Glyph k="death" size={14} />, <Glyph k="h" size={14} />), 60],
      ["byStorm", pair(<Glyph k="death" size={14} />, <Glyph k="storm" size={14} />), 60],
      ["fell", pair(<Glyph k="death" size={14} />, <InfIcon id="likely_fall_death" size={16} color={END_COLOR.fell} />), 62],
      ["extracted", <InfIcon key="x" id="extracted" size={18} color={END_COLOR.extracted} />, 48],
      ["droppedOff", <InfIcon key="d" id="disappeared" size={18} color={END_COLOR.droppedOff} />, 48],
    ] as [End5, ReactNode, number][]
  ).map(([k, head, w]) => num(k, head, endText(k), w, 40));
  return [
    num("matches", "Matches", "Matches played", 80),
    num("days", "Days", "Days with a match", 60),
    num("kills", <Glyph k="kill" size={16} />, "Kills over every match", 50, 40),
    { k: "time", head: "Avg time", tip: "Average time in a match", w: 82, min: 56, align: "r", sort: avg },
    { k: "avgLoot", head: "Avg loot", tip: "Average loot in a match", w: 80, min: 56, align: "r", sort: avgLoot },
    num("loot", <Glyph k="loot" size={16} />, "Loot over every match", 54, 40),
    { k: "first", head: "First seen", tip: "Day of the first match", w: 90, min: 64, align: "r", sort: (u) => u.firstDay, up: true },
    { k: "last", head: "Last seen", tip: "Day of the last match", w: 86, min: 64, align: "r", sort: (u) => u.lastDay },
    ...ends,
    ...MAP_IDS.map(
      (id): Col => ({
        k: `map:${id}`,
        // eslint-disable-next-line @next/next/no-img-element
        head: <img className="mthumb" src={`/maps/thumb_${id}.webp`} alt={meta?.mapById[id].name ?? id} />,
        tip: `Matches on ${meta?.mapById[id].name ?? id}`,
        w: 50,
        min: 40,
        align: "r",
        sort: (u) => u.perMap[id] ?? 0,
      }),
    ),
  ];
}
/** a field's value as shown in its cell */
function cellOf(k: string, u: User): ReactNode {
  const n = (v: number) => (v ? v : <span className="zero">0</span>);
  switch (k) {
    case "time":
      return mmss(avg(u));
    case "avgLoot":
      return avgLoot(u).toFixed(1);
    case "first":
      return isoDay(u.firstDay);
    case "last":
      return isoDay(u.lastDay);
    case "matches":
    case "days":
    case "kills":
    case "loot":
      return u[k];
  }
  if (k.startsWith("map:")) return n(u.perMap[k.slice(4) as MapId] ?? 0);
  return n(u[k as End5]);
}
const W_TICK = 34;
/** above this many blocks a strip packs them tighter */
const DENSE = 18;

/** one block of the strip says when, where, how it ended and how long it lasted */
function blockTitle(j: UserJourney, meta: Meta | null) {
  return `${isoDay(j.day, true)} ${clockPHT(j.start)} · ${meta?.mapById[j.map]?.name ?? j.map} · ${endText(endOf(j))} · ${mmss(j.seconds)}`;
}

/**
 * One user: tick box, id, then the columns in their order (the strip is one of them). Clicks and hovers
 * are handled once by the table (data-u, data-k, data-open), so a row redraws only when its own props
 * change. Every cell's content is in a .cv span, which the alignment check measures.
 */
const UserRow = memo(function UserRow({
  u,
  js,
  color,
  drawn,
  cur,
  meta,
  cols,
  sticky,
}: {
  u: User;
  js: UserJourney[];
  color: string | null;
  drawn: Set<string> | null;
  /** the journey whose card is open, when it is this user's */
  cur: string | null;
  meta: Meta | null;
  cols: Col[];
  /** the left offset of the strip when it stays put, else null */
  sticky: number | null;
}) {
  const dense = js.length > DENSE;
  return (
    <tr data-u={u.id} className={`link${color ? " on" : ""}${cur ? " cur" : ""}`} style={color ? ({ "--tint": `color-mix(in oklab, ${color} 9%, transparent)` } as CSSProperties) : undefined}>
      <td className="ck s1">
        <input type="checkbox" checked={!!color} readOnly aria-label={`Tick user ${shortId(u.id)}`} style={color ? { accentColor: color } : undefined} />
      </td>
      <td className="l s2" data-c="user">
        <span className="cv mono uid" data-open="" title={`${u.id} · open the journey card`}>
          {shortId(u.id)}
        </span>
      </td>
      {cols.map((c) =>
        c.k === "strip" ? (
          <td key="strip" data-c="strip" className={`l${sticky != null ? " s3" : ""}`} style={sticky != null ? { left: sticky } : undefined}>
            <span className={`cv ustrip${dense ? " dense" : ""}`}>
              {js.map((j, i) => {
                const k = jkey(j);
                return (
                  <Fragment key={k}>
                    {i && j.day !== js[i - 1].day ? <b /> : null}
                    <i data-k={k} className={`${drawn && !drawn.has(k) ? "faded" : ""}${cur === k ? " focus" : ""}`} style={{ background: END_COLOR[endOf(j)] }} title={blockTitle(j, meta)} />
                  </Fragment>
                );
              })}
            </span>
          </td>
        ) : (
          <td key={c.k} data-c={c.k} className={c.align}>
            <span className="cv">{cellOf(c.k, u)}</span>
          </td>
        ),
      )}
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
/** while a card is open, everything but its journey goes on the map this faint, as one picture (the Map page's FADE) */
const FADE = 0.2;
/** width of the player card with its gap to the edge (see .ustage .jcard) */
const CARD_W = 452;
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

  /* ---------- the columns: order and widths, as the person left them ---------- */

  const allFields = useMemo(() => fields(meta), [meta]);
  const movable = useMemo(() => [STRIP, ...allFields], [allFields]);
  const cols = useMemo(() => {
    const byK = new Map(movable.map((c) => [c.k, c]));
    // the saved order first (only keys that exist), then any column it does not name, in its place
    // an order saved from before Fell moved up is the old default, not a choice: it gets the new default
    const saved = uv.order.join() === OLD_ORDER ? [] : uv.order;
    const out = saved.filter((k, i, a) => byK.has(k) && a.indexOf(k) === i).map((k) => byK.get(k)!);
    for (const c of movable) if (!out.includes(c)) out.splice(Math.min(out.length, movable.indexOf(c)), 0, c);
    return out;
  }, [movable, uv.order]);
  const widthOf = useCallback((c: Col) => Math.max(c.min, Math.round(uv.widths[c.k] ?? c.w)), [uv.widths]);
  const userW = widthOf(USER);

  /* ---------- the table's rows ---------- */

  const firstStart = useCallback((u: User) => byUser.get(u.id)?.[0]?.start ?? 0, [byUser]);
  const { query, only, groups, sort } = uv;
  /** the table's order, also the order the card steps through the ticked users in */
  const compare = useMemo(() => {
    const key = (sort.k === "user" ? USER : (allFields.find((c) => c.k === sort.k) ?? allFields[0])).sort!;
    return (x: User, y: User) => {
      const a = key(x),
        b = key(y);
      const d = typeof a === "string" ? a.localeCompare(b as string) : a - (b as number);
      return d * sort.dir || firstStart(x) - firstStart(y) || x.id.localeCompare(y.id);
    };
  }, [sort, allFields, firstStart]);
  const rows = useMemo(() => {
    if (!users) return [];
    const list = only ? users.filter((u) => groups[u.id]) : users.filter((u) => passesQuery(query, u));
    return list.sort(compare);
  }, [users, query, only, groups, compare]);
  /** the condition just added: its value box takes the focus */
  const [fresh, setFresh] = useState<number | null>(null);

  // Only the rows in view (and a margin) are in the page: at a month's 1,500 users every row has many
  // cells, and putting them all in the page made clearing a filter take a second. Rows have one height.
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, h: 900, rowH: 33, w: 0, more: false });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const tr = el.querySelector<HTMLElement>("tbody tr[data-u]");
    const rowH = tr ? tr.getBoundingClientRect().height || 33 : 33;
    // more columns hidden to the right: the edge shows a shadow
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

  /* ---------- the card: a journey, and stepping through users and their journeys ---------- */

  /** the journey whose card is open: a user's journey, or (from the card's own links) another player of that match */
  const [card, setCard] = useState<{ matchId: string; j: number; t: number } | null>(null);
  const cardKey = card ? `${card.matchId}.${card.j}` : null;
  const cardJ = cardKey ? (byKey.get(cardKey) ?? null) : null;
  /** a user's journeys the card steps through: every one, or only the first or last, as the map draws */
  const stepList = useCallback(
    (user: string) => {
      const l = byUser.get(user) ?? [];
      return uv.mode === "all" || !l.length ? l : [uv.mode === "first" ? l[0] : l[l.length - 1]];
    },
    [byUser, uv.mode],
  );
  /** the ticked users in the table's order */
  const tickedOrder = useMemo(() => (users ? users.filter((u) => groups[u.id]).sort(compare) : []), [users, groups, compare]);
  const openOn = useCallback((j: UserJourney | null | undefined) => setCard(j ? { matchId: j.matchId, j: j.j, t: 0 } : null), []);
  const cardUser = cardJ?.user ?? null;
  const userIdx = cardUser ? tickedOrder.findIndex((u) => u.id === cardUser) : -1;
  const jList = useMemo(() => (cardUser ? stepList(cardUser) : []), [cardUser, stepList]);
  const jIdx = cardKey ? jList.findIndex((j) => jkey(j) === cardKey) : -1;
  const stepUser = useCallback(
    (d: 1 | -1) => {
      const n = tickedOrder.length;
      if (!n) return;
      const i = userIdx < 0 ? (d > 0 ? 0 : n - 1) : (userIdx + d + n) % n;
      openOn(stepList(tickedOrder[i].id)[0]);
    },
    [tickedOrder, userIdx, stepList, openOn],
  );
  const stepJourney = useCallback(
    (d: 1 | -1) => {
      const n = jList.length;
      if (!n) return;
      openOn(jList[jIdx < 0 ? (d > 0 ? 0 : n - 1) : (jIdx + d + n) % n]);
    },
    [jList, jIdx, openOn],
  );
  const steps: Step[] = cardJ ? [{ what: "user", index: userIdx, total: tickedOrder.length, go: stepUser, icon: <Glyph k="h" size={14} mono /> }] : [];
  const journeyStep: Step | undefined = cardJ ? { what: "journey", index: jIdx, total: jList.length, go: stepJourney, icon: <ViewIcon k="routes" className="jc-sicon" /> } : undefined;
  const cardGroup = cardUser ? uv.groups[cardUser] : undefined;

  /* ---------- what goes on the map ---------- */

  /** each ticked user's journeys, all of them or only the first or the last */
  const chosen = useMemo(() => {
    const out: UserJourney[] = [];
    for (const id of ticked) out.push(...stepList(id));
    return out;
  }, [ticked, stepList]);
  const perMap = useMemo(() => {
    const n = Object.fromEntries(MAP_IDS.map((id) => [id, 0])) as Record<MapId, number>;
    for (const j of chosen) n[j.map]++;
    return n;
  }, [chosen]);
  const most = MAP_IDS.reduce((a, b) => (perMap[b] > perMap[a] ? b : a), MAP_IDS[0]);
  const cardMatch = card && meta ? meta.byId.get(card.matchId) : undefined;
  // the card's journey decides the map: stepping to a journey on another map switches it
  const map: MapId = cardMatch ? cardMatch.map : uv.map && perMap[uv.map] ? uv.map : chosen.length ? most : (uv.map ?? MAP_IDS[0]);
  const onMap = useMemo(() => chosen.filter((j) => j.map === map), [chosen, map]);
  const wanted = useMemo(() => new Set(onMap.map(jkey)), [onMap]);
  const pick = meta && onMap.length ? pickFor(meta, map, onMap) : "";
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

  /* ---------- the card's match ---------- */

  const cardOn = !!cardMatch && cardMatch.map === map;
  const cardQ = useQuery<ApiMatch>(cardOn && v != null ? matchUrl(card!.matchId, v) : null, () => getMatch(card!.matchId, v!));
  const sel = useMemo(() => {
    if (!card || !cardOn || !cardMatch || !cardQ.data || cardQ.data.match.id !== card.matchId) return null;
    const md = once(cardQ.data, () => matchDataOf(cardQ.data!, cardMatch.k, true));
    const j = md.journeys.find((x) => x.j === card.j);
    if (!j) return null;
    const events = md.events.filter((e) => e.j === card.j).sort((a, b) => RANK[a.g] - RANK[b.g]);
    // the match's inferred items, for the card's note on a fight whose other side has no file (as on the Map page)
    const inf = once(cardQ.data.inferred, () => matchInferredOf(cardMatch.map, card.matchId, cardMatch.k, cardQ.data!.inferred, null));
    return { j, events, peers: md.journeys, match: cardMatch, t: card.t, path: pathOf(j.segs), key: `${card.matchId}.${card.j}`, inf };
  }, [card, cardOn, cardMatch, cardQ.data]);
  // the next journey's match loads while the last card stays, dimmed
  const [held, setHeld] = useState(sel);
  if (sel && sel !== held) setHeld(sel);
  if (!card && held) setHeld(null);
  const shownCard = sel ?? (cardOn ? held : null);
  // prefetch the matches one step away, so stepping is quick
  useEffect(() => {
    if (v == null || !cardJ) return;
    for (const d of [1, -1]) {
      const n = jList.length;
      if (n > 1) prefetchMatch(jList[(jIdx + d + n) % n].matchId, v);
    }
  }, [cardJ, jList, jIdx, v]);

  /* ---------- the map ---------- */

  const mapMeta = apiMeta.data?.maps.find((m) => m.id === map);
  const [canvasRef, mv] = useMapView(mapMeta || meta ? map : null, mapMeta?.scale ?? meta?.mapById[map]?.scale ?? 1000);
  const hot = useRef<Hot | null>(null);
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const restLayer = useRef<HTMLCanvasElement | null>(null);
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
    const keys = new Set(drawn.map((d) => d.key));
    /** a journey pointed at in the strip that is not drawn points at its user instead (worked out once per hover, not per journey) */
    const isHot = (d: Drawn, h: Hot) => (h.key && keys.has(h.key) ? d.key === h.key : d.uj.user === h.user);
    const draw = (real: CanvasRenderingContext2D, m: MapView) => {
      if (!drawn.length && !sel) return;
      // While a card is open, everything else is painted on a layer of its own and put on the map faint,
      // as one picture, and the card's journey goes on top: the Map page's way with its selected player.
      let ctx = real;
      if (sel) {
        const cv = restLayer.current || (restLayer.current = document.createElement("canvas"));
        if (cv.width !== real.canvas.width || cv.height !== real.canvas.height) {
          cv.width = real.canvas.width;
          cv.height = real.canvas.height;
        }
        ctx = cv.getContext("2d")!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
      }
      const h = sel ? null : hot.current;
      const lit = h && ((h.key && keys.has(h.key)) || drawn.some((d) => d.uj.user === h.user)) ? h : null;
      // fewer routes are drawn stronger; zooming in makes crowded routes stronger too
      const strength = (n: number) => (n <= 8 ? 0.95 : Math.min(0.85, Math.max(0.28, 14 / n) + m.zoom * 0.05));
      const alpha = (d: Drawn) => (lit ? (isHot(d, lit) ? 1 : DIMMED) : strength(perColor.get(d.color)!));
      const order = lit ? [...byCount.filter((d) => !isHot(d, lit)), ...byCount.filter((d) => isHot(d, lit))] : byCount;
      const route = (c: CanvasRenderingContext2D, path: Path2D, color: string, a: number, w: number, edge = 2, edgeA = 0.7) => {
        c.save();
        c.translate(m.X(0), m.Y(0));
        c.scale(m.k, m.k);
        c.lineJoin = "round";
        c.lineCap = "round";
        // a dark edge under the colour, so a route reads on every map
        c.globalAlpha = a * edgeA;
        c.strokeStyle = "#000";
        c.lineWidth = (w + edge) / m.k;
        c.stroke(path);
        c.globalAlpha = a;
        c.strokeStyle = color;
        c.lineWidth = w / m.k;
        c.stroke(path);
        c.restore();
      };
      for (const d of order) if (d.path && d.key !== sel?.key) route(ctx, d.path, d.color, alpha(d), lit && isHot(d, lit) ? 2.6 : many <= 8 ? 2 : 1.5);
      // many journeys: smaller markers, so the routes still read
      const size = markSize(m) * (many > 20 ? 0.7 : 1);
      const vis = m.visible();
      const pad = size / m.k;
      const off = (u: number, v: number) => u < vis.u0 - pad || u > vis.u1 + pad || v < vis.v0 - pad || v > vis.v1 + pad;
      const put = (c: CanvasRenderingContext2D, k: Parameters<typeof edgeSprite>[0], color: string, u: number, v: number, s: number) => {
        if (!off(u, v)) c.drawImage(edgeSprite(k, color), m.X(u) - s / 2, m.Y(v) - s / 2, s, s);
      };
      for (const d of order) {
        if (d.key === sel?.key) continue;
        ctx.globalAlpha = lit ? alpha(d) : Math.max(0.55, strength(perColor.get(d.color)!));
        for (const e of d.ev) put(ctx, e.g, d.color, e.u, e.v, e.g === "loot" ? size * 0.75 : size);
        if (d.end) {
          put(ctx, "first", d.color, d.end.fu, d.end.fv, size);
          if (!d.end.died) put(ctx, "last", d.color, d.end.endU, d.end.endV, size);
          else if (marks.death) put(ctx, d.end.died === 2 ? "storm" : "death", d.color, d.end.endU, d.end.endV, size);
        }
      }
      ctx.globalAlpha = 1;
      if (sel) {
        // the rest goes on the map faint, as one picture; then the card's journey, raised with a dark edge
        real.save();
        real.setTransform(1, 0, 0, 1, 0, 0);
        real.globalAlpha = FADE;
        real.drawImage(ctx.canvas, 0, 0);
        real.restore();
        const mine = drawn.find((d) => d.key === sel.key);
        const color = mine?.color ?? colorOf(cardJ?.user ?? "") ?? "#eceef5";
        route(real, sel.path, color, 1, 3, 2.6, 0.85);
        const s = Math.max(22, markSize(m) * 1.15);
        for (const e of sel.events) if ((e.g === "kill" && marks.kill) || (e.g === "loot" && marks.loot)) put(real, e.g, color, e.u, e.v, e.g === "loot" ? s * 0.8 : s);
        put(real, "first", color, sel.j.fu, sel.j.fv, s);
        if (!sel.j.died) put(real, "last", color, sel.j.endU, sel.j.endV, s);
        else if (marks.death) put(real, sel.j.died === 2 ? "storm" : "death", color, sel.j.endU, sel.j.endV, s);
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
  }, [mv, drawn, sel, meta, map, v, markDom, marks, cardJ, colorOf]);

  // Esc closes the card; with the card open, left and right step through the user's journeys, up and down through the users
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (document.querySelector(".overlay, .cal, .menu") || (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable))) return;
      if (!card) return;
      if (e.key === "Escape") setCard(null);
      else if (!cardJ) return;
      else if (e.key === "ArrowRight") stepJourney(1);
      else if (e.key === "ArrowLeft") stepJourney(-1);
      else if (e.key === "ArrowDown") stepUser(1);
      else if (e.key === "ArrowUp") stepUser(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [card, cardJ, stepJourney, stepUser]);

  /* ---------- the table's clicks and hovers, in one place ---------- */

  const onTableClick = (e: ReactMouseEvent) => {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>("tr[data-u]");
    if (!row) return;
    const blk = t.closest<HTMLElement>("[data-k]");
    // a block opens the card on that journey; the open one again closes it
    if (blk) {
      const j = byKey.get(blk.dataset.k!);
      if (j) openOn(cardKey === jkey(j) ? null : j);
      return;
    }
    // the user id opens the card on that user's first journey (of All, First or Last)
    if (t.closest("[data-open]")) {
      openOn(stepList(row.dataset.u!)[0]);
      return;
    }
    tick(row.dataset.u!);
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

  /* ---------- the headings: sort on a click, move on a drag, resize at the edge ---------- */

  const sortBy = (k: string, up?: boolean) => setUsers({ sort: { k, dir: uv.sort.k === k ? -uv.sort.dir : up ? 1 : -1 } });
  const headRow = useRef<HTMLTableRowElement>(null);
  /** a heading being moved: its column, and the x of the edge it would land at, from the table's left */
  const [drag, setDrag] = useState<{ k: string; line: number } | null>(null);
  const dragged = useRef(false);
  /** where a column dropped at screen x lands among the moving columns: the index it would take */
  const dropAt = (x: number, k: string) => {
    const ths = [...(headRow.current?.querySelectorAll<HTMLElement>("th[data-move]") ?? [])].filter((th) => th.dataset.c !== k);
    let i = 0;
    ths.forEach((th, n) => {
      const r = th.getBoundingClientRect();
      if (x > r.left + r.width / 2) i = n + 1;
    });
    const box = scroller.current?.getBoundingClientRect();
    const edge = i < ths.length ? ths[i].getBoundingClientRect().left : (ths[ths.length - 1]?.getBoundingClientRect().right ?? 0);
    return { i, line: edge - (box?.left ?? 0) };
  };
  const startMove = (e: ReactPointerEvent, k: string) => {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      if (!dragged.current && Math.abs(ev.clientX - x0) < 6) return;
      dragged.current = true;
      setDrag({ k, line: dropAt(ev.clientX, k).line });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragged.current) return;
      const keys = cols.map((c) => c.k).filter((x) => x !== k);
      keys.splice(dropAt(ev.clientX, k).i, 0, k);
      setUsers({ order: keys });
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const startResize = (e: ReactPointerEvent, c: Col) => {
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX,
      w0 = widthOf(c);
    const move = (ev: PointerEvent) => setUsers((s) => ({ widths: { ...s.widths, [c.k]: Math.max(c.min, Math.min(600, Math.round(w0 + ev.clientX - x0))) } }));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const resetWidth = (c: Col) =>
    setUsers((s) => {
      const widths = { ...s.widths };
      delete widths[c.k];
      return { widths };
    });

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
  const shownN = rows.length;
  const panel = uv.panel;

  // Widths. Every column keeps its width (natural, or as resized) and the table scrolls sideways when they
  // do not fit. The strip stays put beside User when it is the first column after it; then, in the split
  // view, it widens so the part that scrolls shows whole columns, and wherever there is room to spare it
  // takes that room rather than leave a gap.
  const stripFirst = cols[0]?.k === "strip";
  const base = cols.map((c) => widthOf(c));
  const total = W_TICK + userW + base.reduce((a, b) => a + b, 0);
  const si = cols.findIndex((c) => c.k === "strip");
  const width = [...base];
  if (view.w && si >= 0) {
    let extra = Math.max(0, view.w - total);
    if (panel !== "full" && stripFirst) {
      const avail = view.w - W_TICK - userW;
      let shown = 0;
      for (let i = 1; i < cols.length; i++) {
        if (avail - shown - base[i] < base[0]) break;
        shown += base[i];
      }
      extra = Math.max(extra, avail - shown - base[0]);
      if (shown + base[0] + extra > avail && shown < total) extra = Math.max(0, avail - shown - base[0]);
    }
    width[si] = base[si] + extra;
  }
  const tableW = W_TICK + userW + width.reduce((a, b) => a + b, 0);
  useEffect(measure, [measure, tableW, panel, rows.length]);
  const stickyLeft = stripFirst ? W_TICK + userW : null;
  const skeleton: SkelCell[] = useMemo(
    () => [{ bars: [[14, 14]] }, { bars: [60] }, ...cols.map((c): SkelCell => (c.k === "strip" ? { bars: [[90, 12]] } : { right: true, bars: [16] }))],
    [cols],
  );
  const heading = (c: Col, i: number | null) => {
    const sorted = uv.sort.k === c.k;
    const arrow = <i>{sorted ? (uv.sort.dir > 0 ? "↑" : "↓") : ""}</i>;
    const label = <span className="hv">{c.head}</span>;
    const isStrip = c.k === "strip";
    return (
      <th
        key={c.k}
        data-c={c.k}
        data-move={i != null ? "" : undefined}
        className={`${c.align}${c.k === "user" ? " s2" : ""}${isStrip && stickyLeft != null ? " s3" : ""}${drag?.k === c.k ? " moving" : ""}`}
        style={isStrip && stickyLeft != null ? { left: stickyLeft } : undefined}
        aria-sort={sorted ? (uv.sort.dir > 0 ? "ascending" : "descending") : "none"}
      >
        <button
          className="thsort"
          title={c.tip}
          aria-label={c.tip}
          onPointerDown={i != null ? (e) => startMove(e, c.k) : undefined}
          onClick={() => {
            // a drag moved the column: no sort
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            if (c.sort) sortBy(c.k, c.up);
          }}
        >
          {c.align === "r" ? arrow : null}
          {label}
          {c.align === "l" && c.sort ? arrow : null}
        </button>
        <span className="rz" role="separator" aria-label={`Resize ${typeof c.head === "string" ? c.head : c.tip}`} title="Drag to resize · double-click to reset" onPointerDown={(e) => startResize(e, c)} onDoubleClick={() => resetWidth(c)} />
      </th>
    );
  };
  /** where the moved column would land: a line at that edge */
  const dropX = drag ? drag.line : null;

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
              <table style={{ width: tableW }}>
                <colgroup>
                  <col style={{ width: W_TICK }} />
                  <col style={{ width: userW }} />
                  {cols.map((c, i) => (
                    <col key={c.k} style={{ width: width[i] }} />
                  ))}
                </colgroup>
                <thead>
                  <tr ref={headRow}>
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
                    {heading(USER, null)}
                    {cols.map((c, i) => heading(c, i))}
                  </tr>
                </thead>
                <tbody ref={tableRef} onClick={onTableClick} onMouseOver={onTableOver} onMouseLeave={onTableLeave}>
                  {users && byUser.size && first > 0 ? <tr className="gap" style={{ height: first * view.rowH }} aria-hidden="true" /> : null}
                  {users && byUser.size
                    ? rows.slice(first, last).map((u) => {
                        const color = colorOf(u.id);
                        return <UserRow key={u.id} u={u} js={byUser.get(u.id) ?? []} color={color} drawn={color ? drawnKeys : null} cur={cardUser === u.id ? cardKey : null} meta={meta} cols={cols} sticky={stickyLeft} />;
                      })
                    : null}
                  {users && byUser.size && last < rows.length ? <tr className="gap" style={{ height: (rows.length - last) * view.rowH }} aria-hidden="true" /> : null}
                  {users && byUser.size && !rows.length ? (
                    <tr>
                      <td colSpan={2 + cols.length} className="empty">
                        {uv.only ? "No user is ticked." : "No user fits these filters."}
                      </td>
                    </tr>
                  ) : null}
                  {(usersQ.loading || journeysQ.loading) && !usersQ.error && !journeysQ.error ? <SkeletonRows cells={skeleton} rows={14} label="Loading the users" /> : null}
                  {usersQ.error || journeysQ.error ? (
                    <tr>
                      <td colSpan={2 + cols.length} className="errcell">
                        {usersQ.error ? <LoadError what="The users" error={usersQ.error} onRetry={usersQ.retry} /> : <LoadError what="The journeys" error={journeysQ.error!} onRetry={journeysQ.retry} />}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {dropX != null ? <i className="udrop" style={{ left: dropX }} /> : null}
          </div>
        </div>
      </div>
      <div className="stage ustage" aria-busy={firstLoad}>
        <canvas ref={canvasRef} aria-label="Map" />
        <RefreshBar on={refreshing} label="Loading the journeys" />
        {!ticked.length && !card ? <div className="hint uhint">Tick users to see their journeys</div> : null}
        {fails.length ? <LoadError what={fails[0].what} error={fails[0].error} onRetry={() => fails.forEach((f) => f.retry())} boxed /> : null}
        {tip ? (
          <div className="maptip" style={{ left: tip.x, top: tip.y }}>
            {tip.title ? <p className="t14">{tip.title}</p> : null}
            <p className="t12">{tip.line}</p>
          </div>
        ) : null}
        {shownCard ? (
          <PlayerCard
            j={shownCard.j}
            events={shownCard.events}
            match={shownCard.match}
            peers={shownCard.peers}
            onPick={(j, t) => setCard({ matchId: shownCard.match.id, j, t })}
            onShowRoute={() => fitTo(boxOf(shownCard.j.segs, [[shownCard.j.fu, shownCard.j.fv], [shownCard.j.endU, shownCard.j.endV]]))}
            steps={steps}
            below={journeyStep}
            mark={
              cardGroup ? (
                <span className="jc-grp" title={`Group ${cardGroup}`}>
                  <i style={{ background: GROUP_COLOR[cardGroup] }} />
                  {cardGroup}
                </span>
              ) : null
            }
            waiting={shownCard !== sel}
            noteFor={(e) => untrackedNote(shownCard.inf, e)}
            endNote={cardJ && cardJ.inferred !== "none" ? `${END_NAME[endOf(cardJ)]} (${INFERRED_NOTE[endOf(cardJ)]})` : null}
            onLive={() => router.push(`/matches/${shownCard.match.id}/live-map?t=${Math.max(0, shownCard.t - 3)}&p=${shownCard.j.j}&track=1`)}
            onClose={() => setCard(null)}
          />
        ) : cardOn ? (
          <PlayerCardWaiting onClose={() => setCard(null)} label="Loading the selected player" />
        ) : null}
        <ZoomButtons mv={mv} />
        {ticked.length || card ? (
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
            <button
              className={`umark${card ? " lit" : ""}`}
              aria-pressed={!!card}
              aria-label="Journey card"
              title="Journey card"
              disabled={!tickedOrder.length && !card}
              onClick={() => (card ? setCard(null) : openOn(tickedOrder[0] ? stepList(tickedOrder[0].id)[0] : null))}
            >
              <QueueListIcon />
            </button>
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
