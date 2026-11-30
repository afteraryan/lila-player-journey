"""Retention datasets for the dashboard "LILA BLACK Retention by Map".

Reads LILA's raw zip, cleans it with the repo's own pipeline and writes one JSON
file per dataset. Humans only (UUID user ids). Days are Philippine local dates
(UTC+8), as on the website. A sitting is a run of matches of one player with
gaps of 30 minutes or less.

    python -m scripts.retention_datasets --out <folder>

`load()` is also used by scripts/retention_checks.py.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import numpy as np, pandas as pd

from pipeline.config import REPO_DIR, load_config
from pipeline.extract import read_source
from pipeline.transform import transform

MAPS = ["AmbroseValley", "GrandRift", "Lockdown"]

def wil(k, n):
    if n == 0: return (None, None)
    z = 1.96; ph = k / n; d = 1 + z*z/n
    ce = (ph + z*z/(2*n)) / d; hw = z*math.sqrt(ph*(1-ph)/n + z*z/(4*n*n)) / d
    return (round(100*max(0, ce-hw), 1), round(100*min(1, ce+hw), 1))
def pct(k, n): return round(100*k/n, 1) if n else None


def load(source: Path | None = None):
    """Returns (h, u, pdays, m, DAY): one row per human journey, per player, per
    player and day, the match table and the day labels."""
    c = transform(read_source(source or REPO_DIR / "data/raw/player_data.zip"), load_config())
    m, j, e, p = c.matches, c.journeys, c.events, c.positions
    # ---- one row per human journey
    h = j[~j.is_bot].merge(m[["match_id", "started_at"]], on="match_id")
    h["start"] = h.started_at + pd.to_timedelta(h.first_t, unit="s")
    h["end"] = h.started_at + pd.to_timedelta(h.last_t, unit="s")
    h["dur"] = h.last_t - h.first_t
    loc = h.start + pd.Timedelta(hours=8)
    days = sorted(loc.dt.date.unique()); h["di"] = loc.dt.date.map({d: i for i, d in enumerate(days)})
    DAY = [f"{d.day} Feb" for d in days]
    ev = e.merge(h[["match_id", "j"]], on=["match_id", "j"])
    piv = ev.pivot_table(index=["match_id", "j"], columns="kind", values="n", aggfunc="sum", fill_value=0).reset_index()
    h = h.merge(piv, on=["match_id", "j"], how="left")
    for k in ["Loot", "BotKill", "Kill", "KilledByStorm"]: h[k] = h[k].fillna(0) if k in h else 0
    fl = ev[ev.kind == "Loot"].groupby(["match_id", "j"]).t.min().rename("fl").reset_index()
    h = h.merge(fl, on=["match_id", "j"], how="left"); h["first_loot_s"] = h.fl - h.first_t
    pp = p.merge(h[["match_id", "j"]], on=["match_id", "j"]).sort_values(["match_id", "j", "seq"])
    g = pp.groupby(["match_id", "j"]); d = np.sqrt(g.x.diff()**2 + g.z.diff()**2); d[g.t.diff() > 60] = 0
    pp["d"] = d.fillna(0); h = h.merge(pp.groupby(["match_id", "j"]).d.sum().rename("dist").reset_index(), on=["match_id", "j"], how="left")
    h = h.sort_values(["user_id", "start"]).reset_index(drop=True)
    h["n"] = h.groupby("user_id").cumcount() + 1
    h["total"] = h.groupby("user_id").user_id.transform("size")
    h["gap_prev"] = (h.start - h.groupby("user_id").end.shift(1)).dt.total_seconds()
    h["sid"] = (h.gap_prev.isna() | (h.gap_prev > 1800)).groupby(h.user_id).cumsum()
    h["gap_next"] = (h.groupby("user_id").start.shift(-1) - h.end).dt.total_seconds()
    h["next_map"] = h.groupby("user_id").map_id.shift(-1)
    h["died"] = h.outcome != "alive_at_last_sample"
    u = h.groupby("user_id").agg(first=("di", "min"), ndays=("di", "nunique"), total=("n", "max"), maps=("map_id", "nunique"))
    u["seg"] = np.select([u.total == 1, u.ndays == 1, u.ndays == 2], ["One match only", "One day, 2+ matches", "Two days"], "Three or more days")
    SEGS = ["One match only", "One day, 2+ matches", "Two days", "Three or more days"]
    h = h.join(u[["seg", "ndays", "first"]], on="user_id")
    act = set(zip(h.user_id, h.di))
    pdays = h.groupby(["user_id", "di"]).agg(k=("n", "size"), maps=("map_id", "nunique")).reset_index()
    pdays["next"] = [(a, b + 1) in act for a, b in zip(pdays.user_id, pdays.di)]

    return h, u, pdays, m, DAY


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", type=Path, default=None)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    OUT = args.out
    OUT.mkdir(parents=True, exist_ok=True)
    h, u, pdays, m, DAY = load(args.source)
    act = set(zip(h.user_id, h.di))
    SEGS = ["One match only", "One day, 2+ matches", "Two days", "Three or more days"]

    # ---- retention
    ret = []
    for c0 in range(5):
        ids = u.index[u["first"] == c0]
        for off in range(0, 5 - c0):
            k = sum((a, c0 + off) in act for a in ids); lo, hi = wil(k, len(ids))
            ret.append(dict(kind="cohort", cohort=DAY[c0], offset=off, size=len(ids), returned=k, pct=pct(k, len(ids)), lo=lo, hi=hi))
    pooled = {}
    for off in range(1, 5):
        ids = u.index[u["first"] <= 4 - off]; k = sum((a, u.loc[a, "first"] + off) in act for a in ids); lo, hi = wil(k, len(ids)); pooled[off] = (k, len(ids))
        ret.append(dict(kind="pooled", cohort="All", offset=off, size=len(ids), returned=k, pct=pct(k, len(ids)), lo=lo, hi=hi))

    # ---- daily
    daily = []
    for di in range(5):
        x = h[h.di == di]; pl = x.groupby("user_id").size()
        new = int((u.loc[pl.index, "first"] == di).sum())
        daily.append(dict(day=DAY[di], map="All", players=len(pl), matches=len(x), new_players=new, returning_players=len(pl) - new, multi_pct=pct((pl > 1).sum(), len(pl))))
        for mp in MAPS:
            y = x[x.map_id == mp]; q = y.groupby("user_id").size()
            daily.append(dict(day=DAY[di], map=mp, players=len(q), matches=len(y), new_players=None, returning_players=None, multi_pct=pct((q > 1).sum(), len(q))))

    # ---- replay within 30 minutes (journeys ending in the last 30 minutes of the data left out)
    hh = h[h.end < h.end.max() - pd.Timedelta(minutes=30)].copy(); hh["again"] = hh.gap_next <= 1800
    drivers = []
    def add(factor, frame, col, key, buckets):
        for i, (label, mask) in enumerate(buckets):
            x = frame[mask]; k = int(x[col].sum()); n = len(x); lo, hi = wil(k, n)
            drivers.append(dict(factor=factor, bucket=label, id=f"{key}:{label}", order=i, n=n, k=k, pct=pct(k, n), lo=lo, hi=hi))
    def cuts(s, edges, labels): return [(l, (s > a) & (s <= b)) for l, a, b in zip(labels, edges[:-1], edges[1:])]
    add("Outcome of the match", hh, "again", "outcome", [("Not killed", hh.outcome == "alive_at_last_sample"), ("Killed by a bot", hh.outcome == "killed_by_bot"), ("Killed by the storm", hh.outcome == "killed_by_storm")])
    add("Items looted in the match", hh, "again", "loot", cuts(hh.Loot, [-1, 5, 10, 20, 30, 999], ["0 to 5", "6 to 10", "11 to 20", "21 to 30", "31 or more"]))
    add("Bots killed in the match", hh, "again", "kills", cuts(hh.BotKill, [-1, 0, 1, 3, 5, 999], ["0", "1", "2 to 3", "4 to 5", "6 or more"]))
    add("Which match of theirs it was", hh, "again", "matchno", cuts(hh.n, [0, 1, 3, 5, 10, 999], ["1st", "2nd to 3rd", "4th to 5th", "6th to 10th", "11th or later"]))
    add("Map", hh, "again", "map", [(mp, hh.map_id == mp) for mp in MAPS])
    q = pdays[pdays.di <= 3]
    add("Matches played that day", q, "next", "nextday", cuts(q.k, [0, 1, 2, 4, 999], ["1", "2", "3 to 4", "5 or more"]))
    f = h[(h.n == 1) & (h["first"] <= 3)].copy(); f["again"] = f.total > 1; f["ret"] = f.ndays > 1
    add("Items looted in the first match", f, "again", "firstloot", cuts(f.Loot, [-1, 5, 10, 20, 999], ["0 to 5", "6 to 10", "11 to 20", "21 or more"]))

    # ---- maps
    maps = []
    for mp in MAPS:
        x = h[h.map_id == mp]; y = hh[hh.map_id == mp]; k = int(y.again.sum()); lo, hi = wil(k, len(y))
        ids = x.user_id.unique(); uu = u.loc[ids]; pm = x.groupby(["user_id", "di"]).size(); long = x[x.dur >= 60]
        maps.append(dict(map=mp, matches=len(x), match_share_pct=pct(len(x), len(h)), players=len(ids), player_share_pct=pct(len(ids), len(u)),
            first_match_players=int((h[h.n == 1].map_id == mp).sum()), median_minutes=round(x.dur.median()/60, 1), loot=round(x.Loot.mean(), 1), loot_per_min=round((long.Loot/(long.dur/60)).mean(), 2),
            bot_kills=round(x.BotKill.mean(), 2), zero_loot_pct=pct((x.Loot == 0).sum(), len(x)), zero_kill_pct=pct((x.BotKill == 0).sum(), len(x)),
            died_pct=pct(x.died.sum(), len(x)), bot_death_pct=pct((x.outcome == "killed_by_bot").sum(), len(x)), storm_pct=pct(x.KilledByStorm.sum(), len(x)),
            early_death_pct=pct((x.died & (x.dur < 180)).sum(), len(x)), median_first_loot_s=float(x.first_loot_s.median()), distance=round(x.dist.mean()),
            replay_pct=pct(k, len(y)), replay_n=len(y), replay_lo=lo, replay_hi=hi, multi_game_days_pct=pct((pm > 1).sum(), len(pm)), matches_per_player_day=round(pm.mean(), 2),
            multi_day_players_pct=pct((uu.ndays > 1).sum(), len(uu)), only_this_map_pct=pct((uu.maps == 1).sum(), len(uu)), median_first_try=float(x.groupby("user_id").n.min().median())))

    # ---- time survived, Kaplan-Meier (a journey that ends without a death stops being counted from then on)
    surv = []
    for mp in MAPS:
        x = h[h.map_id == mp]; s = 1.0; ts = np.sort(x.dur.unique()); cur = {}
        for t in ts:
            at = (x.dur >= t).sum(); dth = ((x.dur == t) & x.died).sum(); s *= 1 - dth/at; cur[t] = s
        for t in range(0, 841, 30):
            prev = [v for k, v in cur.items() if k <= t]; surv.append(dict(map=mp, id=f"{mp}:{t}", seconds=t, minutes=t/60, alive_pct=round(100*(prev[-1] if prev else 1.0), 1), still_playing=int((x.dur >= t).sum())))

    # ---- profiles
    prof = []
    def profile(kind, label, x, order):
        prof.append(dict(kind=kind, label=label, id=f"{kind}:{label}", order=order, players=int(x.user_id.nunique()), matches=len(x), loot=round(x.Loot.mean(), 1), bot_kills=round(x.BotKill.mean(), 2),
            died_pct=pct(x.died.sum(), len(x)), storm_pct=pct(x.KilledByStorm.sum(), len(x)), minutes=round(x.dur.mean()/60, 1), distance=round(x.dist.mean()),
            median_first_loot_s=float(x.first_loot_s.median()), zero_loot_pct=pct((x.Loot == 0).sum(), len(x)),
            av_pct=pct((x.map_id == "AmbroseValley").sum(), len(x)), gr_pct=pct((x.map_id == "GrandRift").sum(), len(x)), ld_pct=pct((x.map_id == "Lockdown").sum(), len(x)),
            matches_per_player=round(len(x)/x.user_id.nunique(), 1), match_share_pct=pct(len(x), len(h)), player_share_pct=pct(x.user_id.nunique(), len(u)),
            tried_2plus_maps_pct=pct((u.loc[x.user_id.unique(), "maps"] > 1).sum(), x.user_id.nunique())))
    for i, s in enumerate(SEGS):
        profile("segment", s, h[h.seg == s], i); profile("segment_first", s, h[(h.seg == s) & (h.n == 1)], i)
    for i, (l, mk) in enumerate(cuts(h.n, [0, 1, 2, 3, 5, 10, 999], ["1st", "2nd", "3rd", "4th to 5th", "6th to 10th", "11th or later"])): profile("matchno", l, h[mk], i)
    profile("first_match", "Played again", f[f.again], 0); profile("first_match", "Never played again", f[~f.again], 1)
    big = h[h.total >= 6]
    for i, (l, mk) in enumerate(cuts(big.n, [0, 2, 5, 999], ["Matches 1 to 2", "Matches 3 to 5", "Match 6 onward"])): profile("same_players", l, big[mk], i)

    # ---- what map comes next
    t = h.dropna(subset=["next_map"]); trans = []
    for a in MAPS:
        for b in MAPS:
            n = int(((t.map_id == a) & (t.next_map == b)).sum()); trans.append(dict(id=f"{a}>{b}", from_map=a, to_map=b, n=n, pct=pct(n, int((t.map_id == a).sum()))))

    # ---- match strips for players with 5 or more matches
    st = h[h.total >= 5].copy(); order = u.loc[st.user_id.unique()].sort_values(["ndays", "total"], ascending=False).index
    rank = {a: i for i, a in enumerate(order)}
    strips = [dict(id=f"P{rank[r.user_id]+1:02d}:{r.n}", player=f"P{rank[r.user_id]+1:02d}", rank=rank[r.user_id], segment=r.seg, match_no=int(r.n), day=DAY[r.di], day_index=int(r.di), map=r.map_id,
        outcome={"alive_at_last_sample": "Not killed", "killed_by_bot": "Killed by a bot", "killed_by_storm": "Killed by the storm", "killed_by_player": "Killed by a player"}[r.outcome],
        loot=int(r.Loot), bot_kills=int(r.BotKill), minutes=round(r.dur/60, 1)) for r in st.itertuples()]

    # ---- headline numbers
    s = h.sort_values(["user_id", "start"]); gp = (s.start - s.groupby("user_id").end.shift(1)).dt.total_seconds()
    sid = (gp.isna() | (gp > 1800)).groupby(s.user_id).cumsum(); sess = s.groupby([s.user_id, sid]).size()
    k1, n1 = pooled[1]; lo1, hi1 = wil(k1, n1)
    summary = [dict(row="all", players=len(u), matches=len(h), days=5, first_day=DAY[0], last_day=DAY[-1],
        one_match_players=int((u.total == 1).sum()), one_match_pct=pct((u.total == 1).sum(), len(u)), one_day_players=int((u.ndays == 1).sum()), one_day_pct=pct((u.ndays == 1).sum(), len(u)),
        multi_day_players=int((u.ndays > 1).sum()), three_day_players=int((u.ndays >= 3).sum()), player_days=len(pdays), multi_game_days_pct=pct((pdays.k > 1).sum(), len(pdays)),
        matches_per_player_day=round(pdays.k.mean(), 2), median_matches_per_player=float(u.total.median()), d1_pct=pct(k1, n1), d1_returned=k1, d1_eligible=n1, d1_lo=lo1, d1_hi=hi1,
        pvp_kills=int(h.Kill.sum()), bot_kills=int(h.BotKill.sum()), sessions=len(sess), matches_per_session=round(sess.mean(), 2), single_match_sessions_pct=pct((sess == 1).sum(), len(sess)),
        top10_match_share_pct=pct(u.total.nlargest(10).sum(), len(h)), replay_pct=pct(hh.again.sum(), len(hh)), replay_n=len(hh), one_map_players_pct=pct((u.maps == 1).sum(), len(u)),
        last_day_players=int(h[h.di == 4].user_id.nunique()), solo_matches_pct=pct((m.humans == 1).sum(), len(m)), tracked_matches=len(m))]

    code = Path(__file__).read_text(encoding="utf-8")
    META = [{"label": "build.py", "value": code, "type": "code", "lang": "python"}, {"label": "Input", "value": "data/raw/player_data.zip (LILA BLACK telemetry, 10 to 14 Feb 2026)"}]
    def clean(v):
        if isinstance(v, (np.integer,)): return int(v)
        if isinstance(v, (np.floating, float)): return None if (v != v) else float(v)
        if isinstance(v, np.bool_): return bool(v)
        return v
    for name, rows in dict(summary=summary, daily=daily, retention=ret, maps=maps, survival=surv, drivers=drivers, profiles=prof, transitions=trans, strips=strips).items():
        for r in rows:
            if name == "daily": r["id"] = f"{r['day']}:{r['map']}"
            if name == "retention": r["id"] = f"{r['cohort']}:{r['offset']}"
        rows = [{k: clean(v) for k, v in r.items()} for r in rows]
        (OUT / f"{name}.json").write_text(json.dumps({"rows": rows, "meta": META}, allow_nan=False))
        print(name, len(rows))


if __name__ == "__main__":
    main()
