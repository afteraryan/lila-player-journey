"""The checks behind docs/RETENTION.md: every table quoted there is printed here.

    python -m scripts.retention_checks

Needs scipy on top of pipeline/requirements.txt (for the two Fisher tests).
"""
from __future__ import annotations

import warnings

import numpy as np
import pandas as pd
from scipy import stats

from scripts.retention_datasets import load, wil

warnings.filterwarnings("ignore")
pd.set_option("display.width", 220)
pd.set_option("display.max_columns", 40)


def rate(k, n) -> str:
    lo, hi = wil(int(k), int(n))
    return f"{100 * k / n:.1f}% ({int(k)}/{int(n)}, range {lo:.0f}-{hi:.0f})"


def main() -> None:
    h, u, pdays, m, DAY = load()
    act = set(zip(h.user_id, h.di))
    cut = h.end.max() - pd.Timedelta(minutes=30)  # matches ending later cannot show a replay

    # ---- 1. first match: speed of the first loot, players who never looted included
    f = h[(h.n == 1) & (h["first"] <= 3)].copy()  # first seen 14 Feb left out: no later day
    f["again"] = f.total > 1
    f["ret"] = f.ndays > 1
    print("== 1. First match, players first seen 10 to 13 Feb:", len(f))
    for name, mask in [("looted nothing", f.Loot == 0), ("looted something", f.Loot > 0)]:
        x = f[mask]
        print(f"{name}: played again {rate(x.again.sum(), len(x))} | back another day {rate(x.ret.sum(), len(x))} | median length {x.dur.median():.0f}s | died {100 * x.died.mean():.0f}%")
    f["bucket"] = pd.cut(f.first_loot_s.fillna(9999), [0, 30, 45, 60, 90, 180, 9998, 10000], labels=["<=30s", "31-45s", "46-60s", "61-90s", "91-180s", ">180s", "never"])
    print(f.groupby("bucket", observed=True).apply(lambda x: pd.Series({"played again": rate(x.again.sum(), len(x)), "back another day": rate(x.ret.sum(), len(x))})))
    f["fast"] = f.first_loot_s <= 60  # never looted counts as not fast
    print(f.groupby("fast").apply(lambda x: pd.Series({"played again": rate(x.again.sum(), len(x)), "back another day": rate(x.ret.sum(), len(x))})))
    print("Fisher p, looted within 60s vs not: played again", round(stats.fisher_exact(pd.crosstab(f.fast, f.again).values)[1], 4), "| back another day", round(stats.fisher_exact(pd.crosstab(f.fast, f.ret).values)[1], 2))

    # ---- 2. every match: what goes with starting another within 30 minutes
    hh = h[h.end < cut].copy()
    hh["again30"] = hh.gap_next <= 1800
    print("\n== 2. All matches")
    print("no loot:", rate(hh[hh.Loot == 0].again30.sum(), (hh.Loot == 0).sum()), "| some loot:", rate(hh[hh.Loot > 0].again30.sum(), (hh.Loot > 0).sum()))
    q = hh[hh.dur >= 120].copy()
    q["lpm"] = q.Loot / (q.dur / 60)
    print("replay by loot per minute, quartiles (matches of 2+ minutes):")
    print(q.groupby(pd.qcut(q.lpm, 4), observed=True).again30.agg(["mean", "size"]).round(3))
    hh["pos"] = hh.groupby(["user_id", "sid"]).cumcount() + 1
    hh["prev_died"] = hh.groupby(["user_id", "sid"]).died.shift(1)
    w = hh[hh.pos >= 2].copy()
    w["pair"] = np.select([w.died & (w.prev_died == True), w.died & (w.prev_died == False), ~w.died & (w.prev_died == True)], ["died, died", "survived, then died", "died, then survived"], "survived, survived")
    print("replay by the last two results in the sitting:")
    print(w.groupby("pair").again30.agg(["mean", "size"]).round(3))
    print("last match of a sitting (True) against the others:")
    hh["last"] = ~hh.again30
    print(hh.groupby("last").agg(matches=("n", "size"), died=("died", "mean"), storm=("KilledByStorm", "mean"), loot=("Loot", "mean"), no_loot=("Loot", lambda s: (s == 0).mean())).round(3))

    # ---- 3. sittings in a day and the next day
    pa = h.groupby(["user_id", "di"]).agg(sittings=("sid", "nunique"), k=("n", "size")).reset_index()
    pa["next"] = [(a, b + 1) in act for a, b in zip(pa.user_id, pa.di)]
    pa = pa[pa.di <= 3]
    print("\n== 3. Back the next day, by sittings that day")
    print(pa.groupby(pd.cut(pa.sittings, [0, 1, 2, 100], labels=["1", "2", "3+"]), observed=True).next.agg(["mean", "sum", "size"]).round(3))
    big = pa[pa.k >= 3]
    print("only days with 3+ matches:")
    print(big.groupby(pd.cut(big.sittings, [0, 1, 100], labels=["1 sitting", "2+ sittings"]), observed=True).next.agg(["mean", "sum", "size"]).round(3))

    # ---- 4. three tiers, players first seen 10 to 12 Feb (three or more days to observe)
    c = u[u["first"] <= 2].copy()
    c["tier"] = np.select([c.ndays == 1, c.ndays == 2], ["1 left after day one", "2 average (two days)"], "3 top (three+ days)")
    hc = h[h.user_id.isin(c.index)].join(c.tier, on="user_id")
    for mp in ["Lockdown", "GrandRift"]:
        c[mp] = hc[hc.map_id == mp].groupby("user_id").n.min()
    print("\n== 4. Tiers")
    print(c.groupby("tier").agg(players=("total", "size"), matches_median=("total", "median"), maps_played=("maps", "mean"), tried_lockdown=("Lockdown", lambda s: s.notna().mean()), tried_grand_rift=("GrandRift", lambda s: s.notna().mean())).round(2))
    days = hc.groupby(["user_id", "di"]).agg(tier=("tier", "first"), matches=("n", "size"), minutes=("dur", lambda s: s.sum() / 60), sittings=("sid", "nunique"), maps=("map_id", "nunique"), loot=("Loot", "mean"), died=("died", "mean"), lockdown=("map_id", lambda s: (s == "Lockdown").any()), grand_rift=("map_id", lambda s: (s == "GrandRift").any())).reset_index()
    days["active_day"] = days.groupby("user_id").cumcount() + 1
    print("each active day, means:")
    print(days[days.active_day <= 3].groupby(["tier", "active_day"])[["matches", "minutes", "sittings", "maps", "loot", "died", "lockdown", "grand_rift"]].mean().round(2).join(days.groupby(["tier", "active_day"]).size().rename("players")))
    d1 = days[days.active_day == 1]
    print("matches on the first day:")
    print(pd.crosstab(d1.tier, pd.cut(d1.matches, [0, 1, 3, 100], labels=["1", "2-3", "4+"])))
    d2 = days[days.active_day == 2]
    print("matches on the second active day:")
    print(pd.crosstab(d2.tier, pd.cut(d2.matches, [0, 1, 3, 100], labels=["1", "2-3", "4+"])))
    x = hc[(hc.total >= 3) & (hc.n <= 3)]
    print("first three matches of players with three or more matches (same exposure):")
    print(x.groupby("tier").agg(players=("user_id", "nunique"), died=("died", "mean"), loot=("Loot", "mean"), bot_kills=("BotKill", "mean"), minutes=("dur", lambda s: s.mean() / 60)).round(2))
    hc["phase"] = np.where(hc.n <= 3, "matches 1-3", "match 4+")
    print("early against later matches:")
    print(hc.groupby(["tier", "phase"]).agg(matches=("n", "size"), died=("died", "mean"), loot=("Loot", "mean"), minutes=("dur", lambda s: s.mean() / 60)).round(2))


if __name__ == "__main__":
    main()
