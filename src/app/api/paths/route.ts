import { ACTORS } from "@/lib/events";
import { sql } from "@/lib/server/db";
import { botFilter, dayRange, intParam, json, mapParam, oneOf, route, type Row } from "@/lib/server/http";

/**
 * GET /api/paths?map=AmbroseValley&actor=human&from=...&to=...&limit=300
 * The paths of many players on one map, for the overview that layers matches
 * on top of each other. Returns the most recent `limit` journeys; `total`
 * says how many match the filter, so the website can say "showing 300 of 566".
 *
 * At real scale nobody can read thousands of overlapping lines, which is what
 * the traffic heatmap is for. This endpoint is for a readable sample.
 */
export const GET = route(async (request: Request) => {
  const q = new URL(request.url).searchParams;
  const map = mapParam(q);
  const { from, to } = dayRange(q);
  const bot = botFilter(oneOf(q, "actor", ACTORS, "all"));
  const limit = intParam(q, "limit", 300, 1000);

  const [rows, count] = (await Promise.all([
    sql`with picked as (
          select j.match_id, j.j, j.is_bot, j.mixed_signals, j.outcome, m.started_at
          from journeys j join matches m using (match_id)
          where m.map_id = ${map} and m.day between ${from}::date and ${to}::date
            and j.n_positions > 1
            and (${bot}::boolean is null or j.is_bot = ${bot}::boolean)
          order by m.started_at desc, j.match_id, j.j
          limit ${limit}
        )
        select p.match_id, p.j, p.is_bot, p.mixed_signals, p.outcome,
               array_agg(pos.t order by pos.seq) as t,
               array_agg(round(pos.u::numeric, 4)::real order by pos.seq) as u,
               array_agg(round(pos.v::numeric, 4)::real order by pos.seq) as v
        from picked p join positions pos on pos.match_id = p.match_id and pos.j = p.j
        group by p.match_id, p.j, p.is_bot, p.mixed_signals, p.outcome, p.started_at
        order by p.started_at desc, p.match_id, p.j`,
    sql`select count(*)::int as total
        from journeys j join matches m using (match_id)
        where m.map_id = ${map} and m.day between ${from}::date and ${to}::date
          and j.n_positions > 1
          and (${bot}::boolean is null or j.is_bot = ${bot}::boolean)`,
  ])) as Row[][];

  return json({
    total: count[0].total,
    paths: rows.map((p) => ({
      matchId: p.match_id,
      j: p.j,
      isBot: p.is_bot,
      mixedSignals: p.mixed_signals,
      outcome: p.outcome,
      path: { t: p.t, u: p.u, v: p.v },
    })),
  });
});
