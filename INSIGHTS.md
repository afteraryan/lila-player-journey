# Insights

Working notes. The final version will hold three insights, as the brief asks.

All times are minutes since the match started, where the match start is the first
recorded row of that match. The data covers 796 matches on 3 maps, 10 to 14 Feb 2026.

## The storm

### What we set out to find

1. How big the storm usually is.
2. Which direction it usually comes from.
3. When it starts killing players.

### The storm kills only between minute 10.9 and minute 14.8

- 39 players died to the storm. None of them died before minute 10.9. The last one
  died at minute 14.8, which is also the length of the longest match.
- Per map:

| Map | Storm deaths | First storm death | Last storm death |
|---|---|---|---|
| Ambrose Valley | 17 | 11.2 min | 14.8 min |
| Lockdown | 17 | 10.9 min | 13.7 min |
| Grand Rift | 5 | 11.4 min | 12.2 min |

- Before minute 10.9, deaths are all bots killing players (689) and the 3 player kills.
  The storm causes none of them.
- From minute 10.9 on, the storm is the main killer: 39 storm deaths against 8 bot deaths.
- From minute 12.6 to minute 14.8, the storm is the only killer. The last bot kill of a
  player in the whole dataset is at 12.6 minutes. The 15 deaths after it are all storm deaths.
- 133 human players were still in their match at minute 10.9. 39 of them (29%) died to
  the storm, 7 were killed by bots and 87 were still alive at their last recorded position.

What this means: the storm does not catch players in the wrong place, it catches players
who stayed too long. Anyone still in a match after about minute 11 has roughly a
1 in 3 chance of dying to it.

### We could not work out the storm's size

- The data has no storm boundary, centre or radius. The only storm signal is the
  `KilledByStorm` event: one point and one time.
- To estimate a circle you need points known to be inside it and points known to be
  outside it, in the same match, at the same moment. Each of the 39 storm deaths is in a
  different match, and each of those matches has only one human, so there is never a
  second point to compare with.

### We could not work out which direction the storm comes from

- Storm deaths are on every side of each map. Ambrose Valley leans slightly north
  (8 of 17) and Lockdown slightly east (9 of 17), but with 17 points that is noise,
  not a pattern.
- Storm deaths are no nearer the map edge than ordinary play. Their median distance from
  the centre of all player traffic is 0.23 of the map width, against 0.26 for normal
  positions. A storm closing in from one side would kill players near that side.
- The storm is not in the same place every match. At 19 of the 39 storm death spots, a
  player in a different match was alive at that same spot at the same minute or later.
- Players do not keep bunching together late in a match. On Ambrose Valley they spread
  out less over the first 8 minutes, then spread out again after minute 10, which a
  shrinking storm would not allow.

Two explanations fit the data equally well, and the data cannot tell them apart:

1. At about minute 11 the storm covers the whole map, and anyone who has not extracted
   dies wherever they are.
2. The storm is a circle with a different random centre in each match.

Telling them apart would need the storm's position logged in each match, or many humans
per match. This dataset has neither.

### Late-match movement shows no shared storm direction on any map

LILA's README calls the storm "one-directional": a front that enters from one side and
keeps moving the same way. If that direction were fixed per map, players and bots would
drift the same way late in a match to stay ahead of it, wherever they stood.

- Method: for every journey, the direction of net movement from minute 6 to the end
  (at least 20 world units moved). Headings are compared within each map, within each
  match, and by which quarter of the map the player was in at minute 6.
- Players head to the middle of the map, not one way. From minute 6 on, players in the
  north-west quarter move south-east, players in the south-west move north-east, players
  in the south-east move north-west, and players in the north-east move south-west. This
  holds on all three maps. A one-way storm would push all four quarters the same way.
- The pull to the middle is strongest before the storm exists. The average alignment
  with the direction to the centre of traffic is 0.88 in the first 6 minutes on Ambrose
  Valley and Grand Rift (0.79 on Lockdown) and drops to 0.12 to 0.34 after minute 6, as
  players split off toward exits.
- Lockdown's overall south-east lean (heading 315 degrees) is already there in the first
  6 minutes, before any storm, so it comes from where players spawn, not from the storm.
