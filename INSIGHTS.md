# Insights

Three things learned about LILA BLACK by using the tool.

- Data: 245 human players, 781 human matches, 3 maps, 10 to 14 Feb 2026. Bots are left out.

**Spawn points are our assumption.** The data has no spawn event. We take a player's first recorded position as their spawn, and treat first positions within 25 world units of each other as one spawn point. Below, a spawn point is named by a number and its pixel on the 1024 by 1024 minimap. The tool draws them as "Human spawn areas" (`Spawn 6` is `H6` there).

## Insight 1: Players who pick up an item in their first 60 seconds are more likely to play a second match, and on `Ambrose Valley` that depends on where they spawn

### Observation

- [43.3% of players (106 of 245)][one-match] played only one match.
- On `Ambrose Valley`, some spawn points are much further from [where players pick up loot][heat-loot] than others.

### Evidence

First match of the 237 players first seen on 10 to 13 Feb ([both groups on the Users page][loot-groups]):

| First item picked up | Players | Played a second match |
|---|---|---|
| Within 60 seconds | 132 | 89 (67.4%) |
| After 60 seconds, or never | 105 | 46 (43.8%) |

All 554 `Ambrose Valley` matches, by spawn point:

| Spawn | Minimap pixel | Matches started there | Matches with an item picked up in the first 60 seconds | Nearest busy loot spot |
|---|---|---|---|---|
| 3 | 60, 485 | 79 | 65 (82.3%) | 64 units |
| 4 | 301, 902 | 77 | 62 (80.5%) | 52 units |
| 8 | 104, 897 | 15 | 12 (80.0%) | 46 units |
| 7 | 83, 882 | 67 | 50 (74.6%) | 58 units |
| 5 | 225, 104 | 75 | 54 (72.0%) | 23 units |
| 2 | 688, 237 | 84 | 56 (66.7%) | 45 units |
| 6 | 258, 704 | 71 | 41 (57.7%) | 9 units |
| 1 | 725, 540 | 86 | 49 (57.0%) | 86 units |

*A busy loot spot is a 15 by 15 unit square where players picked up 20 or more items.*

- At `Spawn 1`, fewer players reach loot in their first 60 seconds because the loot is far away: its nearest busy loot spot is the furthest of any spawn.
- At `Spawn 6`, fewer players reach loot in their first 60 seconds because many die before they get to it: loot is 9 units away, but in 27 of the 71 matches started there the player is dead within 3 minutes.

### Recommended actions

- Metrics this would affect:
  - Increase: players who pick up an item in their first 60 seconds (current: 55.7%)
  - Increase: new players who play a second match (current: 57.0%)
- Actions:
  - `Spawn 1`: place loot within 60 seconds' walk of it.
  - `Spawn 6`: review why players die before reaching the loot 9 units away. For example, move the spawn, or add cover between it and the loot.

### Why it matters for level design

43.3% of players never play a second match. Where players spawn and where loot sits are both set by the level team, so putting loot nearer `Spawn 1`, and making the start at `Spawn 6` safer, could bring that number down.

## Insight 2: `Lockdown` gives players less loot than `Ambrose Valley`

### Observation

