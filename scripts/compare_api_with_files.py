"""Does the database path give the same data as the old viewer files?

    python -m scripts.compare_api_with_files http://localhost:3005
    python -m scripts.compare_api_with_files https://<deployment>

For every map it fetches the API answers with no filter and compares them,
field by field, with the files the viewer read before it moved to the
database (public/data): the match list and score parts (meta.json,
match_score.json), journeys and routes (m_<Map>.json, player_ids.json),
events (m_<Map>.json "e"), spawn areas (spawn_points.json) and the
inferred layer (inferred_<Map>.json, when present). Heatmaps are compared
with grids counted from the files' points with the same cell rule, with no
filter and for two filtered cases. Box select is compared with a copy of
the Map page's own rule run on the files.

Positions in the files are whole numbers 0 to 10000. A difference of 1 is
rounding and is counted but not reported as a difference. Everything else
is printed. The viewer files were built by a different script
(learn/builds/shared/build_shared.py, not in git), so real differences are
possible: they are listed, not hidden.
"""

from __future__ import annotations

import collections
import datetime as dt
import gzip
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DATA = REPO / "public" / "data"
BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005").rstrip("/")
GRID = 256
GROUPS = ["kill", "death", "storm", "loot"]
PHT = dt.timedelta(hours=8)

problems: list[str] = []
notes: list[str] = []


def get(path: str, params: dict | None = None):
    url = BASE + path + ("?" + urllib.parse.urlencode(params, safe=",:") if params else "")
    req = urllib.request.Request(url, headers={"Accept-Encoding": "gzip"})
    started = time.time()
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
            code = r.status
    except urllib.error.HTTPError as e:
        body, code = e.read(), e.code
    if code != 200:
        raise SystemExit(f"{url} answered {code}: {body[:300]!r}")
    return json.loads(body), round((time.time() - started) * 1000)


def problem(text: str) -> None:
    problems.append(text)
    print("  DIFF " + text)


def note(text: str) -> None:
    notes.append(text)
    print("  NOTE " + text)


def close(a: int, b: int) -> bool:
    return abs(a - b) <= 1


def viewer_day(iso: str) -> str:
    start = dt.datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return (start + PHT).date().isoformat()


def cell(u: int) -> int:
    return min(GRID - 1, max(0, math.floor(u / 10000 * GRID)))


def grid_from_points(points) -> collections.Counter:
    c = collections.Counter()
    for u, v, w in points:
        c[(cell(u), cell(v))] += w
    return c


def grid_from_api(layer: dict) -> collections.Counter:
    flat = layer["cells"]
    return collections.Counter({(flat[i], flat[i + 1]): flat[i + 2] for i in range(0, len(flat), 3)})


def compare_grids(name: str, api: collections.Counter, files: collections.Counter, expected_note: str = "", explained: int = 0) -> None:
    """`explained`: how many more the API may count than the files, for a known reason given in expected_note."""
    keys = set(api) | set(files)
    differ = [k for k in keys if api.get(k, 0) != files.get(k, 0)]
    ta, tf = sum(api.values()), sum(files.values())
    moved = sum(abs(api.get(k, 0) - files.get(k, 0)) for k in differ)
    line = f"heat {name}: total api {ta} files {tf}; {len(differ)} of {len(keys)} cells differ (sum of differences {moved})"
    if ta != tf and explained and ta - tf == explained:
        note(line + f" [explained: {expected_note}; {explained} such samples]")
    elif ta != tf:
        problem(line + (f" [{expected_note}]" if expected_note else ""))
    elif differ:
        note(line + " (same total: points on a cell edge, rounded to whole numbers in the files)")
    else:
        print("  same " + line)


# --- the Map page's box rule, run on the files ------------------------------------------


def crosses(x0, y0, x1, y1, a) -> bool:
    t0, t1 = 0.0, 1.0
    dx, dy = x1 - x0, y1 - y0
    for p, q in ((-dx, x0 - a[0]), (dx, a[2] - x0), (-dy, y0 - a[1]), (dy, a[3] - y0)):
        if p == 0:
            if q < 0:
                return False
            continue
        r = q / p
        if p < 0:
            if r > t1:
                return False
            t0 = max(t0, r)
        else:
            if r < t0:
                return False
            t1 = min(t1, r)
    return True


