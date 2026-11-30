import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, dayLevel, readFilter } from "@/lib/server/filter";
import { BadRequest, json, oneOf, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/heatmap?map=Lockdown&layers=kills,killed,samples:human[&filter...]
 * One or several heatmaps as grids of counts, following the shared filter.
 *
 * A layer is `name` (humans and bots together) or `name:human` / `name:bot`.
 * Names: traffic, samples, kills, deaths, killed, storm, loot, last_seen
 * (see docs/API.md for what each counts; the Heatmaps page uses kills,
 * killed, storm, loot, samples:human and samples:bot).
 *
 * With only map and days the sums come from heat_cells_local_day (per map
 * and day); with any match-level filter from heat_match_cells (per match).
 * Both hold the same counts, so the answer does not depend on which is used.
 *
 * cells is a flat list of triples: column, row, count, ... Column 0 is the
 * left edge and row 0 the top edge of the minimap; the grid is `grid` cells
 * per side. The single-layer form layer=deaths&actor=human is also accepted.
 */
const NAMES = ["traffic", "samples", "kills", "deaths", "killed", "storm", "loot", "last_seen"] as const;
const ACTORS = ["human", "bot"] as const;

function layerSpecs(q: URLSearchParams): string[] {
  const given = q.get("layers");
  if (given === null || given === "") {
    // the single-layer form: one layer and an actor, humans by default
    const layer = oneOf(q, "layer", NAMES, "traffic");
    const actor = oneOf(q, "actor", ["human", "bot", "all"] as const, "human");
    return [actor === "all" ? layer : `${layer}:${actor}`];
  }
  const specs = [...new Set(given.split(",").filter(Boolean))].sort();
  if (specs.length > NAMES.length * 3) throw new BadRequest("too many layers");
  for (const s of specs) {
    const [name, actor, more] = s.split(":");
    if (!(NAMES as readonly string[]).includes(name) || (actor !== undefined && !(ACTORS as readonly string[]).includes(actor)) || more !== undefined) {
      throw new BadRequest(`layers are ${NAMES.join(", ")}, each optionally followed by :human or :bot`);
    }
  }
  return specs;
}

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const specs = layerSpecs(q);
  const names = [...new Set(specs.map((s) => s.split(":")[0]))];
  const byDay = dayLevel(f);

  const [, cells, counted, maps] = (await Promise.all([
    checkFilter(f),
    byDay
      ? sql`select layer, actor, gx, gy, sum(n)::int as n
            from heat_cells_local_day
            where map_id = ${f.map} and layer = any(${names}::text[])
              and (${f.days}::date[] is null or local_day = any(${f.days}::date[]))
            group by layer, actor, gx, gy`
      : sql`with chosen as (${chosen(f)})
            select h.layer, h.actor, h.gx, h.gy, sum(h.n)::int as n
            from heat_match_cells h join chosen c using (match_id)
            where h.layer = any(${names}::text[])
            group by h.layer, h.actor, h.gx, h.gy`,
    sql`with chosen as (${chosen(f)}) select count(*)::int as n from chosen`,
    sql`select heat_grid from maps where map_id = ${f.map}`,
  ])) as [void, Row[], Row[], Row[]];

  const grid: number = maps[0].heat_grid;
  const layers: Record<string, { max: number; total: number; cells: number[] }> = {};
  for (const spec of specs) {
    const [name, actor] = spec.split(":");
    const sum = new Map<number, number>();
    for (const c of cells) {
      if (c.layer !== name || (actor && c.actor !== actor)) continue;
      const key = c.gx * grid + c.gy;
      sum.set(key, (sum.get(key) ?? 0) + c.n);
    }
    const flat: number[] = [];
    let max = 0;
    let total = 0;
    for (const key of [...sum.keys()].sort((a, b) => a - b)) {
      const n = sum.get(key)!;
      flat.push(Math.floor(key / grid), key % grid, n);
      if (n > max) max = n;
      total += n;
    }
    layers[spec] = { max, total, cells: flat };
  }

  return json(
    { map: f.map, grid, matches: counted[0].n, source: byDay ? "local_day" : "match", layers },
    { post, canonical: canonicalOf(f, q, { layers: specs.join(",") }) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
