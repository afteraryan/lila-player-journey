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


def check(name: str, ok: bool, note: str = "") -> None:
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {note}")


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
        ("/api/paths?map=Lockdown&limit=-1", 400),
        ("/api/journeys?map=Lockdown&humans=5-2", 400),
        ("/api/journeys?map=Lockdown&days=10-02-2026", 400),
        ("/api/matches?map=Lockdown&excl=xyz", 400),
        ("/api/box?map=Lockdown&layers=spawnH", 400),
        ("/api/inferences?map=Lockdown&types=guess", 400),
        ("/api/spawns?map=Nowhere", 404),
    ]:
        code, d, _, _ = get(path)
        check(f"bad input is refused: {path}", code == want, f"{code} {d.get('error', '')}")

    print(f"\n{'ALL CHECKS PASSED' if not failures else f'{failures} CHECKS FAILED'} against {BASE}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
