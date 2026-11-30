# Retention: what the data shows and what to test

This document reads the 5 days of LILA BLACK telemetry (10 to 14 Feb 2026) for one question: what makes a player play again, and what would move more players into the group that keeps coming back.

- Dashboard with every chart: https://claude.ai/artifact/D4GtPKJASdTm8zb91HakZr
- The dashboard's numbers: `python -m scripts.retention_datasets --out <folder>`
- Every table quoted below: `python -m scripts.retention_checks`

## The five days at a glance

| Day | Date | Players that day | New players | Seen on an earlier day | Day 1 players still playing |
|---|---|---|---|---|---|
| Day 1 | 10 Feb | 72 | 72 | 0 | 72 of 72 (100%) |
| Day 2 | 11 Feb | 98 | 84 | 14 | 14 of 72 (19.4%) |
| Day 3 | 12 Feb | 59 | 40 | 19 | 8 of 72 (11.1%) |
| Day 4 | 13 Feb | 61 | 41 | 20 | 4 of 72 (5.6%) |
| Day 5 | 14 Feb | 16 | 8 | 8 | 2 of 72 (2.8%) |
| Total | | | 245 | | |

### Each day's new players, followed day by day

Each row is the group of players first seen on that day. Each cell is how many of that group played on that day.

| New on | Group size | Day 1 (10 Feb) | Day 2 (11 Feb) | Day 3 (12 Feb) | Day 4 (13 Feb) | Day 5 (14 Feb) |
|---|---|---|---|---|---|---|
| Day 1 | 72 | 72 | 14 (19.4%) | 8 (11.1%) | 4 (5.6%) | 2 (2.8%) |
| Day 2 | 84 | | 84 | 11 (13.1%) | 7 (8.3%) | 2 (2.4%) |
| Day 3 | 40 | | | 40 | 9 (22.5%) | 1 (2.5%) |
| Day 4 | 41 | | | | 41 | 3 (7.3%) |
| Day 5 | 8 | | | | | 8 |
| Players that day | | 72 | 98 | 59 | 61 | 16 |

How many of each group were lost:

| New on | Group size | Missing the very next day | Never seen again in the data | Days left to come back |
|---|---|---|---|---|
| Day 1 | 72 | 58 (80.6%) | 54 (75.0%) | 4 |
| Day 2 | 84 | 73 (86.9%) | 66 (78.6%) | 3 |
| Day 3 | 40 | 31 (77.5%) | 31 (77.5%) | 2 |
| Day 4 | 41 | 38 (92.7%) | 38 (92.7%) | 1 |
| Day 1 to Day 4 together | 237 | 200 (84.4%) | 189 (79.7%) | |

- About four of every five new players are gone the next day, in every group.
- A few come back after skipping a day: 11 of the 237 missed the next day and were seen later.
- "Never seen again" is fairer to the early groups, which had more days to come back. The Day 4 group had one day, and that day is the partial Day 5.
- The Day 5 group cannot be followed.

- **New players** are players seen for the first time in these five days. They add up to the 245 players of this document.
- **Day 1 players still playing** follows the 72 players of 10 Feb and counts how many of them played on each later day. The second table does the same for every day's new players.
- **Three player counts are used below, for this reason.** Totals and shares use all 245. "Did they come back?" uses the 237 first seen on Day 1 to Day 4, because the 8 new players of Day 5 have no later day to come back on. Part 2 uses the 196 first seen on Day 1 to Day 3, so every player had at least three days to show up.
- Day 5 is a partial day in LILA's delivery, so its numbers are low for that reason too.

## Read this first

