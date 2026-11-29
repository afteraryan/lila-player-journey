"""The inferred layer on the real Feb 2026 sample, checked against the numbers
in the analysis. Skipped when the zip is not present. Set LILA_RAW_ZIP to use a
zip somewhere else (for example from a git worktree)."""

import json
import os
from pathlib import Path

import pytest

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.infer import COMBAT_EVENTS, run, write_files
from pipeline.transform import transform

ZIP = Path(os.environ.get("LILA_RAW_ZIP") or REPO_DIR / "data" / "raw" / "player_data.zip")
pytestmark = pytest.mark.skipif(not ZIP.exists(), reason="data/raw/player_data.zip not present")


MAPS = ["AmbroseValley", "GrandRift", "Lockdown"]


@pytest.fixture(scope="module")
def layer():
    return run(ZIP)


@pytest.fixture(scope="module")
def clean():
    return transform(read_source(ZIP), load_config())


def count(out, kind):
    return sum(1 for i in out["items"] if i["type"] == kind)


def test_exit_zones(layer):
    def zones(m):
        z = layer[m]["zones"]
        return (sum(x["confidence"] == "likely" for x in z), sum(x["confidence"] == "assumption" for x in z), sum(x["journeys"] for x in z))

    assert zones("AmbroseValley") == (6, 0, 199)
    assert zones("GrandRift") == (4, 0, 22)
    assert zones("Lockdown") == (5, 2, 56)


def test_every_human_has_one_outcome(layer):
    expected = {
        # map: (extracted, disappeared without a fall, likely fall death)
        "AmbroseValley": (199, 38, 2),
        "GrandRift": (22, 4, 1),
        "Lockdown": (56, 15, 2),
    }
    for m, (ext, dis, fall) in expected.items():
        out = layer[m]
        assert (count(out, "extracted"), count(out, "disappeared"), count(out, "likely_fall_death")) == (ext, dis, fall)
        c = out["counts"]
        assert c["died"] + ext + dis + fall == c["human_journeys"]
    # the analysis counts falls inside "disappeared": 40, 5 and 17, 62 in all
    assert sum(count(o, "disappeared") + count(o, "likely_fall_death") for o in layer.values()) == 62
    assert sum(count(o, "extracted") for o in layer.values()) == 277


def test_the_two_ambrose_falls_are_at_one_spot(layer):
    falls = [i for i in layer["AmbroseValley"]["items"] if i["type"] == "likely_fall_death"]
    assert len(falls) == 2
    a, b = falls
    # u, v are minimap fractions times 10000 and the map is 900 units wide
    assert abs(a["u"] - b["u"]) * 900 / 10000 < 5 and abs(a["v"] - b["v"]) * 900 / 10000 < 5
    assert all(f["evidence"]["others_same_drop_kept_playing"] == 4 for f in falls)


def test_kill_and_died_same_moment(layer):
    items = [i for o in layer.values() for i in o["items"] if i["type"] == "kill_and_died_same_moment"]
    assert len(items) == 3
    assert all(i["evidence"]["other_human_files_in_match"] == 0 for i in items)
    assert sorted(i["evidence"]["rows_after"] for i in items) == [0, 1, 1]


def test_human_like_bots(layer):
    items = [i for o in layer.values() for i in o["items"] if i["type"] == "human_like_bot"]
    ids = sorted(i["evidence"]["user_id"] for i in items)
    assert ids == ["1379"] * 2 + ["1402"] + ["1429"] * 14
    assert all(i["evidence"]["lowest_bot_id_on_map"] for i in items)


def test_untracked_opponents(layer):
    checked = {k: sum(o["counts"]["combat_events_checked"][k] for o in layer.values()) for k in COMBAT_EVENTS}
    untracked = {k: sum(o["counts"]["combat_events_untracked"][k] for o in layer.values()) for k in COMBAT_EVENTS}
    print("checked", checked, "untracked", untracked)
    # The analysis said about 2,205 of 2,232. 2,232 counts raw rows; the clean
    # tables drop 9 of them (the duplicate file and the files written twice).
    assert checked["BotKill"] == 2223
    assert 2190 <= untracked["BotKill"] <= 2210
    # no human ever shares a match with another human
    assert untracked["Kill"] == checked["Kill"] == 3
    assert untracked["Killed"] == checked["Killed"] == 3


def test_items_carry_real_ids_not_indexes(layer):
    for out in layer.values():
        assert out["version"] == 2
        for i in out["items"]:
            assert "match" not in i
            assert isinstance(i["match_id"], str) and not i["match_id"].endswith(".nakama-0")
            assert isinstance(i["user_id"], str) and isinstance(i["j"], int)
        assert [z["id"] for z in out["zones"]] == [f"exit{k}" for k in range(1, len(out["zones"]) + 1)]


def test_items_point_at_clean_journeys(layer, clean):
    """(match_id, j) is a journey of that map in the clean tables, with the same user_id."""
    users = {(r.match_id, int(r.j)): (str(r.user_id), r.map_id) for r in clean.journeys.itertuples()}
    for m in MAPS:
        for i in layer[m]["items"]:
            assert users.get((i["match_id"], i["j"])) == (i["user_id"], m), (m, i)


def test_outcomes_sit_at_the_last_position(layer, clean):
    """An outcome sits at the journey's last movement sample in the clean tables (the
    sample the website draws as the last position): same time, same whole-number position."""
    p = clean.positions.sort_values(["match_id", "j", "seq"])
    last = p.groupby(["match_id", "j"]).tail(1).set_index(["match_id", "j"])
    for m in MAPS:
        for i in layer[m]["items"]:
            if i["type"] in ("extracted", "disappeared", "likely_fall_death"):
                r = last.loc[(i["match_id"], i["j"])]
                assert int(r["t"]) == i["t"], (m, i)
                assert (round(float(r["u"]) * 10000), round(float(r["v"]) * 10000)) == (i["u"], i["v"]), (m, i)


def test_out_writes_what_was_worked_out(layer, tmp_path):
    """--out writes each map's layer as it was worked out (the database load does not need the files)."""
    files = write_files(layer, tmp_path)
    assert sorted(f.name for f in files) == sorted(f"inferred_{m}.json" for m in MAPS)
    for m, out in layer.items():
        assert json.loads((tmp_path / f"inferred_{m}.json").read_text(encoding="utf-8")) == json.loads(json.dumps(out)), m