- Journeys in the same match do not head the same way more than journeys from random
  matches on the same map (Ambrose Valley p = 0.15 over 13 matches, Lockdown p = 0.77
  over 8). This test is weak: few matches have two or more journeys still moving after
  minute 6.
- Storm victims in their last 2 minutes head in no common direction (Ambrose Valley
  p = 0.54, Lockdown p = 0.58).

What this means: the storm does not come from the same side of a map in every match.
Either the direction changes per match, or the front has already crossed most of the map
by minute 11 so it does not shape movement. The data cannot say which direction it came
from in any single match. Script: `learn/insights/22_storm_direction.py`.

Earlier storm scripts: `learn/insights/03_storm.py` and `learn/insights/10_storm_deep.py`.
The window, direction and same-spot checks above were one-off queries on the cached
tables in `learn/insights/cache/` and are not saved as a script yet.

## Extraction points and players who drop out

### What we set out to find

1. Where players leave each map (the data has no extraction event).
2. Where the surviving players who do not reach one of those spots end up.
3. When those players drop out and what they are doing just before.

### Surviving players end at a few fixed spots, which are most likely the extraction points

- Method: take every human journey with no death event, take its last recorded
  position, and group positions that lie within 8 world units of each other.
- The groups are tight (about 2 world units across), they are used on every day of the
  data, and players reach them late (median minute 9 to 11). These are most likely the
  extraction points. This is an inference: the data never says "extracted".
- Picture: `exploration/extraction_points.png` (yellow rings are the likely exits, white
  dots are where surviving players end).

**Ambrose Valley: 6 likely exits, used by 199 of 239 surviving players**

| Where on the minimap | World x, z | Minimap pixel | Players who end there | Median minute |
|---|---|---|---|---|
| East of the central compound | 196, -70 | 644, 565 | 46 | 9.4 |
| South compound | 72, -308 | 502, 836 | 41 | 10.0 |
| North-east, off the road | 214, 188 | 664, 272 | 35 | 9.8 |
| West, by the walled building | -237, 52 | 152, 426 | 33 | 10.6 |
| South-west, on the road | -151, -249 | 249, 769 | 27 | 6.5 |
| North-west corner | -166, 311 | 232, 131 | 17 | 9.6 |

**Grand Rift: 4 likely exits, used by 22 of 27 surviving players**

| Where on the minimap | World x, z | Minimap pixel | Players who end there | Median minute |
|---|---|---|---|---|
| North-east, by Burnt Zone | 181, 158 | 830, 234 | 9 | 8.8 |
| North-west, at Maintenance Bay | -150, 145 | 246, 258 | 5 | 9.5 |
| South-west | -136, -114 | 271, 714 | 4 | 10.7 |
| South-east | 99, -130 | 686, 742 | 4 | 6.2 |

Only 27 surviving players on this map, so these 4 rest on 4 to 9 players each. There may
be exits nobody used in these 5 days.

**Lockdown: 5 likely exits and 2 possible ones, used by 56 of 73 surviving players**

| Where on the minimap | World x, z | Minimap pixel | Players who end there | Median minute |
|---|---|---|---|---|
| East edge | 315, 109 | 834, 401 | 14 | 9.7 |
| South-east | 86, -198 | 600, 714 | 13 | 9.9 |
| South-west | -247, -161 | 259, 677 | 11 | 9.8 |
| West edge | -369, -24 | 134, 536 | 7 | 9.6 |
| North, by the harbour | 128, 327 | 643, 177 | 5 | 9.4 |
| Possible: centre-west building | -177, -102 | 331, 616 | 3 | 5.5 |
| Possible: north-west edge | -348, 206 | 156, 301 | 3 | 9.0 |

The centre-west spot is the only one well inside a map and is used early, so treat it
as uncertain.

### On Ambrose Valley, 40 of 239 surviving players never reach an exit

- 199 of 239 surviving players (83%) end at one of the 6 exits. The other 40 (17%)
  stop somewhere else. They are 33 different players, so this is not one person's habit.
- Only 1 of the 40 is close to an exit (16 world units from the north-west one). 4 more
  are 39 to 53 units from the south exit. The other 35 are 80 to 200 units from any exit.
