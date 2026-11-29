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

    # per-match heat: every layer adds up to what it was counted from
    hm = clean.heat_match_cells
    sums = hm.groupby("layer")["n"].sum().to_dict()
    sources = {
        "kills": int(e.loc[e["kind"].isin(C.KILL_EVENTS), "n"].sum()),
        "deaths": int(e.loc[e["kind"].isin(C.DEATH_EVENTS), "n"].sum()),
        "killed": int(e.loc[e["kind"].isin(C.KILLED_EVENTS), "n"].sum()),
        "storm": int(e.loc[e["kind"].isin(C.STORM_EVENTS), "n"].sum()),
        "loot": int(e.loc[e["kind"].isin(C.LOOT_EVENTS), "n"].sum()),
        "samples": len(p),
        "last_seen": int((j["outcome"] == "alive_at_last_sample").sum() - (j.loc[j["outcome"] == "alive_at_last_sample", "n_positions"] == 0).sum()),
    }
    for layer, expected in sources.items():
        require(int(sums.get(layer, 0)) == expected, f"per-match heat layer {layer}: {sums.get(layer, 0)} in cells, {expected} in the rows it counts")
    require(set(hm["layer"]) <= set(C.HEAT_LAYERS), f"unknown per-match heat layers {set(hm['layer']) - set(C.HEAT_LAYERS)}")
    require(not hm.duplicated(["match_id", "layer", "actor", "gx", "gy"]).any(), "duplicate per-match heat cells")
    require(set(hm["match_id"]) <= set(m["match_id"]), "per-match heat cells of an unknown match")

    # the per-day tables must equal the per-match rows of that day, cell by cell
    for table, name, day_column, layers in (
        (h, "heat_cells", "day", C.HEAT_LAYERS_PER_UTC_DAY),
        (clean.heat_local_cells, "heat_cells_local_day", "local_day", C.HEAT_LAYERS),
    ):
        problems.extend(per_day_matches_per_match(table, hm, m, day_column, layers, name))

    # Match Data Score parts
    require((m["files"] == m["humans"] + m["bots"]).all(), "score: files is not humans plus bots")
    require((m["both"] <= m["fights"]).all(), "score: more fights logged by both sides than fights")
    # the local date is the UTC start date moved by the offset, so it is the UTC end date or the day after
    gap = (pd.to_datetime(m["local_day"]) - pd.to_datetime(m["day"])).dt.days
    require(gap.isin([0, 1]).all(), "a local day that is not the UTC end day or the day after")

    return problems


def per_day_matches_per_match(day_cells: pd.DataFrame, match_cells: pd.DataFrame, matches: pd.DataFrame, day_column: str, layers: list[str], name: str) -> list[str]:
    """A per-day heat table must hold, for every cell, exactly the sum of the
    per-match cells of the matches of that day."""
    key = ["map_id", day_column, "layer", "actor", "gx", "gy"]
    summed = (
        match_cells[match_cells["layer"].isin(layers)]
        .merge(matches[["match_id", "map_id", day_column]], on="match_id")
        .groupby(key, as_index=False)["n"].sum()
    )
    both = day_cells[key + ["n"]].merge(summed, on=key, how="outer", suffixes=("_day", "_match"), indicator=True)
    differ = both[(both["_merge"] != "both") | (both["n_day"] != both["n_match"])]
    if len(differ):
        return [f"{name}: {len(differ)} cells differ from the sum of heat_match_cells, for example {differ.head(3).to_dict('records')}"]
    return []


def check_spawn_areas(areas: pd.DataFrame, clean: Clean) -> list[str]:
    problems = []
    if areas.duplicated(["map_id", "area_id"]).any():
        problems.append("duplicate spawn area ids")
    if not (areas["u"].between(0, 1).all() and areas["v"].between(0, 1).all()):
        problems.append("a spawn area outside the minimap")
    j = clean.journeys
    for (map_id, actor), g in areas.groupby(["map_id", "actor"]):
        n = int(((j["map_id"] == map_id) & (j["is_bot"] == (actor == "bot"))).sum())
        if g["starts"].sum() > n:
            problems.append(f"{map_id} {actor} spawn areas hold {g['starts'].sum()} starts but there are {n} journeys")
    return problems
