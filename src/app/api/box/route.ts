import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, inRect, MatchIndex, readFilter, uvInt } from "@/lib/server/filter";
import { BadRequest, capParam, json, rectParam, requestParams, route, type Row } from "@/lib/server/http";
import { segments } from "@/lib/server/journeys";

/**
 * GET /api/box?map=AmbroseValley&u0=..&v0=..&u1=..&v1=..&layers=killH,deathH,routeH[&cap=5000][&filter...]
 * The players a box drawn on the Map page selects: everyone with something
 * of a switched-on layer inside the rectangle, the same rule the Map page
 * applies in the browser (useBoxed in src/components/map/parts.ts). The page only needs this
 * when its own data for the map was cut short.
 *
 * layers (the Map page's layer ids): killH killB deathH deathB storm lootH
 * lootB (an event of that layer inside the box), spawnH spawnB (the first
 * movement sample), lastH lastB (the last sample of a journey with no death),
 * routeH routeB (a route segment that has a sample inside the box or whose
 * line crosses it).
 *
 * Players with a single movement sample are left out, as on the Map page
 * (they have no route to show or step to). Each player comes with the time
 * of the first such thing; players are
 * ordered by match start, match id, that time, then journey number.
 */
const CAP = 5000;
const CAP_MAX = 40_000; // about 90 bytes a row unpacked: 3.6 MB, under the 4.5 MB a Vercel function may answer
const EVENT_LAYERS: Record<string, [string[], boolean | null]> = {
  killH: [["Kill", "BotKill"], false],
  killB: [["Kill", "BotKill"], true],
  deathH: [["Killed", "BotKilled"], false],
  deathB: [["Killed", "BotKilled"], true],
  storm: [["KilledByStorm"], null],
  lootH: [["Loot"], false],
  lootB: [["Loot"], true],
};
const OTHER_LAYERS = ["spawnH", "spawnB", "lastH", "lastB", "routeH", "routeB"];
const ALL_LAYERS = [...Object.keys(EVENT_LAYERS), ...OTHER_LAYERS];