- **Who is counted.** 245 human players (UUID ids) in 781 matches. Bots are left out.
- **Small numbers.** Rates come with a likely range in brackets. When two ranges overlap, the difference is a lean, not a fact.
- **Links, not causes.** Everything here is "players who did X also did Y". Only an experiment can show that changing X changes Y. That is why this document ends in experiments.
- **Five days.** A player's first day is the first day they appear in these five days. Some were already playing before 10 Feb. 14 Feb is a partial day (16 players), so late return rates are understated.
- **No extraction event.** A match without a death is "not killed": the player extracted or quit, the data cannot say which.
- **Terms.** "Played again" means the player has a second match at any later time. "Replay" means another match of the same player starts within 30 minutes. A "sitting" is a run of matches with gaps of 30 minutes or less.

## The shape of the problem

| | Players | Share |
|---|---|---|
| Played one match, never another | 106 | 43.3% |
| Played 2+ matches on one day only | 91 | 37.1% |
| Seen on two days | 38 | 15.5% |
| Seen on three or more days | 10 | 4.1% |

Back the day after the first day: 15.6% (37 of 237, range 11.5% to 20.8%). Two days after: 8.2%. Three days after: 3.8%.

There are two different leaks, and they need different fixes:

1. **Inside the first day.** 43% never start a second match.
2. **Between days.** Of the players who do play several matches, most still do not return on another day, and those who return once mostly do not return twice.

## Part 1. Reducing churn

### Fast loot in the first match

Players who pick up their first item within a minute of their first match are much more likely to play a second match. All 237 players first seen on 10 to 13 Feb are counted, including the 23 who looted nothing in their first match.

Looted or not:

| First match | Played again | Back on another day |
|---|---|---|
| Looted nothing | 47.8% (11 of 23, range 29 to 67) | 21.7% (5 of 23, range 10 to 42) |
| Looted something | 57.9% (124 of 214, range 51 to 64) | 20.1% (43 of 214, range 15 to 26) |

By how fast the first loot came, with the players who never looted in the slow group:

| First loot in the first match | Played again | Back on another day |
|---|---|---|
| Within 60 seconds | 67.4% (89 of 132, range 59 to 75) | 22.0% (29 of 132, range 16 to 30) |
| After 60 seconds, or never | 43.8% (46 of 105, range 35 to 53) | 18.1% (19 of 105, range 12 to 26) |

By finer steps the break is at about one minute: 64% to 79% play again when the first loot comes in the first 60 seconds, 40% to 47% when it comes later, 48% when it never comes.

What this does and does not say:

- **It holds for the second match.** The gap of 24 points is far outside chance (p = 0.0003).
- **It does not hold for coming back on another day.** 22.0% against 18.1% is within noise (p = 0.52). Fast loot is linked to a second match the same day, not yet to retention across days.
- **The non-looters are a different problem.** 21 of the 23 were killed by a bot, half of them within 2.5 minutes. They did not skip the loot, they died before reaching it. That is a spawn safety question as much as a loot placement question.
- **Zero-loot matches at any point** are followed by a replay 45.6% of the time (26 of 57) against 51.8% with loot (374 of 722). Same direction, small gap.

### Loot rate matters in every match, kills do not

Replay within 30 minutes, by items looted per minute (matches of 2 minutes or more, four equal groups): 38.7%, 51.4%, 52.5%, 63.0%. The link stays when match number, map and outcome are taken into account. Bots killed per match shows no such link.

### How a match ends

| Ending | Replay within 30 minutes |
|---|---|
| Not killed | 55.2% (187 of 339) |
| Killed by a bot | 49.7% (198 of 398) |
| Killed by the storm | 38.5% (15 of 39) |

Dying to a bot barely moves the rate. In the first match, players who left and players who stayed died equally often (66.7% and 69.6%).

The last two results of a sitting matter more than the last one:

| Last two matches of the sitting | Replay |
|---|---|
| Survived, survived | 63.2% (114 matches) |
| Died, then survived | 53.1% (81) |
| Died, died | 49.6% (131) |
| Survived, then died | 42.5% (73) |

The worst case is a death straight after a good run. A plausible reason is losing what was carried, but the data has no inventory, so this is a guess.

### The maps

