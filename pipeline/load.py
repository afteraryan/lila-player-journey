"""Step 4: write the clean tables into Postgres.

The load is safe to repeat. Everything belonging to the days in this delivery
is deleted and written again inside one transaction, so the database is never
half loaded and running the script twice gives the same result as running it
once. Days that are not in the delivery are left alone.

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
            copy.write_row(row)


def load(clean: Clean, cfg: C.Config, source: str) -> dict:
    days = sorted(clean.matches["day"].unique())
    events = clean.events.merge(clean.journeys[["match_id", "j", "day", "is_bot"]], on=["match_id", "j"])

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

        # replace these days (journeys, positions and events go with their match)
        cur.execute("delete from matches where day = any(%s)", (days,))
        cur.execute("delete from heat_cells where day = any(%s)", (days,))

        _copy(cur, "matches", clean.matches, ["match_id", "map_id", "day", "started_at", "ended_at", "duration_s", "humans", "bots", "kills", "deaths", "storm_deaths", "loot"])
        _copy(cur, "journeys", clean.journeys, ["match_id", "j", "user_id", "is_bot", "mixed_signals", "outcome", "first_t", "last_t", "n_positions", "kills", "loot"])
        _copy(cur, "positions", clean.positions, ["match_id", "j", "seq", "t", "x", "y", "z", "u", "v"])
        _copy(cur, "events", events, ["match_id", "j", "t", "kind", "n", "x", "y", "z", "u", "v", "map_id", "day", "is_bot"])
        _copy(cur, "heat_cells", clean.heat_cells, ["map_id", "day", "layer", "actor", "gx", "gy", "n"])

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
        }.items():
            cur.execute(sql, (days,))
            loaded[table] = cur.fetchone()[0]
        expected = {
            "matches": len(clean.matches),
            "journeys": len(clean.journeys),
            "positions": len(clean.positions),
            "events": len(clean.events),
            "heat_cells": len(clean.heat_cells),
        }
        if loaded != expected:
            raise RuntimeError(f"database holds {loaded}, expected {expected}. Nothing was saved.")
    return loaded
