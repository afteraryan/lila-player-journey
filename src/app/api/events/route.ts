import { ACTORS, MARKER_NAMES, MARKERS } from "@/lib/events";
import { sql } from "@/lib/server/db";
import { botFilter, dayRange, intParam, json, listOf, mapParam, oneOf, route, type Row } from "@/lib/server/http";

/**
 * GET /api/events?map=GrandRift&markers=kill,death,storm&actor=human&from=...&to=...&limit=5000
 * Event markers for a whole map in a date range (not one match).
 *
 * markers picks the groups to return: kill, death, storm, loot.
 * The newest events come first. If there are more than `limit`, `truncated`
 * is true and `total` says how many there are.
 */
export const GET = route(async (request: Request) => {
  const q = new URL(request.url).searchParams;
  const map = mapParam(q);
  const { from, to } = dayRange(q);
  const markers = listOf(q, "markers", MARKER_NAMES);
  const kinds = markers.flatMap((m) => [...MARKERS[m]]);
  const bot = botFilter(oneOf(q, "actor", ACTORS, "all"));
  const limit = intParam(q, "limit", 5000, 20000);

  const [rows, count] = (await Promise.all([
    sql`select e.match_id, e.j, e.t, e.kind, e.n, e.is_bot,
               round(e.u::numeric, 4)::real as u, round(e.v::numeric, 4)::real as v
        from events e
        where e.map_id = ${map} and e.day between ${from}::date and ${to}::date
          and e.kind = any(${kinds}::text[])
          and (${bot}::boolean is null or e.is_bot = ${bot}::boolean)
        order by e.day desc, e.event_id desc
        limit ${limit}`,
    sql`select count(*)::int as total from events e
        where e.map_id = ${map} and e.day between ${from}::date and ${to}::date
          and e.kind = any(${kinds}::text[])
          and (${bot}::boolean is null or e.is_bot = ${bot}::boolean)`,
  ])) as Row[][];

  return json({
    total: count[0].total,
    truncated: count[0].total > rows.length,
    events: rows.map((e) => ({
      matchId: e.match_id,
      j: e.j,
      t: e.t,
      kind: e.kind,
      n: e.n,
      isBot: e.is_bot,
      u: e.u,
      v: e.v,
    })),
  });
});
