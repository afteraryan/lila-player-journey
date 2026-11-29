# Makes the data files the map viewer reads (public/data) from the shared bundle in learn/builds/shared.
# meta.json: every map's match list. m_<Map>.json: paths, route ends and events for one map.
import json, os
SRC = os.environ.get("LILA_SHARED") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "learn", "builds", "shared")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
G = {"kill": 0, "death": 1, "storm": 2, "loot": 3}
meta = json.load(open(os.path.join(SRC, "meta.json")))
slim_meta = {"days": meta["days"], "maps": []}
for m in meta["maps"]:
    d = json.load(open(os.path.join(SRC, f"data_{m['id']}.json")))
    matches = [r[:6] for r in d["matches"]]
    paths = []
    for j in d["journeys"]:
        t, u, v = j["t"], j["u"], j["v"]
        segs, cur, times, ct = [], [], [], []
        for i in range(len(t)):
            if cur and t[i] - t[i-1] > 60:
                if len(cur) >= 4: segs.append(cur); times.append(ct)
                cur, ct = [], []
            cur += [u[i], v[i]]
            ct.append(t[i])
        if len(cur) >= 4: segs.append(cur); times.append(ct)
        died = 0 if j["outcome"] == "alive_at_last_sample" else (2 if j["outcome"] == "killed_by_storm" else 1)
        # [match, bot, segments, died, firstT, firstU, firstV, lastT, lastU, lastV, journey, segmentTimes]
        # segmentTimes holds, for every segment, the seconds into the match of each sample (for playback)
        paths.append([j["m"], 1 if j["bot"] else 0, segs, died, t[0], u[0], v[0], t[-1], u[-1], v[-1], j["j"], times])
    # event: [match, t, group, otherIsHuman, ownerIsBot, u, v, journey, count] (count: identical rows in the same second, merged)
    ev = [[e[0], e[2], G[e[3]], 1 if e[4] in ("Kill", "Killed") else 0, 1 if e[6] else 0, e[7], e[8], e[1], e[5]] for e in d["events"]]
    json.dump({"p": paths, "e": ev}, open(os.path.join(OUT, f"m_{m['id']}.json"), "w"), separators=(",", ":"))
    slim_meta["maps"].append({"id": m["id"], "name": m["name"], "scale": m["scale"], "matches": [[r[0], r[2], r[3], r[4], r[5]] for r in matches]})
    print(m["id"], len(paths), len(ev))
json.dump(slim_meta, open(os.path.join(OUT, "meta.json"), "w"), separators=(",", ":"))

# The Match Data Score is counted from the files written above, so make its file now as well
# (public/data/match_score.json). Running the two scripts together keeps the scores in step with the data.
import runpy
runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_match_score.py"), run_name="__main__")
