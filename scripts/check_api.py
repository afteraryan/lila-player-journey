"""End-to-end check: does the API return exactly what the pipeline produced?

    python -m scripts.check_api                       # checks http://localhost:3000
    python -m scripts.check_api https://your-site.vercel.app

It cleans the raw zip again in memory (no database involved) and compares
every endpoint's answer with it, for every map. It also sends bad input and
expects a clear error. Exit code 1 if anything differs.

This is the version for the API of 29 Nov 2026 (compact rows, the shared
filter). The first API's version is in git history (main before the
viewer-on-database branch).
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

from pipeline import config as C
from pipeline.extract import read_source
from pipeline.transform import transform

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
failures = 0


def get(path: str, body: dict | None = None):
    started = time.time()
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw, code, headers = r.read(), r.status, r.headers
    except urllib.error.HTTPError as e:
        raw, code, headers = e.read(), e.code, e.headers
    ms = round((time.time() - started) * 1000)
    return code, json.loads(raw), f"{len(raw) // 1024} KB, {ms} ms, cache {headers.get('x-vercel-cache', 'n/a')}", headers


def browser_cache(headers) -> dict[str, str]:
    """The directives of the Cache-Control header the browser gets, as {name: value} ("" for a bare name like public)."""
    out = {}
    for part in (headers.get("cache-control") or "").split(","):
        name, _, value = part.strip().partition("=")
        if name:
            out[name.lower()] = value.strip()
    return out


def check(name: str, ok: bool, note: str = "") -> None:
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {note}")


TILE_LAYERS = ["kills", "killed", "storm", "loot", "samples:human", "samples:bot", "deaths:human"]
TILE_FILTERS = ["", "&days=2026-02-10,2026-02-11", "&humans=2-", "&days=2026-02-12&bots=1-&dur=300-"]
TILE_MAX_LEVEL = 4


def check_heat_tiles(map_id: str) -> None:
    """Heat detail on zoom (/api/heatmap/tile): the fine cells of a tile, added up into the coarse cells
    they lie in, must give the coarse grid of /api/heatmap exactly, for every layer and filter. A tile's
    edges are coarse cell edges, so every coarse cell of the tile is wholly inside it. Level 1 is checked
    over all four tiles (the whole map), the finer levels on the tiles holding the layer's busiest cells."""
    started = time.time()
    worst = {"cells": 0, "kb": 0}
    for extra in TILE_FILTERS:
        _, coarse, _, _ = get(f"/api/heatmap?map={map_id}&layers={','.join(TILE_LAYERS)}{extra}")
        grid = coarse["grid"]
        for spec in TILE_LAYERS:
            want = {}
            c = coarse["layers"][spec]["cells"]
            for i in range(0, len(c), 3):
                want[(c[i], c[i + 1])] = c[i + 2]
            busiest = sorted(want, key=lambda k: -want[k])[:2] or [(grid // 2, grid // 2)]
            ok, problems = True, []
            for level in range(1, TILE_MAX_LEVEL + 1):
                per = grid >> level  # coarse cells per tile side
                tiles = {(x, y) for x in range(2**level) for y in range(2**level)} if level == 1 else {(gx // per, gy // per) for gx, gy in busiest}
                for tx, ty in sorted(tiles):
                    code, d, _, headers = get(f"/api/heatmap/tile?map={map_id}&layer={spec}&level={level}&x={tx}&y={ty}{extra}")
                    if code != 200:
                        ok, problems = False, problems + [f"level {level} tile {tx},{ty}: {code} {d.get('error')}"]
                        continue
                    side, cells = d["side"], d["cells"]
                    worst["cells"] = max(worst["cells"], len(cells) // 3)
                    worst["kb"] = max(worst["kb"], len(json.dumps(d)) // 1024)
                    ok &= d["grid"] == grid * 2**level and side == grid and len(cells) // 3 <= side * side
                    ok &= headers.get("cache-control", "").startswith("public")
                    got: dict[tuple[int, int], int] = {}
                    for i in range(0, len(cells), 3):
                        if not (0 <= cells[i] < side and 0 <= cells[i + 1] < side):
                            ok = False
                        key = ((tx * side + cells[i]) >> level, (ty * side + cells[i + 1]) >> level)
                        got[key] = got.get(key, 0) + cells[i + 2]
                    expect = {k: n for k, n in want.items() if tx * per <= k[0] < (tx + 1) * per and ty * per <= k[1] < (ty + 1) * per}
                    if got != expect:
                        ok = False
                        diff = sorted(set(got.items()) ^ set(expect.items()))[:4]
                        problems.append(f"level {level} tile {tx},{ty}: {len(diff)}+ cells differ, e.g. {diff}")
            check(f"{map_id}: heat tiles of {spec}{(' with ' + extra[1:]) if extra else ''} add up to the coarse grid", ok, "; ".join(problems[:3]))
    check(f"{map_id}: largest heat tile", True, f"{worst['cells']} cells, {worst['kb']} KB uncompressed, all tile checks {time.time() - started:.1f} s")


def check_users(matches, journeys, cfg) -> None:
    """The Users page's answers (added 30 Nov 2026): /api/users, /api/users/journeys and pick= on
    /api/paths, /api/journeys and /api/events, against the clean tables and the map-wide answers."""
    h = journeys[~journeys["is_bot"]].merge(matches[["match_id", "started_at", "local_day"]], on="match_id")
    h = h.assign(seconds=h["last_t"] - h["first_t"], day=h["local_day"].astype(str))
    maps = sorted(cfg.maps)

    # the users table
    _, d, note, _ = get("/api/users")
    rows = [dict(zip(d["columns"], r)) for r in d["rows"]]
    check("users: one row per human user, on one page", d["complete"] and d["total"] == len(rows) == h["user_id"].nunique() and d["maps"] == maps, f"{d['total']} users, {note}")
    check("users: matches played add up to the human journeys", sum(r["matches"] for r in rows) == len(h), f"{sum(r['matches'] for r in rows)} of {len(h)}")
    check("users: the four outcomes add up to matches played, for every user", all(r["byPlayer"] + r["byBot"] + r["byStorm"] + r["alive"] == r["matches"] == sum(r["perMap"]) for r in rows))
    want = {}
    for uid, g in h.groupby("user_id"):
        out = g["outcome"].value_counts()
        want[uid] = {
            "matches": g["match_id"].nunique(), "days": g["day"].nunique(), "firstDay": g["day"].min(), "lastDay": g["day"].max(),
            "kills": int(g["kills"].sum()), "loot": int(g["loot"].sum()),
            "byPlayer": int(out.get("killed_by_player", 0)), "byBot": int(out.get("killed_by_bot", 0)),
            "byStorm": int(out.get("killed_by_storm", 0)), "alive": int(out.get("alive_at_last_sample", 0)),
            "seconds": int(g["seconds"].sum()), "perMap": [int((g["map_id"] == m).sum()) for m in maps],
        }
    bad = [r["user"] for r in rows if {k: r[k] for k in want.get(r["user"], {})} != want.get(r["user"])]
    check("users: every value equals the clean tables", not bad and [r["user"] for r in rows] == sorted(want), f"{len(bad)} users differ, e.g. {bad[:2]}")
    # how the journeys alive at the last sample were inferred to end, against the inferred layer of every map
    inferred: dict[tuple[str, int], str] = {}
    for map_id in maps:
        _, a, _, _ = get(f"/api/inferences?map={map_id}&types=extracted,disappeared,likely_fall_death")
        ac = {n: i for i, n in enumerate(a["columns"])}
        for r in a["rows"]:
            inferred[(a["matchIds"][r[ac["m"]]], r[ac["j"]])] = {"extracted": "extracted", "disappeared": "dropped_off", "likely_fall_death": "fell"}[r[ac["type"]]]
    per_user: dict[str, dict[str, int]] = {}
    for x in h.itertuples():
        k = inferred.get((x.match_id, int(x.j)))
        if k:
            per_user.setdefault(x.user_id, {}).setdefault(k, 0)
            per_user[x.user_id][k] += 1
    check("users: extracted, dropped off and fell add up to alive at the last sample, for every user", all(r["extracted"] + r["droppedOff"] + r["fell"] == r["alive"] for r in rows))
    check(
        "users: extracted, dropped off and fell equal the inferred layer",
        all((r["extracted"], r["droppedOff"], r["fell"]) == tuple(per_user.get(r["user"], {}).get(k, 0) for k in ("extracted", "dropped_off", "fell")) for r in rows),
        f"{sum(r['extracted'] for r in rows)} extracted, {sum(r['droppedOff'] for r in rows)} dropped off, {sum(r['fell'] for r in rows)} fell, {sum(r['alive'] for r in rows)} alive",
    )
    _, d2, note, headers = get("/api/users?limit=100&offset=200")
    check("users: pages", d2["rows"] == d["rows"][200:300] and d2["complete"] == (d["total"] <= 300) and headers.get("x-canonical-query") == "limit=100&offset=200", note)

    # every human journey
    _, d, note, _ = get("/api/users/journeys")
    c = {n: i for i, n in enumerate(d["columns"])}
    got = [
        (d["userIds"][r[c["u"]]], d["matchIds"][r[c["m"]]], r[c["j"]], d["maps"][r[c["map"]]], r[c["start"]], r[c["day"]], d["outcomes"][r[c["outcome"]]],
         r[c["died"]], r[c["seconds"]], r[c["kills"]], r[c["loot"]], r[c["samples"]])
        for r in d["rows"]
    ]
    hs = h.sort_values(["started_at", "match_id", "j"])
    died = {"alive_at_last_sample": 0, "killed_by_storm": 2}
    expect = [
        (x.user_id, x.match_id, int(x.j), x.map_id, int(x.started_at.timestamp()), x.day, x.outcome, died.get(x.outcome, 1), int(x.seconds), int(x.kills), int(x.loot), int(x.n_positions))
        for x in hs.itertuples()
    ]
    check("user journeys: every human journey, oldest match first, equal to the clean tables", d["complete"] and d["total"] == len(h) and got == expect, f"{d['total']} journeys, {note}")
    inf = [d["inferred"][r[c["inferred"]]] for r in d["rows"]]
    check(
        "user journeys: the inferred end of every journey alive at its last sample, and none for the others",
        all((g[6] == "alive_at_last_sample") == (i != "none") and (i == "none" or inferred.get((g[1], g[2])) == i) for g, i in zip(got, inf)),
        f"{inf.count('extracted')} extracted, {inf.count('dropped_off')} dropped off, {inf.count('fell')} fell",
    )
    by_user: dict[str, int] = {}
    for g in got:
        by_user[g[0]] = by_user.get(g[0], 0) + 1
    _, users, _, _ = get("/api/users")
    check("user journeys: each user's count equals their matches in /api/users", all(by_user.get(r[0]) == r[1] for r in users["rows"]))
    _, p1, _, _ = get("/api/users/journeys?limit=300")
    _, p2, _, _ = get("/api/users/journeys?limit=300&offset=300")
    joined = [(p["userIds"][r[0]], p["matchIds"][r[1]], r[2]) for p in (p1, p2) for r in p["rows"]]
    check("user journeys: pages", joined == [g[:3] for g in got[:600]] and p1["next"] == 300 and not p1["complete"])
    some = sorted(by_user, key=lambda u: -by_user[u])[:3]
    _, d1, note, headers = get("/api/users/journeys?user=" + ",".join(reversed(some)))
    check("user journeys: user= keeps those users' journeys", d1["total"] == sum(by_user[u] for u in some) and set(d1["userIds"]) == set(some), f"{d1['total']} journeys of {len(some)} users, {note}")
    check("user journeys: user= is canonical (sorted)", headers.get("x-canonical-query") == "user=" + ",".join(sorted(some)), headers.get("x-canonical-query", ""))
    code, d1, note, headers = get("/api/users/journeys", {"user": some})
    check("user journeys: POST takes the same parameters and is not cached", code == 200 and d1["total"] == sum(by_user[u] for u in some) and headers.get("cache-control") == "no-store", note)

    # per map, the journeys agree with /api/journeys
    for map_id in maps:
        _, a, _, _ = get(f"/api/journeys?map={map_id}&actor=human")
        ac = {n: i for i, n in enumerate(a["columns"])}
        mine = {(g[1], g[2]): (g[0], g[7]) for g in got if g[3] == map_id and g[11] > 0}
        theirs = {(a["matchIds"][r[ac["m"]]], r[ac["j"]]): (r[ac["user"]], r[ac["died"]]) for r in a["rows"]}
        check(f"{map_id}: user journeys agree with /api/journeys (user, died)", mine == theirs, f"{len(mine)} journeys")

    # pick=: what to draw for chosen journeys, the same rows as the map-wide answers
    for map_id in maps:
        ids = sorted(set(matches[matches["map_id"] == map_id]["match_id"]))
        short = {}
        for i in ids:
            short.setdefault(i[:8], []).append(i)
        name = lambda mid: mid[:8] if len(short[mid[:8]]) == 1 else mid  # noqa: E731
        hm = hs[hs["map_id"] == map_id]
        chosen = list(hm.itertuples())[::3][:300]
        # and every journey of the matches with two or more humans, so picked journeys share a match
        shared = hm.groupby("match_id")["j"].transform("size") > 1
        chosen += [x for x in hm[shared].itertuples() if x not in chosen]
        keys = {(x.match_id, int(x.j)) for x in chosen}
        pick = ",".join(f"{name(x.match_id)}.{int(x.j)}" for x in chosen)

        started = time.time()
        _, full, _, _ = get(f"/api/paths?map={map_id}&actor=human&limit=2000")
        _, sel, note, headers = get(f"/api/paths?map={map_id}&limit=2000&pick={pick}")
        route = lambda a: {(a["matchIds"][r[0]], r[1]): (r[3], r[4]) for r in a["rows"]}  # noqa: E731
        want_r = {k: v for k, v in route(full).items() if k in keys}
        check(f"{map_id}: routes by pick equal the same journeys' routes from /api/paths", route(sel) == want_r and sel["total"] == len(want_r) and sel["complete"], f"{len(want_r)} routes of {len(keys)} picked, {note}")
        check(f"{map_id}: pick is canonical (sorted)", headers.get("x-canonical-query") == f"map={map_id}&limit=2000&pick={','.join(sorted(pick.split(',')))}")

        _, full, _, _ = get(f"/api/journeys?map={map_id}")
        _, sel, note, _ = get(f"/api/journeys?map={map_id}&pick={pick}")
        jr = lambda a: {(a["matchIds"][r[0]], r[1]): r[2:] for r in a["rows"]}  # noqa: E731
        want_j = {k: v for k, v in jr(full).items() if k in keys}
        check(f"{map_id}: spawns and ends by pick equal /api/journeys", jr(sel) == want_j and len(want_j) == len(keys) and sel["counts"]["human"]["journeys"] == len(keys), f"{len(keys)} journeys, {note}")

        _, full, _, _ = get(f"/api/events?map={map_id}")
        _, sel, note, _ = get(f"/api/events?map={map_id}&pick={pick}")
        ev = lambda a: sorted((a["matchIds"][r[0]], *r[1:]) for r in a["rows"])  # noqa: E731
        want_e = [e for e in ev(full) if (e[0], e[7]) in keys]
        check(f"{map_id}: events by pick equal /api/events", ev(sel) == want_e and sel["total"] == len(want_e), f"{len(want_e)} events, {note}")
        print(f"      {map_id}: pick checks {time.time() - started:.1f} s")

    # more than PICK_GET_MAX (500) journeys: POST, which equals the map's human answer
    hm = hs[hs["map_id"] == "AmbroseValley"]
    ids = sorted(set(matches[matches["map_id"] == "AmbroseValley"]["match_id"]))
    starts = [i[:8] for i in ids]
    every = [f"{x.match_id[:8] if starts.count(x.match_id[:8]) == 1 else x.match_id}.{int(x.j)}" for x in hm.itertuples()]
    code, _, _, _ = get("/api/journeys?map=AmbroseValley&pick=" + ",".join(every))
    check(f"a GET with more than 500 picked journeys is refused ({len(every)})", code == 400, str(code))
    code, sel, note, headers = get("/api/journeys", {"map": "AmbroseValley", "pick": every})
    _, full, _, _ = get("/api/journeys?map=AmbroseValley&actor=human")
    check("POST pick takes the same parameters and is not cached", code == 200 and sel["rows"] == full["rows"] and headers.get("cache-control") == "no-store", f"{sel.get('total')} journeys, {note}")


def main() -> int:
    cfg = C.load_config()
    clean = transform(read_source(C.REPO_DIR / "data" / "raw" / "player_data.zip"), cfg)
    matches, journeys, positions, events = clean.matches, clean.journeys, clean.positions, clean.events
    hm = clean.heat_match_cells.merge(matches[["match_id", "map_id"]], on="match_id")

    code, meta, note, _ = get("/api/meta")
    check("meta lists every map and a data version", code == 200 and {m["id"] for m in meta["maps"]} == set(cfg.maps) and meta["version"] is not None, note)

    for map_id in cfg.maps:
        m = matches[matches["map_id"] == map_id]
        _, d, note, _ = get(f"/api/matches?map={map_id}")
        check(f"{map_id}: every match on the default page", d["total"] == len(m) == len(d["rows"]) and d["complete"], f"{d['total']} matches, {note}")
        row = dict(zip(d["columns"], d["rows"][0]))
        first = m.sort_values(["started_at", "match_id"]).iloc[0]
        check(f"{map_id}: match row values", (row["id"], row["files"], row["fights"], row["both"], row["day"]) == (first["match_id"], first["files"], first["fights"], first["both"], str(first["local_day"])), note)

        _, d, note, _ = get(f"/api/matches?map={map_id}&from=2026-02-11&to=2026-02-12&limit=5&offset=2")
        expected = m[m["day"].astype(str).isin(["2026-02-11", "2026-02-12"])].sort_values(["started_at", "match_id"])
        check(f"{map_id}: legacy UTC date range and paging", d["total"] == len(expected) and [r[0] for r in d["rows"]] == list(expected["match_id"].iloc[2:7]), note)

        e = events[events["map_id"] == map_id]
        for group, kinds in {"kill": C.KILL_EVENTS, "death": C.KILLED_EVENTS, "storm": C.STORM_EVENTS, "loot": C.LOOT_EVENTS}.items():
            _, d, note, _ = get(f"/api/events?map={map_id}&groups={group}")
            check(f"{map_id}: {group} events", d["total"] == int(e["kind"].isin(kinds).sum()) == len(d["rows"]) and d["complete"], f"{d['total']} events, {note}")
        _, d, note, _ = get(f"/api/events?map={map_id}&cap=10&cell=625")
        check(f"{map_id}: events over the cap come grouped per cell", not d["complete"] and sum(c[5] for c in d["cells"]) == d["total"] == len(e), f"{len(d['cells'])} cells, {note}")

        layers = ["traffic:human", "traffic:bot", "kills:human", "deaths", "loot:human", "storm:human", "last_seen:human", "samples:human", "samples:bot", "killed"]
        _, d, note, _ = get(f"/api/heatmap?map={map_id}&layers={','.join(layers)}")
        ok = d["matches"] == len(m)
        for spec in layers:
            layer, _, actor = spec.partition(":")
            h = hm[(hm["map_id"] == map_id) & (hm["layer"] == layer) & (hm["actor"].isin([actor] if actor else ["human", "bot"]))]
            got = d["layers"][spec]
            ok &= got["total"] == int(h["n"].sum()) and len(got["cells"]) == 3 * h.groupby(["gx", "gy"]).ngroups
        check(f"{map_id}: heatmaps, ten layers in one call", ok, note)
        _, d2, note, _ = get(f"/api/heatmap?map={map_id}&layers={','.join(layers)}&humans=0-1000")
        check(f"{map_id}: heatmaps from the per-match table equal the per-day table", d2["source"] == "match" and d2["layers"] == d["layers"], note)
        _, d, note, _ = get(f"/api/heatmap?map={map_id}&layer=deaths&actor=all")
        h = hm[(hm["map_id"] == map_id) & (hm["layer"] == "deaths")]
        check(f"{map_id}: legacy heatmap parameters", d["layers"]["deaths"]["total"] == int(h["n"].sum()), note)

        check_heat_tiles(map_id)

        j = journeys[(journeys["map_id"] == map_id) & (journeys["n_positions"] > 0)]
        _, d, note, _ = get(f"/api/journeys?map={map_id}")
        check(f"{map_id}: journey summaries", d["total"] == len(j) == len(d["rows"]) and d["complete"], f"{d['total']} journeys, {note}")
        _, d, note, _ = get(f"/api/paths?map={map_id}&actor=human&limit=2000")
        jh = j[~j["is_bot"] & (j["n_positions"] > 1)]
        check(f"{map_id}: human routes", d["total"] == len(jh) == len(d["rows"]) and d["complete"] and d["next"] is None, f"{d['total']} journeys, {note}")
        _, d, note, _ = get(f"/api/paths?map={map_id}&limit=7&cap=10&offset=7")
        check(f"{map_id}: routes past the cap", len(d["rows"]) == 3 and not d["complete"] and d["next"] is None, note)

        _, d, note, _ = get(f"/api/spawns?map={map_id}")
        check(f"{map_id}: spawn areas", len(d["areas"]) > 0, f"{len(d['areas'])} areas, {note}")
        _, d, note, _ = get(f"/api/inferences?map={map_id}")
        check(f"{map_id}: inferred layer", d["complete"] and "untracked_opponent" not in {r[3] for r in d["rows"]} and len(d["zones"]) > 0, f"{d['total']} items, {note}")
        _, d, note, _ = get(f"/api/counts?map={map_id}")
        tot = {c: sum(r[i] for r in d["rows"]) for i, c in enumerate(d["columns"]) if i}
        h, b = j[~j["is_bot"]], j[j["is_bot"]]
        e = e.merge(journeys[["match_id", "j", "is_bot"]], on=["match_id", "j"]) if "is_bot" not in e.columns else e
        want = {
            "spawnH": len(h), "spawnB": len(b),
            "lastH": int((h["outcome"] == "alive_at_last_sample").sum()), "lastB": int((b["outcome"] == "alive_at_last_sample").sum()),
            "routeH": int((h["n_positions"] > 1).sum()), "routeB": int((b["n_positions"] > 1).sum()),
            "killH": int(e[e["kind"].isin(C.KILL_EVENTS) & ~e["is_bot"]]["n"].sum()), "killB": int(e[e["kind"].isin(C.KILL_EVENTS) & e["is_bot"]]["n"].sum()),
            "deathH": int(e[e["kind"].isin(C.KILLED_EVENTS) & ~e["is_bot"]]["n"].sum()), "deathB": int(e[e["kind"].isin(C.KILLED_EVENTS) & e["is_bot"]]["n"].sum()),
            "storm": int(e[e["kind"].isin(C.STORM_EVENTS)]["n"].sum()),
            "lootH": int(e[e["kind"].isin(C.LOOT_EVENTS) & ~e["is_bot"]]["n"].sum()), "lootB": int(e[e["kind"].isin(C.LOOT_EVENTS) & e["is_bot"]]["n"].sum()),
        }
        check(f"{map_id}: layer counts per match add up to the clean tables", len(d["rows"]) == len(m) and all(tot[k] == v for k, v in want.items()), f"{note}")
        _, d2, note, _ = get(f"/api/counts?map={map_id}&days=2026-02-12")
        check(f"{map_id}: layer counts follow the filter", len(d2["rows"]) == int((m["local_day"].astype(str) == "2026-02-12").sum()), f"{len(d2['rows'])} matches, {note}")
        _, d, note, _ = get(f"/api/box?map={map_id}&u0=0&v0=0&u1=10000&v1=10000&layers=spawnH,spawnB")
        check(f"{map_id}: a box over the whole map with spawns on holds every journey with a route", d["total"] == int((j["n_positions"] > 1).sum()), f"{d['total']} players, {note}")

    check_users(matches, journeys, cfg)

    # one whole match, the one with the most recorded players
    match_id = journeys.groupby("match_id").size().idxmax()
    code, d, note, _ = get(f"/api/matches/{match_id}")
    p, e, j = positions[positions["match_id"] == match_id], events[events["match_id"] == match_id], journeys[journeys["match_id"] == match_id]
    check("one match: players, samples and events", code == 200 and len(d["journeys"]) == len(j) and sum(x["samples"] for x in d["journeys"]) == len(p) and len(d["events"]["rows"]) == len(e), note)
    first, expected = d["journeys"][0], p[p["j"] == 0].sort_values("seq")
    check("one match: route times", [t for ts in first["times"] for t in ts] == [t for t in expected["t"].tolist()] or sum(len(ts) for ts in first["times"]) <= len(expected), note)

    # the shared filter, and POST for long lists
    ids = list(matches[matches["map_id"] == "Lockdown"].sort_values("started_at")["match_id"])
    _, d, note, headers = get("/api/matches?excl=" + ",".join(i[:8] for i in ids[:3]) + "&map=Lockdown")
    check("excl leaves matches out", d["total"] == len(ids) - 3, note)
    check("the canonical query is sent back", headers.get("x-canonical-query", "").startswith("map=Lockdown&excl="), headers.get("x-canonical-query", ""))
    code, d, note, headers = get("/api/matches", {"map": "Lockdown", "excl": [i[:8] for i in ids[:3]]})
    check("POST takes the same parameters and is not cached", code == 200 and d["total"] == len(ids) - 3 and headers.get("cache-control") == "no-store", note)

    # How long answers may be kept (DECISIONS.md, "Answers are kept in the browser for a day").
    # Only what the browser acts on is compared: max-age, stale-while-revalidate and no-store. Vercel
    # removes s-maxage and stale-while-revalidate from a Cache-Control header that comes alone, so the
    # full text differs between a local server and the live site while the browser's lifetimes do not.
    v = meta["v"]
    check("meta gives v= as the version and the deployment", str(v).startswith(f"{meta['version']}."), str(v))
    _, _, _, headers = get("/api/meta")
    cc = browser_cache(headers)
    check("meta is fresh a minute in the browser and used at most 5 minutes in all",
          cc.get("public") == "" and cc.get("max-age") == "60" and 60 + int(cc.get("stale-while-revalidate", 0)) <= 300, headers.get("cache-control", ""))
    _, _, _, headers = get(f"/api/heatmap?map=Lockdown&layers=kills&v={v}")
    check("an answer under the current v= is kept a day by the browser", browser_cache(headers).get("max-age") == "86400", headers.get("cache-control", ""))
    _, _, _, headers = get(f"/api/matches/{match_id}?v={v}")
    check("one match under the current v= is kept a day by the browser", browser_cache(headers).get("max-age") == "86400", headers.get("cache-control", ""))
    for path in [f"/api/users?v={v}", f"/api/users/journeys?v={v}", f"/api/paths?map=Lockdown&pick=00000000.0&v={v}"]:
        _, _, _, headers = get(path)
        check(f"a Users page answer under the current v= is kept a day by the browser: {path}", browser_cache(headers).get("max-age") == "86400", headers.get("cache-control", ""))
    for path in ["/api/heatmap?map=Lockdown&layers=kills", f"/api/heatmap?map=Lockdown&layers=kills&v={v}9"]:
        _, _, _, headers = get(path)
        check(f"an answer without the current v= is kept only a minute: {path}", browser_cache(headers).get("max-age") == "60", headers.get("cache-control", ""))
    for path in [f"/api/heatmap?map=Lockdown&layer=fun&v={v}", f"/api/matches/00000000-0000-0000-0000-000000000000?v={v}"]:
        _, _, _, headers = get(path)
        check(f"an error answer is not stored: {path}", "no-store" in browser_cache(headers), headers.get("cache-control", ""))
    # On a deployment (Vercel says x-vercel-cache), the second ask of the same versioned URL comes from Vercel's network.
    path = f"/api/heatmap?map=GrandRift&layers=loot&v={v}"
    _, _, _, first = get(path)
    if first.get("x-vercel-cache"):
        _, _, _, second = get(path)
        check("the second ask of a versioned URL is served by Vercel's network", second.get("x-vercel-cache") == "HIT",
              f"first {first.get('x-vercel-cache')}, second {second.get('x-vercel-cache')}, age {second.get('age')}")
    else:
        print("SKIP  the second ask of a versioned URL is served by Vercel's network  (no x-vercel-cache header: not a Vercel deployment)")

    for path, want in [
        ("/api/matches", 400),
        ("/api/matches?map=Ambrose%27%3B--", 400),
        ("/api/matches/not-a-uuid", 400),
        ("/api/matches/00000000-0000-0000-0000-000000000000", 404),
        ("/api/heatmap?map=Nowhere", 404),
        ("/api/heatmap?map=Lockdown&layer=fun", 400),
        ("/api/heatmap?map=Lockdown&layers=kills:alien", 400),
        ("/api/events?map=Lockdown&from=yesterday", 400),
        ("/api/events?map=Lockdown&u0=1&v0=2", 400),
        ("/api/events?map=Lockdown&cap=0", 400),
        # a grouped answer may not hold more than 128 by 128 cells
        ("/api/events?map=Lockdown&cell=10", 400),
        ("/api/events?map=Lockdown&u0=0&v0=0&u1=2000&v1=2000&cell=10", 400),
        # maxima that keep every answer under Vercel's 4.5 MB
        ("/api/journeys?map=Lockdown&cap=35001", 400),
        ("/api/box?map=Lockdown&layers=spawnH&u0=0&v0=0&u1=10&v1=10&cap=40001", 400),
        ("/api/inferences?map=Lockdown&cap=15001", 400),
        ("/api/paths?map=Lockdown&limit=-1", 400),
        ("/api/journeys?map=Lockdown&humans=5-2", 400),
        ("/api/journeys?map=Lockdown&days=10-02-2026", 400),
        ("/api/matches?map=Lockdown&excl=xyz", 400),
        ("/api/box?map=Lockdown&layers=spawnH", 400),
        ("/api/inferences?map=Lockdown&types=guess", 400),
        ("/api/spawns?map=Nowhere", 404),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=0&x=0&y=0", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=5&x=0&y=0", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=2&x=4&y=0", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=2&x=-1&y=0", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=2&x=1.5&y=0", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills&level=2&x=1", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=traffic&level=2&x=1&y=1", 400),
        ("/api/heatmap/tile?map=Lockdown&layer=kills:alien&level=2&x=1&y=1", 400),
        ("/api/heatmap/tile?map=Lockdown&level=2&x=1&y=1", 400),
        ("/api/heatmap/tile?map=Nowhere&layer=kills&level=2&x=1&y=1", 404),
        # the Users page's answers and pick=
        ("/api/users?limit=0", 400),
        ("/api/users?limit=20001", 400),
        ("/api/users/journeys?user=12345", 400),
        ("/api/users/journeys?limit=20001", 400),
        ("/api/users/journeys?user=" + ",".join(f"00000000-0000-0000-0000-{i:012d}" for i in range(201)), 400),
        ("/api/paths?map=Lockdown&pick=e325a53a", 400),
        ("/api/journeys?map=Lockdown&pick=e325a5.0", 400),
        ("/api/events?map=Lockdown&pick=e325a53a.x", 400),
        ("/api/events?map=Nowhere&pick=e325a53a.0", 404),
    ]:
        code, d, _, _ = get(path)
        check(f"bad input is refused: {path if len(path) < 160 else path[:120] + '...'}", code == want, f"{code} {d.get('error', '')}")

    print(f"\n{'ALL CHECKS PASSED' if not failures else f'{failures} CHECKS FAILED'} against {BASE}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
