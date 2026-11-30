# Insights

Three things learned about LILA BLACK by using the tool.

- Data: 245 human players, 781 human matches, 3 maps, 10 to 14 Feb 2026. Bots are left out.

**Spawn points are our assumption.** The data has no spawn event. We take a player's first recorded position as their spawn, and treat first positions within 25 world units of each other as one spawn point. Below, a spawn point is named by a number and its pixel on the 1024 by 1024 minimap. The tool draws them as "Human spawn areas" (Spawn 6 is H6 there).

## Insight 1: Players who find their first item within 60 seconds play a second match, and on Ambrose Valley that depends on where they spawn

### What caught my eye

- [106 of the 245 players][one-match] played exactly one match. [The other 139][second-match] played more.
- On Ambrose Valley, some spawn points are much further from [where players pick up loot][heat-loot] than others.

### Backing it up

First match of the 237 players first seen on 10 to 13 Feb ([both groups on the Users page][loot-groups]):

| First item picked up | Players | Played a second match |
|---|---|---|
| Within 60 seconds | 132 | 89 (67.4%) |
| After 60 seconds, or never | 105 | 46 (43.8%) |

The gap is too large to be luck. Dying does not explain it: 94 of 162 who died played again, against 41 of 75 who did not.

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

- The spread across spawns is too large to be luck.
- Spawn 1 is slow because loot is far: its nearest busy loot spot is the furthest of any spawn.
- Spawn 6 is slow because players die first: loot is 9 units away, but 27 of its 71 players are dead within 3 minutes.
- Limit: this is about a second match. For coming back on another day the gap is small enough to be luck (29 of 132 against 19 of 105).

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

