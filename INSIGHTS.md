# Insights

Three things learned about LILA BLACK by using the tool.

- Data: 245 human players, 781 human matches, 3 maps, 10 to 14 Feb 2026. Bots are left out.
- Every number here is printed by `python -m scripts.insight_checks`.

**Spawn points are our assumption.** The data has no spawn event. We take a player's first recorded position as their spawn, and treat first positions within 25 world units of each other as one spawn point. Below, a spawn point is named by a number and its pixel on the 1024 by 1024 minimap. The tool draws them as "Human spawn areas" (Spawn 6 is H6 there).

## Insight 1: Players who find their first item within 60 seconds play a second match, and on Ambrose Valley that depends on where they spawn

### What caught my eye

- On the Users page, 106 of the 245 players have exactly one match.
- On the Map page for Ambrose Valley, with "Human spawn areas" and "Loot by humans" on, the spawn points do not sit equally close to loot.

### Backing it up

First match of the 237 players first seen on 10 to 13 Feb:

| First item picked up | Players | Played a second match |
|---|---|---|
| Within 60 seconds | 132 | 89 (67.4%) |
| After 60 seconds, or never | 105 | 46 (43.8%) |

The gap is far outside chance (p = 0.0003). Dying does not explain it: 94 of 162 who died played again, against 41 of 75 who did not.

All 554 Ambrose Valley matches, by spawn point:

| Spawn | Minimap pixel | Players | First item within 60 seconds | Nearest busy loot spot |
|---|---|---|---|---|
| 3 | 60, 485 | 79 | 65 (82.3%) | 64 units |
| 4 | 301, 902 | 77 | 62 (80.5%) | 52 units |
| 7 and 8 | 83, 882 and 104, 897 | 82 | 62 (75.6%) | 58 and 46 units |
| 5 | 225, 104 | 75 | 54 (72.0%) | 23 units |
| 2 | 688, 237 | 84 | 56 (66.7%) | 45 units |
| 6 | 258, 704 | 71 | 41 (57.7%) | 9 units |
| 1 | 725, 540 | 86 | 49 (57.0%) | 86 units |

- The spread across spawns is far outside chance (p = 0.0006).
- Spawn 1 is slow because loot is far: its nearest busy loot spot is the furthest of any spawn.
- Spawn 6 is slow because players die first: loot is 9 units away, but 27 of its 71 players are dead within 3 minutes.
- Limit: this is about a second match. It does not show for coming back on another day (29 of 132 against 19 of 105).

A busy loot spot is a 15 by 15 unit square where humans picked up 20 or more items. Spawns 7 and 8 are 20 units apart and counted together.

### What to do about it

- Metrics this would affect: first matches with an item in the first 60 seconds (now 132 of 237), and new players who play a second match (now 135 of 237).
- Actions:
  - Spawn 1: place loot within 60 seconds' walk of it.
  - Spawn 6: move it, or add cover between it and the loot.
  - Change one of the two first, and compare the second-match rate of players who start there.

### Why a level designer should care

The spawn is the one thing a player does not choose, and it decides their first minute. 43% of players in this data never play a second match, and loot near spawns is the cheapest lever on that number.

## Insight 2: Lockdown gives players the least loot, and it is the map, not the players

### What caught my eye

- On the Map page, "Loot by humans" holds 2,047 pickups for Lockdown's 170 matches, against 9,791 for Ambrose Valley's 554.
- "Storm deaths" shows 17 markers on each of the two maps, though Ambrose Valley has more than three times the matches.

### Backing it up

| | Ambrose Valley | Lockdown |
|---|---|---|
| Human matches | 554 | 170 |
| Items per minute played | 2.66 | 1.74 |
| Median match length | 5.9 min | 7.1 min |
| Matches with no loot at all | 26 (4.7%) | 27 (15.9%) |
| Matches ended by the storm | 17 (3.1%) | 17 (10.0%) |
| Players who played the map a second time | 112 of 217 (51.6%) | 25 of 79 (31.6%) |

- Both the no-loot gap and the storm gap are far outside chance (p below 0.001).
- It is not shorter matches: Lockdown matches are longer.
- It is not only early deaths: among players alive past minute 3, 9 of 137 found nothing on Lockdown, against 4 of 466.
- It is not weaker players: the 55 players who played both maps have a median of 20 items a match on Ambrose Valley and 11 on Lockdown.
- Limit: the data does not say whether a player chose the map. Grand Rift (57 matches) is too small to judge.

### What to do about it

- Metrics this would affect: Lockdown matches with no loot (now 15.9%), items per minute (now 1.74), storm deaths (now 10.0% of matches).
- Actions:
  - Raise loot density on Lockdown towards the Ambrose Valley rate. On the Heatmaps page, start where "Human Traffic" is high and "Loot Pickups" is empty.
  - Shorten the routes out of the areas where the 17 storm deaths sit.
  - Keep Lockdown out of a new player's first matches until the loot is fixed. 43 of its 79 players had their first match there.

### Why a level designer should care

Lockdown is the second most played map and pays players about two thirds of what Ambrose Valley pays per minute. One match in six there ends with nothing at all, and fewer players go back to it.

## Insight 3: Three spawn points and one compound do the unfair killing

### What caught my eye

- On the Map page with "Human spawn areas" and "Human deaths" on, death markers crowd around a few spawn points and leave the others almost clear.
- On Lockdown, the markers also pile up on the compound east of the centre (minimap pixel 640, 538).

### Backing it up

Players dead within 3 minutes of starting:

| Map | Spawn | Minimap pixel | Dead within 3 minutes | Every other spawn on the map |
|---|---|---|---|---|
| Ambrose Valley | 6 | 258, 704 | 27 of 71 (38.0%) | 61 of 483 (12.6%) |
| Lockdown | 6 and 8 | 387, 424 and 274, 318 | 16 of 30 (53.3%) | 17 of 140 (12.1%) |

- Both gaps are far outside chance (p below 0.00001).
- Ambrose Valley spawn 6 is firm: 57 different players, and the same on every full day (8 of 20, 7 of 22, 6 of 15, 6 of 12). The Lockdown spawns rest on 12 and 13 players, so read them as a strong lead.
- An early death costs the match: a median of 2 items looted, against 13 for players who die later.
- The Lockdown compound: after minute 3, one square of 50 by 50 units holds 12 of the map's 47 combat deaths, by 9 different players. The time spent there predicts 3.2 (p = 0.004).
- Limit: dying early does not make players leave. 67 of 129 played again within 30 minutes, against 333 of 650 after any other match. This is about fairness, not retention.

### What to do about it

- Metrics this would affect: players dead within 3 minutes at each spawn (now 38.0% and 53.3%, against about 12% elsewhere), and deaths per visit at the compound (now 12 in 37).
- Actions:
  - Ambrose Valley spawn 6: players die about 150 units out, on the way to the central compounds. Add cover along that route, or move the spawn.
  - Lockdown spawns 6 and 8: players die about 30 units from where they start. Move these spawns, or keep bots away from them at the start.
  - Lockdown compound: add a second way out and break the sight lines into it.

### Why a level designer should care

A map should be hard where the designer chose, not by accident of where a player starts. A player placed at one of these three spawns is three to four times as likely to be dead inside 3 minutes as a player placed anywhere else on the same map.