- 36 of the 40 stop inside the big building areas:

| Area | Players who stop there | Share of the 40 | Share of all player deaths there |
|---|---|---|---|
| Central compound | 18 | 45% | 21% |
| West village (houses below the walled building) | 9 | 22% | 15% |
| North compound | 5 | 12% | 6% |
| South compound | 4 | 10% | 5% |
| Elsewhere | 4 | 10% | 54% |

## Players who disappear mid-match

A player "disappears" when their record stops with no death event and not at one of the
likely exits above. These are human players (UUID ids). Across all 3 maps there are 62:
40 on Ambrose Valley, 17 on Lockdown and 5 on Grand Rift. The human-like numeric ids
disappear the same way (16 files) and are left out of the counts below.

### Disappearing is not caused by the server

- In 5 disappearances the match has other files in the data. In 4 of them, bots keep
  logging for 2 to 6 minutes after the human disappears, so the match kept running.
- No two disappearances happen within 60 seconds of each other, across all 5 days.
  A server crash would take several players out at once.

### No event sequence comes before a disappearance, except a short fall

We compared each player's last seconds with players who died (their last seconds before
the death) and players who reached an exit.

| Possible trigger | Disappeared (62) | Died, before death (442) | Reached exit (277) | Verdict |
|---|---|---|---|---|
| Picked up loot in the last 10 s | 8% | 8% | 12% | Same as others |
| Killed a bot in the last 10 s | 5% | 11% | 1% | No |
| Last position sample came late (gap over 7 s) | 18% | 21% | 10% | No |
| Last recorded row is a normal position sample | 36 of the 40 on Ambrose Valley | | | Nothing unusual |
| Ends where another disappearance ended (within 5 units) | 16% | 34% (deaths repeat more) | | No problem spot |
| Fell more than 8 units in the last 10 s | 8% (5 players) | 0% | 1% | The only difference |

### 5 players disappear right after a fall, most likely from fall damage

Positions are logged every 5 seconds. For these 5 players, the last position is 10 to 14
units lower than the one 5 seconds before, and nothing is recorded after it.

| Player (id start) | Map | Day | Minute | Fell from height | To height | Minimap pixel | Loot | Bot kills | Others who made the same drop nearby |
|---|---|---|---|---|---|---|---|---|---|
| b4131c09 | Ambrose Valley | 12 Feb | 12.4 | 110.9 | 100.8 | 372, 479 | 39 | 3 | 4 other drops here, all kept playing |
| bbab333c | Ambrose Valley | 11 Feb | 10.6 | 111.0 | 100.8 | 372, 482 | 37 | 10 | (same spot as above) |
| 6c16352d | Lockdown | 10 Feb | 6.8 | 58.6 | 44.4 | 436, 463 | 15 | 1 | none |
| b15bb032 | Lockdown | 14 Feb | 4.5 | 56.0 | 45.0 | 462, 421 | 5 | 2 | 2 other drops here, both kept playing |
| 94d042cb | Grand Rift | 10 Feb | 1.9 | 25.8 | 14.9 | 459, 459 | 6 | 1 | none |

- Every landing height is a normal floor that other players walk on. These are ledge
  or upper-floor drops, not holes in the map.
- The two Ambrose Valley players fell at the same spot on different days and landed at
  the same height, 3 units apart.
- Our assumption: these players died from the fall. The data only has death events for
  a player, a bot or the storm, so a fall death would leave no event. It would also
  explain why other players survive the same drop: they had more health. The data has
  no health values, so this cannot be confirmed.
- One human-like numeric id (1429) also disappeared 5 seconds after a 12-unit fall on
  Ambrose Valley.

### The other 57 disappearances have no trigger in the data

- They were moving, often looting, and their record stops on an ordinary position
  sample. Nothing in their last seconds differs from players who keep playing.
- That fits a player quitting or losing their connection. If a bug causes some of
  them, it does not show in this data.

### Players who disappear had a slower game and are less likely to come back

To compare fairly, each disappearing player is measured at the minute they disappeared,
against the other groups at that same minute.

