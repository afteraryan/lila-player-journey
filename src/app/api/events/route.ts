import { sql } from "@/lib/server/db";
import { canonicalOf, checkFilter, chosen, GROUP_KINDS, GROUPS, groupOf, inRect, MatchIndex, otherIsHuman, pickedOnly, pickParam, readFilter, uvInt } from "@/lib/server/filter";
import { BadRequest, capParam, intParam, json, listOf, oneOf, rectParam, requestParams, route, UV, type Row } from "@/lib/server/http";

/**
 * GET /api/events?map=GrandRift&groups=kill,death,storm&actor=all[&u0=..&v0=..&u1=..&v1=..][&cap=25000][&cell=157][&pick=e325a53a.0,...][&filter...]
 * Kills, deaths, storm deaths and loot of a map, following the shared filter.
 *
 * groups: kill (Kill, BotKill), death (Killed, BotKilled), storm
 * (KilledByStorm), loot (Loot). actor: who logged the row (human, bot, all).
 * An optional rectangle u0, v0, u1, v1 (whole numbers 0 to 10000) keeps only
 * what lies inside it.
 *
 * Up to `cap` rows the answer is every event (complete: true). Over it, the
 * answer is counts per cell of `cell` map units (complete: false), so the
 * page can draw groups and ask again, zoomed in, for a smaller rectangle.
 * `counts` always gives, for every group and actor, the rows and their
 * weight (n) inside the filter and rectangle, whatever groups were asked for.
 *
 * pick (optional) keeps only the events of the journeys it names
 * (src/lib/filter.ts, parsePick); counts follow it too.
 *
 * Legacy parameters still work: markers (= groups), limit (= cap), from/to
 * (UTC days).
 */
const CAP = 25_000;
const CAP_MAX = 100_000;
const CELL = 157; // about 10000 / 64
/**
 * The grouped answer has at most one entry per cell, group and actor, so its size is set by how many
 * cells the rectangle holds. At most 128 by 128 cells (the page asks for about 64 across), so a small
 * `cell` over a big rectangle cannot turn the grouped answer back into one entry per event.
 */
const MAX_CELLS = 128 * 128;