- [`Lockdown`'s 79 players][lockdown-players] picked up 2,047 items in 170 matches, against 9,791 in `Ambrose Valley`'s 554.
- The storm killed 17 players on each of the two maps, though `Ambrose Valley` has more than three times the matches ([everyone the storm killed][storm]).

### Evidence

| | `Ambrose Valley` | `Lockdown` |
|---|---|---|
| Human matches | 554 | 170 |
| Items per minute played | 2.66 | 1.74 |
| Median match length | 5.9 min | 7.1 min |
| Matches with no loot at all | 26 (4.7%) | 27 (15.9%) |
| Matches ended by the storm | 17 (3.1%) | 17 (10.0%) |
| Players who played the map a second time | 112 of 217 (51.6%) | 25 of 79 (31.6%) |

- `Lockdown` matches are longer than `Ambrose Valley` matches, yet players pick up less in them.
- Among players who survived their first 3 minutes, 9 of 137 still picked up nothing on `Lockdown`, against 4 of 466 on `Ambrose Valley`.
- The same players get less loot on `Lockdown`: [the 55 players who played both maps][both-maps] pick up a median of 20 items a match on `Ambrose Valley` and 11 on `Lockdown`.
- Limit: the data does not say whether a player chose the map. `Grand Rift` (57 matches) is too small to judge.

### Recommended actions

- Metrics this would affect:
  - Increase: items picked up per minute on `Lockdown` (current: 1.74)
  - Increase: players who play `Lockdown` a second time (current: 31.6%, against 51.6% on `Ambrose Valley`)
  - Reduce: `Lockdown` matches with no loot (current: 15.9%)
- Actions:
  - Raise loot density on `Lockdown` towards the `Ambrose Valley` rate, starting where players walk and pick up nothing.
  - Keep `Lockdown` out of a new player's first matches until the loot is fixed.

**Note:** no action on the storm. The data does not show whether more storm deaths on `Lockdown` are good or bad for players coming back.

### Why it matters for level design

Only 31.6% of players who try `Lockdown` play it again, against 51.6% on `Ambrose Valley`. How much loot a map holds and where it sits is a level design choice, so giving `Lockdown` more loot could close that gap.

## Insight 3: Three spawn points and one compound do the unfair killing

### Observation

- [On the map][map], early deaths crowd around three spawn points and leave the others almost clear: `Spawn 6` on `Ambrose Valley`, and `Spawn 6` and `Spawn 8` on `Lockdown`.
- On `Lockdown`, deaths also pile up in the compound east of the centre (minimap pixel 640, 538).

### Evidence

Players dead within 3 minutes of starting, by spawn point.

`Ambrose Valley`:

| Spawn | Minimap pixel | Matches started there | Player dead within 3 minutes |
|---|---|---|---|
| 6 | 258, 704 | 71 | 27 (38.0%) |
| 2 | 688, 237 | 84 | 15 (17.9%) |
| 1 | 725, 540 | 86 | 14 (16.3%) |
| 5 | 225, 104 | 75 | 10 (13.3%) |
| 7 | 83, 882 | 67 | 8 (11.9%) |
| 3 | 60, 485 | 79 | 8 (10.1%) |
| 4 | 301, 902 | 77 | 6 (7.8%) |
| 8 | 104, 897 | 15 | 0 (0.0%) |

`Lockdown`:

| Spawn | Minimap pixel | Matches started there | Player dead within 3 minutes |
|---|---|---|---|
| 6 | 387, 424 | 17 | 10 (58.8%) |
| 8 | 274, 318 | 13 | 6 (46.2%) |
| 3 | 156, 374 | 24 | 4 (16.7%) |
| 9 | 332, 774 | 12 | 2 (16.7%) |
| 4 | 729, 290 | 19 | 3 (15.8%) |
| 1 | 424, 289 | 27 | 4 (14.8%) |
| 7 | 802, 555 | 14 | 2 (14.3%) |
| 5 | 653, 189 | 19 | 1 (5.3%) |
| 2 | 149, 640 | 25 | 1 (4.0%) |

- At `Spawn 6` on `Ambrose Valley`, and at `Spawn 6` and `Spawn 8` on `Lockdown`, a player is three to five times as likely to be dead within 3 minutes as at the map's other spawn points taken together (38.0% against 12.6% on `Ambrose Valley`; 58.8% and 46.2% against 12.1% on `Lockdown`).
- The `Ambrose Valley` result is reliable: the 71 starts at `Spawn 6` came from 57 different players, and it shows on every full day (8 of 20, 7 of 22, 6 of 15, 6 of 12). The `Lockdown` result rests on fewer starts (17 and 13, from 12 and 13 different players), so it is less certain.
- An early death costs the match: a median of 2 items looted, against 13 for players who die later.
- The `Lockdown` compound: after minute 3, one square of 50 by 50 units holds 12 of the map's 47 combat deaths, by 9 different players. The time players spend there predicts 3.2, and 12 is too many to be luck.
- Limit: dying early does not make players leave. 67 of 129 played again within 30 minutes, against 333 of 650 after any other match. This is about fairness, not retention.

### Recommended actions

- Metrics this would affect:
  - Reduce: players dead within 3 minutes at `Ambrose Valley` `Spawn 6` (current: 38.0%)
  - Reduce: players dead within 3 minutes at `Lockdown` `Spawn 6` and `Spawn 8` (current: 53.3%)
  - Reduce: visits to the `Lockdown` compound that end in a death (current: 32.4%)
- Actions:
  - Review the route out of `Ambrose Valley` `Spawn 6`: players die about 150 units out, on the way to the central compounds. For example, add cover along that route, or move the spawn.
  - Review `Lockdown` `Spawn 6` and `Spawn 8`: players die about 30 units from where they start. For example, move these spawns, or keep bots away from them at the start.
  - Review the `Lockdown` compound east of the centre (minimap pixel 640, 538): players die there about four times as often as the time they spend there predicts. For example, add another way out, or break the sight lines into it.

### Why it matters for level design

A map should be hard where the designer chose, not by accident of where a player starts. A player placed at one of these three spawns is three to five times as likely to be dead inside 3 minutes as a player placed at the map's other spawn points.

<!-- Links into the tool. A Users link carries its filter or its list of players after "#view=". -->
[one-match]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXRjaGVzIiwib3AiOiJlcSIsImEiOiIxIiwiYiI6IiJ9XX0sImEiOltdLCJiIjpbXSwicCI6W10sIm8iOjAsInMiOlsibWF0Y2hlcyIsLTFdLCJtIjpudWxsLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[loot-groups]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W119LCJhIjpbIjAwZjAyZTcwIiwiMDM2NDE2NDIiLCIwMzY2OTJiNCIsIjA3MGNjMWM1IiwiMDc1MGZlNDciLCIwODBhZjE4MCIsIjBkMWQ0YTUxIiwiMGU1ZmIxZTciLCIwZWNhOGViYiIsIjEwNjQ4YWEzIiwiMTJiODI5MWEiLCIxM2QxZWZjZSIsIjE2NGE4OWZhIiwiMTdmZmZiZTIiLCIxYTk1OTNhNCIsIjFiNDRkNWNkIiwiMjM5ZTE3NzAiLCIyM2Y0ZWJkNiIsIjI4MDNmNGIyIiwiMjg5OGVlNzAiLCIyOTgwZjJjMSIsIjJhMDcwY2QwIiwiMmIyNDUwZWIiLCIyYzU1MTc1NyIsIjJkZWUyZjU5IiwiMmYyMmNjMTgiLCIzNjI5MjU3MSIsIjM3M2MwZWM1IiwiMzc2ODdmOTIiLCIzOGYyYmFkYyIsIjNjNWMxZTU1IiwiNDA5ZjBhZTciLCI0MTUwMzQxMyIsIjQzMTM5YmRlIiwiNDNlYmMyNGMiLCI0NzUxOTQxZiIsIjQ4ODMyOTE2IiwiNGVjZWI2ODkiLCI0ZjFhNGNlMSIsIjUyMTA0MmI4IiwiNTQwZmY2ZmIiLCI1NTA4ZjY4OSIsIjU2NmY2MmNjIiwiNWI3MjBlOWMiLCI1ZDVjNTNhYSIsIjVmMWFlNDk4IiwiNjE2NzFjODgiLCI2MzIxMDA2MCIsIjYzYjkzMzM5IiwiNjQ0MGQwOWIiLCI2NDg1NzliMiIsIjY3N2FhNjMyIiwiNjg4Y2IyZTQiLCI2YTYxZGM1NiIsIjZjMTYzNTJkIiwiNmY0MmI3OTkiLCI3MTM1MzFkMSIsIjc0N2EzODdkIiwiNzQ4ODkyYTgiLCI3NjA0YjJlYyIsIjc2ZDZiYmRmIiwiNzZlNWVlMjQiLCI3ODlmOGEwYiIsIjc4ZjA0ZTAzIiwiN2Q3ZmYxOWEiLCI4MGQ2NDYyNyIsIjgxZDkyOWIwIiwiODNkY2U3YWUiLCI4M2Y5MzVlMSIsIjg4Yjg3ZmU5IiwiOGExMGQ0OGIiLCI4YWZiNmVhNiIsIjkyYWE2NjlmIiwiOTJjMTc1MDkiLCI5M2U2MmNmMyIsIjk0ZDA0MmNiIiwiOTVhZjk3M2UiLCI5ODkwYjdiMCIsIjk5YTAwYmY5IiwiOTlkZjNkMjgiLCI5YTE2MDk1NiIsIjllMTg3MDk4IiwiYTA3MzhjN2MiLCJhMWQzNjBjMCIsImEzNmEyMzdlIiwiYTM4NzVmYTkiLCJhNDYwOTc1MyIsImE1NzNjZTEyIiwiYTU4YjRhNWYiLCJhYjM1Nzk0ZSIsImFjOWQ1MGU2IiwiYWNkNTM1MzciLCJiMjM2NWYyMCIsImIzZmFiNGI2IiwiYjVjOTAwODciLCJiN2ZmODUxYSIsImI4MWIwNzUzIiwiYjgxYjE0MTMiLCJiYmFiMzMzYyIsImJiZTM1NTU0IiwiYmMyNGNjMGIiLCJiZGQyNzQ4NCIsImJmNWJlMGYxIiwiYzQyNzNkYTAiLCJjNTBiN2JjNyIsImM1MGQ1NjU5IiwiYzY3NDI5ZDAiLCJjODMwZDhkNSIsImM4NDU4ODU1IiwiY2NhNzMzNjIiLCJjY2ZiNTM3MCIsImNkZDgzMWQ0IiwiZDE1ZTg3ZmQiLCJkMmY0ZWM0MiIsImQ5MGUzZTdlIiwiZGFhZGRkZjMiLCJkZmU0NDY2YiIsImUxY2YwMmQzIiwiZTQxYzk2OTMiLCJlYWVkZDhlMiIsImVjY2QxZGMwIiwiZWY4NTYwNDQiLCJmMGYxNjcwYSIsImYzOWQxYzJlIiwiZjNiZDIwOGYiLCJmM2NmNmViZCIsImY1OGJkODkwIiwiZjVjM2UzZGUiLCJmN2QzOGRmZiIsImZhYzZjOGVjIiwiZmIwNjM5MTgiLCJmY2I3YTc5OSJdLCJiIjpbIjAwMTljNTgyIiwiMDFiMWQyMDgiLCIwMmJkZjgwMCIsIjA0OTI2NDg2IiwiMDUzY2FlMGUiLCIwNjBhNTE3MyIsIjA5MDA5Mjk2IiwiMGIyNjA2MjkiLCIwZTA3MDI3MSIsIjE1ZTRjNWFhIiwiMTY3NDUyZWQiLCIxOTNkMDczNiIsIjFhZmU1NDU2IiwiMWQyZjQ4MGYiLCIxZGUwNWY2YyIsIjFmNjJlMDE4IiwiMjRiZDIxMGQiLCIyOGYzYjdkMiIsIjMwNjJkODY1IiwiMzRhYjI3MjYiLCIzNTBhZjRhYiIsIjNhODhiMTc4IiwiM2MzM2ZmN2YiLCIzZTg4YzJhYSIsIjNlZGUwNjJjIiwiNDMyOGU5MzEiLCI0NGIyZjFjNyIsIjQ3ZTVmMDZlIiwiNDg0ZDAyN2IiLCI0ZjRlMzEyZCIsIjU0YzhjMmI0IiwiNTc4N2RlNzUiLCI1OGMxMjNmYSIsIjVhMjI1MzUyIiwiNjMxNzIwMGMiLCI2NmNhMWE2NSIsIjY3MDhlMjZlIiwiNjg5ZWQzOGYiLCI2OWRhNDAzYiIsIjZjYzM1NTBhIiwiNzI4OWVhMzUiLCI3MzYxNjA4NCIsIjczY2M4YjA0IiwiNzU0MjA1NzgiLCI3Nzc4MjY3YiIsIjc3ZjNhMTVmIiwiN2E5OWQ0OWIiLCI4MTUyYThhMCIsIjgzYzVlZmI3IiwiODZiMDE5YjkiLCI4YTViOTQyOCIsIjhkMDExMjg0IiwiOTA4MmNhMzIiLCI5MTZiYTU3NyIsIjkyNzkwZDFhIiwiOTcxNDhhYzgiLCI5NzY1N2Q3YSIsIjk3OWE0NzEyIiwiOThkZTVhYjMiLCI5YjU3ZjAwOCIsIjljNGVjODJiIiwiOWRmNTBkNmEiLCJhMDMxNjM5ZiIsImExZjE5ZGQxIiwiYTViMjczNzgiLCJhNjUyYjM1MCIsImE2NTQzYTQ3IiwiYTczMzBmZmQiLCJhODIxNWNkZiIsImFhNjZiNzEyIiwiYWQ0YWIzMGQiLCJhZGUzNTk1ZiIsImFmMWM0NmY0IiwiYjEwMWQ3YWIiLCJiMTViYjAzMiIsImIxYWNiZTAxIiwiYjIzZThkODIiLCJiMzM0MGNjNSIsImI0MTMxYzA5IiwiYjViNWI2YmUiLCJiNjljYTlkNiIsImI3MTQ0MzI2IiwiYjljMGQ5YjAiLCJiZjIzMTBiMiIsImMyMTM0NmU1IiwiYzUxMTI1MmMiLCJjYzUyZjllZCIsImNkNDNjZjE3IiwiY2ZhMDNlOWYiLCJkMGE0ZjU3MiIsImQ2OGRhOTEwIiwiZDY5ZjQ0NzciLCJkN2UzMzlhOSIsImQ4NDEzNTRkIiwiZGI0NTRhMzUiLCJlN2FjMDEzOCIsImVhYmM5ZTA0IiwiZjI1OWMwYjEiLCJmMzM0YzIzNiIsImY0ZTA3MmZhIiwiZjY4MjlhNjYiLCJmYmY2YWJhZiIsImZmMjExZWEyIiwiZmY0MzZiZmUiLCJmZmUwNWYzYSJdLCJwIjpbXSwibyI6MSwicyI6WyJtYXRjaGVzIiwtMV0sIm0iOm51bGwsImQiOiJmaXJzdCIsImsiOiIxMTAiLCJmIjp7fX0
[lockdown-players]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXAiLCJvcCI6InBsYXllZCIsImEiOiJMb2NrZG93biIsImIiOiIifV19LCJhIjpbXSwiYiI6W10sInAiOltdLCJvIjowLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkxvY2tkb3duIiwiZCI6ImFsbCIsImsiOiIxMTAiLCJmIjp7fX0
[both-maps]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXAiLCJvcCI6InBsYXllZCIsImEiOiJMb2NrZG93biIsImIiOiIifSx7ImZpZWxkIjoibWFwIiwib3AiOiJwbGF5ZWQiLCJhIjoiQW1icm9zZVZhbGxleSIsImIiOiIifV19LCJhIjpbXSwiYiI6W10sInAiOltdLCJvIjowLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkxvY2tkb3duIiwiZCI6ImFsbCIsImsiOiIxMTAiLCJmIjp7fX0
[storm]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJieVN0b3JtIiwib3AiOiJnZSIsImEiOiIxIiwiYiI6IiJ9XX0sImEiOltdLCJiIjpbXSwicCI6W10sIm8iOjAsInMiOlsibWF0Y2hlcyIsLTFdLCJtIjoiTG9ja2Rvd24iLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[map]: https://afterlilablack.afteraryan.com/map
[heat-loot]: https://afterlilablack.afteraryan.com/heatmaps/loot-pickups