| At the minute the player disappeared | Disappeared (62) | Reached an exit (277) | Died later (still alive then) |
|---|---|---|---|
| Loot items so far (median) | 10.5 | 15.5 | 11.75 |
| Bot kills so far (median) | 1 | 2 | 1 |
| No fight yet | 29% | 25% | 33% |

- 65% of disappearing players had less loot than the typical extractor at the same
  minute. Their game was slower, like the game of players who end up dying.
- Not fighting is not the difference: about a quarter of every group had no fight yet.

| What happened next and before | Disappeared | Reached an exit | Died |
|---|---|---|---|
| Played another match later (journeys ending at least 1 day before the data ends) | 33 of 60 (55%) | 206 of 258 (80%) | 266 of 415 (64%) |
| Their previous match ended in a death | 30 of 45 (67%) | 78 of 218 (36%) | 170 of 273 (62%) |

- Players who disappear are the least likely to play again: 55% against 80% for
  players who extract. This difference is too large to be chance (Fisher test, p = 0.0002).
- Two thirds of disappearances come right after a match the player died in. Players who
  extract mostly come off a match they also extracted from.
- 10 players disappeared twice.

**Spawn point (not proven):** on Ambrose Valley, 13% of players who spawn at the west
spawn (world -317, 1) disappear, against 2% at the east spawn (world 267, -48). Taken
alone that gap is unlikely to be chance (p = 0.014), but across all 8 Ambrose Valley
spawns the spread is within chance (chi-square 11.4, below 14.1 needed). Treat it as a
lead only.

What this means for a level designer: a player who disappears is usually having a poor
run (less loot, fewer kills than players who make it out), often straight after dying
in their previous match, and is much less likely to come back. Disappearing looks like
players giving up, not a bug, except for the 5 fall cases.

These checks were one-off queries on the raw files and are not saved as a script yet.

## Spawn points

### What we set out to find

1. Do players who disappear mid-match start in places with less loot?
2. How does a player's spawn point shape their match?
3. Where do bots start, and does that matter?

Method: a player's spawn is their first recorded position. Spawns within 25 world units
of each other are treated as one spawn point. Only spawn points with 10 or more players
are shown (764 of 781 human journeys).

### Players who disappear do not start in places with less loot

- On Ambrose Valley, the 3 spawns where most players disappear (10 to 13%) include the
  spawn with the most loot picked up within 100 units of it.
- At every spawn, the first item is picked up about 1 minute in.
- How far the spawn is from the nearest likely exit makes no difference to how many
  players escape or disappear.

### The spawn point decides how likely a player is to die in the first 3 minutes

"Died in the first 3 minutes" counts players whose death event is at or before minute 3.
Players is a count of people. The percentages are shares of that row's players.

**Ambrose Valley (554 players)**

| Spawn (minimap pixel) | World x, z | Players | Died in the first 3 minutes | Escaped |
|---|---|---|---|---|
| 258, 704 | -143, -192 | 71 | 27 (38%) | 23 (32%) |
| 688, 237 | 235, 219 | 84 | 15 (18%) | 28 (33%) |
| 725, 540 | 267, -48 | 86 | 14 (16%) | 35 (41%) |
| 225, 104 | -172, 336 | 75 | 10 (13%) | 28 (37%) |
| 83, 882 | -297, -349 | 67 | 8 (12%) | 26 (39%) |
| 60, 485 | -317, 1 | 79 | 8 (10%) | 29 (37%) |
| 301, 902 | -105, -366 | 77 | 6 (8%) | 27 (35%) |
| 104, 897 | -278, -361 | 15 | 0 (0%) | 3 (20%) |

**Lockdown (170 players)**

| Spawn (minimap pixel) | World x, z | Players | Died in the first 3 minutes | Escaped |
|---|---|---|---|---|
| 387, 424 (centre) | -122, 86 | 17 | 10 (59%) | 3 (18%) |
| 274, 318 | -233, 189 | 13 | 6 (46%) | 3 (23%) |
| 156, 374 | -348, 135 | 24 | 4 (17%) | 9 (38%) |
| 332, 774 | -176, -256 | 12 | 2 (17%) | 4 (33%) |
| 729, 290 | 212, 217 | 19 | 3 (16%) | 4 (21%) |
| 424, 289 | -86, 217 | 27 | 4 (15%) | 10 (37%) |
| 802, 555 | 283, -42 | 14 | 2 (14%) | 5 (36%) |
| 653, 189 | 138, 316 | 19 | 1 (5%) | 5 (26%) |
| 149, 640 | -355, -125 | 25 | 1 (4%) | 13 (52%) |

