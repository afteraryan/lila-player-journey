import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, MatchIndex, readFilter, uvInt } from "@/lib/server/filter";
import { BadRequest, capParam, json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/inferences?map=AmbroseValley[&types=extracted,disappeared][&user=<id>][&cap=10000][&filter...]
 * The inferred layer of a map (pipeline/infer.py): things the data does not
 * say directly, each with how sure we are and its evidence. LILA's own rows
 * are never changed by it.
 *
 * rules and zones (exit zones) are for the whole map and every loaded day.
 * items follow the shared filter, `types` and `user` (one player's id).
 * By default every type except untracked_opponent (about 2,565 items, one
 * per human kill or death whose other side has no file) is returned; ask for
 * it by name, best for one match (match=) or one player (user=).
 */
const TYPES = ["extracted", "disappeared", "likely_fall_death", "kill_and_died_same_moment", "human_like_bot", "untracked_opponent"] as const;
const DEFAULT_TYPES = TYPES.filter((t) => t !== "untracked_opponent");
const CAP = 10_000;
const CAP_MAX = 15_000; // about 220 bytes an item unpacked: 3.3 MB, under the 4.5 MB a Vercel function may answer
const USER = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{1,20})$/i;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const typesParam = q.get("types");
  const types = typesParam ? [...new Set(typesParam.split(",").filter(Boolean))].sort() : [...DEFAULT_TYPES].sort();
  if (!types.every((t) => (TYPES as readonly string[]).includes(t))) throw new BadRequest(`types can contain: ${TYPES.join(", ")}`);
  const user = q.get("user");
  if (user !== null && !USER.test(user)) throw new BadRequest("user must be a player id (a UUID or a number)");
  const userId = user ? user.toLowerCase() : null;
  const cap = capParam(q, "cap", CAP, CAP_MAX);

  const [, rules, zones, counts, rows, total] = (await Promise.all([
    checkFilter(f),
    sql`select type, name, how, confidence from inference_rules order by type`,
    sql`select zone_id, confidence, name, x, z, u, v, journeys, median_minute, days, spread
        from exit_zones where map_id = ${f.map} order by length(zone_id), zone_id`,
    sql`select counts from inference_counts where map_id = ${f.map}`,
    sql`with chosen as (${chosen(f)})
        select i.match_id, i.j, i.user_id, i.type, i.t, i.u, i.v, i.confidence, i.text, i.evidence, i.other_side
        from inferences i join chosen c using (match_id)
        where i.map_id = ${f.map} and i.type = any(${types}::text[])
          and (${userId}::text is null or i.user_id = ${userId}::text)
        order by c.started_at, i.match_id, i.j, i.t, i.type, i.inference_id
        limit ${cap}`,
    sql`with chosen as (${chosen(f)})
        select count(*)::int as n from inferences i join chosen c using (match_id)
        where i.map_id = ${f.map} and i.type = any(${types}::text[])
          and (${userId}::text is null or i.user_id = ${userId}::text)`,
  ])) as [void, Row[], Row[], Row[], Row[], Row[]];

  const idx = new MatchIndex();
  const items = rows.map((i) => [idx.of(i.match_id), i.j, i.user_id, i.type, i.t, uvInt(i.u), uvInt(i.v), i.confidence, i.text, i.evidence, i.other_side]);
  return json(
    {
      map: f.map,
      rules: Object.fromEntries(rules.map((r) => [r.type, { name: r.name, how: r.how, confidence: r.confidence }])),
      zones: zones.map((z) => ({
        id: z.zone_id,
        confidence: z.confidence,
        name: z.name,
        x: z.x,
        z: z.z,
        u: uvInt(z.u),
        v: uvInt(z.v),
        journeys: z.journeys,
        medianMinute: z.median_minute,
        days: z.days,
        spread: z.spread,
      })),
      counts: counts[0]?.counts ?? null,
      types,
      total: total[0].n,
      cap,
      complete: items.length >= total[0].n,
      columns: ["m", "j", "user", "type", "t", "u", "v", "confidence", "text", "evidence", "otherSide"],
      rows: items,
      matchIds: idx.ids,
    },
    {
      post,
      canonical: canonicalOf(f, q, {
        types: typesParam ? types.join(",") : null,
        user: userId,
        cap: cap === CAP ? null : cap,
      }),
    },
  );
}

export const GET = route(handler);
export const POST = route(handler);
