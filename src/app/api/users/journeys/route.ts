import { plainQuery } from "@/lib/filter";
import { sql } from "@/lib/server/db";
import { diedOf, MatchIndex } from "@/lib/server/filter";
import { BadRequest, capParam, intParam, json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/users/journeys[?user=<id>,<id>][&limit=5000&offset=0]
 * Every human journey (one user in one match) over every map, oldest match first, for the Users
 * page: the list of each user's journeys, and the match id and j it needs to pick journeys to draw
 * (pick= on /api/paths, /api/journeys and /api/events).
 *
 * `u` indexes the answer's `userIds`, `m` its `matchIds`, `map` its `maps`, `outcome` its fixed
 * `outcomes` list. `died` is coded as in /api/journeys. `seconds` is the journey's last row minus its
 * first row (movement or event), the same number /api/users sums. `inferred` indexes the fixed
 * `inferred` list: how a journey alive at its last sample was inferred to end (the inferred layer's
 * extracted, disappeared and likely_fall_death), "none" for a journey that died.
 *
 * user (optional) keeps only those users' journeys: at most USER_GET_MAX ids in a GET, more in a POST.
 * Pages like /api/matches: `complete` and `next` say whether there is more.
 */
const LIMIT = 5000;
const LIMIT_MAX = 20_000; // about 100 bytes a row unpacked with its match id: 2 MB, under Vercel's 4.5 MB
const USER_GET_MAX = 200; // about 7.4 KB of URL
const USER_MAX = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OUTCOMES = ["alive_at_last_sample", "killed_by_player", "killed_by_bot", "killed_by_storm"] as const;
const INFERRED = ["none", "extracted", "dropped_off", "fell"] as const;
const INFERRED_OF: Record<string, number> = { extracted: 1, disappeared: 2, likely_fall_death: 3 };
const COLUMNS = ["u", "m", "j", "map", "start", "day", "outcome", "died", "seconds", "kills", "loot", "samples", "inferred"] as const;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const limit = capParam(q, "limit", LIMIT, LIMIT_MAX);
  const offset = intParam(q, "offset", 0, 10_000_000);
  const userText = q.get("user");
  const users = userText ? [...new Set(userText.toLowerCase().split(",").filter(Boolean))].sort() : null;
  if (users && !users.every((u) => UUID.test(u))) throw new BadRequest("user must be human user ids (UUIDs), separated by commas");
  if (users && !post && users.length > USER_GET_MAX) throw new BadRequest(`more than ${USER_GET_MAX} users: POST the same parameters as JSON instead`);
  if (users && users.length > USER_MAX) throw new BadRequest(`at most ${USER_MAX} users`);

  const [maps, rows, count] = (await Promise.all([
    sql`select map_id from maps order by map_id`,
    sql`select j.user_id, j.match_id, j.j, m.map_id, extract(epoch from m.started_at)::bigint as start, m.local_day::text as day,
               j.outcome, j.last_t - j.first_t as seconds, j.kills, j.loot, j.n_positions, i.type as inferred
        from journeys j join matches m using (match_id)
        left join inferences i on i.match_id = j.match_id and i.j = j.j and i.type in ('extracted', 'disappeared', 'likely_fall_death')
        where not j.is_bot and (${users}::text[] is null or j.user_id = any(${users}::text[]))
        order by m.started_at, j.match_id, j.j
        limit ${limit} offset ${offset}`,
    sql`select count(*)::int as total from journeys j
        where not j.is_bot and (${users}::text[] is null or j.user_id = any(${users}::text[]))`,
  ])) as Row[][];

  const mapIds: string[] = maps.map((m) => m.map_id);
  const userIdx = new MatchIndex(); // an id list rows point into; here of user ids
  const matchIdx = new MatchIndex();
  const out = rows.map((r) => [
    userIdx.of(r.user_id),
    matchIdx.of(r.match_id),
    r.j,
    mapIds.indexOf(r.map_id),
    Number(r.start),
    r.day,
    (OUTCOMES as readonly string[]).indexOf(r.outcome),
    diedOf(r.outcome),
    r.seconds,
    r.kills,
    r.loot,
    r.n_positions,
    INFERRED_OF[r.inferred as string] ?? 0,
  ]);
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
      outcomes: OUTCOMES,
      inferred: INFERRED,
      columns: COLUMNS,
      rows: out,
      userIds: userIdx.ids,
      matchIds: matchIdx.ids,
    },
    {
      post,
      canonical: plainQuery({ limit: limit === LIMIT ? null : limit, offset: offset || null, user: users?.join(",") }, q.get("v") ?? undefined),
    },
  );
}

export const GET = route(handler);
export const POST = route(handler);