- [Lockdown's 79 players][lockdown-players] picked up 2,047 items in 170 matches, against 9,791 in Ambrose Valley's 554.
- The storm killed 17 players on each of the two maps, though Ambrose Valley has more than three times the matches ([everyone the storm killed][storm]).

### Backing it up

| | Ambrose Valley | Lockdown |
|---|---|---|
| Human matches | 554 | 170 |
| Items per minute played | 2.66 | 1.74 |
| Median match length | 5.9 min | 7.1 min |
| Matches with no loot at all | 26 (4.7%) | 27 (15.9%) |
| Matches ended by the storm | 17 (3.1%) | 17 (10.0%) |
| Players who played the map a second time | 112 of 217 (51.6%) | 25 of 79 (31.6%) |

- Both the no-loot gap and the storm gap are too large to be luck.
- It is not shorter matches: Lockdown matches are longer.
- It is not only early deaths: among players alive past minute 3, 9 of 137 found nothing on Lockdown, against 4 of 466.
- It is not weaker players: [the 55 players who played both maps][both-maps] have a median of 20 items a match on Ambrose Valley and 11 on Lockdown.
- Limit: the data does not say whether a player chose the map. Grand Rift (57 matches) is too small to judge.

### What to do about it

- Metrics this would affect: Lockdown matches with no loot (now 15.9%), items per minute (now 1.74), storm deaths (now 10.0% of matches).
- Actions:
  - Raise loot density on Lockdown towards the Ambrose Valley rate, starting where players walk and pick up nothing.
  - Shorten the routes out of the areas where the 17 storm deaths sit.
  - Keep Lockdown out of a new player's first matches until the loot is fixed. 43 of its 79 players had their first match there.

### Why a level designer should care

Lockdown is the second most played map and pays players about two thirds of what Ambrose Valley pays per minute. One match in six there ends with nothing at all, and fewer players go back to it.

## Insight 3: Three spawn points and one compound do the unfair killing

### What caught my eye

- [On the map][map], early deaths crowd around a few spawn points and leave the others almost clear.
- On Lockdown, deaths also pile up in the compound east of the centre (minimap pixel 640, 538).

### Backing it up

Players dead within 3 minutes of starting:

| Map | Spawn | Minimap pixel | Dead within 3 minutes | Every other spawn on the map |
|---|---|---|---|---|
| Ambrose Valley | 6 | 258, 704 | 27 of 71 (38.0%) | 61 of 483 (12.6%) |
| Lockdown | 6 and 8 | 387, 424 and 274, 318 | 16 of 30 (53.3%) | 17 of 140 (12.1%) |

- Both gaps are too large to be luck.
- Ambrose Valley spawn 6 is firm: 57 different players, and the same on every full day (8 of 20, 7 of 22, 6 of 15, 6 of 12). The Lockdown spawns rest on 12 and 13 players, so read them as a strong lead.
- An early death costs the match: a median of 2 items looted, against 13 for players who die later.
- The Lockdown compound: after minute 3, one square of 50 by 50 units holds 12 of the map's 47 combat deaths, by 9 different players. The time players spend there predicts 3.2, and 12 is too many to be luck.
- Watch it happen. Ambrose Valley spawn 6: [the 26 players][spawn6-ambrose], matches [1][m-a6-1], [2][m-a6-2], [3][m-a6-3]. Lockdown spawns 6 and 8: [the 11 players][spawns-lockdown], matches [1][m-l6-1], [2][m-l6-2], [3][m-l8-1], [4][m-l8-2]. The compound: matches [1][m-c-1], [2][m-c-2], [3][m-c-3].
- Limit: dying early does not make players leave. 67 of 129 played again within 30 minutes, against 333 of 650 after any other match. This is about fairness, not retention.

### What to do about it

- Metrics this would affect: players dead within 3 minutes at each spawn (now 38.0% and 53.3%, against about 12% elsewhere), and deaths per visit at the compound (now 12 in 37).
- Actions:
  - Ambrose Valley spawn 6: players die about 150 units out, on the way to the central compounds. Add cover along that route, or move the spawn.
  - Lockdown spawns 6 and 8: players die about 30 units from where they start. Move these spawns, or keep bots away from them at the start.
  - Lockdown compound: add a second way out and break the sight lines into it.

### Why a level designer should care

A map should be hard where the designer chose, not by accident of where a player starts. A player placed at one of these three spawns is three to four times as likely to be dead inside 3 minutes as a player placed anywhere else on the same map.

<!-- Links into the tool. A Users link carries its filter or its list of players after "#view=". -->
[one-match]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXRjaGVzIiwib3AiOiJlcSIsImEiOiIxIiwiYiI6IiJ9XX0sImEiOltdLCJiIjpbXSwicCI6W10sIm8iOjAsInMiOlsibWF0Y2hlcyIsLTFdLCJtIjpudWxsLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[second-match]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXRjaGVzIiwib3AiOiJnZSIsImEiOiIyIiwiYiI6IiJ9XX0sImEiOltdLCJiIjpbXSwicCI6W10sIm8iOjAsInMiOlsibWF0Y2hlcyIsLTFdLCJtIjpudWxsLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[loot-groups]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W119LCJhIjpbIjAwZjAyZTcwIiwiMDM2NDE2NDIiLCIwMzY2OTJiNCIsIjA3MGNjMWM1IiwiMDc1MGZlNDciLCIwODBhZjE4MCIsIjBkMWQ0YTUxIiwiMGU1ZmIxZTciLCIwZWNhOGViYiIsIjEwNjQ4YWEzIiwiMTJiODI5MWEiLCIxM2QxZWZjZSIsIjE2NGE4OWZhIiwiMTdmZmZiZTIiLCIxYTk1OTNhNCIsIjFiNDRkNWNkIiwiMjM5ZTE3NzAiLCIyM2Y0ZWJkNiIsIjI4MDNmNGIyIiwiMjg5OGVlNzAiLCIyOTgwZjJjMSIsIjJhMDcwY2QwIiwiMmIyNDUwZWIiLCIyYzU1MTc1NyIsIjJkZWUyZjU5IiwiMmYyMmNjMTgiLCIzNjI5MjU3MSIsIjM3M2MwZWM1IiwiMzc2ODdmOTIiLCIzOGYyYmFkYyIsIjNjNWMxZTU1IiwiNDA5ZjBhZTciLCI0MTUwMzQxMyIsIjQzMTM5YmRlIiwiNDNlYmMyNGMiLCI0NzUxOTQxZiIsIjQ4ODMyOTE2IiwiNGVjZWI2ODkiLCI0ZjFhNGNlMSIsIjUyMTA0MmI4IiwiNTQwZmY2ZmIiLCI1NTA4ZjY4OSIsIjU2NmY2MmNjIiwiNWI3MjBlOWMiLCI1ZDVjNTNhYSIsIjVmMWFlNDk4IiwiNjE2NzFjODgiLCI2MzIxMDA2MCIsIjYzYjkzMzM5IiwiNjQ0MGQwOWIiLCI2NDg1NzliMiIsIjY3N2FhNjMyIiwiNjg4Y2IyZTQiLCI2YTYxZGM1NiIsIjZjMTYzNTJkIiwiNmY0MmI3OTkiLCI3MTM1MzFkMSIsIjc0N2EzODdkIiwiNzQ4ODkyYTgiLCI3NjA0YjJlYyIsIjc2ZDZiYmRmIiwiNzZlNWVlMjQiLCI3ODlmOGEwYiIsIjc4ZjA0ZTAzIiwiN2Q3ZmYxOWEiLCI4MGQ2NDYyNyIsIjgxZDkyOWIwIiwiODNkY2U3YWUiLCI4M2Y5MzVlMSIsIjg4Yjg3ZmU5IiwiOGExMGQ0OGIiLCI4YWZiNmVhNiIsIjkyYWE2NjlmIiwiOTJjMTc1MDkiLCI5M2U2MmNmMyIsIjk0ZDA0MmNiIiwiOTVhZjk3M2UiLCI5ODkwYjdiMCIsIjk5YTAwYmY5IiwiOTlkZjNkMjgiLCI5YTE2MDk1NiIsIjllMTg3MDk4IiwiYTA3MzhjN2MiLCJhMWQzNjBjMCIsImEzNmEyMzdlIiwiYTM4NzVmYTkiLCJhNDYwOTc1MyIsImE1NzNjZTEyIiwiYTU4YjRhNWYiLCJhYjM1Nzk0ZSIsImFjOWQ1MGU2IiwiYWNkNTM1MzciLCJiMjM2NWYyMCIsImIzZmFiNGI2IiwiYjVjOTAwODciLCJiN2ZmODUxYSIsImI4MWIwNzUzIiwiYjgxYjE0MTMiLCJiYmFiMzMzYyIsImJiZTM1NTU0IiwiYmMyNGNjMGIiLCJiZGQyNzQ4NCIsImJmNWJlMGYxIiwiYzQyNzNkYTAiLCJjNTBiN2JjNyIsImM1MGQ1NjU5IiwiYzY3NDI5ZDAiLCJjODMwZDhkNSIsImM4NDU4ODU1IiwiY2NhNzMzNjIiLCJjY2ZiNTM3MCIsImNkZDgzMWQ0IiwiZDE1ZTg3ZmQiLCJkMmY0ZWM0MiIsImQ5MGUzZTdlIiwiZGFhZGRkZjMiLCJkZmU0NDY2YiIsImUxY2YwMmQzIiwiZTQxYzk2OTMiLCJlYWVkZDhlMiIsImVjY2QxZGMwIiwiZWY4NTYwNDQiLCJmMGYxNjcwYSIsImYzOWQxYzJlIiwiZjNiZDIwOGYiLCJmM2NmNmViZCIsImY1OGJkODkwIiwiZjVjM2UzZGUiLCJmN2QzOGRmZiIsImZhYzZjOGVjIiwiZmIwNjM5MTgiLCJmY2I3YTc5OSJdLCJiIjpbIjAwMTljNTgyIiwiMDFiMWQyMDgiLCIwMmJkZjgwMCIsIjA0OTI2NDg2IiwiMDUzY2FlMGUiLCIwNjBhNTE3MyIsIjA5MDA5Mjk2IiwiMGIyNjA2MjkiLCIwZTA3MDI3MSIsIjE1ZTRjNWFhIiwiMTY3NDUyZWQiLCIxOTNkMDczNiIsIjFhZmU1NDU2IiwiMWQyZjQ4MGYiLCIxZGUwNWY2YyIsIjFmNjJlMDE4IiwiMjRiZDIxMGQiLCIyOGYzYjdkMiIsIjMwNjJkODY1IiwiMzRhYjI3MjYiLCIzNTBhZjRhYiIsIjNhODhiMTc4IiwiM2MzM2ZmN2YiLCIzZTg4YzJhYSIsIjNlZGUwNjJjIiwiNDMyOGU5MzEiLCI0NGIyZjFjNyIsIjQ3ZTVmMDZlIiwiNDg0ZDAyN2IiLCI0ZjRlMzEyZCIsIjU0YzhjMmI0IiwiNTc4N2RlNzUiLCI1OGMxMjNmYSIsIjVhMjI1MzUyIiwiNjMxNzIwMGMiLCI2NmNhMWE2NSIsIjY3MDhlMjZlIiwiNjg5ZWQzOGYiLCI2OWRhNDAzYiIsIjZjYzM1NTBhIiwiNzI4OWVhMzUiLCI3MzYxNjA4NCIsIjczY2M4YjA0IiwiNzU0MjA1NzgiLCI3Nzc4MjY3YiIsIjc3ZjNhMTVmIiwiN2E5OWQ0OWIiLCI4MTUyYThhMCIsIjgzYzVlZmI3IiwiODZiMDE5YjkiLCI4YTViOTQyOCIsIjhkMDExMjg0IiwiOTA4MmNhMzIiLCI5MTZiYTU3NyIsIjkyNzkwZDFhIiwiOTcxNDhhYzgiLCI5NzY1N2Q3YSIsIjk3OWE0NzEyIiwiOThkZTVhYjMiLCI5YjU3ZjAwOCIsIjljNGVjODJiIiwiOWRmNTBkNmEiLCJhMDMxNjM5ZiIsImExZjE5ZGQxIiwiYTViMjczNzgiLCJhNjUyYjM1MCIsImE2NTQzYTQ3IiwiYTczMzBmZmQiLCJhODIxNWNkZiIsImFhNjZiNzEyIiwiYWQ0YWIzMGQiLCJhZGUzNTk1ZiIsImFmMWM0NmY0IiwiYjEwMWQ3YWIiLCJiMTViYjAzMiIsImIxYWNiZTAxIiwiYjIzZThkODIiLCJiMzM0MGNjNSIsImI0MTMxYzA5IiwiYjViNWI2YmUiLCJiNjljYTlkNiIsImI3MTQ0MzI2IiwiYjljMGQ5YjAiLCJiZjIzMTBiMiIsImMyMTM0NmU1IiwiYzUxMTI1MmMiLCJjYzUyZjllZCIsImNkNDNjZjE3IiwiY2ZhMDNlOWYiLCJkMGE0ZjU3MiIsImQ2OGRhOTEwIiwiZDY5ZjQ0NzciLCJkN2UzMzlhOSIsImQ4NDEzNTRkIiwiZGI0NTRhMzUiLCJlN2FjMDEzOCIsImVhYmM5ZTA0IiwiZjI1OWMwYjEiLCJmMzM0YzIzNiIsImY0ZTA3MmZhIiwiZjY4MjlhNjYiLCJmYmY2YWJhZiIsImZmMjExZWEyIiwiZmY0MzZiZmUiLCJmZmUwNWYzYSJdLCJwIjpbXSwibyI6MSwicyI6WyJtYXRjaGVzIiwtMV0sIm0iOm51bGwsImQiOiJmaXJzdCIsImsiOiIxMTAiLCJmIjp7fX0
[lockdown-players]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXAiLCJvcCI6InBsYXllZCIsImEiOiJMb2NrZG93biIsImIiOiIifV19LCJhIjpbXSwiYiI6W10sInAiOltdLCJvIjowLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkxvY2tkb3duIiwiZCI6ImFsbCIsImsiOiIxMTAiLCJmIjp7fX0
[both-maps]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJtYXAiLCJvcCI6InBsYXllZCIsImEiOiJMb2NrZG93biIsImIiOiIifSx7ImZpZWxkIjoibWFwIiwib3AiOiJwbGF5ZWQiLCJhIjoiQW1icm9zZVZhbGxleSIsImIiOiIifV19LCJhIjpbXSwiYiI6W10sInAiOltdLCJvIjowLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkxvY2tkb3duIiwiZCI6ImFsbCIsImsiOiIxMTAiLCJmIjp7fX0
[storm]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W3siZmllbGQiOiJieVN0b3JtIiwib3AiOiJnZSIsImEiOiIxIiwiYiI6IiJ9XX0sImEiOltdLCJiIjpbXSwicCI6W10sIm8iOjAsInMiOlsibWF0Y2hlcyIsLTFdLCJtIjoiTG9ja2Rvd24iLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[spawn6-ambrose]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W119LCJhIjpbIjAwMTljNTgyIiwiMDUzY2FlMGUiLCIwNjBhNTE3MyIsIjBlNWZiMWU3IiwiMjRiZDIxMGQiLCIyODAzZjRiMiIsIjQ0YjJmMWM3IiwiNGYxYTRjZTEiLCI1Nzg3ZGU3NSIsIjY2Y2ExYTY1IiwiNzM2MTYwODQiLCI4OGI4N2ZlOSIsIjk0ZDA0MmNiIiwiOTlhMDBiZjkiLCJhMWQzNjBjMCIsImE2NTJiMzUwIiwiYTY1NDNhNDciLCJiMWFjYmUwMSIsImIzMzQwY2M1IiwiYjViNWI2YmUiLCJiYmUzNTU1NCIsImM0MjczZGEwIiwiYzg0NTg4NTUiLCJjZmEwM2U5ZiIsImQ3ZTMzOWE5IiwiZTdhYzAxMzgiXSwiYiI6W10sInAiOltdLCJvIjoxLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkFtYnJvc2VWYWxsZXkiLCJkIjoiYWxsIiwiayI6IjExMCIsImYiOnt9fQ
[spawns-lockdown]: https://afterlilablack.afteraryan.com/users#view=eyJxIjp7ImpvaW4iOiJhbmQiLCJpdGVtcyI6W119LCJhIjpbIjBlMDcwMjcxIiwiMmRlZTJmNTkiLCI2ODhjYjJlNCIsIjc4ZjA0ZTAzIiwiODZiMDE5YjkiLCI4ZDAxMTI4NCIsImEzODc1ZmE5IiwiYjMzNDBjYzUiLCJiNjljYTlkNiIsImI3MTQ0MzI2IiwiZmJmNmFiYWYiXSwiYiI6W10sInAiOltdLCJvIjoxLCJzIjpbIm1hdGNoZXMiLC0xXSwibSI6IkxvY2tkb3duIiwiZCI6ImFsbCIsImsiOiIxMTAiLCJmIjp7fX0
[m-a6-1]: https://afterlilablack.afteraryan.com/matches/8e942dbd-50e4-45b4-850f-d74de6224341/live-map?p=0
[m-a6-2]: https://afterlilablack.afteraryan.com/matches/341635f7-f13a-4f88-80e9-f5ca6375c65b/live-map?p=0
[m-a6-3]: https://afterlilablack.afteraryan.com/matches/9b982ee6-e84b-4133-93f6-16725fca348f/live-map?p=0
[m-l6-1]: https://afterlilablack.afteraryan.com/matches/6284f5e8-99dd-4ffe-b1d1-62c39e996d14/live-map?p=0
[m-l6-2]: https://afterlilablack.afteraryan.com/matches/64354063-f8cc-4035-8013-713a2a7c10fe/live-map?p=0
[m-l8-1]: https://afterlilablack.afteraryan.com/matches/23d55098-ceb8-4ead-b430-8185dff2ae34/live-map?p=0
[m-l8-2]: https://afterlilablack.afteraryan.com/matches/641ef02f-8e07-425e-8c47-6f420c5be14b/live-map?p=0
[m-c-1]: https://afterlilablack.afteraryan.com/matches/8e19ad14-1896-4c66-af41-2e07a513c673/live-map?p=0
[m-c-2]: https://afterlilablack.afteraryan.com/matches/101e9757-9f62-4457-abbd-b84bc04319f4/live-map?p=0
[m-c-3]: https://afterlilablack.afteraryan.com/matches/6673fc79-015c-4607-aeeb-4328d8fbbfb6/live-map?p=0
[map]: https://afterlilablack.afteraryan.com/map
[heat-loot]: https://afterlilablack.afteraryan.com/heatmaps/loot-pickups
