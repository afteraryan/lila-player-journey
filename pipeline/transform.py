"""Step 2: turn raw rows into clean tables.

Every quirk of the dataset is handled in this one file, each in its own small
function with a note on what the raw data does and what we decided.

Output tables (see schema.sql for the database versions):

- matches    one row per match
- journeys   one row per player in a match
- positions  the movement samples of every journey
- events     kills, deaths, loot and storm deaths
- heat_match_cells  pre-counted heatmap cells per match
- heat_cells        the same summed per map and UTC day (six original layers)
- heat_local_cells  the same summed per map and local day (every layer)
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from . import config as C
from .coords import uv_to_cell, world_to_uv
from .extract import RawData

UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
NUMERIC = re.compile(r"^\d+$")


@dataclass
class Clean:
    matches: pd.DataFrame
    journeys: pd.DataFrame
    positions: pd.DataFrame
    events: pd.DataFrame
    heat_cells: pd.DataFrame              # per map and UTC day, the six original layers
    heat_match_cells: pd.DataFrame = None  # per match, every layer
    heat_local_cells: pd.DataFrame = None  # per map and local day, every layer
    report: dict = field(default_factory=dict)  # what was found and fixed, for the log


# --- quirk: the same file delivered twice ---------------------------------------


def drop_duplicate_files(rows: pd.DataFrame, report: dict) -> pd.DataFrame:
    """One player in one match is one file. The same file name in two day folders
    is the same journey delivered twice, so only one copy is kept. If the copies
    differ we stop, because then we cannot know which one is right."""
    folders_per_file = rows.groupby("file")["folder"].unique()
    duplicated = folders_per_file[folders_per_file.str.len() > 1]
    dropped = []
    for name, folders in duplicated.items():
        copies = [
            rows[(rows["file"] == name) & (rows["folder"] == f)]
            .drop(columns="folder")
            .reset_index(drop=True)
            for f in sorted(folders)
        ]
        if not all(copies[0].equals(c) for c in copies[1:]):
            raise ValueError(f"{name} exists in {sorted(folders)} with different content")
        dropped += [(name, f) for f in sorted(folders)[1:]]
    for name, folder in dropped:
        rows = rows[~((rows["file"] == name) & (rows["folder"] == folder))]
    report["duplicate_files_dropped"] = [f"{folder}/{name}" for name, folder in dropped]
    return rows.reset_index(drop=True)


# --- quirk: a file that contains its whole content twice ---------------------------


def drop_content_written_twice(rows: pd.DataFrame, report: dict) -> pd.DataFrame:
    """A few files hold their rows twice, back to back: rows 1 to n, then the very
    same n rows again. The tell is that time runs forward, jumps back to the
    start in the middle of the file, and runs forward again.

    This is a logging mistake, not play, so the second half is dropped. It has to
    happen before repeated rows are looked at, otherwise every pickup and every
    kill in these files would be counted twice."""
    compare = ["user_id", "match_id", "map_id", "x", "y", "z", "ts_raw", "event"]
    drop_labels: list = []
    found: list[str] = []
    for (folder, name), q in rows.groupby(["folder", "file"], sort=False):
        n = len(q)
        if n < 2 or n % 2:
            continue
        q = q.sort_values("row_in_file")
        half = n // 2
        first = q.iloc[:half][compare].reset_index(drop=True)
        second = q.iloc[half:][compare].reset_index(drop=True)
        if first.equals(second):
            drop_labels.extend(q.index[half:])
            found.append(f"{folder}/{name}")
    report["files_with_content_written_twice"] = found
    report["rows_dropped_from_content_written_twice"] = len(drop_labels)
    return rows.drop(index=drop_labels).reset_index(drop=True)


# --- quirk: time is labelled milliseconds but holds Unix seconds ------------------


def to_unix_seconds(ts_raw: pd.Series, report: dict) -> pd.Series:
    """The parquet column is typed "timestamp in milliseconds", and the README
    calls it time elapsed in the match. The numbers are really Unix time in whole
    seconds: read as seconds they land on 10 to 14 Feb 2026 (the delivery folders)
    and players move about 2.5 world units per second. Read as milliseconds every
    row would be on 21 Jan 1970 and a match would last under a second.

    If LILA ever fixes the export to real milliseconds the numbers become 1000
    times bigger, so we detect that and convert, instead of silently breaking."""
    looks_like_ms = float(ts_raw.median()) > 1e11
    report["timestamp_unit_detected"] = "milliseconds" if looks_like_ms else "seconds"
    return (ts_raw // 1000) if looks_like_ms else ts_raw


# --- quirk: who is a bot -------------------------------------------------------------


def classify_journeys(rows: pd.DataFrame, report: dict) -> pd.DataFrame:
    """One journey = one player in one match.

    Rule (from LILA's README): a UUID user id is a human, a numeric id is a bot.

    The data has a second signal that almost always agrees: humans are logged
    with `Position` rows and bots with `BotPosition` rows. In a few journeys the
    two signals disagree (a numeric id with human-style events such as Position
    and Loot). We keep the README rule for `is_bot` and mark those journeys with
    `mixed_signals` so the tool can show them and nobody is misled."""
    g = rows.groupby(["match_id", "user_id"], sort=False)
    j = g.agg(
        map_id=("map_id", "first"),
        folder=("folder", "first"),
        file=("file", "first"),
        first_ts=("ts", "min"),
        last_ts=("ts", "max"),
        maps_in_file=("map_id", "nunique"),
        events_seen=("event", lambda s: frozenset(s)),
    ).reset_index()

    if (j["maps_in_file"] > 1).any():
        raise ValueError("a journey spans more than one map")

    is_uuid = j["user_id"].str.match(UUID)
    is_numeric = j["user_id"].str.match(NUMERIC)
    if (~(is_uuid | is_numeric)).any():
        raise ValueError(f"user ids that are neither UUID nor numeric: {j.loc[~(is_uuid | is_numeric), 'user_id'].unique()[:5]}")

    j["is_bot"] = is_numeric
    has_human_events = j["events_seen"].map(lambda s: bool(s & C.HUMAN_ONLY_EVENTS))
    has_bot_position = j["events_seen"].map(lambda s: C.BOT_POSITION in s)
    j["mixed_signals"] = (j["is_bot"] & has_human_events) | (~j["is_bot"] & has_bot_position)

    report["journeys_with_mixed_signals"] = int(j["mixed_signals"].sum())
    report["mixed_signal_user_ids"] = sorted(j.loc[j["mixed_signals"], "user_id"].unique())
    return j.drop(columns=["maps_in_file"])


def outcome_of(events_seen: frozenset, is_bot: bool) -> str:
    """How a journey ended. There is no "extracted" event in the data, so a
    journey without a death is only known to be alive at its last row."""
    if "KilledByStorm" in events_seen:
        return "killed_by_storm"
    if "Killed" in events_seen:
        return "killed_by_player"
    if "BotKilled" in events_seen:
        # In a human's file this means "killed by a bot". In a bot's file the
        # killer can be a human or a bot, the data does not say which.
        return "killed" if is_bot else "killed_by_bot"
    return "alive_at_last_sample"


# --- quirk: exact repeats ----------------------------------------------------------------


def split_positions_and_events(rows: pd.DataFrame, report: dict) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Movement samples and discrete events go to separate tables.

    Some rows are exact repeats (same player, same second, same spot, same
    event). A repeated movement sample carries no information and is dropped. A
    repeated Loot or kill may be real (several items picked up within one
    second), so those are kept as one event with a count `n`."""
    key = ["match_id", "j", "user_id", "map_id", "t", "x", "y", "z", "event"]
    is_position = rows["event"].isin(C.POSITION_EVENTS)

    positions = rows[is_position]
    before = len(positions)
    positions = positions.drop_duplicates(subset=key, keep="first")
    report["repeated_position_rows_dropped"] = before - len(positions)

    discrete = rows[~is_position]
    events = (
        discrete.groupby(key, sort=False)
        .agg(n=("event", "size"), row_in_file=("row_in_file", "min"))
        .reset_index()
    )
    report["repeated_event_rows_merged"] = len(discrete) - len(events)
    return positions.reset_index(drop=True), events


# --- heatmaps -----------------------------------------------------------------------------


def _cells_crossed(u: np.ndarray, v: np.ndarray, t: np.ndarray, grid: int) -> np.ndarray:
    """The set of heatmap cells one journey passed through.

    Samples are about 5 seconds apart, which can be several cells, so the
    straight line between two samples is filled in. Two samples more than
    MAX_GAP_SECONDS apart are not joined: we do not invent a route we did not
    see. Each cell counts once per journey, so the traffic number reads as
    "how many players came through here"."""
    us, vs = [u], [v]
    for i in range(len(u) - 1):
        if t[i + 1] - t[i] > C.MAX_GAP_SECONDS:
            continue
        cells_apart = max(abs(u[i + 1] - u[i]), abs(v[i + 1] - v[i])) * grid
        steps = int(np.ceil(cells_apart * 2))
        if steps > 1:
            f = np.linspace(0, 1, steps, endpoint=False)[1:]
            us.append(u[i] + (u[i + 1] - u[i]) * f)
            vs.append(v[i] + (v[i + 1] - v[i]) * f)
    gx, gy = uv_to_cell(np.concatenate(us), np.concatenate(vs), grid)
    return np.unique(gx.astype("int64") * grid + gy)


def build_heat_match_cells(journeys: pd.DataFrame, positions: pd.DataFrame, events: pd.DataFrame, grid: int) -> pd.DataFrame:
    """Counts per (match, layer, human or bot, cell).

    Layers (C.HEAT_LAYERS):
    - traffic    journeys that crossed the cell (each journey once per cell)
    - samples    movement samples recorded in the cell (what the Heatmaps
                 page draws as Human Traffic and Bot Traffic)
    - kills      Kill and BotKill rows, at the killer
    - deaths     Killed, BotKilled and KilledByStorm rows, at the victim
    - killed     Killed and BotKilled rows (deaths without the storm)
    - storm      KilledByStorm rows
    - loot       Loot rows
    - last_seen  last sample of journeys with no death

    `actor` is the player who logged the row. Event layers add up `n`, the
    identical rows one event stands for. The per-day tables are sums of these
    rows (see per_day_cells), so every heatmap, filtered by match or not,
    comes from the same counting."""
    parts: list[pd.DataFrame] = []
    jkey = ["match_id", "j"]
    bot_of = journeys.set_index(jkey)["is_bot"]

    # traffic: how many journeys crossed each cell
    traffic = []
    for (match_id, j), p in positions.groupby(jkey, sort=False):
        codes = _cells_crossed(p["u"].to_numpy(), p["v"].to_numpy(), p["t"].to_numpy(), grid)
        traffic.append(pd.DataFrame({"match_id": match_id, "is_bot": bot_of.loc[(match_id, j)], "code": codes, "n": 1}))
    if traffic:
        t = pd.concat(traffic, ignore_index=True)
        t["layer"] = "traffic"
        parts.append(t)

    # samples: every movement sample, counted where it was recorded
    p = positions.merge(journeys[jkey + ["is_bot"]], on=jkey)
    gx, gy = uv_to_cell(p["u"].to_numpy(), p["v"].to_numpy(), grid)
    parts.append(pd.DataFrame({"match_id": p["match_id"], "is_bot": p["is_bot"], "code": gx.astype("int64") * grid + gy, "n": 1, "layer": "samples"}))

    # event layers
    e = events.merge(journeys[jkey + ["is_bot"]], on=jkey)
    gx, gy = uv_to_cell(e["u"].to_numpy(), e["v"].to_numpy(), grid)
    e = e.assign(code=gx.astype("int64") * grid + gy)
    layers = {"kills": C.KILL_EVENTS, "deaths": C.DEATH_EVENTS, "killed": C.KILLED_EVENTS, "storm": C.STORM_EVENTS, "loot": C.LOOT_EVENTS}
    for layer, kinds in layers.items():
        part = e.loc[e["kind"].isin(kinds), ["match_id", "is_bot", "code", "n"]].copy()
        part["layer"] = layer
        parts.append(part)

    # last seen: where journeys that did not die were last recorded
    alive = journeys[journeys["outcome"] == "alive_at_last_sample"]
    last = positions.sort_values("seq").groupby(jkey, sort=False).tail(1).merge(alive[jkey + ["is_bot"]], on=jkey)
    gx, gy = uv_to_cell(last["u"].to_numpy(), last["v"].to_numpy(), grid)
    parts.append(pd.DataFrame({"match_id": last["match_id"], "is_bot": last["is_bot"], "code": gx.astype("int64") * grid + gy, "n": 1, "layer": "last_seen"}))

    cells = pd.concat(parts, ignore_index=True)
    cells["actor"] = np.where(cells["is_bot"], "bot", "human")
    cells = cells.groupby(["match_id", "layer", "actor", "code"], as_index=False)["n"].sum()
    cells["gx"] = (cells["code"] // grid).astype("int16")
    cells["gy"] = (cells["code"] % grid).astype("int16")
    cells["n"] = cells["n"].astype("int32")
    return cells.drop(columns="code")[["match_id", "layer", "actor", "gx", "gy", "n"]]


def per_day_cells(match_cells: pd.DataFrame, matches: pd.DataFrame, day_column: str, layers: list[str]) -> pd.DataFrame:
    """Adds the per-match cells up per (map, day, layer, actor, cell). With
    day_column "day" this is the heat_cells table (UTC day the match ended),
    with "local_day" the heat_cells_local_day table (local day it started)."""
    c = match_cells[match_cells["layer"].isin(layers)].merge(matches[["match_id", "map_id", day_column]], on="match_id")
    c = c.groupby(["map_id", day_column, "layer", "actor", "gx", "gy"], as_index=False)["n"].sum()
    c["n"] = c["n"].astype("int32")
    return c


# --- Match Data Score -------------------------------------------------------------------


def match_score_parts(journeys: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    """The numbers behind a match's Match Data Score, with the same rule as
    the old scripts/build_match_score.py (which counted them from the viewer files, removed on 29 Nov 2026):

    - files:  players with a file (humans plus bots)
    - fights: kill and death rows a human logged (Kill, BotKill, Killed,
              BotKilled; storm deaths are not fights, bot-on-bot fights do not count)
    - both:   of those, how many the other side's file also logged: a human's
              kill of a bot (BotKill) pairs with a bot's death row, a human's
              death by a bot (BotKilled) with a bot's kill row, at most
              C.SCORE_PAIR_SECONDS apart. Kill and Killed are fights with a
              human, and no human's file ever holds the other side of those.

    A row counts once however many identical rows it stands for (`n`)."""
    jkey = ["match_id", "j"]
    fight_kinds = C.KILL_EVENTS | C.KILLED_EVENTS
    e = events[events["kind"].isin(fight_kinds)].merge(journeys[jkey + ["is_bot"]], on=jkey).reset_index(drop=True)
    e["is_kill"] = e["kind"].isin(C.KILL_EVENTS)
    e["row"] = np.arange(len(e))
    mine = e[~e["is_bot"]]
    pairable = mine[~mine["kind"].isin({"Kill", "Killed"})]
    bots = e[e["is_bot"]]
    pairs = pairable.merge(bots[["match_id", "t", "is_kill"]], on="match_id", suffixes=("", "_bot"))
    pairs = pairs[(pairs["is_kill"] != pairs["is_kill_bot"]) & ((pairs["t"] - pairs["t_bot"]).abs() <= C.SCORE_PAIR_SECONDS)]
    out = pd.DataFrame(index=pd.Index(journeys["match_id"].unique(), name="match_id"))
    out["files"] = journeys.groupby("match_id").size()
    out["fights"] = mine.groupby("match_id").size()
    out["both"] = pairs.drop_duplicates("row").groupby("match_id").size()
    return out.fillna(0).astype("int32").reset_index()


# --- the whole step --------------------------------------------------------------------------


def transform(raw: RawData, cfg: C.Config) -> Clean:
    report: dict = {"files_read": raw.files_read, "raw_rows": len(raw.rows), "unreadable_files": raw.unreadable}
    rows = raw.rows

    unknown_maps = set(rows["map_id"].unique()) - set(cfg.maps)
    unknown_events = set(rows["event"].unique()) - C.KNOWN_EVENTS
    if unknown_maps or unknown_events:
        raise ValueError(f"unknown maps {unknown_maps} or events {unknown_events}: add them to the config before loading")

    # the file name and the columns inside must tell the same story
    name = rows["file"].str.extract(r"^(?P<user>.+)_(?P<match>[^_]+)$")
    if not ((name["user"] == rows["user_id"]) & (name["match"] == rows["match_id"])).all():
        raise ValueError("a file name disagrees with the user_id or match_id inside it")

    rows = drop_duplicate_files(rows, report)
    report["duplicate_file_rows_dropped"] = report["raw_rows"] - len(rows)
    rows = drop_content_written_twice(rows, report)

    if not rows["match_id"].str.endswith(C.MATCH_ID_SUFFIX).all():
        raise ValueError(f"a match_id does not end with {C.MATCH_ID_SUFFIX}")
    rows["match_id"] = rows["match_id"].str.removesuffix(C.MATCH_ID_SUFFIX)

    rows["ts"] = to_unix_seconds(rows["ts_raw"], report)

    # --- matches: time inside a match counts from the match's first row
    m = rows.groupby("match_id").agg(map_id=("map_id", "first"), maps=("map_id", "nunique"), start_ts=("ts", "min"), end_ts=("ts", "max")).reset_index()
    if (m["maps"] > 1).any():
        raise ValueError("a match spans more than one map")
    m["started_at"] = pd.to_datetime(m["start_ts"], unit="s", utc=True)
    m["ended_at"] = pd.to_datetime(m["end_ts"], unit="s", utc=True)
    m["duration_s"] = (m["end_ts"] - m["start_ts"]).astype("int32")
    # LILA files each match under the UTC date it ended on, so we use the same rule.
    m["day"] = m["ended_at"].dt.date
    # The website's date: the local date the match started (see config.py).
    m["local_day"] = (m["started_at"] + pd.Timedelta(hours=C.LOCAL_UTC_OFFSET_HOURS)).dt.date
    rows = rows.merge(m[["match_id", "start_ts"]], on="match_id")
    rows["t"] = (rows["ts"] - rows["start_ts"]).astype("int32")
    rows = rows.sort_values(["match_id", "user_id", "row_in_file"]).reset_index(drop=True)

    # --- journeys
    j = classify_journeys(rows, report)
    j = j.merge(m[["match_id", "start_ts", "day"]], on="match_id")
    j["outcome"] = [outcome_of(s, b) for s, b in zip(j["events_seen"], j["is_bot"])]
    j["first_t"] = (j["first_ts"] - j["start_ts"]).astype("int32")
    j["last_t"] = (j["last_ts"] - j["start_ts"]).astype("int32")
    # j is the player's number inside the match: humans first, then bots
    j = j.sort_values(["match_id", "is_bot", "user_id"]).reset_index(drop=True)
    j["j"] = j.groupby("match_id").cumcount().astype("int16")
    rows = rows.merge(j[["match_id", "user_id", "j"]], on=["match_id", "user_id"])

    # --- positions and events, with minimap coordinates
    positions, events = split_positions_and_events(rows, report)
    for table in (positions, events):
        u = np.empty(len(table))
        v = np.empty(len(table))
        for map_id, mc in cfg.maps.items():
            mask = (table["map_id"] == map_id).to_numpy()
            u[mask], v[mask] = world_to_uv(table.loc[mask, "x"], table.loc[mask, "z"], mc)
        table["u"] = u.astype("float32")
        table["v"] = v.astype("float32")
    positions["seq"] = positions.groupby(["match_id", "j"]).cumcount().astype("int32")
    # `event` (Position or BotPosition) is kept for the spawn and inferred steps; it is not loaded
    positions = positions[["match_id", "j", "seq", "t", "x", "y", "z", "u", "v", "map_id", "event"]]
    events = events.rename(columns={"event": "kind"}).sort_values(["match_id", "t", "j", "row_in_file"]).reset_index(drop=True)
    events = events[["match_id", "j", "t", "kind", "n", "x", "y", "z", "u", "v", "map_id"]]

    # --- per journey and per match counts
    def count(kinds: set[str], by: list[str]) -> pd.Series:
        return events[events["kind"].isin(kinds)].groupby(by)["n"].sum()

    jkey = ["match_id", "j"]
    j = j.set_index(jkey)
    j["n_positions"] = positions.groupby(jkey).size()
    j["kills"] = count(C.KILL_EVENTS, jkey)
    j["loot"] = count(C.LOOT_EVENTS, jkey)
    j = j.fillna({"n_positions": 0, "kills": 0, "loot": 0}).astype({"n_positions": "int32", "kills": "int32", "loot": "int32"}).reset_index()

    m = m.set_index("match_id")
    m["humans"] = j[~j["is_bot"]].groupby("match_id").size()
    m["bots"] = j[j["is_bot"]].groupby("match_id").size()
    human_events = events.merge(j.loc[~j["is_bot"], jkey], on=jkey)
    for column, kinds in {"kills": C.KILL_EVENTS, "deaths": C.DEATH_EVENTS, "storm_deaths": C.STORM_EVENTS, "loot": C.LOOT_EVENTS}.items():
        m[column] = human_events[human_events["kind"].isin(kinds)].groupby("match_id")["n"].sum()
    counts = ["humans", "bots", "kills", "deaths", "storm_deaths", "loot"]
    m[counts] = m[counts].fillna(0).astype("int32")
    m = m.reset_index()
    m = m.merge(match_score_parts(j, events), on="match_id", how="left")
    m[["files", "fights", "both"]] = m[["files", "fights", "both"]].fillna(0).astype("int32")

    match_cells = build_heat_match_cells(j, positions, events, cfg.heat_grid)
    heat = per_day_cells(match_cells, m, "day", C.HEAT_LAYERS_PER_UTC_DAY)
    local_heat = per_day_cells(match_cells, m, "local_day", C.HEAT_LAYERS)

    matches = m[["match_id", "map_id", "day", "started_at", "ended_at", "duration_s", *counts, "local_day", "files", "fights", "both"]]
    journeys = j[["match_id", "j", "user_id", "is_bot", "mixed_signals", "outcome", "first_t", "last_t", "n_positions", "kills", "loot", "map_id", "day", "folder", "file"]]
    report.update(
        matches=len(matches),
        journeys=len(journeys),
        human_journeys=int((~journeys["is_bot"]).sum()),
        bot_journeys=int(journeys["is_bot"].sum()),
        positions=len(positions),
        events=len(events),
        event_rows_represented=int(events["n"].sum()),
        heat_cells=len(heat),
        heat_match_cells=len(match_cells),
        heat_local_cells=len(local_heat),
    )
    return Clean(matches, journeys, positions, events, heat, match_cells, local_heat, report)
