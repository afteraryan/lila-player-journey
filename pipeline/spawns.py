"""Spawn areas: places where many journeys began.

This reproduces the old public/data/spawn_points.json (deleted 29 Nov 2026,
its numbers are kept in tests/test_spawns.py), which was made by a one-off
script in an analysis chat on 28 Nov 2026 and was never added to the repo. The
rule, as that script ran it:

- A journey's spawn is its first movement sample (Position or BotPosition),
  earliest time first.
- Humans (UUID user ids) and bots are grouped separately, per map. Bots whose
  file has Position or Loot rows (human-style rows, see infer.py's
  human_like_bot) are left out of the bot groups.
- Greedy grouping on the ground plane: walk the points in a fixed order; an
  unassigned point and every unassigned point less than SPAWN_RADIUS world
  units from it form a group. Humans are walked in the order their file's
  first row was recorded. Bots are walked busiest first: by how many bot
  spawns lie within SPAWN_RADIUS of the point.
- Groups of SPAWN_MIN_STARTS or more journeys are kept. The centre is the mean
  position. Ids are H1, H2... and B1, B2..., most starts first.

The walking order decides which points group together, so it is copied
exactly, ties included: the old script sorted with numpy's default (not
stable) quicksort over files listed in file name order, and this does the
same. The test in tests/test_spawns.py checks the result against the file's numbers.

For human areas we also count how the journeys ended: died (a death row),
died in the first 3 minutes of their file, and, when the inferred layer is
given, extracted or disappeared (likely fall deaths count as disappeared).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as C
from .transform import Clean

SPAWN_RADIUS = 25.0     # world units
SPAWN_MIN_STARTS = 3    # journeys
EARLY_DEATH_SECONDS = 180
# The old file stored centres on a 1024 pixel grid; we keep that column for
# comparison and serve the exact centre as u, v.
OLD_GRID = 1024


def _greedy(points: np.ndarray, order: np.ndarray) -> np.ndarray:
    labels = -np.ones(len(points), dtype=int)
    c = 0
    for i in order:
        if labels[i] >= 0:
            continue
        near = (np.hypot(*(points - points[i]).T) < SPAWN_RADIUS) & (labels < 0)
        labels[near] = c
        c += 1
    return labels


def build_spawn_areas(clean: Clean, cfg: C.Config, outcomes: dict[tuple, str] | None = None) -> pd.DataFrame:
    """One row per spawn area. `outcomes` maps (match_id, j) of human journeys
    to an inferred outcome type (extracted, disappeared, likely_fall_death)."""
    jkey = ["match_id", "j"]
    j = clean.journeys.merge(clean.matches[["match_id", "started_at"]], on="match_id")
    j["t0_abs"] = j["started_at"].map(lambda d: int(d.timestamp())).astype("int64") + j["first_t"].astype("int64")
    # file name order: <user id>_<match id>.nakama-0
    j["fname"] = j["user_id"] + "_" + j["match_id"] + C.MATCH_ID_SUFFIX
    j = j.sort_values("fname", kind="stable").reset_index(drop=True)

    p = clean.positions.sort_values(["match_id", "j", "t", "seq"], kind="stable")
    first = p.groupby(jkey, sort=False).head(1).set_index(jkey)[["x", "z"]]
    j = j.join(first, on=jkey)
    j = j[j["x"].notna()].reset_index(drop=True)

    e = clean.events
    deaths = e[e["kind"].isin(C.DEATH_EVENTS)].groupby(jkey)["t"].min()
    j["death_t"] = j.set_index(jkey).index.map(deaths)
    loot_rows = e[e["kind"].isin(C.LOOT_EVENTS)].groupby(jkey).size()
    pos_rows = clean.positions[clean.positions["event"] == C.HUMAN_POSITION].groupby(jkey).size()
    key = j.set_index(jkey).index
    human_style = (key.map(loot_rows).fillna(0).to_numpy() > 0) | (key.map(pos_rows).fillna(0).to_numpy() > 0)
    j["human_like"] = j["is_bot"].to_numpy() & human_style

    # Humans of every map were sorted together by the time of their file's first
    # row (numpy's default quicksort, as the old script), then split by map.
    humans = j[~j["is_bot"]].reset_index(drop=True)
    humans = humans.iloc[np.argsort(humans["t0_abs"].to_numpy())]

    rows = []
    for map_id, mc in cfg.maps.items():
        on_map = j[j["map_id"] == map_id]
        for actor in ("human", "bot"):
            g = humans[humans["map_id"] == map_id] if actor == "human" else on_map[on_map["is_bot"] & ~on_map["human_like"]]
            g = g.reset_index(drop=True)
            pts = g[["x", "z"]].to_numpy()
            if actor == "human":
                labels = _greedy(pts, np.arange(len(g)))
            else:
                counts = np.array([np.sum(np.hypot(*(pts - q).T) < SPAWN_RADIUS) for q in pts], dtype=int)
                labels = _greedy(pts, np.argsort(-counts))
            g = g.assign(label=labels)
            # the old script ranked human groups by their label as text ("Am10" before "Am2")
            groups = sorted(g.groupby("label"), key=lambda kv: f"{map_id[:2]}{kv[0]}" if actor == "human" else kv[0])
            areas = []
            for _, members in groups:
                n = len(members)
                if n < SPAWN_MIN_STARTS:
                    continue
                x, z = members["x"].mean(), members["z"].mean()
                u = (x - mc.origin_x) / mc.scale
                v = 1 - (z - mc.origin_z) / mc.scale
                area = {
                    "map_id": map_id,
                    "actor": actor,
                    "starts": n,
                    "world_x": round(float(x), 1),
                    "world_z": round(float(z), 1),
                    "u": float(u),
                    "v": float(v),
                    "px": int(round((x - mc.origin_x) / mc.scale * OLD_GRID)),
                    "py": int(round((1 - (z - mc.origin_z) / mc.scale) * OLD_GRID)),
                    "died": None,
                    "died_first_3_min": None,
                    "reached_exit": None,
                    "disappeared": None,
                }
                if actor == "human":
                    died = members["death_t"].notna()
                    area["died"] = int(died.sum())
                    area["died_first_3_min"] = int((died & (members["death_t"] - members["first_t"] <= EARLY_DEATH_SECONDS)).sum())
                    if outcomes is not None:
                        kinds = [outcomes.get((m, jj)) for m, jj in zip(members["match_id"], members["j"])]
                        area["reached_exit"] = sum(k == "extracted" for k in kinds)
                        area["disappeared"] = sum(k in ("disappeared", "likely_fall_death") for k in kinds)
                areas.append(area)
            areas.sort(key=lambda a: -a["starts"])  # stable: ties keep the order above
            prefix = "H" if actor == "human" else "B"
            for i, a in enumerate(areas, 1):
                a["area_id"] = f"{prefix}{i}"
            rows += areas
        n_h = int((~on_map["is_bot"]).sum())
        n_b = int((on_map["is_bot"] & ~on_map["human_like"]).sum())
        for a in rows:
            if a["map_id"] == map_id:
                a["journeys_of_actor"] = n_h if a["actor"] == "human" else n_b
    cols = ["map_id", "area_id", "actor", "starts", "u", "v", "world_x", "world_z", "px", "py", "died", "died_first_3_min", "reached_exit", "disappeared", "journeys_of_actor"]
    out = pd.DataFrame(rows, columns=cols)
    for c in ("died", "died_first_3_min", "reached_exit", "disappeared"):
        out[c] = out[c].astype("Int64")
    return out
