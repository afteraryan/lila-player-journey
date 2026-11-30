"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { CheckIcon, LinkIcon } from "@heroicons/react/20/solid";
import { getMatch, getMeta, matchUrl, prefetchMatch, versionOf, type ApiMatch } from "@/lib/api";
import { clockPHT, dayLabel, MAP_IDS, matchDataOf, mmss, shortId, type MapId } from "@/lib/data";
import { endsOf, eventsOf, routesOf, type ApiEvents, type ApiJourneys, type ApiPaths } from "@/lib/mapdata";
import { edgeSprite, markSize } from "@/lib/markers";
import type { MapView } from "@/lib/mapview";
import { loadSaved, setUsers, useView, type Grp } from "@/lib/store";
import { decodeView, encodeView, isDefaultView, linkSelects, VIEW_HASH, type LinkView } from "@/lib/userlink";
import { passesQuery } from "@/lib/userquery";
import { inShow, showsAll } from "@/lib/usershow";
import { getAllUsers, getUserJourneys, pickedEvents, pickedJourneys, pickedPaths, pickFor, userJourneysKey, userJourneysOf, usersKey, usersOf, type User, type UserJourney } from "@/lib/users";
import { Glyph, ViewIcon } from "./Glyph";
import { LoadError, LoadPill, RefreshBar, SkeletonRows, type SkelCell } from "./Loading";
import PlayerCard, { PlayerCardWaiting, type Step } from "./PlayerCard";
import QueryBuilder from "./QueryBuilder";
import { useMapView, ZoomButtons } from "./Stage";
import { PanelEdge, useMetaQuery } from "./ui";
import { useQuery } from "./useApi";

