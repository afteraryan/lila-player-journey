/**
 * A link to a view of the Users page: the filters, the sort, groups A and B, the selected users, the
 * map, All / First / Last, the marker toggles and the summary bar's figures, packed into the part of the address after "#".
 * That part is never sent to the server, so a link with many users in it has no length limit there.
 *
 * Users are written as the shortest start of their id that no other user shares (8 characters or
 * more), so a link with a hundred users stays short. A link is read against the users the page has:
 * a user it no longer has is left out, and anything of the wrong shape takes its default.
 */
import { MAP_IDS, type MapId } from "./data";
import type { Grp, UsersView } from "./store";
import { isGroup, sanitizeQuery } from "./userquery";
import { cleanSummary } from "./usersummary";

export type SharedView = Pick<UsersView, "query" | "groups" | "picked" | "only" | "sort" | "map" | "mode" | "marks" | "summary">;

/** the address part that carries a view: "#view=<text>" */
export const VIEW_HASH = "#view=";
const MIN = 8;

function toText(o: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(o));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromText(t: string): unknown {
  const bin = atob(t.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

/** the shortest start of each id that no other id shares, 8 characters or more */
function shortener(ids: string[]): (id: string) => string {
  const sorted = [...ids].sort();
  const at = new Map(sorted.map((id, i) => [id, i]));
  const shared = (a: string, b: string | undefined) => {
    if (b == null) return 0;
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  };
  return (id) => {
    const i = at.get(id);
    if (i == null) return id;
    return id.slice(0, Math.max(MIN, shared(id, sorted[i - 1]) + 1, shared(id, sorted[i + 1]) + 1));
  };
}

export function encodeView(v: SharedView, ids: string[]): string {
  const short = shortener(ids);
  const a: string[] = [],
    b: string[] = [];
  for (const [id, g] of Object.entries(v.groups)) (g === "A" ? a : b).push(short(id));
  const bare = (c: { field: string; op: string; a: string; b: string }) => ({ field: c.field, op: c.op, a: c.a, b: c.b });
  return toText({
    q: { join: v.query.join, items: v.query.items.map((x) => (isGroup(x) ? { join: x.join, items: x.items.map(bare) } : bare(x))) },
    a,
    b,
    p: v.picked.map(short),
    o: v.only ? 1 : 0,
    s: [v.sort.k, v.sort.dir],
    m: v.map,
    d: v.mode,
    k: [v.marks.kill, v.marks.death, v.marks.loot].map((x) => (x ? 1 : 0)).join(""),
    // the summary bar's figures, only the columns the person changed
    f: v.summary,
  });
}

/** the view a link carries, or null when the text is not a view */
export function decodeView(text: string, ids: string[]): SharedView | null {
  let o: Record<string, unknown>;
  try {
    const x = fromText(text);
    if (!x || typeof x !== "object" || Array.isArray(x)) return null;
    o = x as Record<string, unknown>;
  } catch {
    return null;
  }
  const byStart = new Map<string, string[]>();
  for (const id of ids) {
    const k = id.slice(0, MIN);
    const l = byStart.get(k);
    if (l) l.push(id);
    else byStart.set(k, [id]);
  }
  const full = (list: unknown): string[] => {
    const out: string[] = [];
    if (!Array.isArray(list)) return out;
    for (const s of list) {
      if (typeof s !== "string" || s.length < MIN) continue;
      const hits = (byStart.get(s.slice(0, MIN)) ?? []).filter((id) => id.startsWith(s));
      if (hits.length === 1 && !out.includes(hits[0])) out.push(hits[0]);
    }
    return out;
  };
  const groups: Record<string, Grp> = {};
  for (const id of full(o.a)) groups[id] = "A";
  for (const id of full(o.b)) groups[id] ??= "B";
  const s = Array.isArray(o.s) ? o.s : [];
  const k = typeof o.k === "string" ? o.k : "";
  return {
    query: sanitizeQuery(o.q),
    groups,
    picked: full(o.p),
    only: o.o === 1,
    sort: typeof s[0] === "string" && s[0].length < 40 && (s[1] === 1 || s[1] === -1) ? { k: s[0], dir: s[1] } : { k: "matches", dir: -1 },
    map: typeof o.m === "string" && (MAP_IDS as readonly string[]).includes(o.m) ? (o.m as MapId) : null,
    mode: o.d === "first" || o.d === "last" ? o.d : "all",
    marks: k.length === 3 ? { kill: k[0] === "1", death: k[1] === "1", loot: k[2] === "1" } : { kill: true, death: true, loot: false },
    // a link from before the summary bar has no "f": every column takes its default
    summary: cleanSummary(o.f),
  };
}
