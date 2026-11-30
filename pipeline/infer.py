"""Step 5: the inferred layer, kept apart from LILA's data.

    python -m pipeline.infer --source data/raw/player_data.zip

LILA's rows are never changed. This step reads the clean tables that
extract.py and transform.py build, works out the things the data does not say
directly (where the exits are, who extracted, who disappeared, which bots look
human, which kills have no recorded other side). `ingest.py` runs it and loads
the result into the database (the tables inference_rules, exit_zones,
inferences and inference_counts), which the website reads through
/api/inferences and /api/matches/<id>. Run on its own it only prints a
summary; `--out <dir>` also writes one JSON file per map there
(inferred_<MapId>.json), for looking at the result without a database.

Every item points back at one journey by its real ids: `match_id` (the match
UUID without the ".nakama-0" suffix), `user_id` (a UUID for a human, a number
string for a bot) and `j`, the journey number. (match_id, j) is the key of a
journey in the clean tables and the database `journeys` table. Each item also
carries a time and a minimap position in the API's encoding (whole numbers 0 to
10000, see docs/API.md), says how sure we are, and lists the numbers that back
it up. The website shows these in their own style or hides them all.

This step reads only the clean tables.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from . import config as C
from .config import REPO_DIR, load_config
from .extract import read_source
from .transform import Clean, drop_content_written_twice, drop_duplicate_files, transform

# --- thresholds (from the analysis written up in RAW_INSIGHTS.md) ----------------------

# Two last positions of surviving players closer than this (world units, ground
# plane) belong to the same end spot. Real exit groups are about 2 units across.
EXIT_RADIUS = 8.0
# An end spot needs at least this many journeys to count as an exit at all.
EXIT_MIN_JOURNEYS = 3
# An exit is "likely" with at least this many journeys and used on at least
# EXIT_LIKELY_MIN_DAYS different days. Smaller ones are only "possible".
EXIT_LIKELY_MIN_JOURNEYS = 4
EXIT_LIKELY_MIN_DAYS = 2

# A fall: the last position is at least this many units lower than the one
# before it, and the two samples are at most FALL_MAX_SECONDS apart.
FALL_MIN_DROP = 8.0
FALL_MAX_SECONDS = 10
# Other journeys count as "made the same drop" when their drop lands within
# this many world units of the fall spot.
FALL_SAME_SPOT_RADIUS = 15.0

# A bot killed by a human counts as recorded when some bot file in the match
# ends (its last row of any kind, usually its own death event) within this many
# seconds and world units of the kill.
BOTKILL_MAX_SECONDS = 3
BOTKILL_MAX_UNITS = 40.0
# A human killed by a bot counts as recorded when some bot file in the match has
# a position sample within this many seconds of the death and within
# BOTKILL_MAX_UNITS of it. Positions are logged about every 5 seconds.
BOTKILLED_MAX_SECONDS = 5

# Positions are fractions of the minimap times this number, rounded to whole
# numbers, as the API serves them.
UV_SCALE = 10000

DEFAULT_SOURCE = REPO_DIR / "data" / "raw" / "player_data.zip"

COMBAT_EVENTS = ["BotKill", "BotKilled", "Kill", "Killed"]
OUTCOME_TYPES = ["extracted", "disappeared", "likely_fall_death"]

RULES = {
    "exit_zone": {
        "name": "Exit zone",
        "how": f"The data has no extraction event. We take the last position of every human who did not die and group positions within {EXIT_RADIUS:g} world units, starting from the point with the most neighbours. A group of {EXIT_LIKELY_MIN_JOURNEYS}+ journeys used on {EXIT_LIKELY_MIN_DAYS}+ days is a likely exit; any other group of {EXIT_MIN_JOURNEYS}+ journeys is a possible exit.",
        "confidence": "likely",
    },
    "extracted": {
        "name": "Reached an exit",
        "how": f"A human with no death event whose last position is within {EXIT_RADIUS:g} world units of a likely or possible exit zone. We assume they extracted there.",
        "confidence": "likely",
    },
    "disappeared": {
        "name": "Disappeared",
        "how": f"A human whose record stops with no death event and more than {EXIT_RADIUS:g} world units from every exit zone. Most likely they quit or lost connection. Journeys that match the fall rule are typed likely_fall_death instead, so each journey has one outcome.",
        "confidence": "likely",
    },
    "likely_fall_death": {
        "name": "Likely died from a fall",
        "how": f"A disappeared human whose last position is {FALL_MIN_DROP:g}+ units lower than the one before it, within {FALL_MAX_SECONDS} seconds. The data has no fall death event and no health, so this is our assumption. These are a subset of the disappeared rule.",
        "confidence": "assumption",
    },
    "kill_and_died_same_moment": {
        "name": "Killed a human and died in the same moment",
        "how": "A journey with a Kill and a Killed event at the same second. Either a self-kill or a trade with a human who has no file in the data; the data cannot tell which.",
        "confidence": "sure",
    },
    "human_like_bot": {
        "name": "Bot with human-style rows",
        "how": "A numeric user id (a bot by LILA's rule) whose file has Position or Loot rows, which otherwise only humans have. The evidence says whether it is the lowest bot id on its map.",
        "confidence": "sure",
    },
    "untracked_opponent": {
        "name": "Other side not in the data",
        "how": f"For each human kill or death we look for the other side. A killed bot is recorded if a bot file in the match ends (last row of any kind) within {BOTKILL_MAX_SECONDS} seconds and {BOTKILL_MAX_UNITS:g} units of the kill. A killer bot is recorded if a bot file in the match is within {BOTKILL_MAX_UNITS:g} units at that moment. A human opponent is recorded only if another human file exists in the match. Items are only the events whose other side is missing.",
        "confidence": "likely",
    },
}


# --- helpers -------------------------------------------------------------------------


def _uv(u: float, v: float) -> tuple[int, int]:
    return int(round(float(u) * UV_SCALE)), int(round(float(v) * UV_SCALE))


def _minute(t: float) -> float:
    return round(float(t) / 60, 1)


def _file_rows(raw_rows: pd.DataFrame) -> pd.DataFrame:
    """The raw rows with the same two file fixes transform.py makes, so row
    order inside a file can be used (the clean tables do not keep it)."""
    rows = drop_duplicate_files(raw_rows, {})
    return drop_content_written_twice(rows, {})


def greedy_clusters(points: np.ndarray, radius: float) -> list[np.ndarray]:
    """Groups points: take the unassigned point with the most unassigned
    neighbours within `radius`, make it and those neighbours one group, repeat."""
    if len(points) == 0:
        return []
    dist = np.hypot(points[:, None, 0] - points[None, :, 0], points[:, None, 1] - points[None, :, 1])
    near = dist <= radius
    left = np.ones(len(points), dtype=bool)
    groups = []
    while left.any():
        counts = (near & left[None, :]).sum(axis=1)
        counts[~left] = -1
        seed = int(np.argmax(counts))
        members = np.flatnonzero(near[seed] & left)
        groups.append(members)
        left[members] = False
    return groups


# --- the rules -------------------------------------------------------------------------


def find_exit_zones(ends: pd.DataFrame) -> list[dict]:
    """`ends`: one row per surviving human journey with its last x, z, t, day."""
    pts = ends[["x", "z"]].to_numpy(dtype="float64")
    zones = []
    for members in greedy_clusters(pts, EXIT_RADIUS):
        if len(members) < EXIT_MIN_JOURNEYS:
            continue
        g = ends.iloc[members]
        cx, cz = float(g["x"].mean()), float(g["z"].mean())
        cu, cv = float(g["u"].mean()), float(g["v"].mean())
        days = int(g["day"].nunique())
        likely = len(g) >= EXIT_LIKELY_MIN_JOURNEYS and days >= EXIT_LIKELY_MIN_DAYS
        zones.append(
            {
                "confidence": "likely" if likely else "assumption",
                "name": "likely exit" if likely else "possible exit",
                "x": round(cx, 1),
                "z": round(cz, 1),
                "u": _uv(cu, cv)[0],
                "v": _uv(cu, cv)[1],
                "journeys": int(len(g)),
                "median_minute": _minute(g["t"].median()),
                "days": days,
                # how far the furthest end in the group is from the centre, world units
                "spread": round(float(np.hypot(g["x"] - cx, g["z"] - cz).max()), 1),
            }
        )
    zones.sort(key=lambda z: (z["confidence"] != "likely", -z["journeys"]))
    for i, z in enumerate(zones, 1):
        z["id"] = f"exit{i}"
    return [{"id": z.pop("id"), **z} for z in zones]


def find_drops(pos: pd.DataFrame) -> pd.DataFrame:
    """Every pair of consecutive samples in one journey where height falls by
    FALL_MIN_DROP or more within FALL_MAX_SECONDS. `last` says whether the lower
    sample is the journey's final one."""
    p = pos.sort_values(["match_id", "j", "seq"])
    same = (p["match_id"] == p["match_id"].shift()) & (p["j"] == p["j"].shift())
    drop = p["y"].shift() - p["y"]
    gap = p["t"] - p["t"].shift()
    hit = same & (drop >= FALL_MIN_DROP) & (gap <= FALL_MAX_SECONDS)
    nxt_same = (p["match_id"] == p["match_id"].shift(-1)) & (p["j"] == p["j"].shift(-1))
    out = p.loc[hit, ["match_id", "j", "x", "z", "y", "t"]].copy()
    out["from_y"] = p["y"].shift()[hit]
    out["seconds"] = gap[hit]
    out["last"] = ~nxt_same[hit]
    return out


