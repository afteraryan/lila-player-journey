import { connection } from "next/server";
import { sql } from "@/lib/server/db";
import { json, noteVersion, route, urlVersion, type Row } from "@/lib/server/http";

/**
 * GET /api/meta
 * Everything the website needs before the user has chosen anything: the maps,
 * which days have data on each map, and which load of the data this is.
 *
 * `version` is the id of the last ingest run. `v` is what to put in data URLs
 * as v=: the version and the deployment, so a new load of the data or a new
 * deploy gives new cache keys. Answers under the current `v` are kept by the
 * browser for a day; this answer only a minute, plus up to 4 minutes used once
 * more while the browser fetches it again (src/lib/server/http.ts), so a new
 * load or deploy is seen within about 5 minutes.
 * `days` are UTC dates the matches ended on (how LILA files its data).
 * `localDays` are the local dates (UTC+8) the matches started on: the
 * website's dates and what the days filter of every data route uses.
 */
export const GET = route(async () => {
  await connection(); // answer at request time, from the database
  const [maps, days, localDays, runs] = (await Promise.all([
    sql`select map_id, name, scale, origin_x, origin_z, image, heat_grid from maps order by map_id`,
    sql`select map_id, day::text as day, count(*)::int as matches,
               sum(humans)::int as humans, sum(bots)::int as bots
        from matches group by map_id, day order by day`,
    sql`select map_id, local_day::text as day, count(*)::int as matches,
               sum(humans)::int as humans, sum(bots)::int as bots
        from matches where local_day is not null group by map_id, local_day order by local_day`,
    sql`select run_id, finished_at from ingest_runs order by run_id desc limit 1`,
  ])) as Row[][];

  const per = (list: Row[], id: string) =>
    list.filter((d) => d.map_id === id).map((d) => ({ day: d.day, matches: d.matches, humans: d.humans, bots: d.bots }));

  const version = runs[0] ? Number(runs[0].run_id) : null;
  noteVersion(version);
  return json({
    version,
    v: urlVersion(version),
    timeZone: "UTC+8",
    maps: maps.map((m) => {
      const mapDays = per(days, m.map_id);
      return {
        id: m.map_id,
        name: m.name,
        image: m.image,
        scale: m.scale,
        originX: m.origin_x,
        originZ: m.origin_z,
        heatGrid: m.heat_grid,
        matches: mapDays.reduce((sum, d) => sum + d.matches, 0),
        days: mapDays,
        localDays: per(localDays, m.map_id),
      };
    }),
    localDays: [...new Set(localDays.map((d) => d.day as string))].sort(),
    dataLoadedAt: runs[0]?.finished_at ?? null,
  }, { meta: true });
});
