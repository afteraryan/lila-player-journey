import { connection } from "next/server";
import { sql } from "@/lib/server/db";
import { json, route, type Row } from "@/lib/server/http";

/**
 * GET /api/meta
 * Everything the website needs before the user has chosen anything: the maps,
 * which days have data on each map, and when the data was last loaded.
 */
export const GET = route(async () => {
  await connection(); // answer at request time, from the database
  const [maps, days, runs] = (await Promise.all([
    sql`select map_id, name, scale, origin_x, origin_z, image, heat_grid from maps order by map_id`,
    sql`select map_id, day::text as day, count(*)::int as matches,
               sum(humans)::int as humans, sum(bots)::int as bots
        from matches group by map_id, day order by day`,
    sql`select finished_at from ingest_runs order by run_id desc limit 1`,
  ])) as Row[][];

  return json({
    maps: maps.map((m) => {
      const mapDays = days.filter((d) => d.map_id === m.map_id);
      return {
        id: m.map_id,
        name: m.name,
        image: m.image,
        scale: m.scale,
        originX: m.origin_x,
        originZ: m.origin_z,
        heatGrid: m.heat_grid,
        matches: mapDays.reduce((sum, d) => sum + d.matches, 0),
        days: mapDays.map((d) => ({ day: d.day, matches: d.matches, humans: d.humans, bots: d.bots })),
      };
    }),
    dataLoadedAt: runs[0]?.finished_at ?? null,
  });
});