def infer_map(map_id: str, clean: Clean, rows: pd.DataFrame, cfg: C.Config) -> dict:
    mname = cfg.maps[map_id].name
    J = clean.journeys[clean.journeys["map_id"] == map_id].copy()
    P = clean.positions[clean.positions["map_id"] == map_id].sort_values(["match_id", "j", "seq"])
    E = clean.events[clean.events["map_id"] == map_id]
    R = rows[rows["map_id"] == map_id]

    jkey = ["match_id", "j"]
    last = P.groupby(jkey).tail(1).set_index(jkey)
    prev = P.groupby(jkey).nth(-2).set_index(jkey)
    first = P.groupby(jkey).head(1).set_index(jkey)
    J = J.set_index(jkey)
    file_rows = {k: g.sort_values("row_in_file") for k, g in R.groupby(["folder", "file"], sort=False)}

    user_of = J["user_id"].astype(str).to_dict()

    def ref(match_id, j, t, u, v, kind, confidence, evidence, text):
        uu, vv = _uv(u, v)
        return {"type": kind, "match_id": str(match_id), "user_id": user_of[(match_id, j)], "j": int(j), "t": int(t), "u": uu, "v": vv, "confidence": confidence, "evidence": evidence, "text": text}

    items: list[dict] = []

    # --- exits and the outcome of every human who did not die
    humans = J[~J["is_bot"]]
    alive = humans[humans["outcome"] == "alive_at_last_sample"]
    ends = last.loc[alive.index, ["x", "y", "z", "t", "u", "v"]].join(alive[["day"]])
    zones = find_exit_zones(ends.reset_index())
    zxz = np.array([[z["x"], z["z"]] for z in zones]) if zones else np.zeros((0, 2))

    drops = find_drops(P)  # every journey on this map, humans and bots
    for key, e in ends.iterrows():
        match_id, j = key
        d = np.hypot(zxz[:, 0] - e["x"], zxz[:, 1] - e["z"]) if len(zxz) else np.array([np.inf])
        zi = int(np.argmin(d))
        dist = float(d[zi])
        minute = _minute(e["t"])
        if dist <= EXIT_RADIUS:
            z = zones[zi]
            items.append(ref(match_id, j, e["t"], e["u"], e["v"], "extracted", z["confidence"],
                             {"zone": z["id"], "distance": round(dist, 1), "minute": minute},
                             f"Last seen at minute {minute}, {dist:.1f} units from the centre of exit zone {z['id']} (a {z['name']}), with no death: most likely extracted there."))
            continue

        info = J.loc[key]
        fr = file_rows[(info["folder"], info["file"])]
        last_event = str(fr["event"].iloc[-1])
        has_prev = key in prev.index
        gap = int(e["t"] - prev.loc[key, "t"]) if has_prev else None
        fell = has_prev and (prev.loc[key, "y"] - e["y"] >= FALL_MIN_DROP) and gap <= FALL_MAX_SECONDS
        evidence = {"nearest_zone": zones[zi]["id"] if zones else None, "distance": round(dist, 1), "minute": minute, "last_event": last_event, "last_gap_s": gap}
        if fell:
            from_y = float(prev.loc[key, "y"])
            near = drops[(np.hypot(drops["x"] - e["x"], drops["z"] - e["z"]) <= FALL_SAME_SPOT_RADIUS) & ~drops["last"]]
            near = near[~((near["match_id"] == match_id) & (near["j"] == j))]
            others = int(near[jkey].drop_duplicates().shape[0])
            evidence.update(from_y=round(from_y, 1), to_y=round(float(e["y"]), 1), drop=round(from_y - float(e["y"]), 1), seconds=gap, others_same_drop_kept_playing=others)
            same = f"{others} other journeys made a drop like this here and kept playing." if others else "No other journey made a drop like this here."
            items.append(ref(match_id, j, e["t"], e["u"], e["v"], "likely_fall_death", "assumption", evidence,
                             f"Fell {from_y - e['y']:.1f} units (height {from_y:.1f} to {e['y']:.1f}) in {gap} s at minute {minute}, then nothing more is recorded. {same} Most likely a fall death; the data has no event for it."))
        else:
            items.append(ref(match_id, j, e["t"], e["u"], e["v"], "disappeared", "likely", evidence,
                             f"Recording stops at minute {minute} with no death, {dist:.0f} units from the nearest exit. Most likely the player quit or lost connection."))

    # --- a Kill and a Killed in the same second
    files_in_match = J.groupby(level="match_id").size()
    humans_in_match = humans.groupby(level="match_id").size()
    kd = E[E["kind"].isin(["Kill", "Killed"])]
    for key, g in kd.groupby(jkey):
        both = set(g.loc[g["kind"] == "Kill", "t"]) & set(g.loc[g["kind"] == "Killed", "t"])
        for t in sorted(both):
            info = J.loc[key]
            fr = file_rows[(info["folder"], info["file"])]
            ts_rows = fr[fr["event"].isin(["Kill", "Killed"])]
            after = int((fr["row_in_file"] > ts_rows["row_in_file"].max()).sum())
            row = g[g["t"] == t].iloc[0]
            other_files = int(files_in_match[key[0]] - 1)
            other_humans = int(humans_in_match.get(key[0], 0) - (0 if info["is_bot"] else 1))
            minute = _minute(t)
            items.append(ref(key[0], key[1], t, row["u"], row["v"], "kill_and_died_same_moment", "sure",
                             {"minute": minute, "other_files_in_match": other_files, "other_human_files_in_match": other_humans, "rows_after": after},
                             f"Killed a human and was killed in the same second (minute {minute}); {other_humans} other human files in this match. Either a self-kill or a trade with a human who has no file here; the data cannot tell."))

    # --- bots that have human-style rows
    bots = J[J["is_bot"]]
    lowest = int(bots["user_id"].astype(int).min()) if len(bots) else None
    for key, info in bots[bots["mixed_signals"]].iterrows():
        fr = file_rows[(info["folder"], info["file"])]
        counts = fr["event"].value_counts()
        n_pos, n_loot, n_bot = int(counts.get("Position", 0)), int(counts.get("Loot", 0)), int(counts.get("BotPosition", 0))
        if not (n_pos or n_loot):
            continue
        f = first.loc[key]
        is_lowest = int(info["user_id"]) == lowest
        items.append(ref(key[0], key[1], f["t"], f["u"], f["v"], "human_like_bot", "sure",
                         {"user_id": info["user_id"], "position_rows": n_pos, "bot_position_rows": n_bot, "loot_rows": n_loot, "lowest_bot_id_on_map": is_lowest},
                         f"Bot id {info['user_id']} has {n_pos} Position and {n_loot} Loot rows, which otherwise only humans have" + (", and it is the lowest bot id on this map." if is_lowest else ".")))

    # --- the other side of every human kill and death
    bot_keys = set(bots.index)
    bot_pos = P[[k in bot_keys for k in zip(P["match_id"], P["j"])]]
    bot_rows = pd.concat([bot_pos[jkey + ["t", "x", "z"]], E[[k in bot_keys for k in zip(E["match_id"], E["j"])]][jkey + ["t", "x", "z"]]])
    bot_last = bot_rows.sort_values("t", kind="stable").groupby(jkey).tail(1)
    combat = E[E["kind"].isin(COMBAT_EVENTS)]
    combat = combat[[k in set(humans.index) for k in zip(combat["match_id"], combat["j"])]]
    checked = {k: 0 for k in COMBAT_EVENTS}
    untracked = {k: 0 for k in COMBAT_EVENTS}
    for _, ev in combat.iterrows():
        kind = ev["kind"]
        checked[kind] += int(ev["n"])
        if kind == "BotKill":
            c = bot_last[bot_last["match_id"] == ev["match_id"]]
            ok = ((abs(c["t"] - ev["t"]) <= BOTKILL_MAX_SECONDS) & (np.hypot(c["x"] - ev["x"], c["z"] - ev["z"]) <= BOTKILL_MAX_UNITS)).any()
            other, n_bots = "untracked bot", int(len(c))
        elif kind == "BotKilled":
            c = bot_pos[bot_pos["match_id"] == ev["match_id"]]
            ok = ((abs(c["t"] - ev["t"]) <= BOTKILLED_MAX_SECONDS) & (np.hypot(c["x"] - ev["x"], c["z"] - ev["z"]) <= BOTKILL_MAX_UNITS)).any()
            other, n_bots = "untracked bot", int(c[jkey].drop_duplicates().shape[0])
        else:
            ok = humans_in_match.get(ev["match_id"], 0) > 1
            other, n_bots = "untracked human", None
        if ok:
            continue
        untracked[kind] += int(ev["n"])
        evidence = {"event": kind, "bot_files_in_match": n_bots} if n_bots is not None else {"event": kind, "human_files_in_match": int(humans_in_match.get(ev["match_id"], 0))}
        if ev["n"] > 1:
            evidence["n"] = int(ev["n"])
        text = {
            "BotKill": "The bot killed here has no file in the data.",
            "BotKilled": "The bot that killed this player has no file in the data.",
            "Kill": "The human killed here has no file in the data.",
            "Killed": "The human who killed this player has no file in the data.",
        }[kind]
        item = ref(ev["match_id"], ev["j"], ev["t"], ev["u"], ev["v"], "untracked_opponent", "sure" if kind in ("Kill", "Killed") else "likely", evidence, text)
        item["other_side"] = other
        items.append(item)

    items.sort(key=lambda i: (i["match_id"], i["j"], i["t"], i["type"]))
    counts = {k: sum(1 for i in items if i["type"] == k) for k in RULES if k != "exit_zone"}
    counts["exit_zone"] = len(zones)
    counts["human_journeys"] = int(len(humans))
    counts["died"] = int((humans["outcome"] != "alive_at_last_sample").sum())
    counts["combat_events_checked"] = checked
    counts["combat_events_untracked"] = untracked
    return {"version": 2, "map": map_id, "name": mname, "rules": RULES, "counts": counts, "zones": zones, "items": items}


