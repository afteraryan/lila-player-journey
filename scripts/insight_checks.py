"""Prints every number quoted in INSIGHTS.md.

    pip install scipy          # only for the chance checks (p values)
    python -m scripts.insight_checks

The numbers come from the cleaned data: this runs the repo's own pipeline
(pipeline/extract.py and transform.py, the same code that fills the database)
on LILA's zip in memory, so it needs no database connection.
Humans only (UUID user ids). A player's matches are ordered by start time.
Days are local dates (UTC+8), as on the website.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from pipeline import config as C
from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.spawns import SPAWN_MIN_STARTS, _greedy, build_spawn_areas
from pipeline.transform import transform

try:
    from scipy.stats import binomtest, chi2_contingency, fisher_exact
except ImportError:  # the counts still print without scipy
    binomtest = chi2_contingency = fisher_exact = None

FAST_LOOT_SECONDS = 60
SQUARE = 50  # world units, for the deaths-against-time-spent check
LOOT_SPOT_UNITS = 15
LOOT_SPOT_ITEMS = 20
MAPS = {"AmbroseValley": "Ambrose Valley", "Lockdown": "Lockdown", "GrandRift": "Grand Rift"}


def share(k: int, n: int) -> str:
    return f"{k} of {n} ({100 * k / n:.1f}%)" if n else "0 of 0"


def p_two(a: int, b: int, c: int, d: int) -> str:
    """Fisher exact test for a of b against c of d."""
    if fisher_exact is None:
        return "p = (install scipy)"
    return f"p = {fisher_exact([[a, b - a], [c, d - c]])[1]:.4g}"


def spawn_of_each_journey(clean, areas: pd.DataFrame, h: pd.DataFrame) -> pd.Series:
    """The spawn area of every human journey, grouped exactly as pipeline/spawns.py
    groups them (same points, same walking order), so the counts match the tool."""
    key = ["match_id", "j"]
    j = clean.journeys.merge(clean.matches[["match_id", "started_at"]], on="match_id")
    j["t0_abs"] = j["started_at"].map(lambda d: int(d.timestamp())).astype("int64") + j["first_t"].astype("int64")
    j["fname"] = j["user_id"] + "_" + j["match_id"] + C.MATCH_ID_SUFFIX
    j = j.sort_values("fname", kind="stable").reset_index(drop=True)
    p = clean.positions.sort_values(key + ["t", "seq"], kind="stable")
    j = j.join(p.groupby(key, sort=False).head(1).set_index(key)[["x", "z"]], on=key)
    j = j[j["x"].notna() & ~j["is_bot"]].reset_index(drop=True)
    j = j.iloc[np.argsort(j["t0_abs"].to_numpy())]
    found = {}
    for map_id, g in j.groupby("map_id"):
        g = g.reset_index(drop=True)
        g["label"] = _greedy(g[["x", "z"]].to_numpy(), np.arange(len(g)))
        a = areas[areas["map_id"] == map_id]
        for _, members in g.groupby("label"):
            if len(members) < SPAWN_MIN_STARTS:
                continue
            d = np.hypot(a["world_x"] - members["x"].mean(), a["world_z"] - members["z"].mean())
            area = a["area_id"].iloc[int(d.argmin())]
            assert d.min() < 0.1 and len(members) == int(a["starts"].iloc[int(d.argmin())]), (map_id, area)
            for m, jj in zip(members["match_id"], members["j"]):
                found[(m, jj)] = area
    return pd.Series([found.get(k) for k in zip(h["match_id"], h["j"])], index=h.index)


def load():
    """One row per human journey with what the insights need, plus the clean tables."""
    cfg = load_config()
    clean = transform(read_source(REPO_DIR / "data" / "raw" / "player_data.zip"), cfg)
    key = ["match_id", "j"]
    h = clean.journeys[~clean.journeys["is_bot"]].merge(clean.matches[["match_id", "started_at"]], on="match_id")
    h["start"] = h["started_at"] + pd.to_timedelta(h["first_t"], unit="s")
    h["minutes"] = (h["last_t"] - h["first_t"]) / 60
    h["day"] = (h["start"] + pd.Timedelta(hours=8)).dt.date

    e = clean.events.merge(h[key], on=key)
    loot = e[e["kind"].isin(C.LOOT_EVENTS)]
    h = h.merge(loot.groupby(key)["n"].sum().rename("items").reset_index(), on=key, how="left")
    h["items"] = h["items"].fillna(0).astype(int)
    h = h.merge(loot.groupby(key)["t"].min().rename("first_loot_t").reset_index(), on=key, how="left")
    h["first_loot_s"] = h["first_loot_t"] - h["first_t"]
    h["fast_loot"] = h["first_loot_s"] <= FAST_LOOT_SECONDS
    deaths = e[e["kind"].isin(C.DEATH_EVENTS)].sort_values("t").groupby(key).head(1)[key + ["t", "x", "z"]]
    deaths = deaths.rename(columns={"t": "death_t", "x": "death_x", "z": "death_z"})
    h = h.merge(deaths, on=key, how="left")
    h["storm_death"] = h["outcome"] == "killed_by_storm"

    h = h.sort_values(["user_id", "start"]).reset_index(drop=True)
    h["match_no"] = h.groupby("user_id").cumcount() + 1
    h["matches_total"] = h.groupby("user_id")["user_id"].transform("size")
    h["first_day"] = h.groupby("user_id")["day"].transform("min")

    # the spawn area each journey started in
    p = clean.positions.sort_values(key + ["t", "seq"], kind="stable")
    first = p.groupby(key, sort=False).head(1)[key + ["x", "z"]]
    h = h.merge(first, on=key, how="left")
    areas = build_spawn_areas(clean, cfg)
    areas = areas[areas["actor"] == "human"]

    h["spawn"] = spawn_of_each_journey(clean, areas, h)

    # distance from each human spawn area to the nearest busy loot spot: a
    # LOOT_SPOT_UNITS square where humans picked up LOOT_SPOT_ITEMS or more items
    hl = loot.assign(cx=loot["x"] // LOOT_SPOT_UNITS, cz=loot["z"] // LOOT_SPOT_UNITS)
    spots = hl.groupby(["map_id", "cx", "cz"]).agg(n=("n", "sum"), x=("x", "mean"), z=("z", "mean")).reset_index()
    spots = spots[spots["n"] >= LOOT_SPOT_ITEMS]
    near = {}
    for _, a in areas.iterrows():
        s = spots[spots["map_id"] == a["map_id"]]
        near[(a["map_id"], a["area_id"])] = float(np.hypot(s["x"] - a["world_x"], s["z"] - a["world_z"]).min())
    h.attrs["loot_spot_distance"] = near
    return h, clean, cfg


def insight_1(h: pd.DataFrame) -> None:
    print("== Insight 1: first loot within 60 seconds, and where players spawn")
    days = sorted(h["day"].unique())
    f = h[(h["match_no"] == 1) & (h["first_day"] < days[-1])]  # new players of every day but the last (partial) one
    again = f["matches_total"] > 1
    fast = f["fast_loot"]
    a, b, c, d = int((fast & again).sum()), int(fast.sum()), int((~fast & again).sum()), int((~fast).sum())
    print(f"new players, first match: {len(f)}")
    print(f"  first item within 60 s: played a second match {share(a, b)}")
    print(f"  later, or never:        played a second match {share(c, d)}   {p_two(a, b, c, d)}")
    died = f["outcome"] != "alive_at_last_sample"
    print(f"  died in the first match: played a second match {share(int((died & again).sum()), int(died.sum()))}; did not die: {share(int((~died & again).sum()), int((~died).sum()))}")
    later = f.groupby("user_id")["first_day"].first().index.map(h.groupby("user_id")["day"].nunique()) > 1
    later = pd.Series(np.asarray(later), index=f.index)
    print(f"  back on another day: fast {share(int((fast & later).sum()), int(fast.sum()))}; slow {share(int((~fast & later).sum()), int((~fast).sum()))}")
    never = f["first_loot_s"].isna()
    print(f"  of the slow group, never looted: {int(never.sum())}; killed by a bot: {int((never & (f['outcome'] == 'killed_by_bot')).sum())}")

    print("Ambrose Valley, every human match, by spawn:")
    av = h[(h["map_id"] == "AmbroseValley") & h["spawn"].notna()]
    table = []
    for spawn, g in sorted(av.groupby("spawn"), key=lambda kv: -kv[1]["fast_loot"].mean()):
        k, n = int(g["fast_loot"].sum()), len(g)
        table.append([k, n - k])
        print(f"  {spawn:6} players {n:3}  first item within 60 s {share(k, n):18}  median seconds to first item {g['first_loot_s'].median():.0f}  no loot at all {int((g['items'] == 0).sum())}")
    if chi2_contingency is not None:
        print(f"  spread across spawns: p = {chi2_contingency(np.array(table))[1]:.4g}")
    for (map_id, area), dist in sorted(h.attrs["loot_spot_distance"].items()):
        if map_id == "AmbroseValley":
            early = av[(av["spawn"] == area) & (av["death_t"] - av["first_t"] <= 180)]
            print(f"  {area}: nearest busy loot spot {dist:.0f} units away" + (f"; dead within 3 minutes {len(early)}" if area in ("H1", "H6") else ""))
    slow = av[av["spawn"].isin(["H1", "H6"])]
    rest = av[~av["spawn"].isin(["H1", "H6"])]
    a, b, c, d = int(slow["fast_loot"].sum()), len(slow), int(rest["fast_loot"].sum()), len(rest)
    print(f"  H1 and H6 together: {share(a, b)}; the other spawns: {share(c, d)}   {p_two(a, b, c, d)}")


def insight_2(h: pd.DataFrame) -> None:
    print("\n== Insight 2: Lockdown gives players the least loot")
    for map_id, name in MAPS.items():
        x = h[h["map_id"] == map_id]
        late = x[x["death_t"].isna() | (x["death_t"] - x["first_t"] > 180)]
        long = x[x["minutes"] >= 6]
        per_player = x.groupby("user_id").size()
        print(f"{name}: {len(x)} matches by {x['user_id'].nunique()} players")
        print(f"  items per match: median {x['items'].median():.0f}, mean {x['items'].mean():.1f}; items per minute played {x['items'].sum() / x['minutes'].sum():.2f}; median match {x['minutes'].median():.1f} min")
        print(f"  matches with no loot: {share(int((x['items'] == 0).sum()), len(x))}; among players alive past minute 3: {share(int((late['items'] == 0).sum()), len(late))}")
        print(f"  matches of 6+ minutes: {len(long)}, median items {long['items'].median():.0f}")
        print(f"  ended by the storm: {share(int(x['storm_death'].sum()), len(x))}")
        print(f"  players who played this map a second time: {share(int((per_player > 1).sum()), len(per_player))}")
    av, ld = h[h["map_id"] == "AmbroseValley"], h[h["map_id"] == "Lockdown"]
    first_storm = (h[h["storm_death"]]["death_t"] - h[h["storm_death"]]["first_t"]).min()
    for name, x in (("Ambrose Valley", av), ("Lockdown", ld)):
        still = x[x["last_t"] - x["first_t"] >= first_storm]
        print(f"{name}: items picked up in total {int(x['items'].sum())}; still in a match at the first storm death (minute {first_storm / 60:.1f}): {len(still)}, killed by the storm {int(still['storm_death'].sum())}")
    print(f"Lockdown players whose first-ever match was on Lockdown: {share(int((ld['match_no'] == 1).sum()), ld['user_id'].nunique())}")
    print("Lockdown against Ambrose Valley:")
    print(f"  no loot: {p_two(int((ld['items'] == 0).sum()), len(ld), int((av['items'] == 0).sum()), len(av))}; storm: {p_two(int(ld['storm_death'].sum()), len(ld), int(av['storm_death'].sum()), len(av))}")
    both = set(av["user_id"]) & set(ld["user_id"])
    print(f"the same {len(both)} players who played both maps:")
    for name, x in (("Ambrose Valley", av), ("Lockdown", ld)):
        x = x[x["user_id"].isin(both)]
        print(f"  {name}: {len(x)} matches, median items {x['items'].median():.0f}, mean {x['items'].mean():.1f}, no loot {int((x['items'] == 0).sum())}, storm deaths {int(x['storm_death'].sum())}")
    per = h[h["user_id"].isin(both) & h["map_id"].isin(["AmbroseValley", "Lockdown"])].groupby(["user_id", "map_id"])["items"].mean().unstack()
    print(f"  players whose own average is lower on Lockdown: {share(int((per['Lockdown'] < per['AmbroseValley']).sum()), len(per))}")


def insight_3(h: pd.DataFrame, clean, cfg) -> None:
    print("\n== Insight 3: a few places do most of the early and unfair killing")
    areas = build_spawn_areas(clean, cfg)
    areas = areas[areas["actor"] == "human"]
    for map_id, worst in (("AmbroseValley", ["H6"]), ("Lockdown", ["H6", "H8"])):
        a = areas[areas["map_id"] == map_id]
        for _, r in a[a["starts"] >= 10].sort_values("died_first_3_min", ascending=False).iterrows():
            print(f"  {MAPS[map_id]} {r['area_id']}: dead within 3 minutes {share(int(r['died_first_3_min']), int(r['starts']))}")
        x, y = a[a["area_id"].isin(worst)], a[~a["area_id"].isin(worst)]
        k1, n1, k2, n2 = int(x["died_first_3_min"].sum()), int(x["starts"].sum()), int(y["died_first_3_min"].sum()), int(y["starts"].sum())
        print(f"  {MAPS[map_id]} {' and '.join(worst)}: {share(k1, n1)}; the other spawn areas: {share(k2, n2)}   {p_two(k1, n1, k2, n2)}")
        m = h[h["map_id"] == map_id]
        bad = m[m["spawn"].isin(worst)]
        rest = m[~m["spawn"].isin(worst)]
        for area in worst:
            g = m[m["spawn"] == area]
            e = g[(g["death_t"] - g["first_t"]) <= 180]
            per_day = ", ".join(f"{int(((d['death_t'] - d['first_t']) <= 180).sum())} of {len(d)}" for _, d in g.groupby("day"))
            print(f"    {area}: {g['user_id'].nunique()} different players; early deaths per day: {per_day}")
            print(f"    {area}: early deaths at a median of {(e['death_t'] - e['first_t']).median():.0f} s, {np.hypot(e['death_x'] - e['x'], e['death_z'] - e['z']).median():.0f} units from the spawn")
        print(f"    started there: median items {bad['items'].median():g} against {rest['items'].median():g}; no loot {share(int((bad['items'] == 0).sum()), len(bad))} against {share(int((rest['items'] == 0).sum()), len(rest))}")

    early = (h["death_t"] - h["first_t"]) <= 180
    died_later = h["death_t"].notna() & ~early
    alive = h["death_t"].isna()
    print("what an early death costs, all human matches:")
    for name, m in (("died in the first 3 minutes", early), ("died later", died_later), ("not killed", alive)):
        x = h[m]
        print(f"  {name}: {len(x)} matches, median items {x['items'].median():.0f}, no loot {int((x['items'] == 0).sum())}, median length {x['minutes'].median():.1f} min")
    end = h["start"] + pd.to_timedelta(h["minutes"] * 60, unit="s")
    gap = (h.groupby("user_id")["start"].shift(-1) - end).dt.total_seconds()
    seen = end < end.max() - pd.Timedelta(minutes=30)  # the last 30 minutes of the data cannot show a replay
    replay = gap <= 1800
    print(f"  played again within 30 minutes: after an early death {share(int((replay & early & seen).sum()), int((early & seen).sum()))}; after any other match {share(int((replay & ~early & seen).sum()), int((~early & seen).sum()))}")
    first = h["match_no"] == 1
    print(f"  first matches ending in an early death: {share(int((early & first).sum()), int(first.sum()))}; matches 11 and later: {share(int((early & (h['match_no'] >= 11)).sum()), int((h['match_no'] >= 11).sum()))}")

    # deaths against time spent, per SQUARE-unit square, after the first 3 minutes
    key = ["match_id", "j"]
    for map_id in ("Lockdown", "AmbroseValley"):
        j = h[h["map_id"] == map_id][key + ["first_t", "user_id"]]
        pos = clean.positions.merge(j, on=key)
        pos = pos[pos["t"] - pos["first_t"] > 180]
        ev = clean.events.merge(j, on=key)
        dead = ev[ev["kind"].isin(["BotKilled", "Killed"]) & (ev["t"] - ev["first_t"] > 180)]
        cell = lambda f: (f["x"] // SQUARE * SQUARE + SQUARE / 2).astype(int).astype(str) + ", " + (f["z"] // SQUARE * SQUARE + SQUARE / 2).astype(int).astype(str)
        pos, dead = pos.assign(cell=cell(pos)), dead.assign(cell=cell(dead))
        t = pd.DataFrame({"samples": pos.groupby("cell").size(), "runs": pos.groupby("cell").apply(lambda g: len(g[key].drop_duplicates()))})
        t = t.join(dead.groupby("cell")["n"].sum().rename("deaths")).join(dead.groupby("cell")["user_id"].nunique().rename("players")).fillna(0)
        total = int(t["deaths"].sum())
        t["expected"] = total * t["samples"] / t["samples"].sum()
        t = t[t["runs"] >= 10]
        top = t.sort_values("deaths", ascending=False).iloc[0]
        line = f"  {MAPS[map_id]}: {total} combat deaths after minute 3; square at world {top.name}: {int(top['deaths'])} deaths by {int(top['players'])} players in {int(top['runs'])} visits, {top['expected']:.1f} expected from time spent"
        if binomtest is not None:
            line += f", p = {min(1, binomtest(int(top['deaths']), total, top['samples'] / (total * top['samples'] / top['expected']), alternative='greater').pvalue * len(t)):.3g} after correcting for {len(t)} squares"
        print(line)


def main() -> None:
    h, clean, cfg = load()
    print(f"{h['user_id'].nunique()} human players, {len(h)} human matches\n")
    insight_1(h)
    insight_2(h)
    insight_3(h, clean, cfg)


if __name__ == "__main__":
    main()
