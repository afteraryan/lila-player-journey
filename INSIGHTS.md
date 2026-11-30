# Insights

Three things learned about LILA BLACK by using the tool. Each one has what was seen, the evidence, what to do about it, and why a level designer should care. The working notes behind them are in `RAW_INSIGHTS.md`. The numbers in Insights 1 and 2 are printed by `python -m scripts.insight_checks`.

## Insight 1: Players who find their first item within a minute play a second match, and on Ambrose Valley that depends on where they spawn

### What was seen in the tool

- On the Users page, 106 of the 245 players have exactly one match.
- On the Map page for Ambrose Valley, with "Human spawn areas" and "Loot by humans" switched on, the spawn areas do not sit equally close to loot. H1 (east, minimap pixel 725, 540) is the furthest from a busy loot spot. H6 (south-west, pixel 258, 704) has loot right beside it, and it is also the area where most players die early.

### Evidence

A player's first match, for the 237 players first seen on 10 to 13 Feb:

| First item picked up | Players | Played a second match |
|---|---|---|
| Within 60 seconds | 132 | 89 (67.4%) |
| After 60 seconds, or never | 105 | 46 (43.8%) |

- The gap is far outside chance (p = 0.0003).
- Of the 105 slow players, 23 never looted at all. 21 of those 23 were killed by a bot.
- Dying does not explain it. Players who died in their first match played again as often as players who did not (94 of 162 against 41 of 75).

Every human match on Ambrose Valley (554), by the spawn area the player started in:

| Spawn area | Players | First item within 60 seconds | No loot at all | Distance to the nearest busy loot spot |
|---|---|---|---|---|
| H3 | 79 | 65 (82.3%) | 1 | 64 units |
| H4 | 77 | 62 (80.5%) | 4 | 52 units |
| H7 and H8 | 82 | 62 (75.6%) | 2 | 58 and 46 units |
| H5 | 75 | 54 (72.0%) | 1 | 23 units |
| H2 | 84 | 56 (66.7%) | 3 | 45 units |
| H6 | 71 | 41 (57.7%) | 11 | 9 units |
| H1 | 86 | 49 (57.0%) | 4 | 86 units |

A busy loot spot is a 15 by 15 unit square where humans picked up 20 or more items over the 5 days.

- The spread across spawn areas is far outside chance (p = 0.0006). H1 and H6 together: 90 of 157 (57.3%). The other areas: 299 of 397 (75.3%).
- The two slow areas are slow for different reasons. From H1 the nearest busy loot spot is 86 units away, the furthest of any area, and players who do loot take a median of 50 seconds. At H6 the nearest busy loot spot is 9 units away, but 27 of its 71 players are dead within 3 minutes and 11 never pick anything up.
- H7 and H8 are 20 units apart and are counted as one start.

Limits: this is a link, not a cause, and it is about a second match. First loot within a minute does not show up in coming back on another day (29 of 132 against 19 of 105).

### What to do about it

- Metrics this would affect: share of first matches with an item in the first 60 seconds (now 132 of 237, 55.7%), and share of new players who play a second match (now 135 of 237, 57.0%).
- Actions:
  - H1: place loot within a minute's walk of the spawn. Today the nearest busy loot spot is further from H1 than from any other spawn area.
  - H6: the loot is there, the player does not live to reach it. Move the spawn, add cover between it and the loot, or keep bots away from it for the first minute.
  - Test it: change one of the two areas first and compare the second-match rate of players who start there.

### Why a level designer should care

The spawn is the one thing the player does not choose, and it decides their first minute. 157 of the 554 Ambrose Valley matches started at H1 or H6. A player who finds nothing in the first minute is much more likely to stop after one match, and 43% of all players in this data never play a second one. Loot placement near spawns is the cheapest lever on that number.

## Insight 2: Lockdown gives players the least loot, and it is the map, not the players

### What was seen in the tool

- On the Map page, "Loot by humans" holds 2,047 pickups for Lockdown's 170 matches, against 9,791 for Ambrose Valley's 554.
- On the Map page for Lockdown, "Storm deaths" shows 17 markers. Ambrose Valley also shows 17, from more than three times as many matches.

### Evidence

| | Ambrose Valley | Lockdown | Grand Rift |
|---|---|---|---|
| Human matches | 554 | 170 | 57 |
| Players | 217 | 79 | 29 |
| Items per match (median) | 15 | 12 | 13 |
| Items per minute played | 2.66 | 1.74 | 2.29 |
| Median match length | 5.9 min | 7.1 min | 6.7 min |
| Matches with no loot at all | 26 (4.7%) | 27 (15.9%) | 4 (7.0%) |
| Matches ended by the storm | 17 (3.1%) | 17 (10.0%) | 5 (8.8%) |
| Players who played the map a second time | 112 of 217 (51.6%) | 25 of 79 (31.6%) | 8 of 29 (27.6%) |

- Lockdown against Ambrose Valley, matches with no loot: far outside chance (p below 0.00001). Storm deaths: p = 0.0006.
- It is not shorter matches. Lockdown matches are longer, and in matches of 6 minutes or more the median is 18 items against 26.
- It is not only early deaths. Among players still alive after minute 3, 9 of 137 found nothing on Lockdown, against 4 of 466 on Ambrose Valley.
- It is not weaker players. 55 players played both maps. Their 223 Ambrose Valley matches have a median of 20 items and 11 matches with no loot. Their 133 Lockdown matches have a median of 11 items, 21 matches with no loot and 14 storm deaths against 4.

Limits: Grand Rift has too few matches to judge. Counted player by player, 32 of the 55 average less loot on Lockdown than on Ambrose Valley; many of them have a single Lockdown match, so the pooled numbers above are the steadier reading. The data does not say whether a player chose the map or was placed on it.

### What to do about it

- Metrics this would affect: Lockdown matches with no loot (now 15.9%), items per minute on Lockdown (now 1.74), storm deaths on Lockdown (now 10.0% of matches), and players who play Lockdown a second time (now 31.6%).
- Actions:
  - Raise loot density on Lockdown towards the Ambrose Valley rate. On the Heatmaps page, start where "Human Traffic" is high and "Loot Pickups" is empty.
  - Check the routes out of the areas where the 17 storm deaths sit. On Lockdown the storm kills 17 of the 35 players still in a match at minute 10.9, against 17 of 90 on Ambrose Valley.
  - If the game picks the map for a new player, keep Lockdown out of first matches until the loot is fixed. 43 of the 79 Lockdown players had their first match there.

### Why a level designer should care

Lockdown is the second most played map, and it pays players about two thirds of what Ambrose Valley pays per minute. The same players, in longer matches, come away with less, and one match in six ends with nothing at all. Loot rate is the steadiest sign in this data of a player starting another match, so a map that gives less is a map players leave.

## Insight 3: (write the finding as one plain sentence)

### What was seen in the tool

### Evidence

### What to do about it

- Metrics this would affect:
- Actions:

### Why a level designer should care
