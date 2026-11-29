import { sql } from "@/lib/server/db";
import { uvInt } from "@/lib/server/filter";
import { json, mapParam, NotFound, route, type Row } from "@/lib/server/http";

/**
 * GET /api/spawns?map=AmbroseValley
 * The spawn areas of a map: places where many journeys began, counted over
 * every loaded day (they do not follow the match filters). See
 * pipeline/spawns.py for the rule. u, v is the centre (whole numbers 0 to
 * 10000); the human-only counts are null for bot areas.
 */
export const GET = route(async (request: Request) => {
  const map = mapParam(new URL(request.url).searchParams);
  const [maps, rows] = (await Promise.all([
    sql`select map_id from maps where map_id = ${map}`,
    sql`select area_id, actor, starts, u, v, world_x, world_z, died, died_first_3_min, reached_exit, disappeared
        from spawn_areas where map_id = ${map}
        order by actor desc, length(area_id), area_id`,
  ])) as Row[][];
  if (!maps.length) throw new NotFound("No map with that id.");
  return json({
    map,
    areas: rows.map((a) => ({
      id: a.area_id,
      bot: a.actor === "bot",
      starts: a.starts,
      u: uvInt(a.u),
      v: uvInt(a.v),
      worldX: a.world_x,
      worldZ: a.world_z,
      died: a.died,
      diedFirst3Min: a.died_first_3_min,
      reachedExit: a.reached_exit,
      disappeared: a.disappeared,
    })),
  });
});
