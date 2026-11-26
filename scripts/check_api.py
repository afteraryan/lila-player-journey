"""End-to-end check: does the live API return exactly what the pipeline produced?

    python -m scripts.check_api                       # checks http://localhost:3000
    python -m scripts.check_api https://your-site.vercel.app

It cleans the raw zip again in memory (no database involved) and compares
every endpoint's answer with it, for every map. It also sends bad input and
expects a clear error. Exit code 1 if anything differs.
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


def get(path: str):
    started = time.time()
    try:
        with urllib.request.urlopen(BASE + path) as r:
            body, code, headers = r.read(), r.status, r.headers
    except urllib.error.HTTPError as e:
        body, code, headers = e.read(), e.code, e.headers
    ms = round((time.time() - started) * 1000)
    return code, json.loads(body), f"{len(body) // 1024} KB, {ms} ms, cache {headers.get('x-vercel-cache', 'n/a')}"


def check(name: str, ok: bool, note: str = "") -> None:
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {note}")


def main() -> int:
    cfg = C.load_config()
    clean = transform(read_source(C.REPO_DIR / "data" / "raw" / "player_data.zip"), cfg)
    matches, journeys, positions, events, heat = clean.matches, clean.journeys, clean.positions, clean.events, clean.heat_cells

    code, meta, note = get("/api/meta")
    check("meta lists every map", code == 200 and {m["id"] for m in meta["maps"]} == set(cfg.maps), note)

    for map_id in cfg.maps:
        m = matches[matches["map_id"] == map_id]
        _, d, note = get(f"/api/matches?map={map_id}&limit=500")
        check(f"{map_id}: match count", d["total"] == len(m) and len(d["matches"]) == min(len(m), 500), f"{d['total']} matches, {note}")

        _, d, note = get(f"/api/matches?map={map_id}&from=2026-02-11&to=2026-02-12&limit=5&offset=2")
        expected = m[m["day"].astype(str).isin(["2026-02-11", "2026-02-12"])].sort_values(["started_at", "match_id"])
        check(f"{map_id}: date range and paging", d["total"] == len(expected) and [x["id"] for x in d["matches"]] == list(expected["match_id"].iloc[2:7]), note)

        e = events[events["map_id"] == map_id]
        for marker, kinds in {"kill": C.KILL_EVENTS, "death": {"Killed", "BotKilled"}, "storm": C.STORM_EVENTS, "loot": C.LOOT_EVENTS}.items():
            _, d, note = get(f"/api/events?map={map_id}&markers={marker}&limit=20000")
            check(f"{map_id}: {marker} markers", d["total"] == int(e["kind"].isin(kinds).sum()) and not d["truncated"], f"{d['total']} events, {note}")

        for layer, actor in [("traffic", "human"), ("traffic", "bot"), ("kills", "human"), ("deaths", "all"), ("loot", "human"), ("storm", "human"), ("last_seen", "human")]:
            _, d, note = get(f"/api/heatmap?map={map_id}&layer={layer}&actor={actor}")
            actors = ["human", "bot"] if actor == "all" else [actor]
            h = heat[(heat["map_id"] == map_id) & (heat["layer"] == layer) & heat["actor"].isin(actors)]
            check(f"{map_id}: heatmap {layer} ({actor})", d["total"] == int(h["n"].sum()) and len(d["cells"]) == 3 * h.groupby(["gx", "gy"]).ngroups, f"{len(d['cells']) // 3} cells, {note}")

        _, d, note = get(f"/api/paths?map={map_id}&actor=human&limit=1000")
        j = journeys[(journeys["map_id"] == map_id) & ~journeys["is_bot"] & (journeys["n_positions"] > 1)]
        check(f"{map_id}: human paths", d["total"] == len(j) and sum(len(p["path"]["t"]) for p in d["paths"]) == int(j["n_positions"].sum()), f"{d['total']} journeys, {note}")

    # one whole match, the one with the most recorded players
    match_id = journeys.groupby("match_id").size().idxmax()
    code, d, note = get(f"/api/matches/{match_id}")
    p, e, j = positions[positions["match_id"] == match_id], events[events["match_id"] == match_id], journeys[journeys["match_id"] == match_id]
    check("one match: players, samples and events", code == 200 and len(d["journeys"]) == len(j) and sum(len(x["path"]["t"]) for x in d["journeys"]) == len(p) and len(d["events"]) == len(e), note)
    first, expected = d["journeys"][0], p[p["j"] == 0].sort_values("seq")
    check("one match: path values", first["path"]["t"] == expected["t"].tolist() and all(abs(a - b) < 1e-4 for a, b in zip(first["path"]["u"], expected["u"].tolist())))

    for path, want in [
        ("/api/matches", 400),
        ("/api/matches?map=Ambrose%27%3B--", 400),
        ("/api/matches/not-a-uuid", 400),
        ("/api/matches/00000000-0000-0000-0000-000000000000", 404),
        ("/api/heatmap?map=Nowhere", 404),
        ("/api/heatmap?map=Lockdown&layer=fun", 400),
        ("/api/events?map=Lockdown&from=yesterday", 400),
        ("/api/paths?map=Lockdown&limit=-1", 400),
    ]:
        code, d, _ = get(path)
        check(f"bad input is refused: {path}", code == want, f"{code} {d.get('error', '')}")

    print(f"\n{'ALL CHECKS PASSED' if not failures else f'{failures} CHECKS FAILED'} against {BASE}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
