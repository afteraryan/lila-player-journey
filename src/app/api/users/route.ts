import { plainQuery } from "@/lib/filter";
import { sql } from "@/lib/server/db";
import { capParam, intParam, json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/users[?limit=5000&offset=0]
 * One row per human user (a UUID user id; bots are left out) over every map and every loaded day,
 * for the Users page's table. Like the match table it is metadata: the page downloads it once and
 * sorts and filters it in the browser.
 *
 * A journey is one user in one match. Per user: matches played, days active (distinct local days the
 * matches started on), the first and last of those days, kills and loot, how the journeys ended
 * (outcome as /api/matches/<id> and the ingest code it: killed by a player, by a bot, by the storm,
 * or alive at the last sample), how the journeys alive at the last sample were inferred to end
 * (extracted, dropped off, fell: the inferred layer's `extracted`, `disappeared` and
 * `likely_fall_death`, pipeline/infer.py; the three add up to `alive`), seconds in the match summed
 * over the journeys (last row minus first row of each journey, see docs/API.md), and matches per map
 * in the order of `maps`.
 *
 * Ordered by user id. Pages like /api/matches: `complete` and `next` say whether there is more.
 */
const LIMIT = 5000;
const LIMIT_MAX = 20_000; // about 130 bytes a row unpacked: 2.6 MB, under the 4.5 MB a Vercel function may answer
const COLUMNS = ["user", "matches", "days", "firstDay", "lastDay", "kills", "loot", "byPlayer", "byBot", "byStorm", "alive", "extracted", "droppedOff", "fell", "seconds", "perMap"] as const;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const limit = capParam(q, "limit", LIMIT, LIMIT_MAX);
  const offset = intParam(q, "offset", 0, 10_000_000);

  const [maps, rows, count] = (await Promise.all([
    sql`select map_id from maps order by map_id`,
    sql`select j.user_id,
               count(distinct j.match_id)::int as matches,
               count(distinct m.local_day)::int as days,
               min(m.local_day)::text as first_day,
               max(m.local_day)::text as last_day,
               sum(j.kills)::int as kills,
               sum(j.loot)::int as loot,
               count(*) filter (where j.outcome = 'killed_by_player')::int as by_player,
               count(*) filter (where j.outcome = 'killed_by_bot')::int as by_bot,
               count(*) filter (where j.outcome = 'killed_by_storm')::int as by_storm,
               count(*) filter (where j.outcome = 'alive_at_last_sample')::int as alive,
               count(*) filter (where i.type = 'extracted')::int as extracted,
               count(*) filter (where i.type = 'disappeared')::int as dropped_off,
               count(*) filter (where i.type = 'likely_fall_death')::int as fell,
               sum(j.last_t - j.first_t)::int as seconds,
               array_agg(m.map_id) as maps
        from journeys j join matches m using (match_id)
        left join inferences i on i.match_id = j.match_id and i.j = j.j and i.type in ('extracted', 'disappeared', 'likely_fall_death')
        where not j.is_bot
        group by j.user_id
        order by j.user_id
        limit ${limit} offset ${offset}`,
    sql`select count(distinct user_id)::int as total from journeys where not is_bot`,
  ])) as Row[][];

  const mapIds: string[] = maps.map((m) => m.map_id);
  const total: number = count[0].total;
  const next = offset + rows.length < total ? offset + rows.length : null;
  return json(
    {
      total,
      offset,
      limit,
      complete: next === null,
      next,
      maps: mapIds,
      columns: COLUMNS,
      rows: rows.map((r) => [
        r.user_id,
        r.matches,
        r.days,
        r.first_day,
        r.last_day,
        r.kills,
        r.loot,
        r.by_player,
        r.by_bot,
        r.by_storm,
        r.alive,
        r.extracted,
        r.dropped_off,
        r.fell,
        r.seconds,
        mapIds.map((id) => (r.maps as string[]).filter((x) => x === id).length),
      ]),
    },
    { post, canonical: plainQuery({ limit: limit === LIMIT ? null : limit, offset: offset || null }, q.get("v") ?? undefined) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
