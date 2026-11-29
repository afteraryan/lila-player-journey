import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, readFilter } from "@/lib/server/filter";
import { intParam, json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/matches?map=AmbroseValley[&filter...][&limit=1000&offset=0]
 * The matches of one map, oldest first, as compact rows. Every filter
 * parameter of the shared filter works here too (see docs/API.md); with none
 * the answer is every match of the map. The legacy from/to (UTC days the
 * match ended) still work.
 *
 * The default page (1000) holds a whole map of the sample (566 at most).
 * POST takes the same parameters as JSON (for very long excl lists).
 */
const COLUMNS = ["id", "start", "dur", "humans", "bots", "files", "fights", "both", "day", "utcDay", "kills", "deaths", "storm", "loot"] as const;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const limit = intParam(q, "limit", 1000, 5000);
  const offset = intParam(q, "offset", 0, 1_000_000);
  const [, rows, count] = (await Promise.all([
    checkFilter(f),
    sql`with chosen as (${chosen(f)})
        select m.match_id, extract(epoch from m.started_at)::bigint as start, m.duration_s, m.humans, m.bots,
               m.files, m.fights, m.both_logged, m.local_day::text as local_day, m.day::text as day,
               m.kills, m.deaths, m.storm_deaths, m.loot
        from matches m join chosen c using (match_id)
        order by m.started_at, m.match_id
        limit ${limit} offset ${offset}`,
    sql`with chosen as (${chosen(f)}) select count(*)::int as total from chosen`,
  ])) as [void, Row[], Row[]];

  const total = count[0].total;
  const next = offset + rows.length < total ? offset + rows.length : null;
  return json(
    {
      map: f.map,
      total,
      offset,
      limit,
      complete: next === null,
      next,
      columns: COLUMNS,
      rows: rows.map((m) => [
        m.match_id,
        Number(m.start),
        m.duration_s,
        m.humans,
        m.bots,
        m.files,
        m.fights,
        m.both_logged,
        m.local_day,
        m.day,
        m.kills,
        m.deaths,
        m.storm_deaths,
        m.loot,
      ]),
    },
    { post, canonical: canonicalOf(f, q, { limit: limit === 1000 ? null : limit, offset: offset || null }) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