import { END_NAME, endOf, GROUP_COLOR, INFERRED_NOTE, NEUTRAL } from "./users/colors";
import { fields, jkey, OLD_ORDER, STRIP, USER, W_TICK, type Col } from "./users/columns";
import { boxOf, CARD_W, DIMMED, FADE, once, pathOf, RANK, ROUTE_REACH, routeDist2, WHAT, type Drawn, type Hot } from "./users/drawing";
import { MapToolbar } from "./users/MapToolbar";
import { CompareBar, ShowMenu } from "./users/RowBar";
import { SummaryFoot } from "./users/SummaryBar";
import { UserRow } from "./users/UserRow";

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

  // a selection is neutral: a selected user takes a group's colour only when put in group A or B by hand
  const pickedSet = useMemo(() => new Set(uv.picked), [uv.picked]);
  const count = { A: 0, B: 0 };
  for (const g of Object.values(uv.groups)) count[g]++;
  /** the users on the map: those in a group, then those selected */
  const mapped = useMemo(() => [...new Set([...Object.keys(uv.groups), ...uv.picked])], [uv.groups, uv.picked]);
  const colorOf = useCallback((id: string): string | null => {
    const g = uv.groups[id];
    return g ? GROUP_COLOR[g] : pickedSet.has(id) ? NEUTRAL : null;
  }, [uv.groups, pickedSet]);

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
  const { query, show, groups, sort } = uv;
  /** the table's order, also the order the card steps through the selected and grouped users in */
  const compare = useMemo(() => {
    const key = (sort.k === "user" ? USER : (allFields.find((c) => c.k === sort.k) ?? allFields[0])).sort!;
    return (x: User, y: User) => {
      const a = key(x),
        b = key(y);
      const d = typeof a === "string" ? a.localeCompare(b as string) : a - (b as number);
      return d * sort.dir || firstStart(x) - firstStart(y) || x.id.localeCompare(y.id);
    };
  }, [sort, allFields, firstStart]);
  /** the users that pass the filters; the table shows those of them in what the eye menu ticks */
  const passing = useMemo(() => (users ? users.filter((u) => passesQuery(query, u)) : []), [users, query]);
  const rows = useMemo(() => passing.filter((u) => inShow(show, pickedSet.has(u.id), groups[u.id])).sort(compare), [passing, show, groups, pickedSet, compare]);
  /** the eye menu's counts: the users that pass the filters, and of them the selected ones and each group's */
  const showCounts = useMemo(() => {
    const n = { all: passing.length, picked: 0, A: 0, B: 0 };
    for (const u of passing) {
      if (pickedSet.has(u.id)) n.picked++;
      const g = groups[u.id];
      if (g) n[g]++;
    }
    return n;
  }, [passing, pickedSet, groups]);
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
  // a new query, a new choice in the eye menu or sort starts at the top; the first row is also kept within the rows,
  // so a scroll position from a longer list never shows an empty table
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = 0;
    measure();
  }, [query, show, sort, measure]);
  const first = Math.min(Math.max(0, Math.floor(view.top / view.rowH) - MARGIN), Math.max(0, rows.length - Math.ceil(view.h / view.rowH) - MARGIN));
  const last = Math.min(rows.length, Math.ceil((view.top + view.h) / view.rowH) + MARGIN);
  // the summary bar (SummaryFoot) sits at the foot of the box even when the rows are fewer than fill it:
  // an empty row takes the room between them (the heading is 36 px high, the bar 40 and its line)
  const FOOT_H = 41;
  const fill = Math.max(0, Math.floor(view.h - 36 - FOOT_H - Math.max(1, rows.length) * view.rowH));

  /** a click on a row selects the user; a second click takes them out of the selection (their group stays) */
  const toggle = useCallback((id: string) => setUsers((s) => ({ picked: s.picked.includes(id) ? s.picked.filter((x) => x !== id) : [...s.picked, id] })), []);
  const pickedRows = rows.filter((u) => pickedSet.has(u.id)).length;
  const allPicked = rows.length > 0 && pickedRows === rows.length;
  /** the header box: selects every row in the list, or, when all are selected, takes them out of the selection */
  const pickAll = () =>
    setUsers((s) => {
      if (allPicked) {
        const ids = new Set(rows.map((u) => u.id));
        return { picked: s.picked.filter((id) => !ids.has(id)) };
      }
      const have = new Set(s.picked);
      return { picked: [...s.picked, ...rows.map((u) => u.id).filter((id) => !have.has(id))] };
    });
  /** "Add to A" or "Add to B": the selected users go into that group (out of the other one) and stay selected */
  const putIn = (g: Grp) =>
    setUsers((s) => {
      if (!s.picked.length) return {};
      const groups = { ...s.groups };
      for (const id of s.picked) groups[id] = g;
      return { groups };
    });
  /** "No group": the selected users leave their group and stay selected */
  const unGroup = () =>
    setUsers((s) => {
      const groups = { ...s.groups };
      for (const id of s.picked) delete groups[id];
      return { groups };
    });
  const pickedGrouped = uv.picked.some((id) => uv.groups[id]);
  const nPicked = uv.picked.length;
  const clearGroup = (g: Grp) => setUsers((s) => ({ groups: Object.fromEntries(Object.entries(s.groups).filter(([, x]) => x !== g)) }));

  // The row above the table stays on one line: when its parts do not fit, it compacts one step at a time
  // (styles/23-users-page.css, data-fit). Set on the element directly, as a measure of the drawn row, after
  // each change of what it holds and of its width.
  const barRef = useRef<HTMLDivElement>(null);
  const fitText = `${uv.compare}|${nPicked}|${count.A}|${count.B}|${pickedGrouped}|${showsAll(show) ? "" : JSON.stringify(show)}`;
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const fit = () => {
      el.removeAttribute("data-fit");
      for (let n = 1; n <= 4 && el.scrollWidth > el.clientWidth; n++) el.dataset.fit = String(n);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitText]);

  /* ---------- the card's journey ---------- */

  /** the journey whose card is open: a user's journey, or (from the card's own links) another player of that match */
  const [card, setCard] = useState<{ matchId: string; j: number; t: number } | null>(null);
  /**
   * A link just opened: the card it asks for, and the selection and groups it put in the store, so the
   * card opens once the page shows that view and the journeys are here (see below)
   */
  const [want, setWant] = useState<{ card: LinkView["card"]; picked: string[]; groups: Record<string, Grp> } | null>(null);
  const cardKey = card ? `${card.matchId}.${card.j}` : null;
  const cardJ = cardKey ? (byKey.get(cardKey) ?? null) : null;
  /** a user's journeys as the map draws them: every one, or only the first or last */
  const stepList = useCallback(
    (user: string) => {
      const l = byUser.get(user) ?? [];
      return uv.mode === "all" || !l.length ? l : [uv.mode === "first" ? l[0] : l[l.length - 1]];
    },
    [byUser, uv.mode],
  );
  const cardUser = cardJ?.user ?? null;
  const cardGroup = cardUser ? uv.groups[cardUser] : undefined;

  /* ---------- what goes on the map ---------- */

  /** each selected and grouped user's journeys, all of them or only the first or the last */
  const chosen = useMemo(() => {
    const out: UserJourney[] = [];
    for (const id of mapped) out.push(...stepList(id));
    return out;
  }, [mapped, stepList]);
  const perMap = useMemo(() => {
    const n = Object.fromEntries(MAP_IDS.map((id) => [id, 0])) as Record<MapId, number>;
    for (const j of chosen) n[j.map]++;
    return n;
  }, [chosen]);
  const most = MAP_IDS.reduce((a, b) => (perMap[b] > perMap[a] ? b : a), MAP_IDS[0]);
  const cardMatch = card && meta ? meta.byId.get(card.matchId) : undefined;
  // the card is always on the map shown: stepping stays on this map, and a click in the table that opens
  // a journey of another map makes that map the chosen one (openOn)
  const map: MapId = cardMatch ? cardMatch.map : uv.map && perMap[uv.map] ? uv.map : chosen.length ? most : (uv.map ?? MAP_IDS[0]);

  /* ---------- stepping the card through users and their journeys, on the map shown ---------- */

  /** a user's journeys the card steps through: those of stepList on the map shown */
  const mapList = useCallback((user: string) => stepList(user).filter((j) => j.map === map), [stepList, map]);
  /** the selected and grouped users with a journey on the map shown, in the table's order */
  const usersOnMap = useMemo(() => (users ? users.filter((u) => (groups[u.id] || pickedSet.has(u.id)) && mapList(u.id).length).sort(compare) : []), [users, groups, pickedSet, mapList, compare]);
  /** opens the card on a journey; one on another map (only from a click in the table) makes that map the chosen one */
  const openOn = useCallback(
    (j: UserJourney | null | undefined) => {
      setCard(j ? { matchId: j.matchId, j: j.j, t: 0 } : null);
      if (j && j.map !== map) setUsers({ map: j.map });
    },
    [map],
  );
  // The card a link asks for opens on its journey, or, for a link from before the card was in links or
  // one whose journey is gone, on the first selected or grouped user's first journey on the map shown
  // (what the card button in the map bar does). A selection or groups changed since the link was read
  // (they are other arrays then) mean the person has moved on: nothing opens.
  if (want && (uv.picked !== want.picked || uv.groups !== want.groups)) setWant(null);
  else if (want && users && byUser.size && meta) {
    const asked = want.card && want.card !== "first" ? byKey.get(`${want.card.matchId}.${want.card.j}`) : undefined;
    const j = want.card === null ? null : (asked ?? (usersOnMap[0] ? mapList(usersOnMap[0].id)[0] : null));
    setWant(null);
    setCard(j ? { matchId: j.matchId, j: j.j, t: 0 } : null);
  }
  const userIdx = cardUser ? usersOnMap.findIndex((u) => u.id === cardUser) : -1;
  const jList = useMemo(() => (cardUser ? mapList(cardUser) : []), [cardUser, mapList]);
  const jIdx = cardKey ? jList.findIndex((j) => jkey(j) === cardKey) : -1;
  const stepUser = useCallback(
    (d: 1 | -1) => {
      const n = usersOnMap.length;
      if (!n) return;
      const i = userIdx < 0 ? (d > 0 ? 0 : n - 1) : (userIdx + d + n) % n;
      openOn(mapList(usersOnMap[i].id)[0]);
    },
    [usersOnMap, userIdx, mapList, openOn],
  );
  const stepJourney = useCallback(
    (d: 1 | -1) => {
      const n = jList.length;
      if (!n) return;
      openOn(jList[jIdx < 0 ? (d > 0 ? 0 : n - 1) : (jIdx + d + n) % n]);
    },
    [jList, jIdx, openOn],
  );
  const steps: Step[] = cardJ ? [{ what: "user", index: userIdx, total: usersOnMap.length, go: stepUser, icon: <Glyph k="h" size={14} mono /> }] : [];
  const journeyStep: Step | undefined = cardJ ? { what: "journey", index: jIdx, total: jList.length, go: stepJourney, icon: <ViewIcon k="routes" className="jc-sicon" /> } : undefined;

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
        out.set(key, (d = { key, uj, m, color: colorOf(uj.user) ?? NEUTRAL, route: null, path: null, box: null, end: null, ev: [] }));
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
  }, [meta, map, wanted, byKey, colorOf, pathsQ.data, endsQ.data, evQ.data, marks]);

  /* ---------- the card's match ---------- */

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
    // the user id opens the card on that user's first journey (of All, First or Last) on the map shown,
    // or, with none there, on their first journey on another map
    if (t.closest("[data-open]")) {
      const id = row.dataset.u!;
      openOn(mapList(id)[0] ?? stepList(id)[0]);
      return;
    }
    toggle(row.dataset.u!);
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

  /* ---------- a link to this view: the address always carries it, and is read when it changes ---------- */

  const allIds = useMemo(() => (users ? users.map((u) => u.id) : []), [users]);
  const cardAt = card?.matchId;
  const cardNo = card?.j;
  /** the view as a link carries it, after "#view="; empty for a new visitor's view, whose address is the plain page */
  const linkText = useMemo(() => {
    if (!users) return null;
    const v = { query, groups, picked: uv.picked, show, sort, map: uv.map, mode: uv.mode, marks, summary: uv.summary, card: cardAt != null && cardNo != null ? { matchId: cardAt, j: cardNo } : null };
    return isDefaultView(v, allIds) ? "" : encodeView(v, allIds);
  }, [users, allIds, query, groups, uv.picked, show, sort, uv.map, uv.mode, marks, uv.summary, cardAt, cardNo]);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyLink = async () => {
    if (linkText == null) return;
    const url = `${location.origin}/users${linkText ? VIEW_HASH + linkText : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // the clipboard refused: the address carries the view, to copy from there
      history.replaceState(null, "", url);
    }
  };
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);
  /** the "#view=..." the page last wrote into the address, so it does not read its own address as a new link */
  const ownHash = useRef<string | null>(null);
  /** the address has been read once the users are here; until then it is not written over */
  const linkRead = useRef(false);
  // A link's view is read once the users are here (a link names users by the start of their id), and
  // again when the address changes to another link (pasted into the address bar). The saved choices are
  // read first, so they cannot come in later over the link's view. A link with a working filter and no
  // selection or groups selects the users the filter leaves, so their journeys draw; then the card opens
  // (above). The plain page keeps the saved choices.
  useEffect(() => {
    if (!users) return;
    const read = () => {
      linkRead.current = true;
      const hash = location.hash;
      if (!hash.startsWith(VIEW_HASH) || hash === ownHash.current) return;
      loadSaved();
      const view = decodeView(hash.slice(VIEW_HASH.length), allIds);
      if (!view) return;
      const { card: asked, ...shared } = view;
      if (linkSelects(shared)) shared.picked = users.filter((u) => passesQuery(shared.query, u)).map((u) => u.id);
      setUsers(shared);
      setCard(null);
      setWant({ card: asked, picked: shared.picked, groups: shared.groups });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [users, allIds]);
  // The address follows the view: a moment after the view stops changing, "#view=..." is replaced in place
  // (no new history entry, and replaceState fires no hashchange), or taken off for a new visitor's view.
  // Not before the address is read, and not while a link's card is still to open.
  useEffect(() => {
    if (linkText == null || want || !linkRead.current) return;
    const t = setTimeout(() => {
      if (location.pathname !== "/users") return;
      const hash = linkText ? VIEW_HASH + linkText : "";
      if (location.hash === hash) return;
      ownHash.current = hash;
      history.replaceState(null, "", location.pathname + location.search + hash);
    }, 300);
    return () => clearTimeout(t);
  }, [linkText, want]);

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
          <button
            className="btn primary ushare"
            onClick={copyLink}
            disabled={!users}
            aria-live="polite"
            title="Copy a link that opens the Users page with these filters, groups, selection, sort, map, summaries and journey card"
          >
            {copied ? <CheckIcon /> : <LinkIcon />}
            {copied ? "Link copied" : "Share view"}
          </button>
        </div>
        <div className="ubody">
          <QueryBuilder q={uv.query} set={(query) => setUsers({ query })} meta={meta} days={apiMeta.data?.localDays ?? []} fresh={fresh} onAdd={setFresh} />
          {/* one line of one height in every state, so the table below never moves */}
          <div className="ubar" ref={barRef}>
            <CompareBar
              open={uv.compare}
              onToggle={() => setUsers((s) => ({ compare: !s.compare }))}
              nPicked={nPicked}
              count={count}
              pickedGrouped={pickedGrouped}
              putIn={putIn}
              unGroup={unGroup}
              clearPicked={() => setUsers({ picked: [] })}
              clearGroup={clearGroup}
            />
            <ShowMenu show={uv.show} set={(show) => setUsers({ show })} counts={showCounts} />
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
                        aria-label={allPicked ? "Take every user in the list out of the selection" : "Select every user in the list"}
                        title={allPicked ? "Take every user in the list out of the selection" : "Select every user in the list"}
                        checked={allPicked}
                        ref={(el) => {
                          if (el) el.indeterminate = pickedRows > 0 && !allPicked;
                        }}
                        disabled={!rows.length}
                        style={{ accentColor: NEUTRAL }}
                        onChange={pickAll}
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
                        return <UserRow key={u.id} u={u} js={byUser.get(u.id) ?? []} picked={pickedSet.has(u.id)} grp={uv.groups[u.id] ?? null} color={color} drawn={color ? drawnKeys : null} cur={cardUser === u.id ? cardKey : null} meta={meta} cols={cols} sticky={stickyLeft} />;
                      })
                    : null}
                  {users && byUser.size && last < rows.length ? <tr className="gap" style={{ height: (rows.length - last) * view.rowH }} aria-hidden="true" /> : null}
                  {users && byUser.size && !rows.length ? (
                    <tr>
                      <td colSpan={2 + cols.length} className="empty">
                        {showsAll(show) ? "No user fits these filters." : "No user fits these filters among the users shown."}
                      </td>
                    </tr>
                  ) : null}
                  {users && byUser.size && fill > 0 ? <tr className="gap" style={{ height: fill }} aria-hidden="true" /> : null}
                  {(usersQ.loading || journeysQ.loading) && !usersQ.error && !journeysQ.error ? <SkeletonRows cells={skeleton} rows={14} label="Loading the users" /> : null}
                  {usersQ.error || journeysQ.error ? (
                    <tr>
                      <td colSpan={2 + cols.length} className="errcell">
                        {usersQ.error ? <LoadError what="The users" error={usersQ.error} onRetry={usersQ.retry} /> : <LoadError what="The journeys" error={journeysQ.error!} onRetry={journeysQ.retry} />}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
                {users && byUser.size ? <SummaryFoot rows={rows} cols={cols} summary={uv.summary} sticky={stickyLeft} /> : null}
              </table>
            </div>
            {dropX != null ? <i className="udrop" style={{ left: dropX }} /> : null}
          </div>
        </div>
      </div>
      <div className="stage ustage" aria-busy={firstLoad}>
        <canvas ref={canvasRef} aria-label="Map" />
        <RefreshBar on={refreshing} label="Loading the journeys" />
        {!mapped.length && !card ? <div className="hint uhint">Select users to see their journeys</div> : null}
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
            endNote={cardJ && cardJ.inferred !== "none" ? `${END_NAME[endOf(cardJ)]} (${INFERRED_NOTE[endOf(cardJ)]})` : null}
            onLive={() => router.push(`/matches/${shownCard.match.id}/live-map?t=${Math.max(0, shownCard.t - 3)}&p=${shownCard.j.j}&track=1`)}
            onClose={() => setCard(null)}
          />
        ) : cardOn ? (
          <PlayerCardWaiting onClose={() => setCard(null)} label="Loading the selected player" />
        ) : null}
        <ZoomButtons mv={mv} />
        {mapped.length || card ? (
          <MapToolbar meta={meta} map={map} perMap={perMap} uv={uv} marks={marks} card={card} setCard={setCard} openOn={openOn} stepList={mapList} tickedOrder={usersOnMap} />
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
