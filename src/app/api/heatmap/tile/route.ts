import { HEAT_TILE_MAX_LEVEL, HEAT_TILE_NAMES } from "@/lib/heatlayers";
import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, readFilter } from "@/lib/server/filter";
import { BadRequest, json, requestParams, route, type Row } from "@/lib/server/http";

/**
 * GET /api/heatmap/tile?map=AmbroseValley&layer=samples:human&level=3&x=2&y=5[&filter...]
 * One tile of a sharper heatmap, for the part of the map the Heatmaps page is zoomed into.
 *
 * Level L splits the map into 2^L by 2^L tiles (x, y from 0 at the top left). A tile is answered as
 * `side` by `side` cells (the map's heat grid, 256), so the whole map has grid = side * 2^L cells per
 * side at that level and an answer never holds more than side * side cells, however much data exists.
 * Fixed tiles make URLs repeat between people and pans, so the CDN and the browser can keep them.
 *
 * The cells are counted from the raw rows inside the tile (events and positions, both indexed on
 * (map_id, u, v)), with the same rule as the pre-counted tables of /api/heatmap (pipeline/transform.py):
 * a row belongs to cell floor(u * grid), clipped to the map, events weigh n, samples weigh 1, the actor
 * is the player who logged the row. Since grid is the coarse grid times a power of two, the cells of a
 * tile add up to the coarse cells exactly; scripts/check_api.py checks that.
 *
 * cells is a flat list of triples gx, gy, count, with gx and gy from 0 to side - 1 inside the tile.
 */

/** the rows each layer counts, as pipeline/config.py defines them; samples come from positions */
const KINDS: Record<string, string[]> = {
  kills: ["Kill", "BotKill"],
  deaths: ["Killed", "BotKilled", "KilledByStorm"],
  killed: ["Killed", "BotKilled"],
  storm: ["KilledByStorm"],
  loot: ["Loot"],
};

function wholeParam(q: URLSearchParams, name: string, max: number, min = 0): number {
  const value = q.get(name);
  if (value === null || !/^\d{1,3}$/.test(value) || Number(value) < min || Number(value) > max) throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`);
  return Number(value);
}

function layerParam(q: URLSearchParams): { spec: string; name: string; bot: boolean | null } {
  const spec = q.get("layer") ?? "";
  const [name, actor, more] = spec.split(":");
  if (!(HEAT_TILE_NAMES as readonly string[]).includes(name) || (actor !== undefined && actor !== "human" && actor !== "bot") || more !== undefined) {
    throw new BadRequest(`layer is one of ${HEAT_TILE_NAMES.join(", ")}, optionally followed by :human or :bot (traffic and last_seen cannot be split into finer cells)`);
  }
  return { spec, name, bot: actor === undefined ? null : actor === "bot" };
}

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  const layer = layerParam(q);
  if (q.get("level") === "0") throw new BadRequest(`level must be a whole number from 1 to ${HEAT_TILE_MAX_LEVEL} (level 0 is /api/heatmap)`);
  const level = wholeParam(q, "level", HEAT_TILE_MAX_LEVEL, 1);
  const tiles = 2 ** level;
  const x = wholeParam(q, "x", tiles - 1);
  const y = wholeParam(q, "y", tiles - 1);

  // The tile as fractions of the map. Tile edges are multiples of 1 / 2^L, exact as a real. The first
  // and last tile of a row reach past the map, since a row outside it is counted in the edge cell.
  const lo = (i: number) => (i === 0 ? "-Infinity" : String(i / tiles));
  const hi = (i: number) => (i === tiles - 1 ? "Infinity" : String((i + 1) / tiles));
  const [ulo, uhi, vlo, vhi] = [lo(x), hi(x), lo(y), hi(y)];

  const cellsOf = (u: "e" | "p") =>
    u === "e"
      ? sql`least(m.g - 1, greatest(0, floor(e.u::float8 * m.g)))::int - ${x}::int * m.side as gx,
            least(m.g - 1, greatest(0, floor(e.v::float8 * m.g)))::int - ${y}::int * m.side as gy`
      : sql`least(m.g - 1, greatest(0, floor(p.u::float8 * m.g)))::int - ${x}::int * m.side as gx,
            least(m.g - 1, greatest(0, floor(p.v::float8 * m.g)))::int - ${y}::int * m.side as gy`;
  const grid = sql`select heat_grid::int as side, heat_grid::int * ${tiles}::int as g from maps where map_id = ${f.map}`;

  const [, rows, maps] = (await Promise.all([
    checkFilter(f),
    layer.name === "samples"
      ? sql`with chosen as (${chosen(f)}), m as (${grid})
            select gx, gy, count(*)::int as n from (
              select ${cellsOf("p")}
              from positions p
              join journeys jn using (match_id, j)
              join chosen using (match_id)
              cross join m
              where p.map_id = ${f.map}
                and (${layer.bot}::boolean is null or jn.is_bot = ${layer.bot}::boolean)
                and p.u >= ${ulo}::real and p.u < ${uhi}::real and p.v >= ${vlo}::real and p.v < ${vhi}::real
            ) a group by gx, gy order by gx, gy`
      : sql`with chosen as (${chosen(f)}), m as (${grid})
            select gx, gy, sum(n)::int as n from (
              select ${cellsOf("e")}, e.n
              from events e
              join chosen using (match_id)
              cross join m
              where e.map_id = ${f.map}
                and e.kind = any(${KINDS[layer.name]}::text[])
                and (${layer.bot}::boolean is null or e.is_bot = ${layer.bot}::boolean)
                and e.u >= ${ulo}::real and e.u < ${uhi}::real and e.v >= ${vlo}::real and e.v < ${vhi}::real
            ) a group by gx, gy order by gx, gy`,
    sql`${grid}`,
  ])) as [void, Row[], Row[]];

  const side: number = maps[0].side;
  const cells: number[] = [];
  let max = 0;
  let total = 0;
  for (const r of rows) {
    cells.push(r.gx, r.gy, r.n);
    if (r.n > max) max = r.n;
    total += r.n;
  }
  const span = 10000 / tiles;
  return json(
    {
      map: f.map,
      layer: layer.spec,
      level,
      x,
      y,
      side,
      grid: side * tiles,
      rect: { u0: x * span, v0: y * span, u1: (x + 1) * span, v1: (y + 1) * span },
      max,
      total,
      cells,
    },
    { post, canonical: canonicalOf(f, q, { layer: layer.spec, level, x, y }) },
  );
}

export const GET = route(handler);
export const POST = route(handler);