**Grand Rift (40 players)**

| Spawn (minimap pixel) | World x, z | Players | Died in the first 3 minutes | Escaped |
|---|---|---|---|---|
| 320, 392 | -108, 69 | 11 | 2 (18%) | 3 (27%) |
| 116, 444 | -224, 39 | 15 | 2 (13%) | 6 (40%) |
| 803, 236 | 166, 157 | 14 | 0 (0%) | 5 (36%) |

- On Ambrose Valley, 38% of players who start at pixel 258, 704 are dead within 3
  minutes. At every other Ambrose Valley spawn it is 18% or less.
- On Lockdown, the centre spawn (pixel 387, 424) kills 10 of its 17 players in the first
  3 minutes, and only 3 of them escape. The spawn at pixel 149, 640 loses 1 of 25 early
  and 13 of them escape.
- Grand Rift has too few players per spawn to say anything.

What this means for a level designer: some spawns drop players straight into a fight
they usually lose. Those are the spawns to look at first.

### Bots start at fixed points, far from humans

- Bot start points repeat across matches. On Ambrose Valley, 149 of 152 recorded bot
  starts come from 8 fixed spots. On Lockdown, 108 of 117 come from 10 spots.
- Bots typically start 438 world units from the human in the same match.
- Only 36 matches have both a human file and bot files, and only 5 of those humans
  disappeared, so the data cannot say how bot spawns affect disappearing.

These checks were one-off queries on the raw files and are not saved as a script yet.

## Who comes back

### What we set out to find

1. How much each player plays in this data.
2. Which match outcomes come before a player playing again.
3. What separates players who keep playing from players who stop.

Read with care: the data covers 5 days (10 to 14 Feb, the 14th only partly recorded), and
we cannot tell whether every match a player played was exported. "Played again" means
another match by the same player appears in this data. Matches ending in the last 24
hours of the data are left out, because we cannot see whether those players came back.

### Most players appear in one match, on one day

- 245 human players. 106 of them (43%) appear in only one match.
- 205 players (84%) play on only one day. Only 8 play on 3 or more days.
- So this data mostly shows people trying the game once or in one sitting. Day-to-day
  retention can barely be measured here.

### Reaching an exit is the strongest sign a player will play again

| How the match ended | Matches | Played again within 30 min | Played again at all |
|---|---|---|---|
| Reached a likely exit | 258 | 57% | 80% |
| Died | 415 | 49% | 64% |
| Disappeared | 60 | 40% | 55% |

### Players who keep playing were better from the start, and keep improving

| Matches the player has in the data | Players | Share of their matches where they reached an exit |
|---|---|---|
| 1 | 106 | 22% |
| 2 to 3 | 85 | 22% |
| 4 to 9 | 42 | 34% |
| 10 or more | 12 | 49% |

- The 12 players with 10 or more matches reached an exit in 42% of their first 3 matches.
  Players who played only once reached an exit 22% of the time.
- Those 12 players also improve: 42% in their first 3 matches, 54% after that.

### A quick death in the first match does not drive players away

| First match in the data | Players | Played again |
|---|---|---|
| Died in the first 3 minutes | 43 | 67% |
| Did not die in the first 3 minutes | 193 | 55% |
| Died at any point | 162 | 58% |
| Reached a likely exit | 57 | 61% |
| Disappeared | 17 | 35% |
| Picked up 31 or more items | 18 | 72% |

- Players who die fast tend to jump straight into another match.
- Dying or escaping in the first match makes little difference (58% against 61%).
- The map and the number of bot kills in the first match make no clear difference.
- The "Disappeared" (17) and "31 or more items" (18) rows are small groups, so treat
  them as hints only.

### A long run of deaths does not make players quit

