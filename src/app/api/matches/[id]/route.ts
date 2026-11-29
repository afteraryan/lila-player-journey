import { sql } from "@/lib/server/db";
import { diedOf, groupOf, otherIsHuman, uvInt } from "@/lib/server/filter";
import { json, NotFound, route, uuidParam, type Row } from "@/lib/server/http";
import { segments } from "@/lib/server/journeys";

/**
 * GET /api/matches/<match id>
 * One whole match, for playback: every player with their route split into
 * segments (gaps over 60 s) and the time of every sample, every event, the
 * numbers behind the Match Data Score, and the match's inferred items
 * (including untracked_opponent). Positions are whole numbers 0 to 10000.
 */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/matches/[id]">) => {
  const id = uuidParam((await ctx.params).id);

  const [matches, journeys, events, inferred] = (await Promise.all([
    sql`select match_id, map_id, day::text as day, local_day::text as local_day, started_at,
               extract(epoch from started_at)::bigint as start, duration_s, humans, bots,
               files, fights, both_logged, kills, deaths, storm_deaths, loot
        from matches where match_id = ${id}`,
    sql`select j.j, j.user_id, j.is_bot, j.mixed_signals, j.outcome, j.kills, j.loot, j.n_positions,
               coalesce(p.t, array[]::integer[]) as t,
               coalesce(p.u, array[]::integer[]) as u,
               coalesce(p.v, array[]::integer[]) as v,
               d.t as death_t, d.u as death_u, d.v as death_v
        from journeys j
        left join lateral (
          select array_agg(t order by seq) as t,
                 array_agg(round(u * 10000)::int order by seq) as u,
                 array_agg(round(v * 10000)::int order by seq) as v
          from positions where match_id = j.match_id and j = j.j
        ) p on true
        left join lateral (
          select t, u, v from events e
          where e.match_id = j.match_id and e.j = j.j and j.outcome <> 'alive_at_last_sample'
            and e.kind = any(case when j.outcome = 'killed_by_storm' then array['KilledByStorm'] else array['Killed', 'BotKilled'] end)
          order by e.t, e.event_id limit 1) d on true
        where j.match_id = ${id}
        order by j.j`,
    sql`select j, t, kind, n, is_bot, u, v, x, y, z
        from events where match_id = ${id} order by t, j, event_id`,
    sql`select j, user_id, type, t, u, v, confidence, text, evidence, other_side
        from inferences where match_id = ${id} order by j, t, type, inference_id`,
  ])) as Row[][];

  if (matches.length === 0) throw new NotFound("No match with that id.");
  const m = matches[0];

  return json({
    match: {
      id: m.match_id,
      map: m.map_id,
      day: m.local_day,
      utcDay: m.day,
      start: Number(m.start),
      startedAt: m.started_at,
      durationS: m.duration_s,
      humans: m.humans,
      bots: m.bots,
      files: m.files,
      fights: m.fights,
      both: m.both_logged,
      kills: m.kills,
      deaths: m.deaths,
      stormDeaths: m.storm_deaths,
      loot: m.loot,
    },
    journeys: journeys.map((j) => {
      const { segs, times } = segments(j.t, j.u, j.v);
      const n = j.t.length;
      const died = diedOf(j.outcome);
      const lastT = n ? j.t[n - 1] : null;
      const hasDeath = died !== 0 && j.death_t !== null;
      return {
        j: j.j,
        userId: j.user_id,
        bot: j.is_bot,
        mixedSignals: j.mixed_signals,
        outcome: j.outcome,
        died,
        kills: j.kills,
        loot: j.loot,
        samples: j.n_positions,
        firstT: n ? j.t[0] : null,
        firstU: n ? j.u[0] : null,
        firstV: n ? j.v[0] : null,
        lastT,
        lastU: n ? j.u[n - 1] : null,
        lastV: n ? j.v[n - 1] : null,
        endT: hasDeath ? Math.max(j.death_t, lastT ?? j.death_t) : lastT,
        endU: hasDeath ? uvInt(j.death_u) : n ? j.u[n - 1] : null,
        endV: hasDeath ? uvInt(j.death_v) : n ? j.v[n - 1] : null,
        segs,
        times,
      };
    }),
    events: {
      columns: ["t", "g", "otherHuman", "bot", "u", "v", "j", "n", "kind", "x", "y", "z"],
      rows: events.map((e) => [e.t, groupOf(e.kind), otherIsHuman(e.kind) ? 1 : 0, e.is_bot ? 1 : 0, uvInt(e.u), uvInt(e.v), e.j, e.n, e.kind, e.x, e.y, e.z]),
    },
    inferred: {
      columns: ["j", "user", "type", "t", "u", "v", "confidence", "text", "evidence", "otherSide"],
      rows: inferred.map((i) => [i.j, i.user_id, i.type, i.t, uvInt(i.u), uvInt(i.v), i.confidence, i.text, i.evidence, i.other_side]),
    },
  });
});
