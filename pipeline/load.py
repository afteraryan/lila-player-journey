"""Step 4: write the clean tables into Postgres.

The load is safe to repeat. Everything belonging to the days in this delivery
is deleted and written again inside one transaction, so the database is never
half loaded and running the script twice gives the same result as running it
once. Days that are not in the delivery are left alone, with two exceptions
counted over the whole delivery: spawn areas and the inferred layer are
replaced for every map the delivery touches. (With one delivery holding all
the data, as now, that is exact. With many deliveries they should be counted
again over everything in the database; see PHASES.md.)

The per-local-day heat table is rebuilt in SQL from the per-match heat of
every match on the affected local days, then checked against that sum before
the transaction is committed.

A delivery must contain whole days. The files of one match can sit in two day
folders (see validate.py), so loading a single folder on its own could load
half a match.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pandas as pd
import psycopg

from . import config as C
from .transform import Clean

SCHEMA = C.PIPELINE_DIR / "schema.sql"
# infer.py gives positions as whole numbers 0 to 10000; the tables keep 0 to 1
INFER_UV_SCALE = 10000


def database_url() -> str:
    """Reads DATABASE_URL from the environment, or from .env.local at the repo
    root (that file is written by `vercel env pull`)."""
    url = os.environ.get("DATABASE_URL_UNPOOLED") or os.environ.get("DATABASE_URL")
    env_file = C.REPO_DIR / ".env.local"
    if not url and env_file.exists():
        values = {}
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"')
        url = values.get("DATABASE_URL_UNPOOLED") or values.get("DATABASE_URL")
    if not url:
        raise SystemExit("DATABASE_URL is not set. Run `vercel env pull` or export it.")
    return url


def _copy(cur: psycopg.Cursor, table: str, df: pd.DataFrame, columns: list[str]) -> None:
    with cur.copy(f"copy {table} ({', '.join(columns)}) from stdin") as copy:
        for row in df[columns].itertuples(index=False, name=None):
            # missing values (NaN, None, pd.NA) become SQL null
            copy.write_row(tuple(None if (v is None or (not isinstance(v, (str, bytes, list, dict)) and pd.isna(v))) else v for v in row))


def load(clean: Clean, cfg: C.Config, source: str, spawn_areas: pd.DataFrame, inferred: dict[str, dict]) -> dict:
    """Writes one delivery. `spawn_areas` comes from spawns.py and `inferred`
    (map id to infer.py's result) from infer.py. Both are counted over the
    delivery, so they replace what the database holds for its maps."""
    days = sorted(clean.matches["day"].unique())
    events = clean.events.merge(clean.journeys[["match_id", "j", "day", "is_bot"]], on=["match_id", "j"])
    matches = clean.matches.rename(columns={"both": "both_logged"})
    maps = sorted(clean.matches["map_id"].unique())
    items = pd.DataFrame([{**i, "map_id": m} for m, out in inferred.items() for i in out["items"]])
    if len(items):
        if "other_side" not in items:
            items["other_side"] = None
        items["evidence"] = items["evidence"].map(lambda e: json.dumps(e, ensure_ascii=False))
        items["u"] = items["u"] / INFER_UV_SCALE
        items["v"] = items["v"] / INFER_UV_SCALE
    zones = pd.DataFrame([{**z, "map_id": m} for m, out in inferred.items() for z in out["zones"]])
    if len(zones):
        zones["u"] = zones["u"] / INFER_UV_SCALE
        zones["v"] = zones["v"] / INFER_UV_SCALE
    rules = next(iter(inferred.values()))["rules"] if inferred else {}

    with psycopg.connect(database_url()) as conn, conn.cursor() as cur:
        cur.execute(SCHEMA.read_text(encoding="utf-8"))

        for m in cfg.maps.values():
            cur.execute(
                """insert into maps (map_id, name, scale, origin_x, origin_z, image, heat_grid)
                   values (%s, %s, %s, %s, %s, %s, %s)
                   on conflict (map_id) do update set name = excluded.name, scale = excluded.scale,
                     origin_x = excluded.origin_x, origin_z = excluded.origin_z,
                     image = excluded.image, heat_grid = excluded.heat_grid""",
                (m.id, m.name, m.scale, m.origin_x, m.origin_z, m.image, cfg.heat_grid),
            )

        # The local days these matches fall on. Their summed heat is rebuilt
        # below from heat_match_cells, so matches of neighbouring deliveries
        # that share a local day are counted too.
        cur.execute("select distinct local_day from matches where day = any(%s) and local_day is not null", (days,))
        local_days = sorted({d for (d,) in cur.fetchall()} | set(clean.matches["local_day"].unique()))

        # replace these days (journeys, positions, events, per-match heat and
        # inferred items go with their match)
        cur.execute("delete from matches where day = any(%s)", (days,))
        cur.execute("delete from heat_cells where day = any(%s)", (days,))

        _copy(cur, "matches", matches, ["match_id", "map_id", "day", "started_at", "ended_at", "duration_s", "humans", "bots", "kills", "deaths", "storm_deaths", "loot", "local_day", "files", "fights", "both_logged"])
        _copy(cur, "journeys", clean.journeys, ["match_id", "j", "user_id", "is_bot", "mixed_signals", "outcome", "first_t", "last_t", "n_positions", "kills", "loot"])
        _copy(cur, "positions", clean.positions, ["match_id", "j", "seq", "t", "x", "y", "z", "u", "v", "map_id"])
        _copy(cur, "events", events, ["match_id", "j", "t", "kind", "n", "x", "y", "z", "u", "v", "map_id", "day", "is_bot"])
        _copy(cur, "heat_cells", clean.heat_cells, ["map_id", "day", "layer", "actor", "gx", "gy", "n"])
        _copy(cur, "heat_match_cells", clean.heat_match_cells, ["match_id", "layer", "actor", "gx", "gy", "n"])

        # how far apart two joined samples can be, per map (for the box select route)
        cur.execute(
            """update maps m set max_step = s.step
               from (select map_id, max(sqrt((u - pu) ^ 2 + (v - pv) ^ 2)) as step
                     from (select map_id, u, v, lag(u) over w as pu, lag(v) over w as pv, t - lag(t) over w as dt
                           from positions window w as (partition by match_id, j order by seq)) pairs
                     where dt <= %s group by map_id) s
               where m.map_id = s.map_id""",
            (C.MAX_GAP_SECONDS,),
        )

        cur.execute("delete from heat_cells_local_day where local_day = any(%s)", (local_days,))
        cur.execute(
            """insert into heat_cells_local_day (map_id, local_day, layer, actor, gx, gy, n)
               select m.map_id, m.local_day, h.layer, h.actor, h.gx, h.gy, sum(h.n)
               from heat_match_cells h join matches m using (match_id)
               where m.local_day = any(%s)
               group by m.map_id, m.local_day, h.layer, h.actor, h.gx, h.gy""",
            (local_days,),
        )

        # spawn areas and the inferred layer are counted over the delivery
        cur.execute("delete from spawn_areas where map_id = any(%s)", (maps,))
        _copy(cur, "spawn_areas", spawn_areas, ["map_id", "area_id", "actor", "starts", "u", "v", "world_x", "world_z", "died", "died_first_3_min", "reached_exit", "disappeared"])
        for t, r in rules.items():
            cur.execute(
                """insert into inference_rules (type, name, how, confidence) values (%s, %s, %s, %s)
                   on conflict (type) do update set name = excluded.name, how = excluded.how, confidence = excluded.confidence""",
                (t, r["name"], r["how"], r["confidence"]),
            )
        cur.execute("delete from exit_zones where map_id = any(%s)", (maps,))
        cur.execute("delete from inferences where map_id = any(%s)", (maps,))
        cur.execute("delete from inference_counts where map_id = any(%s)", (maps,))
        if len(zones):
            with cur.copy("copy exit_zones (map_id, zone_id, confidence, name, x, z, u, v, journeys, median_minute, days, spread) from stdin") as copy:
                for row in zones[["map_id", "id", "confidence", "name", "x", "z", "u", "v", "journeys", "median_minute", "days", "spread"]].itertuples(index=False, name=None):
                    copy.write_row(row)
        if len(items):
            _copy(cur, "inferences", items, ["map_id", "match_id", "j", "user_id", "type", "t", "u", "v", "confidence", "other_side", "text", "evidence"])
        for m, out in inferred.items():
            cur.execute("insert into inference_counts (map_id, counts) values (%s, %s)", (m, json.dumps(out["counts"])))

        cur.execute(
            "insert into ingest_runs (source, days, report) values (%s, %s, %s)",
            (source, days, json.dumps(clean.report, default=str)),
        )

        # read back what the database now holds for these days, as a final check
        loaded = {}
        for table, sql in {
            "matches": "select count(*) from matches where day = any(%s)",
            "journeys": "select count(*) from journeys join matches using (match_id) where day = any(%s)",
            "positions": "select count(*) from positions join matches using (match_id) where day = any(%s)",
            "events": "select count(*) from events where day = any(%s)",
            "heat_cells": "select count(*) from heat_cells where day = any(%s)",
            "heat_match_cells": "select count(*) from heat_match_cells join matches using (match_id) where day = any(%s)",
            "inferences": "select count(*) from inferences join matches using (match_id) where day = any(%s)",
        }.items():
            cur.execute(sql, (days,))
            loaded[table] = cur.fetchone()[0]
        cur.execute("select count(*) from spawn_areas where map_id = any(%s)", (maps,))
        loaded["spawn_areas"] = cur.fetchone()[0]
        cur.execute("select count(*) from exit_zones where map_id = any(%s)", (maps,))
        loaded["exit_zones"] = cur.fetchone()[0]
        expected = {
            "matches": len(clean.matches),
            "journeys": len(clean.journeys),
            "positions": len(clean.positions),
            "events": len(clean.events),
            "heat_cells": len(clean.heat_cells),
            "heat_match_cells": len(clean.heat_match_cells),
            "inferences": len(items),
            "spawn_areas": len(spawn_areas),
            "exit_zones": len(zones),
        }
        if loaded != expected:
            raise RuntimeError(f"database holds {loaded}, expected {expected}. Nothing was saved.")

        # the per-local-day heat must be exactly the sum of the per-match heat
        cur.execute(
            """with summed as (
                 select m.map_id, m.local_day, h.layer, h.actor, h.gx, h.gy, sum(h.n)::int as n
                 from heat_match_cells h join matches m using (match_id)
                 where m.local_day = any(%(d)s)
                 group by 1, 2, 3, 4, 5, 6),
               stored as (
                 select map_id, local_day, layer, actor, gx, gy, n from heat_cells_local_day where local_day = any(%(d)s))
               select (select count(*) from (select * from summed except all select * from stored) a)
                    + (select count(*) from (select * from stored except all select * from summed) b)""",
            {"d": local_days},
        )
        differ = cur.fetchone()[0]
        if differ:
            raise RuntimeError(f"heat_cells_local_day differs from the sum of heat_match_cells in {differ} rows. Nothing was saved.")
        # for a delivery that is all the database holds, it must also equal what transform.py counted
        cur.execute("select count(*) from heat_cells_local_day where local_day = any(%s)", (local_days,))
        loaded["heat_cells_local_day"] = cur.fetchone()[0]
        cur.execute("select count(*) from matches where local_day = any(%s) and not (day = any(%s))", (local_days, days))
        if cur.fetchone()[0] == 0 and loaded["heat_cells_local_day"] != len(clean.heat_local_cells):
            raise RuntimeError(f"heat_cells_local_day holds {loaded['heat_cells_local_day']} rows, transform.py counted {len(clean.heat_local_cells)}. Nothing was saved.")
    return loaded
