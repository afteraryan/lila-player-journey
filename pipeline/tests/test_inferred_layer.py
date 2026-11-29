"""The inferred layer on the real Feb 2026 sample, checked against the numbers
in the analysis. Skipped when the zip is not present. Set LILA_RAW_ZIP to use a
zip somewhere else (for example from a git worktree)."""

import json
import os
from pathlib import Path

import pytest

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.infer import COMBAT_EVENTS, OUT_DIR, run
from pipeline.transform import transform

ZIP = Path(os.environ.get("LILA_RAW_ZIP") or REPO_DIR / "data" / "raw" / "player_data.zip")
pytestmark = pytest.mark.skipif(not ZIP.exists(), reason="data/raw/player_data.zip not present")


MAPS = ["AmbroseValley", "GrandRift", "Lockdown"]


@pytest.fixture(scope="module")
def layer():
    return run(ZIP, write=False)


@pytest.fixture(scope="module")
def clean_journeys():
    cfg = load_config()
    return transform(read_source(ZIP), cfg).journeys


def _written(m):
    return json.loads((OUT_DIR / f"inferred_{m}.json").read_text(encoding="utf-8"))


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


def test_items_point_at_clean_journeys(clean_journeys):
    """(match_id, j) is a journey in the clean tables, with the same user_id."""
    users = {(r.match_id, int(r.j)): str(r.user_id) for r in clean_journeys.itertuples()}
    for m in MAPS:
        for i in _written(m)["items"]:
            assert users.get((i["match_id"], i["j"])) == i["user_id"], (m, i)


def test_items_agree_with_the_viewer_files():
    """The viewer shows the same player for (match_id, j) as the item names."""
    meta = json.loads((OUT_DIR / "meta.json").read_text(encoding="utf-8"))
    pids = json.loads((OUT_DIR / "player_ids.json").read_text(encoding="utf-8"))
    for mp in meta["maps"]:
        index = {row[0]: k for k, row in enumerate(mp["matches"])}
        for i in _written(mp["id"])["items"]:
            assert i["match_id"] in index, (mp["id"], i)
            assert pids[mp["id"]][index[i["match_id"]]][i["j"]] == i["user_id"], (mp["id"], i)


def test_outcomes_sit_at_the_viewer_last_position():
    """An outcome sits at the journey's last position in m_<Map>.json."""
    meta = json.loads((OUT_DIR / "meta.json").read_text(encoding="utf-8"))
    for mp in meta["maps"]:
        m = mp["id"]
        index = {row[0]: k for k, row in enumerate(mp["matches"])}
        p = json.loads((OUT_DIR / f"m_{m}.json").read_text(encoding="utf-8"))["p"]
        last = {(r[0], r[10]): (r[7], r[8], r[9]) for r in p}
        for i in _written(m)["items"]:
            if i["type"] in ("extracted", "disappeared", "likely_fall_death"):
                t, u, v = last[(index[i["match_id"]], i["j"])]
                # u and v may differ by 1 from rounding (the viewer file went through the API)
                assert t == i["t"] and abs(u - i["u"]) <= 1 and abs(v - i["v"]) <= 1, (m, i)


def test_written_files_match_a_fresh_run(layer):
    for m, out in layer.items():
        assert _written(m) == json.loads(json.dumps(out)), m
