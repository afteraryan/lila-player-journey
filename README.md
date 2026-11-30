# LILA BLACK player journey tool

**Live tool: [https://afterlilablack.afteraryan.com](https://afterlilablack.afteraryan.com)**

A web tool for level designers to see how players move, fight, loot and die on the three LILA BLACK maps (Ambrose Valley, Grand Rift and Lockdown), built from 5 days of match telemetry (10 to 14 Feb 2026).

Built by Aryan Saxena as the assignment for the Product Engineer role at LILA Games.

## The documents to read

- `ARCHITECTURE.md`: what it is built with and why, how data flows from the parquet files to the screen, how game coordinates are mapped to the minimap, the assumptions made where the data was ambiguous, and the major trade-offs.
- `INSIGHTS.md`: three insights about the game, each with its evidence and what a level designer could do about it: early loot and a second match (and where players spawn on Ambrose Valley), why Lockdown gives the least loot, and the three spawn points and one compound where most unfair kills happen.

For the curious:

- `DECISIONS.md`: every decision, with the options that lost and why.
- `docs/API.md`: the API contract (parameters, answer shapes, caps).

## What you can do in the tool

The left rail lists the pages: **Map** and **Heatmaps** (under Maps), **Matches** (under Match data) and **Users** (under Player data). The site opens on the Map page. On every page, **Search** at the top right (or Ctrl + K) finds a match by its ID or its map's name and opens it.

### How humans, bots and events are drawn on the maps

The Map page and a match page both use these. The Users page colours journeys by group instead (see below).

- **Humans** are yellow: solid yellow routes and a yellow person icon.
- **Bots** are purple: dashed purple routes and a purple robot icon.
- **Event markers**: a red crosshair for a kill, a white skull for a death, a blue lightning bolt for a death in the storm, a green chest for a loot pickup. A kill, death or loot marker has a yellow edge when a human logged it and a purple edge when a bot did.
- **Inferred things** (worked out from the data, not logged by the game) are drawn hollow inside a dashed ring, so they never read as a logged event. Exit zones are dashed orange rings.

### Map page: every journey of a map, layer by layer

- **Pick the map, dates and matches.** Click the map card at the top of the side panel to open **Map and matches**. Choose the map (Ambrose Valley, Grand Rift or Lockdown), the dates in the **Date** field, and ranges of **Duration**, **Humans** and **Bots** (each slider shows how many matches fall in each step). The list below shows the matches that fit; untick any to leave them out, or click a row to show that match alone. **Reset filters** undoes it all, **Apply** shows it. The card then says how many of the map's matches are shown and from which dates. The Heatmaps page uses the same choice.
- **Turn layers on and off** in the side panel, each with its count for the chosen matches: **Spawn** (Human spawns, Bot spawns: the first position logged), **Kills** (Kills by humans, Kills by bots), **Deaths** (Human deaths, Bot deaths, Storm deaths), **Loot** (Loot by humans, Loot by bots), **Last seen** (Humans last seen, Bots last seen: where a journey ends with no death logged) and **Routes** (Human routes, Bot routes). The heading of a category ticks all of it at once.
- **Inferred group** (dashed orange box at the bottom of the panel, with one switch for all of it): Human spawn areas, Bot spawn areas, Exit zones, Reached an exit, Disappeared, Likely fall deaths, Bots with human-style rows, and Killed and died in the same moment. Pointing at an inferred marker says what it is, the numbers behind it and how sure it is (Sure, Likely or Our assumption). Untick **Inferred** to see only LILA's data.
- **Spawn areas** are circles where routes begin, labelled H1, H2 and so on for humans and with a dashed edge for bots. Pointing at one says how many routes began there.
- **Zoom and pan** with the mouse wheel and drag, or the + and - buttons and Fit at the bottom right (keys + , - and Home). Zoomed out, busy places are one icon with a count; click it to zoom in on that place. Zoomed in, every event has its own marker.
- **Point at anything** for a tip: which layer it is, and for a player's marker or route, the match and the moment.
- **Click a route or a marker to select that player.** Their whole journey is drawn on top and everything else fades. A card opens with the day, start time, match, kills and loot, and every event of the journey minute by minute (First seen, Kill, Death, Death in the storm, Loot, Last seen). Click the other player of a fight in the card to switch to their route. **Open in Live Map** (top of the card) plays this match from that moment, following this player. Esc or a click on empty ground lets go.
- **Box select**: pick **Rectangle select** in the floating toolbar (or press R) and drag a box. The **Selected area** card gives its size in metres and, for each event layer, the count inside the box and how many times denser it is than the map as a whole (**vs. avg**). The player card opens on the first player the box selects, and its arrows step through all of them.
- **Measure tool**: pick **Measure distance** (or press M), click to add points, Enter to finish, Backspace to undo the last point. The distance shows in metres (km above 1,000 m).
- The line at the bottom of the map says how many matches the data is from, and says so when a layer is shown as counts per place or was cut short.

### Heatmaps page: where kills, deaths, loot and traffic concentrate

- Six heatmaps in the side panel: **Combat** (Kill Locations, Death Locations, Storm Deaths), **Loot** (Loot Pickups) and **Movement** (Human Traffic, Bot Traffic: where position samples pile up). Each has its own link, for example `/heatmaps/kill-locations`.
- The same map card and **Map and matches** filter as the Map page, so a heatmap can show one map, some dates or a single match.
- **Heat detail on zoom**: when you zoom in, the heat for the part of the map on screen is drawn again from a finer grid, up to 16 times finer than the whole-map grid.
- Point at the map: a grid around the cursor shows one cell and its count, and the count per match.
- **Box select** works here too: the Selected area card lists all six heatmaps with their count per match inside the box and **vs. avg**.

### Matches page: find a match

- A table of every match on every map: **Started** (date and time, Philippine time), **Match** ID, **Map**, **Duration**, **Humans**, **Bots**, **Players** and **Match Data Score**. Click any heading to sort.
- Filters above the table: the **Date** field, **Search matches by ID**, a map menu (**All maps** or some of them) and a Match Data Score band (Any score, Score 30% or more, Score 10% to 29%, Score under 10%).
- Point at the Match Data Score heading to see how the score is worked out. Click a row to open the match.

### A match page: replay one match

The header shows the map, the match ID, the date, start time, duration, humans, bots and the Match Data Score. The arrows step to the previous or next match on the same map. **Open in Map** shows this match alone on the Map page with the selected player chosen. **Copy ID** and **Share** copy the ID or the link. **Search players** picks a player by name.

**Live Map tab** (the default): the match plays on the minimap.

- **Playback** under the map: Go to the start, back 5 seconds, **Play** or pause, forward 5 seconds, the time, and the speed with - and + (0.5×, 1×, 2×, 4×, 8×, 16×).
- **Timeline**: click or drag along it to scrub to any moment. Its row shows every kill, death, storm death and loot pickup as an icon at its moment; point at an icon to see who did what.
- **Players** (left of the timeline): pick players to give each one their own timeline row with their route, and show only them on the map.
- On the map: players move as person or robot icons with their names; after a death they turn into a skull or a storm icon. Kill, death and loot markers stay for 20 seconds after they happen. A short line goes from shooter to victim at each kill. The chips at the top left show the match time and how many players are alive. A kill feed lists the latest kills.
- **Click a player** to open their card: kills, loot and distance so far against the whole match, the events with a click to jump to each one, **Track player** (the camera follows them), **Focus** (only this player on the map and the timeline), previous and next player, and **Open in Map**.
- **Viewer settings** (gear button): speed, Track player, Player names, Bots, Event markers, Player trail, Shooting lines, and the list of **Keyboard shortcuts** (Space to play, arrows to seek and change speed, F for fullscreen, comma and full stop for the previous and next player).

**Maps tab**: the whole match at once, one layer at a time: **Human Routes**, **Bot Routes** (each with first and last positions and how each journey ended), **Kills**, **Deaths** and **Loot Pickups**, with a legend under the map.

### Users page: compare players across all their matches

- A table of every human player over every map: **Journeys** (one block per match, oldest first, coloured by how it ended), Matches, Days, kills, Avg time, Avg loot, loot, First seen, Last seen, how journeys ended (killed by a bot, killed by a player, died in the storm, and, inferred: fell, extracted, dropped off) and matches per map. Click a heading to sort, drag it to move the column, drag its edge to resize.
- **Query builder** above the table: **+ Filter** adds a condition such as "Matches ≥ 2" or "Map played Lockdown"; join conditions with **and** or **or**, and **+ Group** adds a group with its own and / or. **Clear filters** removes them.
- **Select users** with the tick boxes (or a click on the row). Their journeys are drawn on the map on the right, in light grey. Open **Compare** and click the **A** (turquoise) or **B** (pink) chip to put the selected users in that group, to compare two sets of players on the same map. The **eye** menu shows all users, or only the selected ones, group A or group B, always within the filters.
- The bar over the map: which map, **All**, **First** or **Last** match of each user, the Kills, Deaths and Loot markers, and the journey card. Click a user's ID or a block in the strip to open that journey's card.
- The **summary bar** at the bottom of the table gives one figure per column over the users in the list; click a cell to choose it (Sum, Average, Median, Min, Max, Range, Standard deviation, or Earliest and Latest for dates).
- The address always holds the view, and **Share view** copies it: a link that opens the Users page with the same filters, groups, selection, sort, map, summaries and journey card. A link with a filter and no selection selects the users the filter leaves and opens the card on the first one.

### Match Data Score: how complete each match is in the data

Most matches in the export have one player file out of a lobby of about 50. The Match Data Score (0% to 100%) says how much of a full match is there, so a level designer knows which matches are worth replaying. It is a column and a filter on the Matches page and is in each match page's header. The formula is below under "How the Match Data Score is worked out".

## How it works

```
parquet files  ->  ingest script  ->  Postgres  ->  API routes  ->  website
(LILA's zip)       (Python)           (Neon)        (Next.js)       (React)
```

1. **Ingest script** (`pipeline/`). Reads the raw files, fixes the quirks in the data, checks the result and loads it into the database. It runs once per delivery of data, not on every visit.
2. **Database** (Postgres on Neon). Holds matches, player journeys, movement samples, events, heatmaps that are already counted (per day and per match), spawn areas and the inferred layer.
3. **API** (`src/app/api/`). The browser never downloads the dataset. It asks small questions (one map, one date range, one match) and gets small answers.
4. **Website** (`src/app/`, `src/components/`). Draws the minimap, paths, markers, heatmaps and playback on HTML canvas. It asks for the slice a view needs: the Map page asks for each layer only while that layer is on, a heatmap is one grid of counts, a match page asks for its one match, the Users page asks for the users table and every human journey once, then only the selected users' journeys on the map shown. When an answer for a whole map is complete, filters are applied in the browser with no further request; when an answer was cut short by a cap, the server is asked again with the filter (see `DECISIONS.md` and `docs/API.md`).

No data file is shipped with the website: everything comes from the API.

## Tech stack

| Part | Choice |
|---|---|
| Ingest | Python 3.13, pyarrow, pandas, psycopg, Pillow (minimap pictures) |
| Database | Postgres 18 on Neon (free plan, created through Vercel) |
| API and website | Next.js 16 (App Router), React 19, TypeScript, HTML canvas |
| Hosting | Vercel |

## Setup

You need Node 20 or newer, Python 3.11 or newer (CI runs 3.13) and a Postgres database.

The data LILA provided is in this repo at `data/raw/player_data.zip`, exactly as delivered (parquet files, minimaps and LILA's README). It stays zipped: the scripts read it in place.

**macOS and Linux**

```bash
npm install                                         # website and API
python3 -m venv .venv                               # ingest script
.venv/bin/pip install -r pipeline/requirements.txt
cp .env.example .env.local                          # then fill in the database address

.venv/bin/python -m pipeline.build_maps --source data/raw/player_data.zip   # web-sized minimaps
.venv/bin/python -m pipeline.ingest --source data/raw/player_data.zip       # clean, check, load

npm run dev                                         # http://localhost:3000
```

**Windows (PowerShell)**

```powershell
npm install
python -m venv .venv
.venv\Scripts\pip install -r pipeline\requirements.txt
Copy-Item .env.example .env.local                   # then fill in the database address

.venv\Scripts\python -m pipeline.build_maps --source data\raw\player_data.zip
.venv\Scripts\python -m pipeline.ingest --source data\raw\player_data.zip

npm run dev
```

The web-sized minimaps are already committed in `public/maps/`; `build_maps` writes them again from the zip.

## Environment variables

| Name | Used by | What it is |
|---|---|---|
| `DATABASE_URL` | API | Postgres connection string (pooled). |
| `DATABASE_URL_UNPOOLED` | Ingest script | Direct connection string. Falls back to `DATABASE_URL` if not set. |

`.env.example` lists both. On Vercel both are set by the Neon integration, and `vercel env pull` writes them to `.env.local`. The ingest script reads them from the environment or from `.env.local`.

## Commands

| Command | What it does |
|---|---|
| `python -m pipeline.ingest --source <zip> --dry-run` | Clean and check the data without touching the database. |
| `python -m pipeline.ingest --source <zip>` | Clean, check and load. Safe to run again: it replaces the days in the delivery. The load also writes the per-match heat, spawn areas (`pipeline/spawns.py`) and the inferred layer (`pipeline/infer.py`), in the same transaction. |
| `python -m pipeline.infer --source <zip> [--out <folder>]` | Works out the inferred layer and prints a summary; with `--out`, also writes `inferred_<Map>.json` files there. The database load runs it by itself. |
| `python -m pytest pipeline` | Tests for the coordinate conversion, the cleaned sample, the inferred layer and the spawn areas. All but the coordinate tests need `data/raw/player_data.zip` and skip themselves without it. |
| `python -m scripts.check_api <base url>` | Compares every API answer with what the pipeline produced. |
| `npm run dev`, `npm run build`, `npm run start`, `npm run lint` | The usual Next.js commands. |
| `npm run typecheck` | Type check the website. It first runs `next typegen`, which writes the route types the code uses. |
| `npm test` | Run the website's tests once ([Vitest](https://vitest.dev), in Node, no database or browser). They check the plain TypeScript in `src/lib` (the shared filter and canonical query, the user query, the tab's memory of API answers, caching headers, heat sums, playback, the shaping of API answers, marker grouping) and sit in `__tests__` folders next to that code. React components are not tested. |
| `npm run test:watch` | The same tests, run again on every change. |

Use `.venv/bin/python` (macOS, Linux) or `.venv\Scripts\python` (Windows) for the Python commands.

## Checks that run on every pull request

GitHub Actions (`.github/workflows/ci.yml`) runs two jobs on every pull request and on every push to `main`. Neither needs a secret or a database.

| Job | What it runs |
|---|---|
| Website | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` |
| Pipeline | `pip install -r pipeline/requirements.txt`, then `python -m pytest pipeline -ra` on the committed `data/raw/player_data.zip` |

To run the same checks on your machine:

```bash
npm ci && npm run lint && npm run typecheck && npm test && npm run build
.venv/bin/python -m pytest pipeline -ra      # .venv\Scripts\python on Windows
```

`python -m scripts.check_api <base url>` is not part of CI: it needs a running site and a loaded database.

## API

The full contract (parameters and answer shapes) is in `docs/API.md`. In short: every data route takes the same match filter in the query string (`map`, and optionally `match`, `days`, `humans`, `bots`, `dur`, `excl`), built in its one canonical form by `canonicalQuery` in `src/lib/filter.ts` so equal questions hit Vercel's cache. Positions are whole numbers 0 to 10000 on the minimap. Every list that can be cut short says `total` and `complete`. Very long `excl` lists go in a POST with the same parameters as JSON.

| Endpoint | Returns |
|---|---|
| `/api/meta` | The maps, their dates, the data version (put it in URLs as `v=`). |
| `/api/matches?map=` | Every match of a map with its Match Data Score parts, as compact rows. |
| `/api/matches/<id>` | One match for playback: routes split into segments, events, score parts, inferred items. |
| `/api/heatmap?map=&layers=` | One or several heat grids, following the filter (per-day counts, or per-match counts when a match-level filter is on). |
| `/api/heatmap/tile?map=&layer=&level=&x=&y=` | One tile of a sharper heat grid, for the part of the map the Heatmaps page is zoomed into. |
| `/api/events?map=&groups=&actor=` | Kills, deaths, storm deaths and loot; optional rectangle; grouped per cell above a cap. |
| `/api/journeys?map=` | One summary row per journey: first, last and end positions, died, user id. |
| `/api/paths?map=&limit=&offset=` | Routes in pages, in segments with sample times. |
| `/api/box?map=&u0=&v0=&u1=&v1=&layers=` | The players a box on the Map page selects. |
| `/api/spawns?map=` | Spawn areas. |
| `/api/inferences?map=&types=` | The inferred layer: rules, exit zones and items with evidence. |
| `/api/counts?map=` | Per match, the count of every Map page layer, so the layer counts follow the filters with no request. |
| `/api/users` | The users table: one row per human user over every map (matches, days, kills, loot, how their journeys ended, time in matches, matches per map). |
| `/api/users/journeys` | Every human journey, oldest first: user, match, map, how it ended, seconds, kills, loot. |
| `pick=` on paths, journeys, events | Only the chosen journeys (`e325a53a.0,...`), for drawing a user's journeys from many matches in the Map page's shapes. |

## How the Match Data Score is worked out

The export is a sample: most matches have one player file out of a lobby of about 50. The Match Data Score tells a level designer how much of a full match is in the data, from 0% to 100%.

```
score = 75% x (player files / 50) + 25% x (share of fights seen by both sides)
```

- **Player files**: humans plus bots with a file. A full match has 50 (10 humans, 40 bots, as LILA's README says).
- **Fights seen by both sides**: of the kills and deaths a human logged, how many the other player's file also logged, at most 2 seconds apart. Bot-on-bot fights do not count. A match with no human fight uses the player files share for both parts.
- Player files weigh more because a fight can only be seen by both sides when the other player has a file.
- The best match in the data scores 48%; most matches score about 2% (one file).

The pipeline counts the three numbers per match (`match_score_parts` in `pipeline/transform.py`, columns `files`, `fights`, `both_logged` of `matches`), `/api/matches` serves them, and the website works out the score (`scoreOf` in `src/lib/data.ts`). They are counted again on every load of the data, so they cannot go out of step with it.

## The inferred layer is kept apart from LILA's data

LILA's rows are never changed. Everything worked out from them that the data does not say directly is made by `pipeline/infer.py`, loaded into its own tables (`inference_rules`, `exit_zones`, `inferences`, `inference_counts`) and served by `/api/inferences` and `/api/matches/<id>`. Each item points at a journey by its real ids and carries a confidence (`sure`, `likely` or `assumption`), the numbers behind it and one plain sentence. The fields are in `docs/API.md`. On the Map page it has its own style and its own switch, and on the Users page the inferred endings say "inferred, not logged".

| Type | What it means | How sure |
|---|---|---|
| `exit_zone` | A spot where at least 3 surviving humans end. 4 or more journeys on 2 or more days is a likely exit, otherwise a possible exit. | likely or assumption |
| `extracted` | A human with no death who ends within 8 units of an exit zone. | as the zone |
| `disappeared` | A human with no death who ends away from every exit zone. | likely |
| `likely_fall_death` | A disappeared human whose last position is 8 or more units lower than the one before, within 10 seconds. Each journey gets only one of these three outcomes. | assumption |
| `kill_and_died_same_moment` | A `Kill` and a `Killed` in the same second: a self-kill or a trade with a human who has no file. | sure |
| `human_like_bot` | A numeric (bot) id whose file has `Position` or `Loot` rows. | sure |
| `untracked_opponent` | A human kill or death whose other side has no file in the data. | likely for bots, sure for humans |

Every human journey is exactly one of: died (in LILA's data), `extracted`, `disappeared` or `likely_fall_death`; the script stops without writing if that does not add up. The thresholds are named constants at the top of `infer.py`, and `pipeline/tests/test_inferred_layer.py` checks the counts on the sample.

## Where things are

```
pipeline/
  ingest.py       the one command that runs every step below and loads the database
  extract.py      read the raw parquet files from the zip
  transform.py    every data quirk is handled here, one function each
  validate.py     checks that stop the load if the data cannot be trusted
  infer.py        the inferred layer: exits, outcomes, falls, untracked opponents
  spawns.py       spawn areas, grouped from first positions
  load.py         write to Postgres in one transaction
  build_maps.py   web-sized copies of the minimap pictures
  config.py       shared constants and the map configuration
  coords.py       game coordinates to minimap coordinates
  maps.json       scale and origin of each map
  schema.sql      the database tables
  tests/          pytest tests (coordinates, the cleaned sample, the inferred layer, spawn areas)
scripts/
  check_api.py    end-to-end check of a running site's API against the pipeline
src/app/          the pages: map, heatmaps, matches (and each match's tabs), users
src/app/api/      the API routes
src/app/globals.css   imports the stylesheets in src/app/styles/ in a fixed order
src/app/styles/   the site's CSS, one file per area, numbered in the order they must load
src/components/   the pages' parts; useApi.ts and useMapLayers.ts ask the API
  map/            parts of the Map page (layer panel, hover tip, status, geometry, layer data)
  users/          parts of the Users page (table columns and rows, summary bar, map toolbar, drawing, colours)
  live/           parts of a match's Live Map (timeline, play controls, player picker, settings, drawing)
  match/          parts of the match page (headline, tabs, Maps tab, player search)
  picker/         parts of the map picker (date field, range rows)
src/lib/          shared code (the shared filter, the API client, map drawing, the user query)
src/lib/server/   server-only code (database access, request checks, cache headers)
src/lib/__tests__/, src/lib/server/__tests__/   Vitest tests for the code beside them
public/maps/      web-sized minimap pictures (the only files the website ships)
docs/API.md       the API contract
data/raw/         the zip LILA provided, untouched
.github/workflows/ci.yml   the checks that run on every pull request
ARCHITECTURE.md   stack, data flow, coordinate mapping, assumptions, trade-offs
INSIGHTS.md       three insights about the game, with evidence
DECISIONS.md      what was decided, by whom, and why the other options lost
PHASES.md         the work in phases: what each phase holds and its status
REVIEWS.md        reviews of the tool against LILA's checklist
```
