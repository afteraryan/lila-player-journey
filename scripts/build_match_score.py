# Makes public/data/match_score.json: for every match, the numbers behind its Match Data Score.
# Reads the viewer's own files (meta.json and m_<Map>.json) so the score agrees with what the viewer shows.
#   files: players with a file (humans plus bots)
#   fights: kills and deaths a human logged (bot-on-bot fights do not count)
#   both: of those, how many the other player's file also logged, at most 2 seconds apart
#         (a human's kill of a bot pairs with that bot's death; a human's death pairs with a bot's kill)
# Output: {"<match id>": [files, both, fights], ...}
import json, os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
KILL, DEATH = 0, 1
meta = json.load(open(os.path.join(D, "meta.json")))
out = {}
for mp in meta["maps"]:
    ev = json.load(open(os.path.join(D, f"m_{mp['id']}.json")))["e"]
    by = {}
    for m, t, g, oh, bot, u, v, j, *_ in ev:
        if g in (KILL, DEATH):
            by.setdefault(m, []).append((t, g, oh, bot, j))
    for k, (mid, _iso, _dur, h, b) in enumerate(mp["matches"]):
        rows = by.get(k, [])
        mine = [r for r in rows if not r[3]]
        both = 0
        for t, g, oh, _bot, j in mine:
            if oh:  # the other side was a human: no human ever has a matching row
                continue
            want = DEATH if g == KILL else KILL
            if any(r[3] and r[1] == want and abs(r[0] - t) <= 2 for r in rows):
                both += 1
        out[mid] = [h + b, both, len(mine)]
json.dump(out, open(os.path.join(D, "match_score.json"), "w"), separators=(",", ":"))
tot = [sum(v[i] for v in out.values()) for i in (1, 2)]
print(len(out), "matches; fights logged by both sides", tot[0], "of", tot[1], "in matches with 2+ files:",
      sum(v[1] for v in out.values() if v[0] > 1), "of", sum(v[2] for v in out.values() if v[0] > 1),
      "matches with any:", sum(1 for v in out.values() if v[1]))
