import { sql } from "@/lib/server/db";
import { dayRange, intParam, json, mapParam, route, type Row } from "@/lib/server/http";

/**
 * GET /api/matches?map=AmbroseValley&from=2026-02-10&to=2026-02-12&limit=200&offset=0
 * The matches on one map in a date range, oldest first, one page at a time.
 */
export const GET = route(async (request: Request) => {
  const q = new URL(request.url).searchParams;
  const map = mapParam(q);
  const { from, to } = dayRange(q);
  const limit = intParam(q, "limit", 200, 500);
  const offset = intParam(q, "offset", 0, 1_000_000);

  const [rows, count] = (await Promise.all([
    sql`select match_id, day::text as day, started_at, duration_s, humans, bots,
               kills, deaths, storm_deaths, loot
        from matches
        where map_id = ${map} and day between ${from}::date and ${to}::date
        order by started_at, match_id
        limit ${limit} offset ${offset}`,
    sql`select count(*)::int as total from matches
        where map_id = ${map} and day between ${from}::date and ${to}::date`,
  ])) as Row[][];

  return json({
    total: count[0].total,
    matches: rows.map((m) => ({
      id: m.match_id,
      day: m.day,
      startedAt: m.started_at,
      durationS: m.duration_s,
      humans: m.humans,
      bots: m.bots,
      kills: m.kills,
      deaths: m.deaths,
      stormDeaths: m.storm_deaths,
      loot: m.loot,
    })),
  });
});
