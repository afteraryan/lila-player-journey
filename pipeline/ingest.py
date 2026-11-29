"""Load a delivery of LILA BLACK telemetry into the database.

    python -m pipeline.ingest --source data/raw/player_data.zip
    python -m pipeline.ingest --source data/raw/player_data.zip --dry-run

Steps: read the raw files (extract.py), clean them (transform.py), check the
result (validate.py), work out the inferred layer (infer.py) and the spawn
areas (spawns.py) from the clean tables, check those, and write everything to
Postgres in one transaction (load.py). With --dry-run the last step is
skipped, so the cleaning can be checked without a database.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import config as C
from .config import load_config
from .extract import read_source
from .infer import _file_rows, check_outcomes, infer_map
from .spawns import build_spawn_areas
from .transform import transform
from .validate import check, check_spawn_areas


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=Path, required=True, help="the zip from LILA, or a folder with the same layout")
    parser.add_argument("--dry-run", action="store_true", help="clean and check, but do not write to the database")
    args = parser.parse_args()

    cfg = load_config()
    raw = read_source(args.source)
    clean = transform(raw, cfg)

    problems = check(clean, cfg)

    # the inferred layer, from the clean tables plus the raw row order
    rows = _file_rows(raw.rows)
    rows["match_id"] = rows["match_id"].str.removesuffix(C.MATCH_ID_SUFFIX)
    maps = sorted(clean.matches["map_id"].unique())
    inferred = {m: infer_map(m, clean, rows, cfg) for m in maps}
    for out in inferred.values():
        problems += check_outcomes(out)
    outcomes = {(i["match_id"], i["j"]): i["type"] for out in inferred.values() for i in out["items"] if i["type"] in ("extracted", "disappeared", "likely_fall_death")}

    spawn_areas = build_spawn_areas(clean, cfg, outcomes)
    problems += check_spawn_areas(spawn_areas, clean)

    clean.report["spawn_areas"] = {m: int((spawn_areas["map_id"] == m).sum()) for m in maps}
    clean.report["inferred"] = {m: {k: v for k, v in out["counts"].items() if not isinstance(v, dict)} for m, out in inferred.items()}

    print(json.dumps(clean.report, indent=2, default=str))
    if problems:
        print("\nNOT LOADED. The data failed these checks:", file=sys.stderr)
        for p in problems:
            print(f"  - {p}", file=sys.stderr)
        return 1
    print("\nAll checks passed.")

    if args.dry_run:
        print("Dry run: nothing written to the database.")
        return 0

    from .load import load

    loaded = load(clean, cfg, str(args.source), spawn_areas, inferred)
    print(f"Loaded into the database: {loaded}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