| Matches in a row without reaching an exit, ending with this one | Matches | Played again |
|---|---|---|
| 0 (this match reached an exit) | 258 | 80% |
| 1 | 265 | 60% |
| 2 | 116 | 62% |
| 3 | 49 | 61% |
| 4 or more | 45 | 80% |

- "Without reaching an exit" counts deaths and disappearances.
- After 1 to 3 matches without escaping, about 60% play again, and that rate does not
  fall as the run gets longer.
- Players with 4 or more in a row play again 80% of the time, as often as players who
  just escaped. Players who build long runs are the committed ones, so they keep playing.
- Playing sessions (matches less than 30 minutes apart) end on a death 60% of the time,
  about the same as deaths overall (57%).

What this means for a level designer: the players who stay are the ones who learn to
get out alive. Disappearing mid-match is the clearest warning sign, not dying. Why
players return over days (fun, friends, progression) needs longer data and every match
per player, which this export does not have.

These checks were one-off queries on the raw files and are not saved as a script yet.

## The only human kills in the data: 3 players killed a human and died in the same moment

### What the data shows

The whole dataset has only 3 `Kill` events and 3 `Killed` events. Each `Kill` sits next to a
`Killed` in the same player's file, at the same moment and the exact same spot, and the
player's record ends right after. In all 3 matches this player's file is the only file.

The end of one of these files, unchanged except that time is shown as minutes into the match:

| # | Player | Event | Minute | x | y (height) | z |
|---|---|---|---|---|---|---|
| 1 | b2365f20 | Position | 8.78 | -74.07 | 103.05 | 7.24 |
| 2 | b2365f20 | Position | 8.88 | -73.29 | 102.57 | 11.20 |
| 3 | b2365f20 | Position | 9.05 | -70.46 | 101.23 | 19.02 |
| 4 | b2365f20 | Kill | 9.10 | -69.37 | 101.24 | 21.97 |
| 5 | b2365f20 | Killed | 9.10 | -69.37 | 101.24 | 21.97 |
| 6 | b2365f20 | Position | 9.13 | -69.37 | 101.24 | 21.97 |

| Player (id start) | Map | Minute of Kill and Killed | Rows after |
|---|---|---|---|
| b2365f20 | Ambrose Valley | 9.10 | 1 position at the same spot, then nothing |
| 7778267b | Grand Rift | 7.18 | 1 position at the same spot, then nothing |
| 00f02e70 | Ambrose Valley | 10.65 | none |

### Two explanations fit, and both involve no second recorded human

Every event is logged at the position of the player whose file it is, so the matching spot
does not tell us who the other side was.

1. Self-kill: the player killed themselves (for example with their own grenade), so they
   are both the killer and the victim.
2. A trade: the player and another human killed each other in the same moment. That other
   human is an untracked human: they were in the match but have no file in the data.

Either way, this dataset contains no kill between two recorded humans. The honest label
is "killed a human and died in the same moment".

---

# Aryan Insights
## 3 Human like bots
Human in every way that shows up at the start:
- They log human events and they loot. They have Position rows, and 82% of their files contain loot. No other bot ID ever loots.
- They spawn exactly where humans spawn. That's 0.1 units from a human spawn point. Humans land 0.2 from each other. Normal bots spawn about
  16 units away from any human spawn.
- Their speed pattern is human. Humans and human-like bots have the same bursts of fast movement (top 10% of speed about 5.5). Normal bots
  move at a steadier, faster pace with lower peaks.

Not human at the end:
- Their file just stops, usually with no death. 13 of 14 AmbroseValley files end without one, about a minute before the match ends.
- They don't stop where humans leave. Humans who survive all end at fixed spots (0.6 units from each other), which look like extraction
  points. Human-like bots end about 42 units from the nearest such spot.
- They stay shorter and fight less. Under 3 minutes in the match on average, and fewer kills.

So it acts like a player who drops in, loots for a few minutes and then disappears. Either a real person on a non-UUID account (testing, or a
guest) who quits early, or an AI built to play like a person that gets removed partway through. The data can't tell these apart. I'm also
inferring the extraction points only from where surviving humans stop. The data has no extraction event.