| | Ambrose Valley | Lockdown | Grand Rift |
|---|---|---|---|
| Matches | 554 | 170 | 57 |
| Items looted per match | 17.7 | 12.0 | 15.4 |
| Matches with no loot | 4.7% | 15.9% | 7.0% |
| Ended by the storm | 3.1% | 10.0% | 8.8% |
| Killed in the first 3 minutes | 15.5% | 19.4% | 14.0% |
| Replay within 30 minutes | 52.4% | 44.1% | 63.2% |

Lockdown is the second map most players try, and it gives the least back. The replay gap between Lockdown and Ambrose Valley is a lean (p = 0.07). Grand Rift has too few matches to judge.

## Part 2. From an average player to a top-tier player

To compare fairly, this part uses only players first seen on 10 to 12 Feb, who all had three or more days to show up.

| Tier | Players | Matches (median) | Maps played | Tried Lockdown | Tried Grand Rift |
|---|---|---|---|---|---|
| Left after day one | 151 | 1 | 1.2 | 27% | 7% |
| Average: seen on two days | 35 | 3 | 1.5 | 40% | 14% |
| Top: seen on three or more days | 10 | 19.5 | 2.6 | 90% | 70% |

The 10 top players are 4% of players and 27% of all matches. Ten players is very few. Read this part as a description of who they are, not as proof of what made them.

### The journey, day by day

| Tier, active day | Matches | Minutes played | Sittings | Maps | Loot per match | Died |
|---|---|---|---|---|---|---|
| Left after day one, day 1 | 2.0 | 13 | 1.1 | 1.2 | 13.6 | 66% |
| Average, day 1 | 2.4 | 15 | 1.3 | 1.2 | 16.7 | 58% |
| Average, day 2 | 2.3 | 14 | 1.3 | 1.2 | 13.6 | 56% |
| Top, day 1 | 8.2 | 61 | 2.3 | 2.0 | 17.8 | 50% |
| Top, day 2 | 7.8 | 68 | 2.4 | 2.0 | 20.5 | 44% |
| Top, day 3 | 4.1 | 37 | 1.7 | 1.5 | 17.8 | 56% |

### What separates the tiers

1. **A top player is visible on day one.** All 10 played four or more matches on their first day (median 5.5). Among average players 6 of 35 did, among players who left 18 of 151.
2. **They are not better players at the start.** In their first three matches top players died 60% of the time and looted 15.8 items. Average players: 52% and 17.4. Players who left: 63% and 16.5. Skill in the first matches does not predict the tier.
3. **They get better because they play more.** From the fourth match on, top players die 42% of the time and loot 22.1 items. The same players who reached six matches died in 58.9% of their first two and 42.4% from the sixth on.
4. **Average players stall.** Their loot does not grow (16.1 in matches 1 to 3, 15.6 after), and their second day is no bigger than their first. 17 of 35 play a single match on the day they come back, and loot per match drops from 16.7 to 13.6.
5. **Top players come back within the day.** They average 2.3 sittings on day one against 1.3. Across all players, 10.9% of days with one sitting are followed by a next day (26 of 239), against 43.1% of days with two or more (22 of 51). The gap holds when match count is held equal: on days with three or more matches, 17.0% for one sitting (8 of 47) against 46.5% for two or more (20 of 43).
6. **Top players use all three maps.** 7 of 10 played Lockdown on their first day and 4 of 10 played Grand Rift. Average players' map use on day one looks exactly like the players who left. Once match count is taken into account, playing more maps adds nothing to next-day return, so variety may be a result of playing a lot, not a cause.

In short: the average player returns, but to the same small day. One or two matches, one sitting, one map, no growth in loot. The top player's first day is already four times as long, split over more than one sitting, on two maps.

## Experiments

Confidence means: how sure the data makes me that the change will move the metric. It is not how important the change is.

