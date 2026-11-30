# LILA assignment: phases, status and what was learned

One document for the whole project. Updated as work happens.

- Assignment: "Player Journey Visualization Tool" for the LILA Games Product Engineer role.
- Received: 25 Nov 2026. Deadline we work to: 30 Nov 2026 (the brief says 5 days, the email says 7).
- Submit: one public GitHub repo link (code, live URL, README, ARCHITECTURE.md, INSIGHTS.md).
- Decided so far: 5 phases; repo under GitHub account afteraryan; hosting on Vercel.
- Decided 26 Nov 2026 (Aryan): build it the way LILA would run it for real, not the way that merely fits this small sample. The data lives on a server in a database. It is converted once when it arrives. The browser never downloads everything, it asks the server for the slice it needs.
- Decided 27 Nov 2026 (Aryan): Python ingest script, Postgres database on Neon (free plan, created through Vercel), server code and React website in one Next.js project on Vercel.
- Decided 28 Nov 2026 (Aryan): the map viewer built as the selection Artifact (v45) moves into the Next.js app now, with its data as it is: prebuilt JSON files in `public/data`, not the API. Moving the viewer onto the database comes later. The repo stays private; Aryan connects it to Vercel himself so pushes deploy and work can run in several worktrees.
- Decided 28 Nov 2026 (Aryan): INSIGHTS.md holds as many insights as we find, not a fixed three.

## Architecture direction and why

The sample is 89,000 rows from 5 days of a tech launch. A live game produces millions of rows a day. Three rules follow from that:

1. Raw files never go to the browser.
2. The browser asks small questions and gets small answers (for example "deaths heatmap, Lockdown, 10 to 12 Feb" returns a small grid of counts, not the rows).
3. Heavy counting happens once, when data arrives, not every time someone looks (a pre-counted heatmap table).

| Part | What it does | Choice |
|---|---|---|
| Ingest script | Reads new parquet files, fixes every quirk, loads the database. Safe to rerun, works one day folder at a time. | Python |
| Database | Holds matches, journeys, events and pre-counted heatmap cells. | Postgres on Neon free plan |
| Server code (API) | Answers the website's questions: list matches, one match for playback, heatmap grid, markers. | Next.js route handlers on Vercel |
| Website | Draws the map, paths, markers, heatmaps and playback. | React (Next.js) on Vercel |

Options rejected: plain static files with no server (simplest and fastest for this sample, but does not show how it would scale); Supabase (free projects are paused after a week of little activity, a risk when a reviewer opens the link late); Render (free servers sleep after 15 minutes).