async function handler(request: Request) {
  const { q, post } = await requestParams(request);
  const f = readFilter(q);
  if (q.get("groups") === null && q.get("markers") !== null) q.set("groups", q.get("markers")!);
  const groups = listOf(q, "groups", GROUPS).sort((a, b) => GROUPS.indexOf(a) - GROUPS.indexOf(b));
  const actor = oneOf(q, "actor", ["human", "bot", "all"] as const, "all");
  const rect = rectParam(q);
  const cap = q.get("cap") === null && q.get("limit") !== null ? Math.min(CAP_MAX, Math.max(1, intParam(q, "limit", CAP, CAP_MAX))) : capParam(q, "cap", CAP, CAP_MAX);
  const cell = capParam(q, "cell", CELL, UV);
  const kinds = [...new Set(groups.flatMap((g) => GROUP_KINDS[g]))];
  const bot = actor === "all" ? null : actor === "bot";
  const r = rect ?? { u0: 0, v0: 0, u1: 1, v1: 1 };
  const across = (a: number, b: number) => Math.max(1, Math.ceil(((b - a) * UV) / cell));
  if (across(r.u0, r.u1) * across(r.v0, r.v1) > MAX_CELLS) {
    throw new BadRequest(`cell is too small for this rectangle: at most ${MAX_CELLS} cells (128 by 128) in a grouped answer`);
  }

  const pick = pickParam(q, post);
  const where = rect ? sql`e.map_id = ${f.map} and ${inRect("e", rect)} ${pickedOnly("e", f.map, pick)}` : sql`e.map_id = ${f.map} ${pickedOnly("e", f.map, pick)}`;

  const [, countRows] = (await Promise.all([
    checkFilter(f, pick),
    sql`with chosen as (${chosen(f)})
        select e.kind, e.is_bot, count(*)::int as rows, sum(e.n)::int as n
        from events e join chosen c using (match_id)
        where ${where}
        group by e.kind, e.is_bot`,
  ])) as [void, Row[]];

  const counts = Object.fromEntries(GROUPS.map((g) => [g, { human: { rows: 0, n: 0 }, bot: { rows: 0, n: 0 } }]));
  let total = 0;
  for (const c of countRows) {
    const g = GROUPS[groupOf(c.kind)];
    const who = c.is_bot ? "bot" : "human";
    counts[g][who].rows += c.rows;
    counts[g][who].n += c.n;
    if (kinds.includes(c.kind) && (bot === null || c.is_bot === bot)) total += c.rows;
  }
  const canonical = canonicalOf(f, q, {
    groups: groups.length === GROUPS.length ? null : groups.join(","),
    actor: actor === "all" ? null : actor,
    u0: rect ? uvInt(r.u0) : null,
    v0: rect ? uvInt(r.v0) : null,
    u1: rect ? uvInt(r.u1) : null,
    v1: rect ? uvInt(r.v1) : null,
    cap: cap === CAP ? null : cap,
    cell: cell === CELL ? null : cell,
    pick: pick?.text,
  });
  const base = { map: f.map, groups: GROUPS, total, cap, counts };

  if (total <= cap) {
    const rows = (await sql`with chosen as (${chosen(f)})
        select e.match_id, e.t, e.kind, e.is_bot, e.u, e.v, e.j, e.n
        from events e join chosen c using (match_id)
        where ${where} and e.kind = any(${kinds}::text[])
          and (${bot}::boolean is null or e.is_bot = ${bot}::boolean)
        order by c.started_at, e.match_id, e.t, e.j, e.event_id`) as Row[];
    const idx = new MatchIndex();
    return json(
      {
        ...base,
        complete: true,
        columns: ["m", "t", "g", "otherHuman", "bot", "u", "v", "j", "n"],
        rows: rows.map((e) => [idx.of(e.match_id), e.t, groupOf(e.kind), otherIsHuman(e.kind) ? 1 : 0, e.is_bot ? 1 : 0, uvInt(e.u), uvInt(e.v), e.j, e.n]),
        matchIds: idx.ids,
      },
      { post, canonical },
    );
  }

  // too many to send one by one: counts per cell, per group and actor
  const size = cell / UV;
  const grouped = (await sql`with chosen as (${chosen(f)})
      select floor(e.u / ${size}::float8)::int as cx, floor(e.v / ${size}::float8)::int as cy, e.kind, e.is_bot,
             count(*)::int as rows, sum(e.n)::int as n, avg(e.u)::float8 as u, avg(e.v)::float8 as v
      from events e join chosen c using (match_id)
      where ${where} and e.kind = any(${kinds}::text[])
        and (${bot}::boolean is null or e.is_bot = ${bot}::boolean)
      group by 1, 2, 3, 4`) as Row[];
  // one entry per cell, group and actor (Kill and BotKill share the kill group)
  const merged = new Map<string, { cx: number; cy: number; g: number; bot: number; n: number; rows: number; su: number; sv: number }>();
  for (const c of grouped) {
    const g = groupOf(c.kind);
    const key = `${c.cx}:${c.cy}:${g}:${c.is_bot ? 1 : 0}`;
    const m = merged.get(key) ?? { cx: c.cx, cy: c.cy, g, bot: c.is_bot ? 1 : 0, n: 0, rows: 0, su: 0, sv: 0 };
    m.n += c.n;
    m.rows += c.rows;
    m.su += c.u * c.rows;
    m.sv += c.v * c.rows;
    merged.set(key, m);
  }
  const cells = [...merged.values()]
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx || a.g - b.g || a.bot - b.bot)
    .map((m) => [m.cx, m.cy, m.g, m.bot, m.n, m.rows, uvInt(m.su / m.rows), uvInt(m.sv / m.rows)]);
  return json({ ...base, complete: false, cell, cellColumns: ["cx", "cy", "g", "bot", "n", "rows", "u", "v"], cells }, { post, canonical });
}

export const GET = route(handler);
export const POST = route(handler);