Sample sizes are rough, for an even split and the usual 80% chance of seeing a real effect. Moving a rate near 50% by 16 points needs about 150 players per arm. Moving next-day return from 16% to 24% needs about 400 per arm. With 40 to 85 new players a day, that is days for the first kind and weeks for the second.

### 1. Reducing churn

| # | Experiment | What to change | Main metric | Confidence |
|---|---|---|---|---|
| A1 | **Loot within reach of spawn** | On Ambrose Valley (193 of 245 first matches), place guaranteed loot so a new player reaches it in under 60 seconds from each spawn area. Use the Spawns and Loot layers of the tool to find spawn areas with no loot nearby. | Share of first matches with loot in 60s (now 56%). Then: played a second match (now 57%). | **High** that it moves the second-match rate. **Low** that it moves next-day return. |
| A2 | **Safer first minute** | The non-looters mostly die to bots before they reach loot. Keep bots away from spawn areas for the first 60 to 90 seconds of a new player's first matches, or move the spawn areas where early deaths cluster (Deaths heatmap, first 3 minutes). | First matches with no loot (now 9.7%), deaths in the first 3 minutes. | **Medium.** Clear pattern, only 23 players. |
| A3 | **More loot on Lockdown** | Raise loot density on Lockdown towards the Ambrose Valley rate (1.6 against 2.5 items a minute). Start with the areas players cross with nothing to pick up (Traffic against Loot heatmaps). | Lockdown matches with no loot (now 15.9%), replay after Lockdown (now 44.1%). | **Medium.** Loot numbers are solid, the replay gap is a lean. |
| A4 | **Storm on Lockdown and Grand Rift** | 10% of Lockdown matches and 8.8% of Grand Rift matches end in the storm, against 3.1% on Ambrose Valley. Test a slower or better-signalled storm, or shorter paths out of the areas where storm deaths cluster. | Storm deaths per map, replay after a storm death (now 38.5%). | **Low to medium.** Only 39 storm deaths. |
| A5 | **Soften the death after a good run** | After a survived match followed by a death, replay drops to 42.5%. Test keeping part of the carried loot, or an instant "play again" with a small head start. | Replay after "survived, then died". | **Low to medium.** The pattern is real, the reason is a guess. |
| A6 | **Do not weaken the bots for retention** | Not an experiment, a thing to avoid. Dying to a bot does not predict leaving, in the first match or later, and kills do not predict staying. | | **High** that this is not the lever. |

### 2. From average to top tier

| # | Experiment | What to change | Main metric | Confidence |
|---|---|---|---|---|
| B1 | **A reason to come back later today** | A second sitting on the same day is the strongest sign of a next-day return. Test a timed reward or event a few hours after the first sitting ends. | Days with 2+ sittings (now 17.6%), then next-day return. | **Medium.** Strong link that holds at equal match count. Keen players may simply do both. |
| B2 | **A four-match first day** | Every top player played 4+ matches on day one. Test a first-day goal with a reward at the fourth match. | Players with 4+ matches on day one (now 17%), then return on a third day. | **Low to medium.** Likely marks keen players more than it makes them. Cheap to test. |
| B3 | **A better second day** | Average players return to one match and less loot. Test a returning-player boost for the first match of a new day (a good spawn, a guaranteed find). | Matches on the second active day (now 2.3), return on a third day. | **Low to medium.** |
| B4 | **Keep loot growing** | Top players' loot per match grows from 15.8 to 22.1, average players stay at 16. Test visible loot goals or better finds deeper in the map for players past match 3. | Loot per match in matches 4+, replay rate. | **Medium** for replay (loot rate is the steadiest signal in the data). **Low** for tier change. |
| B5 | **Introduce the second map on purpose** | Offer Lockdown after about three Ambrose Valley matches, not as a first match (first matches on Lockdown yield 9.6 items against 14.0). Run this after A3, or it sends players to the map that gives least. | Players who try a second map, replay after the first Lockdown match. | **Low.** Variety looks like a result of volume, not a cause. |

### Order