Costs accepted: more parts that can fail, about 3 to 4 extra hours, and the free Neon database sleeps after 5 minutes idle and wakes on the next request (softened by caching the server's answers, since the data is fixed).

## Status at a glance

| Phase | What it delivers | Status | Dates |
|---|---|---|---|
| 0 | Understand the brief and the data | Done | 26 Nov 2026 |
| 1 | Data pipeline, database and API: raw files cleaned and loaded, server code that answers questions about them | Done; extended on 29 Nov with the tables and routes the website reads (stage A) | 27 and 29 Nov 2026 |
| 2 | Map viewer: paths on the right map, humans vs bots, event markers, filters | Built as the selection Artifact, moved into the Next.js app on 28 Nov; reads only the database API since 29 Nov | 27 to 29 Nov 2026 |
| 3 | Timeline playback: watch one match unfold | Built as the match page's Live Map (play, scrub, speeds, kill feed, player card); reads its one match from the database API since 29 Nov | 28 to 29 Nov 2026 |
| 4 | Heatmaps: kill zones, death zones, busy areas | Built; reads grids of counts from the database API since 29 Nov, with sharper tiles when zoomed in; human and bot toggles pending | 28 to 29 Nov 2026 |
| 5 | Go live and write up: deploy, README, ARCHITECTURE.md, INSIGHTS.md, final polish | Started: live on Vercel since 28 Nov and the README is current; ARCHITECTURE.md and INSIGHTS.md not written yet | 28 Nov 2026 onward |

Rule: finish and polish one phase before going deep into the next.

## What LILA asked for (the checklist we are graded against)

Must-have features:

1. Load and parse the parquet data they gave.
2. Draw player journeys on the correct minimap, with game coordinates correctly converted to image pixels.
3. Make humans and bots look different.
4. Show kills, deaths, loot and storm deaths as different markers.
5. Filter by map, date and match.
6. Timeline or playback to watch a match unfold.
7. Heatmaps for kill zones, death zones and high-traffic areas.
8. Hosted at a link anyone can open.

Documents:

- README: tech stack, setup steps, environment variables, live URL.
- ARCHITECTURE.md (one page): what was used and why, how data flows from parquet to screen, how coordinates were mapped, assumptions, trade-offs table.
- INSIGHTS.md: three things learned about the game using the tool, each with evidence, an action and why a level designer should care.
- Their checklist also says "Walkthrough covers all major features". The brief does not say what form. Plan: a short walkthrough section in the README (see backlog).

What they grade: system design, attention to detail, end-to-end execution, product thinking, code quality, communication.

---

## Phase 0: understand the brief and the data (done, 26 Nov 2026)

### What had to be done

- Read the brief (Google Doc), the HR email and the README inside the data zip.
- Open every data file and check whether the README's description is true.
- Draw a rough test picture of every map to prove the coordinate formula works.

### What was done

- All 1,243 files were read straight from the zip (the zip stays zipped). No file was broken.
- Test pictures are in `exploration/` (one per map). Paths follow the roads and loot sits inside buildings on all three maps, so the README's coordinate formula is correct.

### What the data is

- One file = one player in one match. One row = one moment: who, which match, which map, where (x, y, z), when, and what happened.
- 89,104 rows, 796 matches, 339 player IDs, 3 maps, 5 days (10 to 14 Feb 2026).
- Maps by number of matches: AmbroseValley 566, Lockdown 171, GrandRift 59.
- Event counts: Position 51,347; BotPosition 21,712; Loot 12,885; BotKill 2,415; BotKilled 700; KilledByStorm 39; Kill 3; Killed 3.

### Quirks found (the brief says getting these right is part of the test)

| # | What the README says or implies | What the data really shows | What we will do |
|---|---|---|---|
| 1 | Time is "milliseconds elapsed within the match" | The stored number is really the real-world clock in whole seconds (Unix time). Read as milliseconds, a 10 minute match looks 0.6 seconds long and every date shows as 21 Jan 1970. Proof: read as seconds, the dates land exactly on 10 to 14 Feb 2026 and players move about 2.5 units per second, a normal running speed. | Read the number as seconds. Time inside a match = the row's time minus the match's first row. |
| 2 | Minimap images are 1024 x 1024 pixels | They are 4320 x 4320, 2160 x 2158 and 9000 x 9000 (30 MB in total). | Convert coordinates to a 0 to 1 fraction of the image, not to fixed pixels, and ship smaller copies of the images. |
| 3 | UUID id = human, numeric id = bot | True for almost all files, but 17 files from numeric ids 1379, 1402 and 1429 contain human-style events (Position and Loot, which bots never have elsewhere). Id 1429 also appears as a normal bot in other matches. | Open decision for Phase 1. Leaning: follow the README (numeric = bot), flag these 17 journeys in the tool and note it in ARCHITECTURE.md. |
| 4 | The event column is stored as bytes | True. Reading it as text without decoding gives `b'Position'` style values. | Decode to text in the pipeline. |
| 5 | 1,243 files | One file is included twice with identical content (in both the February_10 and February_11 folders). 1,242 are unique. | Keep one copy. |
| 6 | Nothing | Rows repeat in 3 ways. (a) One file is delivered twice (quirk 5). (b) 3 files contain their whole content twice, back to back: rows 1 to n, then the same n rows again, so time jumps back in the middle of the file (190 extra rows). This was found on 27 Nov, see quirk 14. (c) In normal files a Loot or BotKill row is sometimes repeated back to back, up to 7 times (1,227 extra rows). Movement rows never repeat outside the 3 doubled files. | (b) Keep the first half. (c) Keep as one row with a count, because several pickups in one second can be real. |
| 7 | "A match with 10 humans and 40 bots produces 50 files" | 779 of 796 matches contain exactly one human file. Only 52 matches have any bot paths at all (4 to 15 bots each). 1 match has two humans. | Design the tool so a match with one path still looks useful, and make "all matches on this map" the default view, not a single match. |
| 8 | Kill and Killed are human vs human | There are only 3 of each in the whole dataset, and each pair sits in the same player's file at the same second and spot. Almost all combat is human vs bot. | Group markers as "kills" and "deaths" so the 3 rare events do not get their own empty category. |
| 9 | Nothing about extraction | There is no "extracted" event. 339 of 781 human journeys have no death row at all (400 were killed by a bot, 39 by the storm, 3 by a human). | The last position of a journey with no death can be shown as "last seen (likely extracted or left)". It is an inference and must be labelled as one. |
| 10 | Folder name = date | The folder is the UTC date. 4 matches cross midnight. | Use the match start time for the date filter. |
| 11 | Nothing | Storm deaths (39) all happen in the last seconds of long matches, between 11 and 15 minutes in. Matches last from 13 seconds to just under 15 minutes. | Worth a look for INSIGHTS.md. |
| 12 | Nothing | Positions are sampled every 5 seconds, with some gaps (10, 15, 20 seconds and a few much longer). Every event's coordinates are the position of the player who owns the file. | Playback fills the space between samples by moving the dot in a straight line. |

### What this means for the build

- The dataset is small: under 90,000 rows. It does not need a database or a server.
- A level designer will mostly look at many matches layered on one map, because a single match is usually one human path.
- The game is in tech launch in the Philippines (from the HR email), so times may be more readable in Philippine time (UTC+8).

---

## Phase 1: data pipeline, database and API (done, 27 Nov 2026)

Goal: the 1,243 raw files are cleaned once and live in a database, with every quirk handled in one place, and the server can answer the website's questions.

Live: https://afterlilablack.afteraryan.com (set up 28 Nov 2026; the old address https://lila-player-journey-phi.vercel.app redirects there). The API is under `/api/`.
Repo: https://github.com/afteraryan/lila-player-journey (private for now)

### What was built, in the order the data travels

1. **Ingest script** (`pipeline/`, Python). One command: `python -m pipeline.ingest --source data/raw/player_data.zip`. It has four steps, one file each:
   - `extract.py` reads every file straight out of the zip.
   - `transform.py` fixes the quirks. Each quirk has its own small function with a note saying what the raw data does and what we decided.
   - `validate.py` runs checks and refuses to load if any fails.
   - `load.py` writes everything to the database in one all-or-nothing step. Running it twice gives the same result as running it once.
2. **Database** (Postgres 18 on Neon, free plan `free_v3`, Singapore, created inside the Vercel account). Seven tables, defined in `pipeline/schema.sql`: maps, matches, journeys (one player in one match), positions (movement samples), events, heat_cells (heatmaps already counted) and ingest_runs (a log of every load). The data takes 39 MB of the 1 GB allowed.
3. **API** (`src/app/api/`, Next.js on Vercel, also in Singapore). Six addresses the website will call: maps and dates, match list, one match for playback, heatmap, event markers, paths. Each checks its input and answers with a clear error if the input is wrong.
4. **Map pictures** (`public/maps/`). Shrunk from 30 MB in total to about 175 KB each.

### How we know it is correct

- `validate.py` proves on every run that no raw row vanished: 72,849 movement rows kept + 15,977 action rows kept + 190 rows removed from the 3 doubled files + 88 rows of the file delivered twice = 89,104 rows read.
- 13 automated tests (`python -m pytest pipeline`). One checks the coordinate conversion against the worked example in LILA's own README (it must land on pixel 78, 890). Others check the cleaned numbers against LILA's README (796 matches, 339 players, the three maps).
- `scripts/check_api.py` asks the live site every kind of question for every map and compares each answer with what the cleaning script produced. All 53 comparisons pass on the live site.

### Numbers

| What | Count |
|---|---|
| Raw rows read | 89,104 in 1,243 files |
| Matches | 796 |
| Journeys | 1,242 (781 human, 461 bot) |
| Movement rows kept | 72,849 |
| Action rows kept | 14,750 (standing for 15,977 raw rows, back-to-back repeats merged into a count) |
| Heatmap cells | 160,588 |
| Time to clean and load everything | about 20 seconds |

### What was learned

- **Quirk 13 (new): a match's files are not always in the folder for its date.** The script's own check caught it. Two matches ended a few minutes before midnight UTC on 10 Feb, yet 7 of their files sit in the February_11 folder. One of those matches has its human file in one folder and its bot files in the other. So the folder is roughly "when the file was saved", not "when the match was played". Decision: a match's date is the UTC date it ended (this agrees with the folder for all but those 7 files), and the script loads whole deliveries, never one folder alone, because one folder could hold half a match.
- **Quirk 14 (found 27 Nov, after Phase 1 was first reported done): 3 files contain their whole content twice.** Found while collecting real rows for the learning page: a repeated Loot row turned out to be 148 rows away from its copy, not next to it. The 3 files (8, 78 and 294 rows) hold rows 1 to n and then the same n rows again. The tell is that time runs forward, jumps back to the start in the middle of the file, and runs forward again. Before the fix, every pickup and kill in those 3 files was counted double (43 action rows too many), and the 147 "repeated Position rows" reported earlier were all from these files. Fixed in `transform.py` (`drop_content_written_twice`), covered by a new test, and the database was reloaded. Lesson: an exact-duplicate count is not enough, you also have to look at where the copies sit.
- **Quirk 3 decided: numeric id = bot, as LILA's README says.** Evidence: all 94 numeric ids fall in one narrow band (1379 to 1482) and the three odd ids (1379, 1402, 1429) are inside it. So they are bot slots that got logged with human-style events, not humans who happen to have numeric ids. The 17 journeys are marked `mixed_signals` so the tool can point them out.
- **The time fix is defensive.** If LILA later corrects the export to real milliseconds, the numbers become 1000 times bigger. The script notices and converts, instead of silently breaking.
- **Heatmaps are counted once, at load time.** The map is cut into 256 x 256 cells. For every map, day, layer and human or bot, we store how many things happened in each cell. A heatmap for any date range is then a sum of small rows, so it costs the same for 5 days or 5 months. "Traffic" counts how many players crossed a cell. Because samples are 5 seconds apart, a runner can skip over cells, so the straight line between two samples is filled in. Samples more than 60 seconds apart are not joined, so we never invent a route nobody recorded.
- **Positions are stored as fractions of the picture (0 to 1), not pixels.** The README says the pictures are 1024 px but they are 4320, 2160 and 9000. Fractions work at any size, so the website just multiplies by whatever size it draws at.
- **Answers are cached.** The data only changes when the ingest runs, so Vercel keeps each answer for an hour. On the live site the second request for the same thing is served from the cache without touching the server or the database (measured: `cache HIT`). This also hides the free database's wake-up delay from most visitors.
- **Free plan confirmed.** Vercel reports the database's plan as `free_v3`, "no credit card required". Neon does not bill extra on this plan: at a limit it pauses or blocks writes. We use 39 MB of 1 GB.
- **A build tool gotcha.** Next.js decides at build time which pages can be prepared in advance, and signals "not this one" by throwing an error. Our error handler caught that signal and logged it as a failure. Fixed by passing Next.js's own signals through untouched (`unstable_rethrow`).

### Learning page

A page that teaches Phase 1 from zero (rebuilt 27 Nov to show the raw rows behind every point) is at `learn/phase-1.html` (open it in a browser, it is not part of the submission and is not in the repo). Aryan reads it before Phase 2 starts.

### Left open

- Vercel was not connected to the GitHub repo at first. Aryan connected it on 28 Nov 2026; every push to main now deploys.
- Decided 27 Nov 2026 (Aryan): the repo is private for now, and LILA's raw zip is kept in the repo at `data/raw/player_data.zip`. The `exploration/` test pictures stay out.

## Phase 2: map viewer (built; reads only the database API since 29 Nov 2026)

Goal: open the site, pick a map, see paths and markers in the right place.

Before any screen is designed (Aryan, 27 Nov 2026): a separate research agent (Opus) studies in depth how existing tools show this kind of data (game telemetry and heatmap viewers, replay tools, map analytics), across as many real examples as possible, and comes back with the different layouts that are possible for LILA's requirements, as text or ASCII sketches. Aryan picks from those. This starts only after Aryan has understood Phase 1.

To do:

- [ ] Map view with pan and zoom.
- [ ] Paths, humans and bots drawn differently.
- [ ] Markers for kills, deaths, loot and storm deaths.
- [ ] Filters: map, date, match.
- [ ] Legend and hover details.

Added 29 Nov 2026 (branch `map-player-card`, not merged yet): the selected player's card on the Map page.

- Done: selecting a player (a route, a marker, or an id in the card) shows a card on the right in place of the small bar. It lists what the player did minute by minute with icons only: first seen, loot (one icon per pickup), kills, death, storm death, last seen.
- Done: the bar beside each minute takes the colour of the most serious event in it (death, then kill, then loot).
- Done: a kill shows the victim and a death shows the killer. Their id is a button that selects that player, shown only when the data knows who it was.
- Done: selecting a player or clicking one of their events zooms in or out until their whole route is in view beside the card.
- Done: player ids. `scripts/build_player_ids.py` reads them from the raw file names into `public/data/player_ids.json`. The card shows the first 8 characters of a human's id and a bot's number.
- Learned: the other side of a fight is rarely known. On Ambrose Valley 14 of 1,641 kills by humans can be paired with a victim, and across all three maps none of the 403 human deaths can be paired with a killer. A bot's death row does not even say whether a human or a bot killed it.
- Pending: the card is built for a desktop window. On a narrow window it covers most of the map.

Added 29 Nov 2026 (branch `player-card-followups`): selecting players with a box.

- Done: drawing a box with the area tool selects every player with something shown on the map inside it. What counts follows the layers that are switched on: an event of a shown layer, a spawn or last position if those are shown, the route itself if routes are shown. With only "Bot spawns" on, a box around three bot spawns selects those three bots. The first player becomes the active one and the view stays on the box.
- Done: three levels on the map. Everyone else is faded. The box's players are a faint backdrop that shows their whole journeys (route, spawn, last position, every event) at one fixed strength: icons 34%, routes 22%. The active player is at full strength with a thicker route and larger icons.
- Done: a stepper in the card's right tab ("1/10" between two chevrons) moves through the box's players, in the order of their first thing in the box (earliest match first). Clicking anything of a box player makes that player the active one.
- Done: the card sits on the right with its middle at the middle of the map area. While a box's players are stepped through, the card's top is held in place and only its bottom edge moves, so the stepper stays under the mouse.
- Done: the "Selected area" card starts in the top left corner and can be dragged by its title area. This also applies on the Heatmaps page, which uses the same card.
- Done: going to a player's route is one eased glide of zoom and position together.
- Done: the replay card header no longer writes "Human" beside the human icon.
- Done: the yellow "10-14 Feb" pill is removed from the top bar.
- Learned: drawing many half-clear icons one by one does not dim a pile of them, because they add up to full brightness where they overlap. Painting them on a separate layer and laying that layer on the map faint keeps a pile as faint as one icon.

Added 29 Nov 2026 (branch `inferred-layer-app`, replaces PR #20): the inferred layer on the Map page.

- Done: `pipeline/infer.py` (from PR #20) writes `public/data/inferred_<Map>.json`: exit zones, and per journey "reached an exit", "disappeared", "likely fall death", "killed and died in the same moment", "bot with human-style rows" and "other side not in the data". LILA's rows and the other files in `public/data` are not changed.
- Done: every item now points at its journey by real ids (`match_id`, `user_id`, `j`) instead of a position in `meta.json`. `infer.py` no longer reads the viewer files. File version 2. Tests check the ids against the clean tables and against `player_ids.json`.
- Done: an "Inferred" group at the bottom of the Map page's layer list, marked "Worked out from the data, not logged by the game", with one switch for all of it. Layers: exit zones (on by default, map-wide like spawn areas), reached an exit, disappeared, likely fall deaths, bots with human-style rows, killed and died in the same moment (off by default). Inferred markers are hollow dashed rings with a small sign inside, so they never read as logged events. They follow the match filters and show counts.
- Done: hovering an inferred thing shows its rule name, its sentence, how sure we are (Sure, Likely, Our assumption) and the numbers behind it. Clicking a marker selects that player like a last-seen marker does.
- Done: in the selected player's card, a kill or death whose other side has no file gets a short grey note ("The bot killed here has no file in the data."), only while the Inferred group is on.
- Learned: this project's Turbopack rule sends every `.css` file through Tailwind as plain CSS, so CSS modules do not work. The new parts use inline styles and leave `globals.css` alone.
- Learned: seen on the map, 4 of the 6 exit zones on Ambrose Valley sit right next to a spawn area, and most are inside the map rather than at its edge.
- Pending: inferred items are not included when a box selects players. No heatmap of last positions yet.

Added 29 Nov 2026 (branch `viewer-on-database`, stage A of moving the viewer onto the database; the pages do not use it yet): database, pipeline and API. The decisions are in DECISIONS.md, the API contract in `docs/API.md`.

- Done: the pipeline now also counts heat per match (eight layers, adding `samples` and `killed`, which are what the Heatmaps page draws), the same summed per local day, the Match Data Score parts, the website's local date of each match, and the spawn areas (`pipeline/spawns.py`). `ingest.py` runs the inferred layer (`infer.py`) and loads it too. Everything goes in one all-or-nothing transaction; `load.py` rebuilds the per-day heat from the per-match heat in SQL and refuses to commit unless the two agree cell for cell.
- Done: new tables `heat_match_cells`, `heat_cells_local_day`, `spawn_areas`, `inference_rules`, `exit_zones`, `inferences`, `inference_counts`; new columns on `matches` (`local_day`, `files`, `fights`, `both_logged`), `positions` (`map_id`) and `maps` (`max_step`). Only additions: the live site's API kept working on the reloaded database (its own `check_api.py`, 54 of 54, before and after).
- Done: the production database was reloaded once (approved by Aryan, 29 Nov 2026). It went from 69 MB to 152 MB of the 1 GB allowed.
- Done: API routes for everything the pages need, with one shared filter in the query string (`src/lib/filter.ts`) and its canonical form so equal questions give equal URLs. New: `/api/journeys`, `/api/box`, `/api/spawns`, `/api/inferences`. Extended: `/api/meta`, `/api/matches`, `/api/heatmap`, `/api/events`, `/api/paths`, `/api/matches/<id>`.
- Done: `scripts/compare_api_with_files.py` compares the API with the files in `public/data` for all three maps: match list and scores, journeys and user ids, routes, events, spawn areas, the inferred layer, heat (with no filter and two filters) and box select. Result: no difference that is not explained. `scripts/check_api.py` rewritten for the new answers (74 checks pass).
- Learned: `spawn_points.json` was made by a one-off script in an analysis chat on 28 Nov 2026 and never saved in the repo. Found in that chat's log and ported to `pipeline/spawns.py`. It reproduces the file exactly (same ids, starts, centres, outcome counts) only because it copies the old script's walking order, ties included.
- Learned: the website's dates (Philippine time, start of the match) are not the database's `day` (UTC, end of the match) for 179 of 796 matches, so the old per-day heat table could not answer the website's date filter. Hence `matches.local_day` and a second per-day table keyed by it.
- Learned: the old files left out 3 journeys with a single movement sample, and the Heatmaps page's traffic left out 11 samples on Ambrose Valley (and 7 on Lockdown) that were not part of a two-sample segment. The API keeps both: they are real rows.
- Learned: Vercel preview deployments of this project read the same Neon database as production (all database variables are set for Production, Preview and Development, and an 11 hour old preview showed the new load time right after the reload). The final pull request's preview therefore has the new tables.
- Pending: stages B and later: the Map, Heatmaps, Matches and match pages read from these routes, then the files in `public/data` are deleted.

Added 29 Nov 2026 (branch `viewer-on-database`, stage B1): the Matches page, the match pages, the map picker, the search and the Heatmaps page read from the API.

- Done: a small client data layer. `src/lib/api.ts` asks a route in the canonical form of the shared filter with the data version as `v=`, and keeps every answer in memory by its URL for the life of the tab (requests on their way are shared, failures are forgotten so Retry asks again). `src/components/useApi.ts` has `useQuery`: the last answer stays on screen while a new question loads, late answers to an old question are dropped, and an answer already in memory shows in the same render with no request.
- Done: loading pieces in the site's dark style (`src/components/Loading.tsx`, one marked block at the end of `globals.css`): skeleton rows in the shape of the real rows that appear only after 0.15 s, a thin moving bar over a panel whose data is being refreshed with the old content dimmed, grey chips for numbers not known yet, a "Loading heatmap" pill beside the "Data from N matches" note, and an error with a Retry button where the content would be.
- Done: the maps and the match tables come from `/api/meta` and `/api/matches` (one request per map, 27 KB compressed in all). The `Meta` and `Match` objects are built exactly as before; for all 796 matches the order, dates, counts and score parts equal the old `meta.json` and `match_score.json`, so the Map page (still on the files) keeps working with the same match numbers.
- Done: a match page asks only for its match (`/api/matches/<id>`, about 7 KB). Kills and deaths are paired in the browser as before. Compared with the old file loader for all 796 matches: journeys, names, player ids, times, deaths, end points and the pairing are identical; positions differ by at most 1 unit of 10,000 (rounding), and a few events in the same second come in another order. The match loads when the mouse rests on its row. A link to an unknown id shows "No match with that id".
- Done: the Heatmaps page asks for one grid of counts for the layer on screen, with the picker's whole filter. A box loads the other five layers in one request, then every box, resize and layer switch is worked out from memory. A filter already seen, a layer already seen and going back to a match cost no request.
- Learned: drawn as points at the cell centres the heat looks the same as before at 1x. Zoomed in to 16x a 256 cell grid would show as a lattice of dots, so there the cells are drawn as a smooth surface between their centres. It is softer than the single events were: a hot spot is up to about twice as wide and can sit up to one cell (about 3.5 m on Ambrose Valley) from where the events really are.
- Learned: the box card's numbers now differ from the old ones by cell-edge rounding only (a 203 m by 178 m box on Ambrose Valley: kills 1.13 per match against 1.14, loot 2.80 against 2.90, ratios within 0.1).
- Pending: stage B2: the Map page (routes, events, spawns, last seen, the inferred layer, box select) moves to the API, then `public/data` is deleted.

Added 29 Nov 2026 (branch `viewer-on-database`, stage B2): the Map page reads from the API and the ready-made files are deleted. Every page of the website now reads only the database API. The choices and their reasons are in DECISIONS.md ("stage B2").

- Done: each layer of the Map page is asked for on its own, only while it is on: events per layer and actor (`/api/events`), spawns and last positions per actor (`/api/journeys`), routes per actor in pages of 300 drawn as they arrive (`/api/paths`), spawn areas (`/api/spawns`), the inferred group (`/api/inferences`). Measured on a production build on 29 Nov 2026: the default Ambrose Valley view asks for 101 KB compressed for its layers (journeys, kills by humans, human deaths, storm deaths, spawn areas, inferred layer, counts) plus the 27 KB of match tables every page loads, 129 KB in 12 requests; the live site (files) downloads 436 KB in 6 files for the same view (337 KB of it the map's file).
- Done: a new route, `/api/counts`, gives every layer's count per match, so the side panel's counts follow the filters with no request, also for layers that were never downloaded.
- Done: a complete answer is filtered in the browser (no request on a filter change, checked). An answer cut short is asked again with the filter (old markers dimmed under the moving bar); events cut short are drawn as grouped counts and asked again for the visible rectangle when zoomed in; routes cut short say "Showing N of M human routes"; a box over layers cut short asks `/api/box`. All of these were exercised with the new testing knob `/map?caps=low`.
- Done: the selected player's card, route and events come from their match (`/api/matches/<id>`), loaded when the mouse rests on them; Open in Map draws the match from its own answer, already in memory after the match page.
- Done: loading states from stage B1 on the Map page: grey chips for counts not known yet, a spinner where a toggle's count sits while its layer loads, the "Loading routes, 300 of 552" pill, the moving bar with dimmed markers, a spinner in the card's stepper while the server finds a box's players, a card of grey bars while a player's match loads, and an error with Retry.
- Done: compared with the live site (still on the files) on all three maps: the side panel's counts are equal for every layer with no filter and with filters, except Human spawns (+2 on Ambrose Valley, +1 on Lockdown: the journeys with a single movement sample, now shown). The pictures, the box select order, the stepper and the cards match.
- Done: deleted `public/data` (meta, match_score, player_ids, spawn_points, m_<Map>, inferred_<Map>), the scripts that built them and `scripts/compare_api_with_files.py`, after its last run passed at commit a5199af (0 differences, 35 explained notes). `pipeline/infer.py` writes files only with `--out <folder>`. The pipeline tests that read the files now check the same things against the clean tables. `scripts/check_api.py` checks `/api/counts` too (80 checks pass).
- Learned: grouping markers is greedy and depends on exact positions, so the 1 in 10,000 rounding of the API moves a few cluster numbers in the busiest spots (the counts and the markers are the same).
- Learned: a layer that is off still needs a count in the side panel; asking the events route for counts would have meant a request on every filter change. Counting per match once, like the match table, keeps filters instant.
- Then: the review of the whole branch, the measurements before and after for the pull request, and the pull request itself (stage C, below).

Added 29 Nov 2026 (branch `viewer-on-database`, stage C): the review of the whole branch, the measurements and the pull request.

- Done: merged `heat-detail-on-zoom` (no conflicts; `main` had not moved).
- Done: fixed in review. A drag that stops before the mouse is let go now redraws (MapView counts a drag as a change of view; the Heatmaps page's workaround is removed). A drawn box is rounded to whole map units, so the box worked out in the browser and the one asked of the server count the same events on its edges (they differed by 6 loot events in one Ambrose Valley box). The match page shows an error and Retry when `/api/meta` fails (it waited for ever). The grouped answer of `/api/events` may hold at most 128 by 128 cells (a tiny `cell` could make it as long as the event list). The largest `cap` of journeys, box and inferences was lowered to 35,000, 40,000 and 15,000, because at the old maxima the answer (measured at 110, 90 and 220 bytes a row unpacked) would pass the 4.5 MB a Vercel function may send. Later route pages are found by the same URL builder as the request, not by editing the first page's URL. The first rectangle request of a cut-short layer waits 0.3 s like later ones.
- Done: fixed two Map page defects that the live site has too. Switching the map with a player selected showed an unrelated player of the new map (the selection is a match number and a journey number); the player and the box are now let go. After visiting the Map page, Open in Map from a match page selected no player (Next keeps the Map page mounted, and the request was read only when it was first made); it now does.
- Done: measured before (the live site) and after (a local production build; the preview is behind Vercel's login) on four network speeds, plus a sleeping database and the CDN cache. Numbers and reading in DECISIONS.md, "Performance numbers". In short: pages open faster on slow networks (less to download), actions that were instant (routes on, the first box) now wait once for the server, filter changes stay instant, and a sleeping database adds about 1.2 to 1.6 s for the first visitor.
- Done: checks. `npm run lint` and `npx tsc --noEmit` clean, `npm run build` passes, 31 pipeline tests pass, `scripts/check_api.py` 182 checks pass against a local production build (including the new refusals and `/api/counts`).
- Done: a full regression in a real browser on a local production build, compared step by step with the live site (still on the files): 62 steps on all three maps (default layers, every layer, the Inferred group, six filters, a filter change in the picker, box select with the stepper, a second box, Open in Map, the six heat layers, the heat box card, the Matches table, the match page, Ctrl+K). 45 steps identical; the others differ only in Human spawns (+2 on Ambrose Valley, +1 on Lockdown, the single-sample journeys), the heat box card (cell rounding, for example kills 1.10 against 1.12 per match) and the reworded page for an unknown match id. No console errors, no request under `/data/`. `?caps=low` checked on all three maps.
- Learned: in `next dev` this worktree's pages reloaded themselves in a loop (Turbopack's HMR socket sent `restart` for the entry chunk list on every connect). It did not follow the code: the same commit stopped doing it once the dev cache in `.next/dev` was rebuilt, and origin/main and every commit of the branch then loaded once. Deleting `.next/dev` and restarting `next dev` clears it. A production build has no HMR socket.
- Learned: Next keeps pages already visited mounted and hidden, so a page can be in the DOM several times (several Heatmaps canvases after switching layers). Tests must pick the visible one.

Added 29 to 30 Nov 2026 (branch `viewer-on-database`): answers are kept in the browser for a day (Aryan's decision of 29 Nov 2026). Design and reasons in DECISIONS.md, "Answers are kept in the browser for a day"; headers in `docs/API.md`, "Caching".

- Done: an answer under the current `v=` is sent with `max-age=86400`, so the browser's HTTP cache keeps it across tabs, reloads and return visits. `v` is now the ingest run id and the deployment, and the server checks it before saying "keep a day". `/api/meta` is kept a minute, so a new ingest or deploy is seen within about 4 minutes. Errors and POST answers are `no-store`. The tab's memory is bounded (600 answers or about 80 MB, least recently used dropped first).
- Done: measured with a persistent Chrome profile on a local production build: on the return visit only `/api/meta` (0.9 KB) went over the network of all the API requests; the Map page drew in 1.0 s instead of 2.3 s (no throttling) and 6.6 s instead of 20.7 s (3G). A faked new version made every page ask new URLs and draw. `scripts/check_api.py` checks the headers (190 checks pass).
- Not checked: the headers as Vercel's network passes them on to the browser (the preview is behind Vercel's login).

Added 30 Nov 2026 (branch `after-live-check-fixes`): fixes from a test of the live site after PR #24.

- Done: `scripts/check_api.py` compares the cache lifetimes the browser gets (`max-age`, `stale-while-revalidate`, `no-store`) instead of the full header text, which Vercel shortens, and checks that a second request of the same versioned URL is a Vercel `HIT`. All 191 checks pass against the live site; against a local production build 190 pass and the Vercel check is skipped.
- Done, then removed: the match Statistics tab no longer read "Deaths 0" next to "Storm deaths 1, Share of deaths 100%" (the labels were wrong, not the numbers). Later the same day the whole Statistics tab was removed, so these cards no longer exist (see the next entry).
- Done: `/api/meta` is sent with `stale-while-revalidate=240` for the browser and its old lifetime for Vercel's network (`Vercel-CDN-Cache-Control`), so Chrome stops waiting for it on most page loads. Worst case staleness after an ingest or deploy about 5 minutes. DECISIONS.md, "Meta is checked in the background".
- Done: the zoom buttons stay where they are when a player card opens, on the Map page and the Live Map; the card covers them (Aryan's decision, 30 Nov 2026).
- Done: DECISIONS.md "Performance numbers" has the numbers measured on the live site after the merge, labelled apart from the local ones.
- Pending: confirm the `/api/meta` headers on Vercel after the merge (commands in DECISIONS.md). Scenarios 3 to 12 were not measured on the live site.

Added 30 Nov 2026 (branch `spawn-areas-in-inferred`): the Human and Bot spawn areas rows sit in the Inferred group of the Map side panel, not in Spawn, on Aryan's decision (spawn areas are inferred data). Not yet looked at in a browser.

Added 30 Nov 2026 (branch `remove-match-statistics-and-leaderboard`): the Statistics and Leaderboard tabs of the match page are removed, on Aryan's decision.

- Done: a match page has two tabs, Live Map and Maps. The Statistics and Leaderboard screens and all code only they used are deleted (components, the note about kills with no victim file, the leaderboard's loading rows, their CSS rules). Live Map and Maps are unchanged.
- Done: old links `/matches/<id>/statistics` and `/matches/<id>/leaderboard` redirect to `/matches/<id>/live-map` (in `next.config.ts`, like `/matches/<id>`). Any other unknown tab still shows the Live Map, as before.
- Done: the API is unchanged (`/api/matches/<id>` keeps every field).
- Not checked yet: the match page in a browser (to be looked at on the pull request's Vercel preview).

Added 30 Nov 2026 (branch `live-speed-numbers`): the start of a sleeping database, measured on the live site.

- Done: 6 tries with `curl` after 6.5 quiet minutes each, cold request against 3 warm ones. In the 3 tries where the database was really asleep, the first API answer took 0.7 to 1.4 s longer; after that, requests were back to 0.2 to 0.5 s. Tries 4 and 5 were disturbed by our own deploy and a preview. Table and reading in DECISIONS.md, "Start of a sleeping database, measured on the live site".
- Not done, on Aryan's decision: the run of all 12 scenarios on the live site and the browser cold load of /map. The earlier results already answer the question and the machine was short on memory. Scenarios 3 to 12 keep their local production build numbers only.

## Phase 3: timeline playback (built as the match page's Live Map)

Goal: pick a match and watch it unfold.

To do:

- [ ] Play, pause, speed and a scrubber.
- [ ] Players move between samples; events appear at their moment.
- Done 1 Dec 2026: a player with a single position sample is now on the match page, held at that spot until they die (Live Map), with a start pin on the Maps tab. Before, 3 matches (85f53074, 9b982ee6, a7a60c42) showed an empty map, because their only player had one sample and no route.

What was learned: (filled in when the phase is done)

## Phase 4: heatmaps (built)

Goal: see at a glance where kills, deaths and traffic concentrate.

To do:

- [ ] Kill zones, death zones and traffic heatmaps.
- [ ] Heatmaps respect the map and date filters.

What was learned: (filled in when the phase is done)

Added 29 Nov 2026 (branch `heat-detail-on-zoom`, off `viewer-on-database`): heat detail on zoom. Decision and design in DECISIONS.md, the route in `docs/API.md`.

- Done: `/api/heatmap/tile` answers one tile of a sharper grid (levels 1 to 4, 256 by 256 cells per tile, at most 65,536 cells per answer), counted from the raw `events` and `positions` rows inside the tile with the full shared filter.
- Done: the Heatmaps page asks for the tiles covering the view when the view settles at a zoom where the whole-map grid is too coarse, draws what it has at once (coarser tiles in memory, else the whole-map grid), shows the "Loading heatmap" pill, and draws the sharp heat when the tiles arrive. Tiles stay in memory by URL; going back to a place costs no request. The hover count uses the tiles.
- Done: at 16x the page now shows the same separate dots for single events as the old page; compared side by side with the live site at 1x, 4x, 8x and 16x for kill locations, loot, human and bot traffic on Ambrose Valley and kills and human traffic on Lockdown and Grand Rift.
- Done: `scripts/check_api.py` checks that the fine cells add up exactly to the whole-map grid (every map, seven layers, four filters) and that bad tile parameters are refused.
- Learned: `MapView` does not call `onIdle` after a drag that stops before the mouse is let go, so the heat was never drawn again after such a pan (also on the live site). Fixed in `src/lib/mapview.ts` during the review of `viewer-on-database`, which also fixes the Map page's rectangle requests.
- Learned: in this sample only one match has two or more humans (Ambrose Valley, 13 Feb), so `humans=2-` gives a one-match heatmap.
- Pending: if level 1 and 2 tiles get slow at real scale (they read a quarter and a sixteenth of the map's rows), pre-count those two levels at load.

Added 30 Nov 2026: the Users page (`/users`), on the users API of the same day. Decisions in DECISIONS.md, "The Users page".

- Done: a table of human users with every field and a strip of their journeys, a query builder over every field (AND / OR, one level of groups), two groups A and B, and their journeys drawn on the map with All, First and Last and marker toggles. The Users, Map and Heatmaps side panels can each be hidden; the Users panel can also lay the whole table over the map.
- Learned: the dev server's reload loop (above) came back after restarting `next dev`; deleting `.next/dev` again cleared it.
- Done (branch `users-share-links-and-manual-groups`): selecting users is neutral (one light grey) and a selection bar that appears only while users are selected ("N selected", "Add to A" and "Add to B" with their counts, "No group", ×; in the split panel it takes the row's one line while users are selected) puts them in a group by hand, replacing the active group and the own colour per user; the A and B chips are a legend with counts; "Only selected and grouped"; the journey card button in the map bar no longer looks disabled when the card is closed; the card's steppers, arrow keys and card button go only through journeys on the map shown, so the map no longer jumps; "Share view" copies a link to the view (filters, groups, selection, sort, map, All / First / Last, markers) in the address after "#".
- Done (branch `users-table-summary-bar`): a summary bar at the bottom of the users table, as in Airtable: one figure per column over the users in the list (sum, average, median, min, max, range, standard deviation; earliest, latest and range for the dates), changed by clicking the column's cell. The choices are kept with the page's other choices and go in the "Share view" link. Pure maths in `src/lib/usersummary.ts`, with tests.
- Done (branch `users-link-open-and-card-position`, 1 Dec 2026): the address always carries the view (`/users#view=...`, replaced in place as the view changes; plain `/users` for a new visitor's view), and "Share view" copies it. Opening a link with a filter and no selection or groups selects the users the filter leaves and opens the journey card on the first one; the open card is in the link (key `c`; older links get the first journey). The card's top stays in one place while stepping through journeys and users, as on the Live Map. The row above the table is now Compare (folded or unfolded only by a click; chips that are each group's count and the way to put the selection in it, which keeps the selection; None; an × for the selection or a group) and the eye menu (All, Selected, Group A, Group B, always within the filters), replacing the selection bar, the legend and "Only selected and grouped". Checked in Chrome on a production build. Decisions in DECISIONS.md, "The Users page", round 7.

## Phase 5: go live and write up (started: live on Vercel, documents not written yet)

Goal: everything LILA needs is in the public repo and the link works without help.

To do:

- [ ] Public GitHub repo under afteraryan.
- [ ] Deploy on Vercel.
- [ ] README, ARCHITECTURE.md (one page), INSIGHTS.md (three insights).
- [ ] Walkthrough of all major features.
- [ ] Run LILA's own checklist against the live site.
- [ ] Submit through the link in the HR email (Aryan does this).

What was learned: (filled in when the phase is done)

Added 30 Nov 2026: code quality clean-up, with no change to what the site does or shows. Order and reasons in DECISIONS.md, "Topic: code quality clean-up".

- Done (PR #33): GitHub Actions CI (`.github/workflows/ci.yml`) on every pull request and push to main: lint, type check (`npm run typecheck`, which runs `next typegen` first), Vitest, build, and the 31 pipeline tests. No secrets, no database.
- Done (PR #34): Vitest, 11 test files and 180 tests for `src/lib` and `src/lib/server` (the shared filter and canonical query, the tab's memory of answers, heat grids, playback, shaping of API answers, marker grouping, the Users page query), in a node environment with no jsdom.
- Done (PR #36): `src/app/globals.css` went from 4,834 lines to a 27-line ordered list of `@import`s and 23 files in `src/app/styles/`, byte-identical in order; then 477 lines of rules for classes nothing uses were deleted. Computed styles matched the live site in 19 page states compared on both sites.
- Done (PR #35): MapPage.tsx 1,501 to 1,033 lines and UsersPage.tsx 1,215 to 883, with new folders `src/components/map/` and `src/components/users/`. Matched the live site in about 120 page states plus scans of the hover tips.
- Done (PR #37): LiveMap.tsx 882 to 361 lines (360 after the stray comment line below was removed), MatchPage.tsx 523 to 179, MapPicker.tsx 490 to 249, mapview.ts 761 to 664, with new folders `src/components/live/`, `match/`, `picker/` and `src/lib/mapimage.ts`, `mappill.ts`. Matched the live site in more than 75 page states (DOM, computed styles, canvas pixels).
- Not reached by the browser tool in any of these checks: real fullscreen, and moving and resizing columns on the Users page.
- Done (branch `small-cleanups`): removed code nothing uses (`src/lib/events.ts`, seven unused exports, an unused prop, an inline style the base CSS already sets, a Python import and a debug print; the 3 tests of the removed `eventText` went with it, so 177 tests remain); comments describe the code as it is now; two CSS files renamed to say what they hold; README.md and docs/API.md corrected; after #35 and #37 merged, three comments in the moved files were corrected too (a stray JSDoc line in LiveMap.tsx, the calendar header in `picker/DateField.tsx`, the card width pointer in `map/constants.ts`).

---

## Unphased backlog

Things we know about but have not put in a phase.

- Heatmap: a Humans and Bots toggle under each heat (traffic, kill zones, death zones), like the normal and storm death toggles, so a viewer can see bot kill zones, human kill zones or both (Aryan, 28 Nov 2026). Replaces the open questions about bots in the heat.
- Spawn areas and the inferred layer are counted over one delivery and replace what the database holds for its maps. With deliveries that each hold only some days they must be counted again over everything in the database.
- Rewrite the viewer (`src/viewer/viewer.js`, plain DOM and canvas code moved as it is) into React components, if time allows.

- Walkthrough format: README section with screenshots, or also a short screen recording.
- ~~Move the viewer from the static JSON files onto the API and database~~ (done 29 Nov 2026, branch `viewer-on-database`, stages A, B1 and B2; the files in `public/data` are deleted. See the Phase 2 entries of 29 Nov and DECISIONS.md.)
- ~~"Last seen (likely extracted or left)" markers~~ (done 29 Nov 2026 in the Inferred layer: "Reached an exit" and "Disappeared"). Still open: a heatmap of where humans were last seen (from quirk 9).
- Show times in Philippine time.
- Compare two dates or two groups side by side.
- Make the repo public (or share it with LILA) before submitting. It is private since 27 Nov 2026.
- Bigger map pictures (4096 px) if zooming in looks blurry.
- Load one day at a time (needs loading keyed by match, because of quirk 13).
- Retention research (Aryan, 28 Nov 2026, "we'll come to this later"): what makes players come back match after match, and what kills their motivation. Starting facts are in RAW_INSIGHTS.md, "Players who disappear mid-match".
- Code quality, not done in the clean-up because each can change behaviour or looks and needs its own visual check: merge the duplicated helpers (click-outside effects, sortable headers, the two saved-choices stores, the two player cards); move `Inferred.tsx`'s inline styles to CSS; replace `<img>` with `next/image`; merge the duplicated calendar blocks in `src/app/styles/`.
