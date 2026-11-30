import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, diedOf, MatchIndex, pickedOnly, pickParam, readFilter, uvInt } from "@/lib/server/filter";
import { capParam, json, oneOf, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/journeys?map=AmbroseValley[&actor=human][&cap=20000][&pick=e325a53a.0,...][&filter...]
 * One summary row per journey (one player in one match): enough to draw
 * spawns, last-seen markers and death ends without downloading routes.
 *
 * first and last are the journey's first and last movement samples. end is
 * where the journey ends on the map: the death row if there is one (the first
 * storm death for died 2, the first Killed or BotKilled for died 1), else the
 * last sample. endT is the later of the death time and the last sample time,
 * as the old viewer had it.
 *
 * Oldest match first, then by journey number. Up to `cap` journeys;
 * `complete` says whether that was all of them.
 *
 * pick (optional) keeps only the journeys it names (src/lib/filter.ts,
 * parsePick): the Users page draws chosen journeys of many matches with it.
 */
const CAP = 20_000;
const CAP_MAX = 35_000; // about 110 bytes a row unpacked: 3.8 MB, under the 4.5 MB a Vercel function may answer
const COLUMNS = ["m", "j", "user", "bot", "died", "firstT", "firstU", "firstV", "lastT", "lastU", "lastV", "endT", "endU", "endV", "samples"] as const;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const actor = oneOf(q, "actor", ["human", "bot", "all"] as const, "all");
  const cap = capParam(q, "cap", CAP, CAP_MAX);
  const bot = actor === "all" ? null : actor === "bot";
  const pick = pickParam(q, post);

  const [, rows, counts] = (await Promise.all([
    checkFilter(f, pick),
    sql`with chosen as (${chosen(f)}),
        picked as (
          select j.match_id, j.j, j.user_id, j.is_bot, j.outcome, j.n_positions, c.started_at
          from journeys j join chosen c using (match_id)
          where j.n_positions > 0 and (${bot}::boolean is null or j.is_bot = ${bot}::boolean) ${pickedOnly("j", f.map, pick)}
          order by c.started_at, j.match_id, j.j
          limit ${cap})
        select p.match_id, p.j, p.user_id, p.is_bot, p.outcome, p.n_positions,
               a.t as first_t, a.u as first_u, a.v as first_v,
               z.t as last_t, z.u as last_u, z.v as last_v,
               d.t as death_t, d.u as death_u, d.v as death_v
        from picked p
        cross join lateral (select t, u, v from positions where match_id = p.match_id and j = p.j order by seq limit 1) a
        cross join lateral (select t, u, v from positions where match_id = p.match_id and j = p.j order by seq desc limit 1) z
        left join lateral (
          select t, u, v from events e
          where e.match_id = p.match_id and e.j = p.j and p.outcome <> 'alive_at_last_sample'
            and e.kind = any(case when p.outcome = 'killed_by_storm' then array['KilledByStorm'] else array['Killed', 'BotKilled'] end)
          order by e.t, e.event_id limit 1) d on true
        order by p.started_at, p.match_id, p.j`,
    sql`with chosen as (${chosen(f)})
        select j.is_bot, count(*)::int as journeys, count(*) filter (where j.outcome = 'alive_at_last_sample')::int as alive
        from journeys j join chosen c using (match_id)
        where j.n_positions > 0 ${pickedOnly("j", f.map, pick)}
        group by j.is_bot`,
  ])) as [void, Row[], Row[]];

  const summary = { human: { journeys: 0, alive: 0 }, bot: { journeys: 0, alive: 0 } };
  for (const c of counts) summary[c.is_bot ? "bot" : "human"] = { journeys: c.journeys, alive: c.alive };
  const total = bot === null ? summary.human.journeys + summary.bot.journeys : summary[bot ? "bot" : "human"].journeys;

  const idx = new MatchIndex();
  const out = rows.map((r) => {
    const died = diedOf(r.outcome);
    const hasDeath = died !== 0 && r.death_t !== null;
    return [
      idx.of(r.match_id),
      r.j,
      r.user_id,
      r.is_bot ? 1 : 0,
      died,
      r.first_t,
      uvInt(r.first_u),
      uvInt(r.first_v),
      r.last_t,
      uvInt(r.last_u),
      uvInt(r.last_v),
      hasDeath ? Math.max(r.death_t, r.last_t) : r.last_t,
      uvInt(hasDeath ? r.death_u : r.last_u),
      uvInt(hasDeath ? r.death_v : r.last_v),
      r.n_positions,
    ];
  });

  return json(
    { map: f.map, total, cap, complete: out.length >= total, counts: summary, columns: COLUMNS, rows: out, matchIds: idx.ids },
    { post, canonical: canonicalOf(f, q, { actor: actor === "all" ? null : actor, cap: cap === CAP ? null : cap, pick: pick?.text }) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
