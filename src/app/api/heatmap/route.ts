import { ACTORS, HEAT_LAYERS } from "@/lib/events";
import { sql } from "@/lib/server/db";
import { dayRange, json, mapParam, oneOf, route, type Row } from "@/lib/server/http";

/**
 * GET /api/heatmap?map=Lockdown&layer=deaths&actor=human&from=2026-02-10&to=2026-02-12
 * A heatmap as a grid of counts. The counting was done when the data was
 * loaded (table heat_cells), so this only adds up small daily rows.
 *
 * cells is a flat list of triples: column, row, count, column, row, count...
 * Column 0 is the left edge and row 0 the top edge of the minimap.
 */
export const GET = route(async (request: Request) => {
  const q = new URL(request.url).searchParams;
  const map = mapParam(q);
  const layer = oneOf(q, "layer", HEAT_LAYERS, "traffic");
  const actor = oneOf(q, "actor", ACTORS, "human");
  const { from, to } = dayRange(q);
  const actors = actor === "all" ? ["human", "bot"] : [actor];

  const [cells, maps] = (await Promise.all([
    sql`select gx, gy, sum(n)::int as n
        from heat_cells
        where map_id = ${map} and layer = ${layer} and actor = any(${actors}::text[])
          and day between ${from}::date and ${to}::date
        group by gx, gy`,
    sql`select heat_grid from maps where map_id = ${map}`,
  ])) as Row[][];

  if (maps.length === 0) {
    return Response.json({ error: "No map with that id." }, { status: 404 });
  }

  const flat: number[] = [];
  let max = 0;
  let total = 0;
  for (const c of cells) {
    flat.push(c.gx, c.gy, c.n);
    if (c.n > max) max = c.n;
    total += c.n;
  }
  return json({ map, layer, actor, grid: maps[0].heat_grid, max, total, cells: flat });
});