1. A1 and A2 together on Ambrose Valley. Fast to read, highest confidence, and they hit the biggest leak (43% never play a second match).
2. A3 on Lockdown.
3. B1, measured over two to three weeks.
4. The rest, as cheap variations once the first three are read.

## What to log before running these

These gaps limit every reading above. Closing them is the highest-confidence item in this document.

- **An extraction event.** Without it a quit and a successful extraction look the same, and "survived" is not a clean outcome.
- **Account creation date.** To tell a new player from a returning one.
- **Whether the player chose the map** or was placed on it. Every map comparison depends on this.
- **Carried loot lost on death.** To test the guess behind A5.
- **Queue and menu events.** To see players who opened the game and did not start a match.
- **Other humans.** At most 3 fights between humans are logged, against 2,223 bot kills (see the open questions below). Most matches have one recorded human. If matches are meant to have several humans, the files are incomplete. If not, these players are playing a bot game, and that is worth knowing by itself.

## Open questions about the data

None of these is resolved. Each one says what was seen, what it could mean, and what would settle it.

### 1. Every human-on-human kill is logged as a kill and a death in the same file

- **Seen.** The whole delivery holds 3 `Kill` rows and 3 `Killed` rows (counted from the raw files, all 781 human and 461 bot files). They are three pairs: each pair is in one player's file, in the same second, at the same position. The three players are three different users (`b2365f20`, `7778267b`, `00f02e70`) in three different matches (`042774ea` on Ambrose Valley, `711c9a67` on Grand Rift, `c4a250c9` on Ambrose Valley). Each match has one recorded human, so the other human is untracked.
- **Also seen.** In all three, the tracked player's journey ends at that second: no movement and no events after it. So the death is real each time.
- **Could mean.** (a) A trade: both humans killed each other in the same second. Three out of three, with no one-sided kill anywhere, makes this unlikely. (b) A logging error: when a human kills a human, the game writes both rows into the victim's file. Then the `Kill` row belongs to the untracked human.
- **Effect.** Tracked humans killed by a human: 3. Tracked humans who killed a human: at most 3, possibly 0. The position on both rows is the tracked player's own, so it does not show where the other human stood.
- **Would settle it.** LILA saying how `Kill` and `Killed` are written, or one match with both humans' files.
- The tool already shows these as "killed and died in the same moment" in the Inferred group.

### 2. Most victims and killers have no file

- **Seen.** 2,119 of the 2,223 bot kills by humans are in matches with no bot file at all (556 of the 581 matches that have a bot kill). 779 of 796 matches have exactly one recorded human, while LILA's README says a match typically has several humans and bots.
- **Could mean.** The delivery is a sample of the files, or these matches really are one human against bots that are not logged.
- **Effect.** A kill's other side can almost never be cross-checked. Whether the victim was a bot or a human is known only from the event name (`BotKill` or `Kill`), which is the game's own label.
- **Would settle it.** LILA saying how files are chosen for a delivery, and the real number of humans and bots per match.

### 3. A human victim could be labelled as a bot

- **Seen.** Nothing that shows it. It is the only way human-on-human fights could be more common than question 1 says.
- **Would settle it.** A match where both sides of a kill have files, or the match roster from the server.

### 4. No team information

- **Seen.** No team or squad field, and no row that links two players. LILA's README does not mention teams, and no official public description of the game's rules was found.
- **Effect.** Squad play would change how the findings read (a player may come back because friends do). It cannot be tested here.
- **Would settle it.** A team id per journey, or the rules from LILA.

### 5. Raw and cleaned counts differ slightly

- **Seen.** Raw human files hold 2,227 `BotKill`, 402 `BotKilled` and 12,751 `Loot` rows. After cleaning: 2,223, 400 and 12,714.
- **Why.** A few files hold their whole content twice, and the pipeline drops the second copy (`drop_content_written_twice` in `pipeline/transform.py`). This document uses the cleaned counts.
