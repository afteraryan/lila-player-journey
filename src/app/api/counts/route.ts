import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, MatchIndex, readFilter } from "@/lib/server/filter";
import { json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/counts?map=AmbroseValley[&filter...]
 * For every match of the filter, how many things each layer of the Map page
 * holds: spawns, last seen, routes, the seven event layers (summed weight n,
 * as the page counts them) and the five inferred marker types. Map-wide, not
 * per match: the number of exit zones (zones) and of human and bot spawn
 * areas (areaH, areaB).
 *
 * The Map page downloads this once per map (it is as small as the match
 * table, one row per match) and adds up the rows of the matches its filters
 * keep, so every layer's count follows the filters at once, also for layers
 * whose markers were never downloaded.
 */
const COLUMNS = [
  "m",
  "spawnH",
  "spawnB",
  "lastH",
  "lastB",
  "routeH",
  "routeB",
  "killH",
  "killB",
  "deathH",
  "deathB",
  "storm",
  "lootH",
  "lootB",
  "extracted",
  "disappeared",
  "likely_fall_death",
  "kill_and_died_same_moment",
  "human_like_bot",
] as const;
const AT = Object.fromEntries(COLUMNS.map((c, i) => [c, i])) as Record<(typeof COLUMNS)[number], number>;
/** the event layer of a raw event name and who logged it */
function layerOf(kind: string, bot: boolean): (typeof COLUMNS)[number] | null {
  if (kind === "KilledByStorm") return "storm";
  if (kind === "Kill" || kind === "BotKill") return bot ? "killB" : "killH";
  if (kind === "Killed" || kind === "BotKilled") return bot ? "deathB" : "deathH";
  if (kind === "Loot") return bot ? "lootB" : "lootH";
  return null;
}

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const [, matches, events, journeys, inferred, zones, areas] = (await Promise.all([
    checkFilter(f),
    sql`with chosen as (${chosen(f)}) select match_id from chosen order by started_at, match_id`,
    sql`with chosen as (${chosen(f)})
        select e.match_id, e.kind, e.is_bot, sum(e.n)::int as n
        from events e join chosen c using (match_id)
        where e.map_id = ${f.map}
        group by 1, 2, 3`,
    sql`with chosen as (${chosen(f)})
        select j.match_id, j.is_bot,
               count(*) filter (where j.n_positions > 0)::int as journeys,
               count(*) filter (where j.n_positions > 0 and j.outcome = 'alive_at_last_sample')::int as alive,
               count(*) filter (where j.n_positions > 1)::int as routes
        from journeys j join chosen c using (match_id)
        group by 1, 2`,
    sql`with chosen as (${chosen(f)})
        select i.match_id, i.type, count(*)::int as n
        from inferences i join chosen c using (match_id)
        where i.map_id = ${f.map} and i.type <> 'untracked_opponent'
        group by 1, 2`,
    sql`select count(*)::int as n from exit_zones where map_id = ${f.map}`,
    sql`select actor, count(*)::int as n from spawn_areas where map_id = ${f.map} group by actor`,
  ])) as [void, Row[], Row[], Row[], Row[], Row[], Row[]];

  const idx = new MatchIndex();
  const rows: number[][] = matches.map((m) => {
    const row = new Array(COLUMNS.length).fill(0);
    row[0] = idx.of(m.match_id);
    return row;
  });
  const rowOf = (id: string) => rows[idx.of(id)];
  for (const e of events) {
    const l = layerOf(e.kind, e.is_bot);
    if (l) rowOf(e.match_id)[AT[l]] += e.n;
  }
  for (const j of journeys) {
    const r = rowOf(j.match_id);
    r[AT[j.is_bot ? "spawnB" : "spawnH"]] += j.journeys;
    r[AT[j.is_bot ? "lastB" : "lastH"]] += j.alive;
    r[AT[j.is_bot ? "routeB" : "routeH"]] += j.routes;
  }
  for (const i of inferred) {
    const at = AT[i.type as (typeof COLUMNS)[number]];
    if (at) rowOf(i.match_id)[at] += i.n;
  }
  const areasOf = (actor: string) => areas.find((a) => a.actor === actor)?.n ?? 0;
  return json(
    { map: f.map, matches: rows.length, zones: zones[0]?.n ?? 0, areaH: areasOf("human"), areaB: areasOf("bot"), columns: COLUMNS, rows, matchIds: idx.ids },
    { post, canonical: canonicalOf(f, q, {}) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
