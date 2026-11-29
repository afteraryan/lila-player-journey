# Makes public/data/player_ids.json: the id of every player of every match, read from the raw file names.
#
# A raw file is named <user id>_<match id>.nakama-0. The viewer's data knows a player only by a number
# inside the match (j). That number is given by pipeline/transform.py: humans first, then bots, each
# sorted by user id as text. A numeric user id is a bot, a UUID is a human. This script repeats that
# order, so ids[j] is the id of player j.
#
# Output: { "<map id>": [ [id of player 0, id of player 1, ...] for every match, in meta.json order ] }
# Run with: python -I scripts/build_player_ids.py   (needs data/raw/player_data.zip, or LILA_RAW_ZIP)
import json, os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ZIP = os.environ.get("LILA_RAW_ZIP") or os.path.join(HERE, "..", "data", "raw", "player_data.zip")
OUT = os.path.join(HERE, "..", "public", "data")
NAME = re.compile(r"^(?P<user>[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d+)_(?P<match>[0-9a-f-]{36})\.nakama-0$")

players = {}  # match id -> set of user ids
with zipfile.ZipFile(ZIP) as z:
    for path in z.namelist():
        m = NAME.match(path.rsplit("/", 1)[-1])
        if m:
            players.setdefault(m["match"], set()).add(m["user"])

meta = json.load(open(os.path.join(OUT, "meta.json")))
out, total = {}, 0
for mp in meta["maps"]:
    rows = []
    for match_id, _start, _dur, humans, bots in mp["matches"]:
        ids = sorted(players.get(match_id, ()), key=lambda u: (u.isdigit(), u))
        n_bots = sum(u.isdigit() for u in ids)
        if (len(ids) - n_bots, n_bots) != (humans, bots):
            sys.exit(f"{match_id}: file names give {len(ids) - n_bots} humans and {n_bots} bots, meta.json says {humans} and {bots}")
        rows.append(ids)
        total += len(ids)
    out[mp["id"]] = rows
    print(mp["id"], len(rows), "matches", sum(len(r) for r in rows), "players")
json.dump(out, open(os.path.join(OUT, "player_ids.json"), "w"), separators=(",", ":"))
print("player_ids.json", total, "ids", os.path.getsize(os.path.join(OUT, "player_ids.json")) // 1024, "KB")
