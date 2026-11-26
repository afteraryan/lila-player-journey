import { sql } from "@/lib/server/db";
import { json, route, uuidParam, type Row } from "@/lib/server/http";

/**
 * GET /api/matches/<match id>
 * One whole match, for playback: every player's path and every event.
 *
 * A path is three lists of the same length: t (seconds since the match
 * started), u and v (position on the minimap as a fraction, 0 to 1 from the
 * left and from the top).
 */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/matches/[id]">) => {
  const id = uuidParam((await ctx.params).id);

  const [matches, journeys, events] = (await Promise.all([
    sql`select match_id, map_id, day::text as day, started_at, duration_s, humans, bots,
               kills, deaths, storm_deaths, loot
        from matches where match_id = ${id}`,
    sql`select j.j, j.user_id, j.is_bot, j.mixed_signals, j.outcome, j.first_t, j.last_t, j.kills, j.loot,
               coalesce(p.t, array[]::integer[]) as t,
               coalesce(p.u, array[]::real[]) as u,
               coalesce(p.v, array[]::real[]) as v
        from journeys j
        left join lateral (
          select array_agg(t order by seq) as t,
                 array_agg(round(u::numeric, 4)::real order by seq) as u,
                 array_agg(round(v::numeric, 4)::real order by seq) as v
          from positions where match_id = j.match_id and j = j.j
        ) p on true
        where j.match_id = ${id}
        order by j.j`,
    sql`select j, t, kind, n, round(u::numeric, 4)::real as u, round(v::numeric, 4)::real as v, x, y, z
        from events where match_id = ${id} order by t, event_id`,
  ])) as Row[][];

  if (matches.length === 0) {
    return Response.json({ error: "No match with that id." }, { status: 404 });
  }
  const m = matches[0];

  return json({
    match: {
      id: m.match_id,
      map: m.map_id,
      day: m.day,
      startedAt: m.started_at,
      durationS: m.duration_s,
      humans: m.humans,
      bots: m.bots,
      kills: m.kills,
      deaths: m.deaths,
      stormDeaths: m.storm_deaths,
      loot: m.loot,
    },
    journeys: journeys.map((j) => ({
      j: j.j,
      userId: j.user_id,
      isBot: j.is_bot,
      mixedSignals: j.mixed_signals,
      outcome: j.outcome,
      firstT: j.first_t,
      lastT: j.last_t,
      kills: j.kills,
      loot: j.loot,
      path: { t: j.t, u: j.u, v: j.v },
    })),
    events: events.map((e) => ({ j: e.j, t: e.t, kind: e.kind, n: e.n, u: e.u, v: e.v, x: e.x, y: e.y, z: e.z })),
  });
});