def check_outcomes(out: dict) -> list[str]:
    """Every human journey must have exactly one outcome: died (in LILA's data),
    extracted, disappeared or likely_fall_death."""
    problems = []
    c = out["counts"]
    seen: dict[tuple, int] = {}
    for i in out["items"]:
        if i["type"] in OUTCOME_TYPES:
            seen[(i["match_id"], i["j"])] = seen.get((i["match_id"], i["j"]), 0) + 1
    if any(n > 1 for n in seen.values()):
        problems.append(f"{out['map']}: a journey has more than one outcome")
    total = c["died"] + sum(c[k] for k in OUTCOME_TYPES)
    if total != c["human_journeys"]:
        problems.append(f"{out['map']}: died {c['died']} + extracted {c['extracted']} + disappeared {c['disappeared']} + likely_fall_death {c['likely_fall_death']} = {total}, but there are {c['human_journeys']} human journeys")
    return problems


def write_files(results: dict[str, dict], out_dir: Path) -> list[Path]:
    """One inferred_<MapId>.json per map in out_dir (only for --out)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    files = []
    for m, out in results.items():
        f = out_dir / f"inferred_{m}.json"
        f.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        files.append(f)
    return files


def run(source: Path, out_dir: Path | None = None) -> dict[str, dict]:
    cfg = load_config()
    raw = read_source(source)
    rows = _file_rows(raw.rows)
    rows["match_id"] = rows["match_id"].str.removesuffix(C.MATCH_ID_SUFFIX)
    clean = transform(raw, cfg)
    results = {m: infer_map(m, clean, rows, cfg) for m in cfg.maps}
    problems = [p for out in results.values() for p in check_outcomes(out)]
    if problems:
        raise SystemExit("Inferred layer NOT made. The outcomes do not add up:\n  - " + "\n  - ".join(problems))
    if out_dir is not None:
        write_files(results, out_dir)
    return results


def summary(results: dict[str, dict]) -> str:
    lines = []
    for m, out in results.items():
        c = out["counts"]
        zones = out["zones"]
        likely = sum(z["confidence"] == "likely" for z in zones)
        lines.append(f"{out['name']}: {c['human_journeys']} human journeys = died {c['died']} + extracted {c['extracted']} + disappeared {c['disappeared']} + likely fall death {c['likely_fall_death']}")
        lines.append(f"  exit zones: {likely} likely, {len(zones) - likely} possible, holding {sum(z['journeys'] for z in zones)} journeys")
        lines.append(f"  kill and died same moment {c['kill_and_died_same_moment']}, human-like bots {c['human_like_bot']}, untracked opponent items {c['untracked_opponent']}")
        lines.append("  other side untracked: " + ", ".join(f"{k} {c['combat_events_untracked'][k]} of {c['combat_events_checked'][k]}" for k in COMBAT_EVENTS))
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="the zip from LILA, or a folder with the same layout")
    parser.add_argument("--out", type=Path, default=None, help="also write inferred_<MapId>.json files to this folder (the database load does not need them)")
    args = parser.parse_args()
    results = run(args.source, args.out)
    print(summary(results))
    if args.out is not None:
        for m in results:
            f = args.out / f"inferred_{m}.json"
            print(f"wrote {f} ({f.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