/** does the line from (x0, y0) to (x1, y1) pass through the box (Liang and Barsky), as crosses() in src/components/map/geometry.ts */
function crosses(x0: number, y0: number, x1: number, y1: number, a: { u0: number; v0: number; u1: number; v1: number }): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  for (const [p, q] of [
    [-dx, x0 - a.u0],
    [dx, a.u1 - x0],
    [-dy, y0 - a.v0],
    [dy, a.v1 - y0],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return true;
}

/** when a route first comes into the box, as routeEnters() in src/components/map/geometry.ts */
function routeEnters(segs: number[][], times: number[][], a: { u0: number; v0: number; u1: number; v1: number }): number | null {
  const inside = (u: number, v: number) => u >= a.u0 && u <= a.u1 && v >= a.v0 && v <= a.v1;
  for (let s = 0; s < segs.length; s++) {
    const g = segs[s];
    const ts = times[s];
    for (let i = 0; i < g.length; i += 2) {
      if (inside(g[i], g[i + 1])) return ts[i / 2];
      if (i >= 2 && crosses(g[i - 2], g[i - 1], g[i], g[i + 1], a)) return ts[i / 2 - 1];
    }
  }
  return null;
}

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const rect = rectParam(q, true)!;
  const layersParam = q.get("layers");
  if (!layersParam) throw new BadRequest(`layers is required: some of ${ALL_LAYERS.join(", ")}`);
  const layers = [...new Set(layersParam.split(",").filter(Boolean))].sort();
  if (!layers.every((l) => ALL_LAYERS.includes(l))) throw new BadRequest(`layers can contain: ${ALL_LAYERS.join(", ")}`);
  const cap = capParam(q, "cap", CAP, CAP_MAX);
  const on = new Set(layers);
  const area = { u0: uvInt(rect.u0), v0: uvInt(rect.v0), u1: uvInt(rect.u1), v1: uvInt(rect.v1) };

  // the (kind, logged by a bot) pairs of the event layers that are on, as "Kill:0"
  const pairs = Object.entries(EVENT_LAYERS)
    .filter(([id]) => on.has(id))
    .flatMap(([, [kinds, bot]]) => kinds.flatMap((k) => (bot === null ? [`${k}:0`, `${k}:1`] : [`${k}:${bot ? 1 : 0}`])));
  const spawnActors = [on.has("spawnH") ? false : null, on.has("spawnB") ? true : null].filter((x) => x !== null);
  const lastActors = [on.has("lastH") ? false : null, on.has("lastB") ? true : null].filter((x) => x !== null);
  const routeActors = [on.has("routeH") ? false : null, on.has("routeB") ? true : null].filter((x) => x !== null);
  const none = Promise.resolve([] as Row[]);

  const [, evHits, endHits, routes] = (await Promise.all([
    checkFilter(f),
    pairs.length
      ? sql`with chosen as (${chosen(f)})
            select e.match_id, e.j, min(e.t)::int as t
            from events e join chosen c using (match_id)
            where e.map_id = ${f.map} and ${inRect("e", rect)}
              and (e.kind || ':' || e.is_bot::int) = any(${pairs}::text[])
            group by e.match_id, e.j`
      : none,
    spawnActors.length || lastActors.length
      ? sql`with chosen as (${chosen(f)})
            select j.match_id, j.j, p.t
            from journeys j join chosen c using (match_id)
            join positions p on p.match_id = j.match_id and p.j = j.j
            where p.map_id = ${f.map} and ${inRect("p", rect)}
              and ((p.seq = 0 and j.is_bot = any(${spawnActors}::boolean[]))
                or (p.seq = j.n_positions - 1 and j.outcome = 'alive_at_last_sample' and j.is_bot = any(${lastActors}::boolean[])))`
      : none,
    routeActors.length
      ? // only journeys with a sample within the map's longest step of the box can cross it
        sql`with chosen as (${chosen(f)}),
            reach as (select coalesce(max_step, 1) + 0.0002 as d from maps where map_id = ${f.map}),
            cand as (
              select distinct p.match_id, p.j
              from positions p join chosen c using (match_id) cross join reach
              join journeys j on j.match_id = p.match_id and j.j = p.j
              where p.map_id = ${f.map}
                and p.u between (${rect.u0}::float8 - reach.d)::real and (${rect.u1}::float8 + reach.d)::real
                and p.v between (${rect.v0}::float8 - reach.d)::real and (${rect.v1}::float8 + reach.d)::real
                and j.is_bot = any(${routeActors}::boolean[]))
            select p.match_id, p.j,
                   array_agg(p.t order by p.seq) as t,
                   array_agg(round(p.u * 10000)::int order by p.seq) as u,
                   array_agg(round(p.v * 10000)::int order by p.seq) as v
            from positions p join cand using (match_id, j)
            group by p.match_id, p.j`
      : none,
  ])) as [void, Row[], Row[], Row[]];

  const first = new Map<string, { match_id: string; j: number; t: number }>();
  const seen = (match_id: string, j: number, t: number) => {
    const key = `${match_id}:${j}`;
    const old = first.get(key);
    if (!old || t < old.t) first.set(key, { match_id, j, t });
  };
  for (const r of evHits) seen(r.match_id, r.j, r.t);
  for (const r of endHits) seen(r.match_id, r.j, r.t);
  for (const r of routes) {
    const { segs, times } = segments(r.t, r.u, r.v);
    const t = routeEnters(segs, times, area);
    if (t !== null) seen(r.match_id, r.j, t);
  }

  // who they are and the order the Map page steps through them
  const keys = [...first.values()];
  const info = keys.length
    ? ((await sql`select j.match_id, j.j, j.user_id, j.is_bot, m.started_at
          from journeys j join matches m using (match_id)
          join unnest(${keys.map((k) => k.match_id)}::uuid[], ${keys.map((k) => k.j)}::smallint[]) as k(match_id, j)
            on k.match_id = j.match_id and k.j = j.j
          where j.n_positions > 1`) as Row[])
    : [];
  const byKey = new Map(info.map((r) => [`${r.match_id}:${r.j}`, r]));
  const players = keys
    .filter((k) => byKey.has(`${k.match_id}:${k.j}`))
    .map((k) => {
      const r = byKey.get(`${k.match_id}:${k.j}`)!;
      return { match_id: k.match_id, j: k.j, t: k.t, user_id: r.user_id as string, is_bot: r.is_bot as boolean, start: new Date(r.started_at).getTime() };
    })
    .sort((a, b) => a.start - b.start || (a.match_id < b.match_id ? -1 : a.match_id > b.match_id ? 1 : 0) || a.t - b.t || a.j - b.j);

  const idx = new MatchIndex();
  const rows = players.slice(0, cap).map((p) => [idx.of(p.match_id), p.j, p.user_id, p.is_bot ? 1 : 0, p.t]);
  return json(
    { map: f.map, total: players.length, cap, complete: players.length <= cap, columns: ["m", "j", "user", "bot", "t"], rows, matchIds: idx.ids },
    { post, canonical: canonicalOf(f, q, { ...area, layers: layers.join(","), cap: cap === CAP ? null : cap }) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
