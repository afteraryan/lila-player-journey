"""Step 1: read the raw files exactly as LILA delivered them.

A source is either the zip LILA sent or a folder with the same layout:

    player_data/February_10/<user_id>_<match_id>.nakama-0
    player_data/February_11/...

Each file is an Apache Parquet table without the .parquet extension. Nothing is
cleaned here. The only conversions are the two needed to hold the data at all:

- `event` is stored as raw bytes, so it is cast to text.
- `ts` is typed as a millisecond timestamp, so we take the integer underneath
  it and let transform.py decide what that number means.
"""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

DATA_FILE = re.compile(r"(?:^|/)(?P<folder>[^/]+)/(?P<file>[^/]+\.nakama-\d+)$")
EXPECTED_COLUMNS = ["user_id", "match_id", "map_id", "x", "y", "z", "ts", "event"]


@dataclass
class RawData:
    rows: pd.DataFrame  # one row per raw row, plus folder, file and row_in_file
    files_read: int
    unreadable: list[tuple[str, str]]  # (path, error)


def _iter_files(source: Path) -> Iterator[tuple[str, str, bytes]]:
    """Yields (folder, file name, file bytes) for every data file in the source."""
    if source.is_file():
        with zipfile.ZipFile(source) as z:
            for info in z.infolist():
                m = DATA_FILE.search(info.filename)
                if m and not info.is_dir():
                    yield m["folder"], m["file"], z.read(info)
    else:
        for path in sorted(source.rglob("*.nakama-*")):
            if path.is_file():
                yield path.parent.name, path.name, path.read_bytes()


def _read_one(data: bytes) -> pd.DataFrame:
    table = pq.read_table(io.BytesIO(data))
    missing = [c for c in EXPECTED_COLUMNS if c not in table.column_names]
    if missing:
        raise ValueError(f"missing columns {missing}")
    return pa.table(
        {
            "user_id": table["user_id"].cast(pa.string()),
            "match_id": table["match_id"].cast(pa.string()),
            "map_id": table["map_id"].cast(pa.string()),
            "x": table["x"].cast(pa.float32()),
            "y": table["y"].cast(pa.float32()),
            "z": table["z"].cast(pa.float32()),
            "ts_raw": table["ts"].cast(pa.int64()),
            "event": table["event"].cast(pa.string()),
        }
    ).to_pandas()


def read_source(source: Path) -> RawData:
    frames: list[pd.DataFrame] = []
    unreadable: list[tuple[str, str]] = []
    files_read = 0
    for folder, name, data in _iter_files(source):
        try:
            df = _read_one(data)
        except Exception as error:  # a broken file must not hide the rest
            unreadable.append((f"{folder}/{name}", repr(error)))
            continue
        df["folder"] = folder
        df["file"] = name
        df["row_in_file"] = range(len(df))
        frames.append(df)
        files_read += 1
    if not frames:
        raise SystemExit(f"No data files found in {source}")
    return RawData(pd.concat(frames, ignore_index=True), files_read, unreadable)
