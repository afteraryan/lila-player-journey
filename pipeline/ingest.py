"""Load a delivery of LILA BLACK telemetry into the database.

    python -m pipeline.ingest --source data/raw/player_data.zip
    python -m pipeline.ingest --source data/raw/player_data.zip --dry-run

Steps: read the raw files (extract.py), clean them (transform.py), check the
result (validate.py), write it to Postgres (load.py). With --dry-run the last
step is skipped, so the cleaning can be checked without a database.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .config import load_config
from .extract import read_source
from .transform import transform
from .validate import check


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=Path, required=True, help="the zip from LILA, or a folder with the same layout")
    parser.add_argument("--dry-run", action="store_true", help="clean and check, but do not write to the database")
    args = parser.parse_args()

    cfg = load_config()
    raw = read_source(args.source)
    clean = transform(raw, cfg)

    problems = check(clean, cfg)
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

    loaded = load(clean, cfg, str(args.source))
    print(f"Loaded into the database: {loaded}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
