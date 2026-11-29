"""Shared constants and the map configuration.

Everything that is a fact about the game or the dataset lives here, so the
other modules contain logic only.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
REPO_DIR = PIPELINE_DIR.parent

# Movement samples. Humans and bots are logged under different event names.
HUMAN_POSITION = "Position"
BOT_POSITION = "BotPosition"
POSITION_EVENTS = {HUMAN_POSITION, BOT_POSITION}

# Events that only a human-controlled character produces in this dataset.
HUMAN_ONLY_EVENTS = {HUMAN_POSITION, "Loot", "Kill", "Killed", "KilledByStorm"}

# Discrete events, grouped the way a level designer reads them.
KILL_EVENTS = {"Kill", "BotKill"}
DEATH_EVENTS = {"Killed", "BotKilled", "KilledByStorm"}
STORM_EVENTS = {"KilledByStorm"}
LOOT_EVENTS = {"Loot"}
KNOWN_EVENTS = POSITION_EVENTS | KILL_EVENTS | DEATH_EVENTS | LOOT_EVENTS

# Every match id in the raw data ends with the game server instance name.
MATCH_ID_SUFFIX = ".nakama-0"

# When two movement samples of one player are further apart in time than this,
# we do not assume the player walked the straight line between them.
MAX_GAP_SECONDS = 60

# The website shows dates in Philippine time (UTC+8), where the game launched,
# and puts a match on the local date it started. `matches.local_day` follows
# that rule. `matches.day` stays the UTC date the match ended (how LILA files
# its folders). The two differ for about one match in five.
LOCAL_UTC_OFFSET_HOURS = 8

# Match Data Score: a human's kill or death counts as logged by both sides when
# a bot file in the same match has the opposite row at most this many seconds
# away (same rule as the old scripts/build_match_score.py, removed on 29 Nov 2026).
SCORE_PAIR_SECONDS = 2

# Heatmap layers. The first six are counted per UTC day in heat_cells (their
# meaning has not changed). All eight are counted per match and per local day.
HEAT_LAYERS_PER_UTC_DAY = ["traffic", "kills", "deaths", "storm", "loot", "last_seen"]
HEAT_LAYERS = HEAT_LAYERS_PER_UTC_DAY + ["samples", "killed"]
KILLED_EVENTS = {"Killed", "BotKilled"}  # deaths by a player or bot, the storm left out


@dataclass(frozen=True)
class MapConfig:
    id: str
    name: str
    scale: float
    origin_x: float
    origin_z: float
    source_image: str
    image: str


@dataclass(frozen=True)
class Config:
    heat_grid: int
    image_size: int
    maps: dict[str, MapConfig]


def load_config(path: Path | None = None) -> Config:
    raw = json.loads((path or PIPELINE_DIR / "maps.json").read_text(encoding="utf-8"))
    maps = {
        m["id"]: MapConfig(
            id=m["id"],
            name=m["name"],
            scale=float(m["scale"]),
            origin_x=float(m["originX"]),
            origin_z=float(m["originZ"]),
            source_image=m["sourceImage"],
            image=m["image"],
        )
        for m in raw["maps"]
    }
    return Config(heat_grid=int(raw["heatGrid"]), image_size=int(raw["imageSize"]), maps=maps)
