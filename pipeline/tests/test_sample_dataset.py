"""The cleaned Feb 2026 sample, checked against the numbers in LILA's README
and the quirks found by hand. Skipped when the zip is not present."""

from pathlib import Path

import pytest

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.transform import transform
from pipeline.validate import check

ZIP = REPO_DIR / "data" / "raw" / "player_data.zip"
pytestmark = pytest.mark.skipif(not ZIP.exists(), reason="data/raw/player_data.zip not present")


@pytest.fixture(scope="module")
def clean():
    cfg = load_config()
    result = transform(read_source(Path(ZIP)), cfg)
    assert check(result, cfg) == []
    return result


def test_matches_the_readme_quick_stats(clean):
    assert clean.report["files_read"] == 1243
    assert clean.report["raw_rows"] == 89104  # README: "~89,000"
    assert len(clean.matches) == 796
    assert clean.journeys["user_id"].nunique() == 339
    assert clean.matches["map_id"].value_counts().to_dict() == {"AmbroseValley": 566, "Lockdown": 171, "GrandRift": 59}


def test_time_is_read_as_seconds(clean):
    m = clean.matches
    assert clean.report["timestamp_unit_detected"] == "seconds"
    assert str(m["started_at"].min().date()) == "2026-02-09"  # one match starts 2 minutes before midnight
    assert str(m["ended_at"].max().date()) == "2026-02-14"
    assert sorted(str(d) for d in m["day"].unique()) == ["2026-02-10", "2026-02-11", "2026-02-12", "2026-02-13", "2026-02-14"]
    assert 13 <= m["duration_s"].min() and m["duration_s"].max() < 15 * 60


def test_duplicate_file_is_loaded_once(clean):
    assert len(clean.report["duplicate_files_dropped"]) == 1
    assert len(clean.journeys) == 1242


def test_humans_and_bots(clean):
    j = clean.journeys
    assert int((~j["is_bot"]).sum()) == 781
    assert int(j["is_bot"].sum()) == 461
    # numeric ids whose files contain human-style events
    assert int(j["mixed_signals"].sum()) == 17
    assert clean.report["mixed_signal_user_ids"] == ["1379", "1402", "1429"]


def test_no_event_is_lost(clean):
    counts = clean.events.groupby("kind")["n"].sum().to_dict()
    # raw counts minus the 88 rows of the duplicate file (6 Loot, 3 BotKill, 1 BotKilled among them)
    assert counts["Kill"] == 3 and counts["Killed"] == 3
    assert counts["KilledByStorm"] == 39
    assert sum(counts.values()) == clean.report["event_rows_represented"]
    positions_kept = len(clean.positions)
    r = clean.report
    assert positions_kept + r["repeated_position_rows_dropped"] + sum(counts.values()) + r["duplicate_file_rows_dropped"] + r["rows_dropped_from_content_written_twice"] == 89104


def test_content_written_twice_is_kept_once(clean):
    # 3 files hold their whole content twice, back to back
    assert len(clean.report["files_with_content_written_twice"]) == 3
    assert clean.report["rows_dropped_from_content_written_twice"] == 190
    # once those are handled, no movement row repeats anywhere: only pickups and kills do
    assert clean.report["repeated_position_rows_dropped"] == 0


def test_everything_lands_on_the_map(clean):
    for table in (clean.positions, clean.events):
        assert table["u"].between(0, 1).all() and table["v"].between(0, 1).all()


def test_local_day_is_the_websites_date(clean):
    m = clean.matches
    # the website's five dates, 10 to 14 Feb in UTC+8
    assert sorted(str(d) for d in m["local_day"].unique()) == ["2026-02-10", "2026-02-11", "2026-02-12", "2026-02-13", "2026-02-14"]
    # 179 of 796 matches started on a later local date than the UTC date they ended on
    assert int((m["local_day"] != m["day"]).sum()) == 179


def test_match_score_parts(clean):
    m = clean.matches
    assert (m["files"] == m["humans"] + m["bots"]).all()
    # the same totals the old scripts/build_match_score.py printed from the viewer files
    assert int(m["fights"].sum()) == 2599
    assert int(m["both"].sum()) == 31


def test_per_day_heat_is_the_sum_of_per_match_heat(clean):
    from pipeline import config as C
    from pipeline.validate import per_day_matches_per_match

    hm = clean.heat_match_cells
    assert per_day_matches_per_match(clean.heat_cells, hm, clean.matches, "day", C.HEAT_LAYERS_PER_UTC_DAY, "heat_cells") == []
    assert per_day_matches_per_match(clean.heat_local_cells, hm, clean.matches, "local_day", C.HEAT_LAYERS, "heat_cells_local_day") == []
    # and the check does catch a wrong cell
    broken = clean.heat_local_cells.copy()
    broken.loc[broken.index[0], "n"] += 1
    assert per_day_matches_per_match(broken, hm, clean.matches, "local_day", C.HEAT_LAYERS, "x") != []


def test_heat_layers_count_what_the_heatmaps_page_draws(clean):
    hm, e = clean.heat_match_cells, clean.events
    total = hm.groupby("layer")["n"].sum()
    # Kill Locations: Kill and BotKill rows of humans and bots
    assert total["kills"] == e.loc[e["kind"].isin({"Kill", "BotKill"}), "n"].sum()
    # Death Locations: Killed and BotKilled, the storm on its own layer
    assert total["killed"] == e.loc[e["kind"].isin({"Killed", "BotKilled"}), "n"].sum()
    assert total["storm"] == 39
    # Human Traffic and Bot Traffic: movement samples
    assert total["samples"] == len(clean.positions)
    by_actor = hm[hm["layer"] == "samples"].groupby("actor")["n"].sum()
    bots = clean.journeys.set_index(["match_id", "j"])["is_bot"]
    is_bot = clean.positions.set_index(["match_id", "j"]).index.map(bots).to_numpy(dtype=bool)
    assert by_actor["bot"] == int(is_bot.sum()) and by_actor["human"] == int((~is_bot).sum())
    # the original per-day table did not change
    assert len(clean.heat_cells) == 160588