def inside(a, u, v) -> bool:
    return a[0] <= u <= a[2] and a[1] <= v <= a[3]


def route_enters(segs, times, a):
    for s, g in enumerate(segs):
        ts = times[s]
        for i in range(0, len(g), 2):
            if inside(a, g[i], g[i + 1]):
                return ts[i // 2]
            if i >= 2 and crosses(g[i - 2], g[i - 1], g[i], g[i + 1], a):
                return ts[i // 2 - 1]
    return None


def box_from_files(paths, events, starts, a, on: set[str], first_sample_spawn: bool):
    first = {}

    def seen(m, j, t):
        if (m, j) not in first or t < first[(m, j)]:
            first[(m, j)] = t

    for m, t, g, oh, bot, u, v, j, n in events:
        layer = "storm" if g == 2 else ("kill", "death", "storm", "loot")[g] + ("B" if bot else "H")
        if layer in on and inside(a, u, v):
            seen(m, j, t)
    for p in paths:
        m, bot, segs, died, ft, fu, fv, lt, lu, lv, j, times = p
        if ("spawnB" if bot else "spawnH") in on:
            start = (fu, fv) if first_sample_spawn else ((segs[0][0], segs[0][1]) if segs else None)
            if start and inside(a, *start):
                seen(m, j, ft)
        if not died and ("lastB" if bot else "lastH") in on and inside(a, lu, lv):
            seen(m, j, lt)
        if ("routeB" if bot else "routeH") in on:
            t = route_enters(segs, times, a)
            if t is not None:
                seen(m, j, t)
    return sorted(((starts[m], m, t, j) for (m, j), t in first.items()))


# --- the comparison -----------------------------------------------------------------------


def main() -> int:
    meta_file = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    scores = json.loads((DATA / "match_score.json").read_text(encoding="utf-8"))
    ids_file = json.loads((DATA / "player_ids.json").read_text(encoding="utf-8"))
    spawns_file = json.loads((DATA / "spawn_points.json").read_text(encoding="utf-8"))
    api_meta, ms = get("/api/meta")
    print(f"meta: version {api_meta['version']}, {ms} ms")

    for mp in meta_file["maps"]:
        map_id = mp["id"]
        print(f"\n=== {map_id}")
        files_matches = mp["matches"]
        data = json.loads((DATA / f"m_{map_id}.json").read_text(encoding="utf-8"))
        fpaths, fevents = data["p"], data["e"]
        ids = ids_file.get(map_id, [])

        # 1. match list and score parts
        api, ms = get("/api/matches", {"map": map_id})
        cols = api["columns"]
        rows = [dict(zip(cols, r)) for r in api["rows"]]
        print(f"matches: api {api['total']} (complete {api['complete']}), files {len(files_matches)}, {ms} ms")
        if api["total"] != len(files_matches) or not api["complete"]:
            problem(f"{map_id}: {api['total']} matches in the API, {len(files_matches)} in meta.json")
        order_api = [r["id"] for r in rows]
        order_file = [m[0] for m in files_matches]
        if order_api != order_file:
            problem(f"{map_id}: match order differs (first difference at {next(i for i, (a, b) in enumerate(zip(order_api, order_file)) if a != b)})")
        by_id = {r["id"]: r for r in rows}
        bad = 0
        for mid, iso, dur, h, b in files_matches:
            r = by_id.get(mid)
            if not r:
                problem(f"{map_id}: match {mid} missing from the API")
                continue
            start = dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
            files, both, fights = scores.get(mid, [h + b, 0, 0])
            want = {"start": int(start), "dur": dur, "humans": h, "bots": b, "files": files, "both": both, "fights": fights, "day": viewer_day(iso)}
            got = {k: r[k] for k in want}
            if got != want:
                bad += 1
                if bad <= 5:
                    problem(f"{map_id}: match {mid}: api {got} files {want}")
        if not bad:
            print(f"  same: every match's start, duration, humans, bots, files, fights, both and day")

        # 2. journeys and user ids
        api_j, ms = get("/api/journeys", {"map": map_id})
        jc = api_j["columns"]
        jrows = [dict(zip(jc, r)) for r in api_j["rows"]]
        mids = api_j["matchIds"]
        print(f"journeys: api {api_j['total']} (complete {api_j['complete']}), files {len(fpaths)}, {ms} ms")
        k_of = {m[0]: k for k, m in enumerate(files_matches)}
        api_by = {(k_of[mids[r["m"]]], r["j"]): r for r in jrows}
        file_by = {(p[0], p[10]): p for p in fpaths}
        only_api = sorted(set(api_by) - set(file_by))
        only_file = sorted(set(file_by) - set(api_by))
        for key in only_api:
            r = api_by[key]
            note(f"{map_id}: journey {files_matches[key[0]][0][:8]} j={key[1]} ({'bot' if r['bot'] else 'human'}, {r['samples']} samples) is in the API, not in the files")
        for key in only_file:
            problem(f"{map_id}: journey {key} is in the files, not in the API")
        ev_by = collections.defaultdict(list)
        for e in fevents:
            ev_by[(e[0], e[7])].append(e)
        counts = collections.Counter()
        for key in sorted(set(api_by) & set(file_by)):
            r, p = api_by[key], file_by[key]
            m, bot, segs, died, ft, fu, fv, lt, lu, lv, j, times = p
            if r["bot"] != bot:
                counts["bot"] += 1
                problem(f"{map_id}: journey {key} bot api {r['bot']} files {bot}")
            if r["died"] != died:
                counts["died"] += 1
                problem(f"{map_id}: journey {key} died api {r['died']} files {died}")
            if (r["firstT"], r["lastT"]) != (ft, lt):
                counts["times"] += 1
                problem(f"{map_id}: journey {key} first/last t api {r['firstT']}/{r['lastT']} files {ft}/{lt}")
            for name, a, b in (("firstU", r["firstU"], fu), ("firstV", r["firstV"], fv), ("lastU", r["lastU"], lu), ("lastV", r["lastV"], lv)):
                if a != b:
                    counts["pos_rounding" if close(a, b) else "pos"] += 1
                    if not close(a, b):
                        problem(f"{map_id}: journey {key} {name} api {a} files {b}")
            want_id = ids[key[0]][key[1]] if key[0] < len(ids) and key[1] < len(ids[key[0]]) else None
            if r["user"] != want_id:
                counts["user"] += 1
                problem(f"{map_id}: journey {key} user api {r['user']} player_ids.json {want_id}")
            # the end as data.ts worked it out from the files
            own = sorted(ev_by.get(key, []), key=lambda e: e[1])
            dv = next((e for e in own if e[2] == (2 if died == 2 else 1)), None) if died else None
            end = (max(dv[1], lt), dv[5], dv[6]) if dv else (lt, lu, lv)
            if (r["endT"], r["endU"], r["endV"]) != end:
                if r["endT"] == end[0] and close(r["endU"], end[1]) and close(r["endV"], end[2]):
                    counts["pos_rounding"] += 1
                else:
                    counts["end"] += 1
                    problem(f"{map_id}: journey {key} end api {(r['endT'], r['endU'], r['endV'])} files {end}")
        print(f"  compared {len(set(api_by) & set(file_by))} journeys; differences {dict(counts) or 'none'}")

        # 3. routes
        rows_p, offset = [], 0
        while True:
            page, ms = get("/api/paths", {"map": map_id, "limit": 2000, "offset": offset})
            rows_p += page["rows"]
            pmids = page["matchIds"]
            for r in page["rows"]:
                r[0] = pmids[r[0]]
            if page["next"] is None:
                break
            offset = page["next"]
        print(f"paths: api {page['total']} (complete {page['complete']}), {ms} ms per page")
        pc = collections.Counter()
        for mid, j, bot, segs, times in rows_p:
            key = (k_of[mid], j)
            p = file_by.get(key)
            if not p:
                continue
            fsegs, ftimes = p[2], p[11]
            if times != ftimes:
                pc["times"] += 1
                problem(f"{map_id}: route {key} sample times differ")
            if [len(s) for s in segs] != [len(s) for s in fsegs]:
                pc["segments"] += 1
                problem(f"{map_id}: route {key} segment lengths api {[len(s) for s in segs]} files {[len(s) for s in fsegs]}")
                continue
            for s, fs in zip(segs, fsegs):
                for a, b in zip(s, fs):
                    if a != b:
                        pc["rounding" if close(a, b) else "position"] += 1
                        if not close(a, b):
                            problem(f"{map_id}: route {key} position api {a} files {b}")
        isolated_by = collections.Counter()
        in_segs = {(k_of[mid], j): sum(len(x) // 2 for x in segs) for mid, j, bot, segs, times in rows_p}
        for key, r in api_by.items():
            isolated_by[(key[0], r["bot"])] += r["samples"] - in_segs.get(key, 0)
        print(f"  compared {len(rows_p)} routes; position values off by 1 (rounding): {pc['rounding']}; other differences {dict((k, v) for k, v in pc.items() if k != 'rounding') or 'none'}")

        # 4. events
        api_e, ms = get("/api/events", {"map": map_id})
        emids = api_e["matchIds"]
        print(f"events: api {api_e['total']} (complete {api_e['complete']}), files {len(fevents)}, {ms} ms")
        ka = collections.Counter()
        kf = collections.Counter()
        pos_a, pos_f = collections.defaultdict(list), collections.defaultdict(list)
        for m, t, g, oh, bot, u, v, j, n in api_e["rows"]:
            key = (k_of[emids[m]], t, g, oh, bot, j, n)
            ka[key] += 1
            pos_a[key].append((u, v))
        for m, t, g, oh, bot, u, v, j, n in fevents:
            key = (m, t, g, oh, bot, j, n)
            kf[key] += 1
            pos_f[key].append((u, v))
        extra, missing = ka - kf, kf - ka
        for key, c in list(extra.items())[:10]:
            problem(f"{map_id}: event {key} x{c} only in the API")
        for key, c in list(missing.items())[:10]:
            problem(f"{map_id}: event {key} x{c} only in the files")
        if len(extra) > 10 or len(missing) > 10:
            problem(f"{map_id}: {sum(extra.values())} events only in the API, {sum(missing.values())} only in the files")
        er = 0
        for key in ka.keys() & kf.keys():
            for (au, av), (fu, fv) in zip(sorted(pos_a[key]), sorted(pos_f[key])):
                if (au, av) != (fu, fv):
                    if close(au, fu) and close(av, fv):
                        er += 1
                    else:
                        problem(f"{map_id}: event {key} at api {(au, av)} files {(fu, fv)}")
        print(f"  events with the same fields: {sum((ka & kf).values())}; positions off by 1 (rounding): {er}")

        # 5. spawn areas
        api_s, ms = get("/api/spawns", {"map": map_id})
        old = {s["id"]: s for s in spawns_file.get(map_id, {}).get("spawns", [])}
        new = {a["id"]: a for a in api_s["areas"]}
        if set(old) != set(new):
            problem(f"{map_id}: spawn area ids api {sorted(new)} files {sorted(old)}")
        worst = 0.0
        for k in set(old) & set(new):
            o, a = old[k], new[k]
            if (a["bot"], a["starts"]) != (o["type"] == "bot", o["starts"]):
                problem(f"{map_id}: spawn {k} api {(a['bot'], a['starts'])} files {(o['type'], o['starts'])}")
            if (a["worldX"], a["worldZ"]) != (o["world_x"], o["world_z"]) and (round(a["worldX"], 1), round(a["worldZ"], 1)) != (o["world_x"], o["world_z"]):
                problem(f"{map_id}: spawn {k} world api {(a['worldX'], a['worldZ'])} files {(o['world_x'], o['world_z'])}")
            for f in ("died", "died_first_3_min", "reached_exit", "disappeared"):
                key = {"died": "died", "died_first_3_min": "diedFirst3Min", "reached_exit": "reachedExit", "disappeared": "disappeared"}[f]
                if o.get(f) is not None and a[key] != o[f]:
                    note(f"{map_id}: spawn {k} {f} api {a[key]} files {o[f]}")
            du, dv = a["u"] - o["px"] * 10000 / 1024, a["v"] - o["py"] * 10000 / 1024
            worst = max(worst, abs(du), abs(dv))
        print(f"spawns: {len(new)} areas, ids and starts {'same' if set(old) == set(new) else 'differ'}; centre differs from the file's 1024-grid position by at most {worst:.1f} units, {ms} ms")
        if worst > 1:
            note(f"{map_id}: spawn centres differ by up to {worst:.1f} units (0 to 10000) because the file kept them on a 1024 pixel grid; the API gives the exact mean")

        # 6. inferred layer
        inf_path = DATA / f"inferred_{map_id}.json"
        if inf_path.exists():
            fi = json.loads(inf_path.read_text(encoding="utf-8"))
            types = sorted({i["type"] for i in fi["items"]} | {"untracked_opponent"})
            api_i, ms = get("/api/inferences", {"map": map_id, "types": ",".join(types), "cap": 50000})
            ic = api_i["columns"]
            imids = api_i["matchIds"]
            ai = collections.Counter()
            fit = collections.Counter()
            amap, fmap = {}, {}
            for r in api_i["rows"]:
                d = dict(zip(ic, r))
                key = (imids[d["m"]], d["j"], d["type"], d["t"], tuple(sorted(d["evidence"].items())))
                ai[key] += 1
                amap[key] = d
            for i in fi["items"]:
                key = (i["match_id"], i["j"], i["type"], i["t"], tuple(sorted(i["evidence"].items())))
                fit[key] += 1
                fmap[key] = i
            x, y = ai - fit, fit - ai
            for key in list(x)[:5]:
                problem(f"{map_id}: inferred item only in the API {key[:4]}")
            for key in list(y)[:5]:
                problem(f"{map_id}: inferred item only in the file {key[:4]}")
            fields = 0
            for key in ai.keys() & fit.keys():
                d, i = amap[key], fmap[key]
                if (d["user"], d["confidence"], d["text"], d["otherSide"]) != (i["user_id"], i["confidence"], i["text"], i.get("other_side")) or not (close(d["u"], i["u"]) and close(d["v"], i["v"])):
                    fields += 1
                    if fields <= 5:
                        problem(f"{map_id}: inferred item {key[:4]} fields differ")
            zones_same = [(z["id"], z["journeys"], z["confidence"]) for z in api_i["zones"]] == [(z["id"], z["journeys"], z["confidence"]) for z in fi["zones"]]
            if not zones_same:
                problem(f"{map_id}: exit zones differ")
            if api_i["rules"] != fi["rules"]:
                problem(f"{map_id}: inferred rules differ")
            if api_i["counts"] != fi["counts"]:
                problem(f"{map_id}: inferred counts differ: api {api_i['counts']} file {fi['counts']}")
            print(f"inferences: api {api_i['total']} items, file {len(fi['items'])}; same {sum((ai & fit).values())}; zones {'same' if zones_same else 'differ'}, {ms} ms")
        else:
            print("inferences: no inferred file on this branch, not compared")

        # 7. heat, no filter: the Heatmaps page's six layers
        api_h, ms = get("/api/heatmap", {"map": map_id, "layers": "kills,killed,storm,loot,samples:human,samples:bot"})
        print(f"heat: {api_h['matches']} matches counted, source {api_h['source']}, {ms} ms")
        if api_h["matches"] != len(files_matches):
            problem(f"{map_id}: heat counted {api_h['matches']} matches, files have {len(files_matches)}")
        ev_points = {g: [(e[5], e[6], e[8]) for e in fevents if e[2] == GROUPS.index(g)] for g in GROUPS}
        for spec, g in (("kills", "kill"), ("killed", "death"), ("storm", "storm"), ("loot", "loot")):
            compare_grids(f"{map_id} {spec}", grid_from_api(api_h["layers"][spec]), grid_from_points(ev_points[g]))
        isolated = {}
        for actor, botflag in (("human", 0), ("bot", 1)):
            pts = [(s[i], s[i + 1], 1) for p in fpaths if p[1] == botflag for s in p[2] for i in range(0, len(s), 2)]
            api_total = api_h["layers"][f"samples:{actor}"]["total"]
            isolated[actor] = api_total - len(pts)
            compare_grids(f"{map_id} samples:{actor}", grid_from_api(api_h["layers"][f"samples:{actor}"]), grid_from_points(pts),
                          "the files drop samples that are not part of a two-sample segment; the API counts every sample",
                          sum(n for (k, b), n in isolated_by.items() if b == botflag))
        # the per-match table must give the same grid as the per-day one
        api_m2, _ = get("/api/heatmap", {"map": map_id, "layers": "kills,killed,storm,loot,samples:human,samples:bot", "humans": "0-100000"})
        if api_m2["source"] != "match" or api_m2["layers"] != api_h["layers"]:
            problem(f"{map_id}: heat from heat_match_cells (a filter that keeps every match) differs from heat_cells_local_day")
        else:
            print("  same: heat from the per-match table with a filter that keeps every match equals the per-day table")

        # 8. heat, two filtered cases, against the files' points of the matches that pass
        days = sorted({viewer_day(m[1]) for m in files_matches})
        cases = [
            ({"days": ",".join(days[:2])}, lambda m: viewer_day(m[1]) in days[:2]),
            ({"humans": "2-", "bots": "0-3", "dur": "300-"}, lambda m: m[3] >= 2 and m[4] <= 3 and m[2] >= 300),
        ]
        for params, keep in cases:
            ok_k = {k for k, m in enumerate(files_matches) if keep(m)}
            api_f, ms = get("/api/heatmap", {"map": map_id, "layers": "kills,killed,storm,loot,samples:human,samples:bot", **params})
            label = "&".join(f"{k}={v}" for k, v in params.items())
            print(f"heat filtered {label}: api {api_f['matches']} matches (source {api_f['source']}), files {len(ok_k)}, {ms} ms")
            if api_f["matches"] != len(ok_k):
                problem(f"{map_id} {label}: {api_f['matches']} matches in the API, {len(ok_k)} from the files")
            for spec, g in (("kills", "kill"), ("killed", "death"), ("storm", "storm"), ("loot", "loot")):
                pts = [(e[5], e[6], e[8]) for e in fevents if e[2] == GROUPS.index(g) and e[0] in ok_k]
                compare_grids(f"{map_id} {label} {spec}", grid_from_api(api_f["layers"][spec]), grid_from_points(pts))
            for actor, botflag in (("human", 0), ("bot", 1)):
                pts = [(s[i], s[i + 1], 1) for p in fpaths if p[1] == botflag and p[0] in ok_k for s in p[2] for i in range(0, len(s), 2)]
                compare_grids(f"{map_id} {label} samples:{actor}", grid_from_api(api_f["layers"][f"samples:{actor}"]), grid_from_points(pts),
                              "the files drop samples that are not part of a two-sample segment",
                              sum(n for (k, b), n in isolated_by.items() if b == botflag and k in ok_k))

        # 9. box select, against the Map page's rule run on the files
        starts = {k: dt.datetime.fromisoformat(m[1].replace("Z", "+00:00")).timestamp() for k, m in enumerate(files_matches)}
        boxes = [
            ((4000, 4000, 6000, 6000), ["killH", "deathH", "storm", "routeH"]),
            ((2000, 6000, 3500, 7500), ["spawnH", "spawnB", "lastH", "lastB"]),
            ((3000, 3000, 5000, 5000), ["lootH", "lootB", "killB", "deathB", "routeB", "routeH"]),
        ]
        for (u0, v0, u1, v1), on in boxes:
            api_b, ms = get("/api/box", {"map": map_id, "u0": u0, "v0": v0, "u1": u1, "v1": v1, "layers": ",".join(on)})
            bm = api_b["matchIds"]
            got = [(k_of[bm[r[0]]], r[1], r[4]) for r in api_b["rows"]]
            want_first = [(m, j, t) for _, m, t, j in box_from_files(fpaths, fevents, starts, (u0, v0, u1, v1), set(on), True)]
            want_route = [(m, j, t) for _, m, t, j in box_from_files(fpaths, fevents, starts, (u0, v0, u1, v1), set(on), False)]
            label = f"box {u0},{v0},{u1},{v1} {'+'.join(on)}"
            if got == want_first:
                print(f"  same {label}: {len(got)} players in the same order, {ms} ms")
            else:
                sa, sf = set(got), set(want_first)
                problem(f"{map_id} {label}: api {len(got)} players, files {len(want_first)}; only api {sorted(sa - sf)[:5]}, only files {sorted(sf - sa)[:5]}, same set {sa == sf}")
            if want_route != want_first:
                note(f"{map_id} {label}: the old page took a spawn from the route's start, the API from the first sample; that changes {len(set(want_route) ^ set(want_first))} entries here")

    print(f"\n{len(problems)} differences, {len(notes)} notes, against {BASE}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
