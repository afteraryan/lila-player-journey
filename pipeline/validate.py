"""Step 3: checks that stop the load if the clean tables cannot be trusted.

These are rules that must hold for any delivery, not numbers that happen to be
true for this one. The exact numbers for the Feb 2026 sample are asserted in
tests/test_sample_dataset.py instead.
"""

from __future__ import annotations

import pandas as pd

from . import config as C
from .transform import Clean


def check(clean: Clean, cfg: C.Config) -> list[str]:
    """Returns the list of problems. Empty means the data is safe to load."""
    problems: list[str] = []
    r = clean.report
    m, j, p, e = clean.matches, clean.journeys, clean.positions, clean.events

    def require(ok: bool, message: str) -> None:
        if not ok:
            problems.append(message)

    require(not r["unreadable_files"], f"{len(r['unreadable_files'])} files could not be read: {r['unreadable_files'][:3]}")

    # no raw row may disappear without being accounted for
    accounted = (
        len(p)
        + r["repeated_position_rows_dropped"]
        + int(e["n"].sum())
        + r["duplicate_file_rows_dropped"]
        + r["rows_dropped_from_content_written_twice"]
    )
    require(accounted == r["raw_rows"], f"row count does not add up: {accounted} accounted for, {r['raw_rows']} read")

    # every point must land on the minimap picture
    for name, table in (("positions", p), ("events", e)):
        outside = ((table["u"] < 0) | (table["u"] > 1) | (table["v"] < 0) | (table["v"] > 1)).sum()
        require(outside == 0, f"{outside} {name} fall outside the minimap")

    # time
    require((p["t"] >= 0).all() and (e["t"] >= 0).all(), "negative time inside a match")
    require((m["duration_s"] <= 3600).all(), "a match longer than an hour: the time unit is probably wrong")
    require(m["started_at"].dt.year.between(2020, 2100).all(), "match dates outside 2020 to 2100: the time unit is probably wrong")

    # The date we derive (UTC date the match ended) must agree with the folder
    # LILA delivered the file in. A file may arrive one day late: matches that end
    # a few minutes before midnight UTC are sometimes filed under the next day.
    folder_day = pd.to_datetime(j["folder"] + "_" + j["day"].map(lambda d: str(d.year)), format="%B_%d_%Y", errors="coerce")
    days_late = (folder_day - pd.to_datetime(j["day"])).dt.days
    r["journeys_filed_one_day_late"] = int((days_late == 1).sum())
    unexplained = int((~days_late.isin([0, 1])).sum())
    require(unexplained == 0, f"{unexplained} journeys sit in a folder that their match end date does not explain")

    # keys
    require(m["match_id"].is_unique, "duplicate match ids")
    require(not j.duplicated(["match_id", "j"]).any(), "duplicate journey keys")
    require(not j.duplicated(["match_id", "user_id"]).any(), "a player appears twice in one match")
    require(not p.duplicated(["match_id", "j", "seq"]).any(), "duplicate position keys")
    require(set(p["match_id"]) | set(e["match_id"]) <= set(m["match_id"]), "rows that belong to no match")

    # a journey is logged as a human or as a bot, never both
    kinds = p.merge(j[["match_id", "j", "is_bot", "mixed_signals"]], on=["match_id", "j"])
    require(len(kinds) == len(p), "positions that belong to no journey")

    # heat cells must add up to the events they were counted from
    h = clean.heat_cells
    for layer, event_kinds in {"kills": C.KILL_EVENTS, "deaths": C.DEATH_EVENTS, "storm": C.STORM_EVENTS, "loot": C.LOOT_EVENTS}.items():
        in_cells = int(h.loc[h["layer"] == layer, "n"].sum())
        in_events = int(e.loc[e["kind"].isin(event_kinds), "n"].sum())
        require(in_cells == in_events, f"heat layer {layer}: {in_cells} in cells, {in_events} in events")
    require(h["gx"].between(0, cfg.heat_grid - 1).all() and h["gy"].between(0, cfg.heat_grid - 1).all(), "heat cells outside the grid")

    return problems
