import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, MatchIndex, pickedOnly, pickParam, readFilter } from "@/lib/server/filter";
import { capParam, intParam, json, oneOf, requestParams, route, type Row } from "@/lib/server/http";
import { segments } from "@/lib/server/journeys";

/**
 * GET /api/paths?map=AmbroseValley[&actor=human][&limit=500&offset=0][&cap=5000][&pick=e325a53a.0,...][&filter...]
 * The routes of many journeys, one page at a time, for drawing them over the
 * map. Each route is split into segments after a gap of more than 60 s, with
 * the time of every sample (the shape the Map page and playback draw from).
 *
 * Journeys with a single movement sample have no line and are left out
 * (they are in /api/journeys). Journeys are in a fixed order (oldest match
 * first, then journey number).
 * The server serves at most `cap` of them over all pages: `total` says how
 * many match the filter, `complete` whether `cap` covers them all, `next` the
 * offset of the next page (null after the last page within the cap). So the
 * page can say "showing 5,000 of 9,000 routes" and draw them in batches.
 *
 * pick (optional) keeps only the journeys it names (src/lib/filter.ts, parsePick).
 */
const LIMIT = 500;
const LIMIT_MAX = 2000;
const CAP = 5000;
const CAP_MAX = 20_000;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const actor = oneOf(q, "actor", ["human", "bot", "all"] as const, "all");
  const limit = capParam(q, "limit", LIMIT, LIMIT_MAX);
  const offset = intParam(q, "offset", 0, 10_000_000);
  const cap = capParam(q, "cap", CAP, CAP_MAX);
  const bot = actor === "all" ? null : actor === "bot";
  const take = Math.max(0, Math.min(limit, cap - offset));
  const pick = pickParam(q, post);

  const [, rows, count] = (await Promise.all([
    checkFilter(f, pick),
    take === 0
      ? Promise.resolve([] as Row[])
      : sql`with chosen as (${chosen(f)}),
            picked as (
              select j.match_id, j.j, j.is_bot, c.started_at
              from journeys j join chosen c using (match_id)
              where j.n_positions > 1 and (${bot}::boolean is null or j.is_bot = ${bot}::boolean) ${pickedOnly("j", f.map, pick)}
              order by c.started_at, j.match_id, j.j
              limit ${take} offset ${offset})
            select p.match_id, p.j, p.is_bot,
                   array_agg(pos.t order by pos.seq) as t,
                   array_agg(round(pos.u * 10000)::int order by pos.seq) as u,
                   array_agg(round(pos.v * 10000)::int order by pos.seq) as v
            from picked p join positions pos on pos.match_id = p.match_id and pos.j = p.j
            group by p.match_id, p.j, p.is_bot, p.started_at
            order by p.started_at, p.match_id, p.j`,
    sql`with chosen as (${chosen(f)})
        select count(*)::int as total from journeys j join chosen c using (match_id)
        where j.n_positions > 1 and (${bot}::boolean is null or j.is_bot = ${bot}::boolean) ${pickedOnly("j", f.map, pick)}`,
  ])) as [void, Row[], Row[]];

  const total: number = count[0].total;
  const idx = new MatchIndex();
  const out = rows.map((r) => {
    const { segs, times } = segments(r.t, r.u, r.v);
    return [idx.of(r.match_id), r.j, r.is_bot ? 1 : 0, segs, times];
  });
  const end = Math.min(total, cap);
  const next = offset + out.length < end ? offset + out.length : null;

  return json(
    { map: f.map, total, cap, offset, limit, complete: total <= cap, next, columns: ["m", "j", "bot", "segs", "times"], rows: out, matchIds: idx.ids },
    {
      post,
      canonical: canonicalOf(f, q, { actor: actor === "all" ? null : actor, cap: cap === CAP ? null : cap, limit: limit === LIMIT ? null : limit, offset: offset || null, pick: pick?.text }),
    },
  );
}

export const GET = route(handler);
export const POST = route(handler);
