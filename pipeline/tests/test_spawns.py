"""Spawn areas: the pipeline must give the same areas the Map page drew before
it read the database. Those areas were the file public/data/spawn_points.json,
deleted on 29 Nov 2026 when the website moved onto the database; its numbers
are kept below (OLD_FILE, copied from the file at commit a5199af) so the test
still checks that the pipeline reproduces them, without the file. The other
tests check the areas against the clean tables. Skipped when the zip is not
present. Set LILA_RAW_ZIP to use a zip somewhere else (for example from a git
worktree)."""

import os
from pathlib import Path

import pytest

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.spawns import SPAWN_MIN_STARTS, build_spawn_areas
from pipeline.transform import transform
from pipeline.validate import check_spawn_areas

ZIP = Path(os.environ.get("LILA_RAW_ZIP") or REPO_DIR / "data" / "raw" / "player_data.zip")
pytestmark = pytest.mark.skipif(not ZIP.exists(), reason="data/raw/player_data.zip not present")

# The old file, per map: journeys of each actor, then one row per area:
# (id, actor, starts, px, py, world_x, world_z, died, died_first_3_min, reached_exit, disappeared)
# px, py are the centre on a 1024 pixel grid; the outcome counts are None for bot areas.
OLD_FILE = {
    "AmbroseValley": {
        "humans_total": 554,
        "bots_total": 268,
        "areas": [
            ("H1", "human", 86, 725, 540, 267.3, -47.6, 49, 14, 35, 2),
            ("H2", "human", 84, 688, 237, 235.1, 218.7, 47, 15, 28, 9),
            ("H3", "human", 79, 60, 485, -317.4, 0.6, 40, 8, 29, 10),
            ("H4", "human", 77, 301, 902, -105.1, -366.1, 42, 6, 27, 8),
            ("H5", "human", 75, 225, 104, -171.9, 335.7, 44, 10, 28, 3),
            ("H6", "human", 71, 258, 704, -143.0, -191.9, 44, 27, 23, 4),
            ("H7", "human", 67, 83, 882, -296.8, -348.5, 38, 8, 26, 3),
            ("H8", "human", 15, 104, 897, -278.5, -361.2, 11, 0, 3, 1),
            ("B1", "bot", 47, 233, 123, -165.2, 318.5, None, None, None, None),
            ("B2", "bot", 46, 105, 871, -278.0, -338.6, None, None, None, None),
            ("B3", "bot", 43, 673, 250, 221.2, 206.9, None, None, None, None),
            ("B4", "bot", 42, 309, 888, -98.2, -353.5, None, None, None, None),
            ("B5", "bot", 32, 708, 545, 251.9, -52.1, None, None, None, None),
            ("B6", "bot", 27, 74, 469, -304.7, 14.7, None, None, None, None),
            ("B7", "bot", 26, 266, 697, -135.9, -185.7, None, None, None, None),
            ("B8", "bot", 3, 243, 722, -156.4, -207.5, None, None, None, None),
        ],
    },
    "GrandRift": {
        "humans_total": 57,
        "bots_total": 52,
        "areas": [
            ("H1", "human", 15, 116, 444, -224.2, 39.3, 9, 2, 6, 0),
            ("H2", "human", 14, 803, 236, 165.6, 157.2, 9, 0, 5, 0),
            ("H3", "human", 11, 320, 392, -108.4, 68.8, 7, 2, 3, 1),
            ("H4", "human", 9, 363, 825, -84.1, -177.0, 3, 3, 3, 3),
            ("H5", "human", 8, 950, 591, 248.9, -44.4, 2, 1, 5, 1),
            ("B1", "bot", 13, 917, 593, 230.5, -45.3, None, None, None, None),
            ("B2", "bot", 12, 148, 449, -205.9, 36.5, None, None, None, None),
            ("B3", "bot", 12, 390, 811, -68.5, -168.9, None, None, None, None),
            ("B4", "bot", 8, 794, 257, 160.7, 144.9, None, None, None, None),
            ("B5", "bot", 4, 336, 414, -99.6, 55.9, None, None, None, None),
            ("B6", "bot", 3, 332, 366, -101.5, 83.2, None, None, None, None),
        ],
    },
    "Lockdown": {
        "humans_total": 170,
        "bots_total": 124,
        "areas": [
            ("H1", "human", 27, 424, 289, -85.8, 217.4, 14, 4, 10, 3),
            ("H2", "human", 25, 149, 640, -354.9, -125.4, 7, 1, 13, 5),
            ("H3", "human", 24, 156, 374, -347.9, 134.8, 11, 4, 9, 4),
            ("H4", "human", 19, 729, 290, 212.0, 216.6, 13, 3, 4, 2),
            ("H5", "human", 19, 653, 189, 137.6, 315.6, 14, 1, 5, 0),
            ("H6", "human", 17, 387, 424, -122.0, 86.0, 14, 10, 3, 0),
            ("H7", "human", 14, 802, 555, 283.5, -41.9, 8, 2, 5, 1),
            ("H8", "human", 13, 274, 318, -232.6, 189.4, 9, 6, 3, 1),
            ("H9", "human", 12, 332, 774, -175.7, -256.1, 7, 2, 4, 1),
            ("B1", "bot", 21, 728, 304, 211.1, 202.9, None, None, None, None),
            ("B2", "bot", 20, 174, 382, -329.6, 126.8, None, None, None, None),
            ("B3", "bot", 19, 794, 560, 275.2, -47.2, None, None, None, None),
            ("B4", "bot", 15, 166, 634, -337.8, -118.8, None, None, None, None),
            ("B5", "bot", 15, 281, 329, -225.3, 178.2, None, None, None, None),
            ("B6", "bot", 14, 332, 764, -176.0, -246.2, None, None, None, None),
            ("B7", "bot", 10, 644, 198, 129.2, 307.0, None, None, None, None),
            ("B8", "bot", 6, 864, 395, 344.0, 114.0, None, None, None, None),
        ],
    },
}

