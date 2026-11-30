/**
 * The Users page's query: conditions on the fields of the users table, joined with AND or OR, with
 * one level of groups. It is one plain data object (kept in the page's saved state) and one pure
 * function that evaluates it on a row, so the same object could later be sent to the server.
 *
 * A condition with an empty value does nothing, and a group with no working condition does nothing.
 * Values are kept as typed (strings) and read here: numbers as numbers, "Avg time" as m:ss or whole
 * minutes, dates as YYYY-MM-DD, a map as its id.
 */
import { MAP_IDS, type MapId } from "./data";
import type { User } from "./users";

export type Join = "and" | "or";
export type FieldId = "user" | "matches" | "days" | "kills" | "time" | "loot" | "first" | "last" | "byBot" | "byPlayer" | "byStorm" | "alive" | "map";
export type Kind = "text" | "num" | "date" | "map";
export type Op = "contains" | "is" | "eq" | "ne" | "gt" | "ge" | "lt" | "le" | "between" | "before" | "after" | "played" | "notPlayed";

export interface Cond {
  id: number;
  field: FieldId;
  op: Op;
  a: string;
  b: string;
}
export interface Group {
  id: number;
  join: Join;
  items: Cond[];
}
export type Item = Cond | Group;
export interface Query {
  join: Join;
  items: Item[];
}
export const emptyQuery = (): Query => ({ join: "and", items: [] });
export const isGroup = (x: Item): x is Group => "items" in x;

export const FIELDS: { id: FieldId; name: string; kind: Kind }[] = [
  { id: "matches", name: "Matches", kind: "num" },
  { id: "days", name: "Days", kind: "num" },
  { id: "kills", name: "Kills", kind: "num" },
  { id: "time", name: "Avg time", kind: "num" },
  { id: "loot", name: "Loot", kind: "num" },
  { id: "first", name: "First seen", kind: "date" },
  { id: "last", name: "Last seen", kind: "date" },
  { id: "byBot", name: "Killed by a bot", kind: "num" },
  { id: "byPlayer", name: "Killed by a player", kind: "num" },
  { id: "byStorm", name: "Died in the storm", kind: "num" },
  { id: "alive", name: "No death logged", kind: "num" },
  { id: "map", name: "Map", kind: "map" },
  { id: "user", name: "User", kind: "text" },
];
export const kindOf = (f: FieldId): Kind => FIELDS.find((x) => x.id === f)!.kind;

export const OPS: Record<Kind, { op: Op; name: string }[]> = {
  num: [
    { op: "ge", name: "≥" },
    { op: "gt", name: ">" },
    { op: "eq", name: "=" },
    { op: "ne", name: "≠" },
    { op: "le", name: "≤" },
    { op: "lt", name: "<" },
    { op: "between", name: "between" },
  ],
  date: [
    { op: "is", name: "is" },
    { op: "before", name: "before" },
    { op: "after", name: "after" },
    { op: "between", name: "between" },
  ],
  text: [
    { op: "contains", name: "contains" },
    { op: "is", name: "is" },
  ],
  map: [
    { op: "played", name: "played" },
    { op: "notPlayed", name: "not played" },
  ],
};

/** "4:30" or "4.5" (minutes) to seconds */
function seconds(t: string): number {
  const s = t.trim();
  if (!s) return NaN;
  if (s.includes(":")) {
    const [m, x] = s.split(":");
    return Number(m || 0) * 60 + Number(x || 0);
  }
  return Number(s) * 60;
}
const num = (f: FieldId, t: string) => (t.trim() === "" ? NaN : f === "time" ? seconds(t) : Number(t));

/** the value of a field for a user, as the conditions compare it */
export function valueOf(u: User, f: FieldId): number | string {
  switch (f) {
    case "user":
      return u.id;
    case "time":
      return u.seconds / Math.max(1, u.matches);
    case "first":
      return u.firstDay;
    case "last":
      return u.lastDay;
    case "map":
      return "";
    default:
      return u[f];
  }
}

/** does the condition do anything (an empty value does nothing) */
export function condWorks(c: Cond): boolean {
  const k = kindOf(c.field);
  if (k === "map") return (MAP_IDS as readonly string[]).includes(c.a);
  if (k === "text") return c.a.trim() !== "";
  if (k === "date") return c.op === "between" ? !!(c.a || c.b) : !!c.a;
  if (c.op === "between") return !Number.isNaN(num(c.field, c.a)) || !Number.isNaN(num(c.field, c.b));
  return !Number.isNaN(num(c.field, c.a));
}
const works = (x: Item) => (isGroup(x) ? x.items.some(condWorks) : condWorks(x));

function testCond(c: Cond, u: User): boolean {
  const k = kindOf(c.field);
  if (k === "map") {
    const n = u.perMap[c.a as MapId] ?? 0;
    return c.op === "played" ? n > 0 : n === 0;
  }
  if (k === "text") {
    const v = u.id.toLowerCase(),
      q = c.a.trim().toLowerCase();
    return c.op === "is" ? v === q || v.slice(0, 8) === q : v.includes(q);
  }
  if (k === "date") {
    const v = valueOf(u, c.field) as string;
    if (c.op === "is") return v === c.a;
    if (c.op === "before") return v < c.a;
    if (c.op === "after") return v > c.a;
    return (!c.a || v >= c.a) && (!c.b || v <= c.b);
  }
  const v = valueOf(u, c.field) as number;
  const a = num(c.field, c.a);
  // whole numbers are compared as whole numbers; an average time to the second
  const x = c.field === "time" ? Math.round(v) : v;
  switch (c.op) {
    case "eq":
      return x === a;
    case "ne":
      return x !== a;
    case "gt":
      return x > a;
    case "ge":
      return x >= a;
    case "lt":
      return x < a;
    case "le":
      return x <= a;
    default: {
      const b = num(c.field, c.b);
      return (Number.isNaN(a) || x >= a) && (Number.isNaN(b) || x <= b);
    }
  }
}
function all(join: Join, list: boolean[]) {
  return join === "and" ? list.every(Boolean) : list.some(Boolean);
}

/** does the user pass the query; a query with no working condition lets everyone through */
export function passesQuery(q: Query, u: User): boolean {
  const items = q.items.filter(works);
  if (!items.length) return true;
  return all(
    q.join,
    items.map((x) => (isGroup(x) ? all(x.join, x.items.filter(condWorks).map((c) => testCond(c, u))) : testCond(x, u))),
  );
}
/** how many conditions do something, groups counted by their conditions */
export const workingCount = (q: Query) => q.items.reduce((n, x) => n + (isGroup(x) ? x.items.filter(condWorks).length : condWorks(x) ? 1 : 0), 0);
