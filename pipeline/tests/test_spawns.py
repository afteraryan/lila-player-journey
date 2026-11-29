"""Spawn areas: the pipeline must give the same areas as the spawn_points.json
file the Map page drew before it read the database. Skipped when the zip or
the old file is not present."""

import json
from pathlib import Path

import pytest

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.spawns import build_spawn_areas
from pipeline.transform import transform
from pipeline.validate import check_spawn_areas

ZIP = REPO_DIR / "data" / "raw" / "player_data.zip"
OLD = REPO_DIR / "public" / "data" / "spawn_points.json"
pytestmark = pytest.mark.skipif(not ZIP.exists(), reason="data/raw/player_data.zip not present")


@pytest.fixture(scope="module")
def built():
    cfg = load_config()
    clean = transform(read_source(Path(ZIP)), cfg)
    return clean, build_spawn_areas(clean, cfg)


def test_spawn_areas_pass_their_checks(built):
    clean, areas = built
    assert check_spawn_areas(areas, clean) == []
    assert areas.groupby("map_id").size().to_dict() == {"AmbroseValley": 16, "GrandRift": 11, "Lockdown": 17}


@pytest.mark.skipif(not OLD.exists(), reason="public/data/spawn_points.json not present")
def test_spawn_areas_equal_the_old_file(built):
    _, areas = built
    old = json.loads(OLD.read_text(encoding="utf-8"))
    for map_id, data in old.items():
        mine = areas[areas["map_id"] == map_id].set_index("area_id")
        assert sorted(mine.index) == sorted(s["id"] for s in data["spawns"])
        for s in data["spawns"]:
            a = mine.loc[s["id"]]
            assert a["actor"] == s["type"]
            assert (a["starts"], a["px"], a["py"]) == (s["starts"], s["px"], s["py"])
            assert (a["world_x"], a["world_z"]) == (s["world_x"], s["world_z"])
            if s["type"] == "human":
                assert (a["died"], a["died_first_3_min"]) == (s["died"], s["died_first_3_min"])
        assert int(mine["journeys_of_actor"][mine["actor"] == "human"].iloc[0]) == data["humans_total"]
        assert int(mine["journeys_of_actor"][mine["actor"] == "bot"].iloc[0]) == data["bots_total"]


@pytest.mark.skipif(not OLD.exists(), reason="public/data/spawn_points.json not present")
def test_spawn_outcomes_from_the_inferred_layer_equal_the_old_file():
    from pipeline import config as C
    from pipeline.infer import _file_rows, infer_map

    cfg = load_config()
    raw = read_source(Path(ZIP))
    clean = transform(raw, cfg)
    rows = _file_rows(raw.rows)
    rows["match_id"] = rows["match_id"].str.removesuffix(C.MATCH_ID_SUFFIX)
    items = [i for m in cfg.maps for i in infer_map(m, clean, rows, cfg)["items"]]
    outcomes = {(i["match_id"], i["j"]): i["type"] for i in items if i["type"] in ("extracted", "disappeared", "likely_fall_death")}
    areas = build_spawn_areas(clean, cfg, outcomes).set_index(["map_id", "area_id"])
    old = json.loads(OLD.read_text(encoding="utf-8"))
    for map_id, data in old.items():
        for s in data["spawns"]:
            if s["type"] == "human":
                a = areas.loc[(map_id, s["id"])]
                assert (a["reached_exit"], a["disappeared"]) == (s["reached_exit"], s["disappeared"])