@pytest.fixture(scope="module")
def built():
    cfg = load_config()
    clean = transform(read_source(ZIP), cfg)
    return clean, build_spawn_areas(clean, cfg)


def test_spawn_areas_pass_their_checks(built):
    clean, areas = built
    assert check_spawn_areas(areas, clean) == []
    assert areas.groupby("map_id").size().to_dict() == {"AmbroseValley": 16, "GrandRift": 11, "Lockdown": 17}


def test_spawn_areas_agree_with_the_clean_tables(built):
    """Every area holds at least SPAWN_MIN_STARTS journeys, the human outcome
    counts fit inside its starts, and its centre lies on the minimap."""
    clean, areas = built
    assert (areas["starts"] >= SPAWN_MIN_STARTS).all()
    humans = areas[areas["actor"] == "human"]
    assert (humans["died"] <= humans["starts"]).all()
    assert (humans["died_first_3_min"] <= humans["died"]).all()
    j = clean.journeys
    for map_id, g in areas.groupby("map_id"):
        n_h = int(((j["map_id"] == map_id) & ~j["is_bot"]).sum())
        assert int(g.loc[g["actor"] == "human", "journeys_of_actor"].iloc[0]) == n_h


def test_spawn_areas_equal_the_old_file(built):
    _, areas = built
    for map_id, data in OLD_FILE.items():
        mine = areas[areas["map_id"] == map_id].set_index("area_id")
        assert sorted(mine.index) == sorted(a[0] for a in data["areas"])
        for area_id, actor, starts, px, py, wx, wz, died, early, _, _ in data["areas"]:
            a = mine.loc[area_id]
            assert a["actor"] == actor
            assert (a["starts"], a["px"], a["py"]) == (starts, px, py)
            assert (a["world_x"], a["world_z"]) == (wx, wz)
            if actor == "human":
                assert (a["died"], a["died_first_3_min"]) == (died, early)
        assert int(mine["journeys_of_actor"][mine["actor"] == "human"].iloc[0]) == data["humans_total"]
        assert int(mine["journeys_of_actor"][mine["actor"] == "bot"].iloc[0]) == data["bots_total"]


def test_spawn_outcomes_from_the_inferred_layer_equal_the_old_file():
    from pipeline import config as C
    from pipeline.infer import _file_rows, infer_map

    cfg = load_config()
    raw = read_source(ZIP)
    clean = transform(raw, cfg)
    rows = _file_rows(raw.rows)
    rows["match_id"] = rows["match_id"].str.removesuffix(C.MATCH_ID_SUFFIX)
    items = [i for m in cfg.maps for i in infer_map(m, clean, rows, cfg)["items"]]
    outcomes = {(i["match_id"], i["j"]): i["type"] for i in items if i["type"] in ("extracted", "disappeared", "likely_fall_death")}
    areas = build_spawn_areas(clean, cfg, outcomes).set_index(["map_id", "area_id"])
    for map_id, data in OLD_FILE.items():
        for area_id, actor, _, _, _, _, _, _, _, reached, gone in data["areas"]:
            if actor == "human":
                a = areas.loc[(map_id, area_id)]
                assert (a["reached_exit"], a["disappeared"]) == (reached, gone)
