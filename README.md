# LILA BLACK player journey tool

A web tool for level designers to see how players move, fight, loot and die on the three LILA BLACK maps, built from 5 days of match telemetry (10 to 14 Feb 2026).

Status: the data pipeline, database and API are done and live, and every page of the website reads from the API (since 29 Nov 2026). No data file is shipped with the website.

- Live URL: https://afterlilablack.afteraryan.com
- How it was designed and why: `ARCHITECTURE.md` (one page), with every decision and the options that lost in `DECISIONS.md`
- What the data showed about the game: `INSIGHTS.md` (three insights, not written yet) and `RAW_INSIGHTS.md` (the working notes behind them)

## How it works

```
parquet files  ->  ingest script  ->  Postgres  ->  API routes  ->  website
(LILA's zip)       (Python)           (Neon)        (Next.js)       (React)
```

1. **Ingest script** (`pipeline/`). Reads the raw files, fixes the quirks in the data, checks the result and loads it into the database. It runs once per delivery of data, not on every visit.
2. **Database** (Postgres on Neon). Holds matches, player journeys, movement samples, events, heatmaps that are already counted (per day and per match), spawn areas and the inferred layer.
3. **API** (`src/app/api/`). The browser never downloads the dataset. It asks small questions (one map, one date range, one match) and gets small answers.
4. **Website** (`src/app/`, `src/components/`). Draws the minimap, paths, markers, heatmaps and playback. It asks for the slice a view needs: the Map page asks for each layer only while that layer is on, a heatmap is one grid of counts, a match page asks for its one match, the Users page asks for the users table and every human journey once, then only the ticked users' journeys on the map shown. When an answer for a whole map is complete, filters are applied in the browser with no further request; when an answer was cut short by a cap, the server is asked again with the filter (see `DECISIONS.md` and `docs/API.md`).

## Tech stack

| Part | Choice |
|---|---|
| Ingest | Python 3.13, pyarrow, pandas, psycopg |
| Database | Postgres 18 on Neon (free plan, created through Vercel) |
| API and website | Next.js 16 (App Router), React 19, TypeScript |
| Hosting | Vercel |

## Setup

You need Node 20 or newer, Python 3.11 or newer (developed and tested in CI on 3.13) and a Postgres database.

```bash
# 1. website and API
npm install

# 2. ingest script
python -m venv .venv
.venv/Scripts/pip install -r pipeline/requirements.txt     # Windows
# .venv/bin/pip install -r pipeline/requirements.txt       # macOS, Linux

# 3. environment variables
cp .env.example .env.local      # then fill in the database address
```

The data LILA provided is in this repo at `data/raw/player_data.zip`, exactly as delivered (parquet files, minimaps and LILA's README). It stays zipped: the scripts read it in place.

```bash
# 4. load the data (use .venv/bin/python on macOS and Linux)
.venv/Scripts/python -m pipeline.build_maps --source data/raw/player_data.zip   # web-sized minimaps
.venv/Scripts/python -m pipeline.ingest --source data/raw/player_data.zip       # clean, check, load

# 5. run
npm run dev
```

## Environment variables

| Name | Used by | What it is |
|---|---|---|
| `DATABASE_URL` | API | Postgres connection string (pooled). |
| `DATABASE_URL_UNPOOLED` | Ingest script | Direct connection string. Falls back to `DATABASE_URL` if not set. |

On Vercel both are set automatically by the Neon integration. `vercel env pull` writes them to `.env.local`.

## Commands

| Command | What it does |
|---|---|
| `python -m pipeline.ingest --source <zip> --dry-run` | Clean and check the data without touching the database. |
| `python -m pipeline.ingest --source <zip>` | Clean, check and load. Safe to run again: it replaces the days in the delivery. |
| | The load also writes the per-match heat, spawn areas (`pipeline/spawns.py`) and the inferred layer (`pipeline/infer.py`), in the same transaction. |
| `python -m pytest pipeline` | Tests for the coordinate conversion, the cleaned sample, the inferred layer and the spawn areas. All but the coordinate tests need `data/raw/player_data.zip` and skip themselves without it. |
| `python -m pipeline.infer --source <zip> [--out <folder>]` | Works out the inferred layer and prints a summary; with `--out`, also writes `inferred_<Map>.json` files there. The database load (`pipeline.ingest`) runs it by itself. |
| `python -m scripts.check_api <base url>` | Compares every API answer with what the pipeline produced. |
| `npm run dev`, `npm run build`, `npm run lint` | The usual Next.js commands. |
| `npm run typecheck` | Type check the website. It first runs `next typegen`, which writes the route types the code uses. |
| `npm test` | Run the website's tests once ([Vitest](https://vitest.dev), in Node, no database or browser). They check the plain TypeScript in `src/lib` (the shared filter and canonical query, the user query, the tab's memory of API answers, caching headers, heat sums, playback, the shaping of API answers, marker grouping) and sit in `__tests__` folders next to that code. React components are not tested. |
| `npm run test:watch` | The same tests, run again on every change. |

## Checks that run on every pull request

GitHub Actions (`.github/workflows/ci.yml`) runs two jobs on every pull request and on every push to `main`. Neither needs a secret or a database.

| Job | What it runs |
|---|---|
| Website | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` |
| Pipeline | `pip install -r pipeline/requirements.txt`, then `python -m pytest pipeline -ra` on the committed `data/raw/player_data.zip` |

To run the same checks on your machine:

```bash
npm ci && npm run lint && npm run typecheck && npm test && npm run build
.venv/Scripts/python -m pytest pipeline -ra      # .venv/bin/python on macOS and Linux
```

`python -m scripts.check_api <base url>` is not part of CI: it needs a running site and a loaded database.

## Match Data Score

The export is a sample: most matches have one player file out of a lobby of about 50. The Match Data Score tells a level designer how much of a full match is in the data, from 0% to 100%.

```
score = 75% x (player files / 50) + 25% x (share of fights seen by both sides)
```

- **Player files**: humans plus bots with a file. A full match has 50 (10 humans, 40 bots, as LILA's README says).
- **Fights seen by both sides**: of the kills and deaths a human logged, how many the other player's file also logged, at most 2 seconds apart. Bot-on-bot fights do not count. A match with no human fight uses the player files share for both parts.
- Player files weigh more because a fight can only be seen by both sides when the other player has a file.
- The best match in the data scores 48%; most matches score about 2% (one file).

Where it shows: a sortable column and a filter on the Matches page (hover the column heading for the formula), and the match page header.

The pipeline counts the three numbers per match (`match_score_parts` in `pipeline/transform.py`, columns `files`, `fights`, `both_logged` of `matches`), `/api/matches` serves them, and the website works out the score (`scoreOf` in `src/lib/data.ts`). They are counted again on every load of the data, so they cannot go out of step with it.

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

## The inferred layer is kept apart from LILA's data

LILA's rows are never changed. Everything we worked out from them, and that the data
does not say directly, is made by `pipeline/infer.py`, loaded by the ingest into its own
tables (`inference_rules`, `exit_zones`, `inferences`, `inference_counts`) and served by
`/api/inferences` and `/api/matches/<id>`. The Map page can show these in their own
style, explain them on hover, or hide them all to show only LILA's data.

### What it holds

- `rules`: for each type, a plain name, one or two sentences on how it is worked out,
  and how sure we are: `sure` (a plain fact of the rows), `likely` or `assumption`.
- `zones`: the exit zones of the map, with centre, number of journeys, median minute,
  days used and spread.
- `items`: one entry per inferred thing. Each one points at a journey by real ids, not
  by a position in a file: `match_id` is the match UUID (without the `.nakama-0`
  suffix, as in the clean tables), `user_id` is the player (a UUID for a human, a
  number string for a bot) and `j` is the journey number. `(match_id, j)` is the key of
  a journey in the clean tables and the database `journeys` table. `t` is seconds into
  the match and `u`, `v` are the minimap position times 10000, as the API serves every
  position. `evidence` holds the numbers behind the item and `text` says it in one
  sentence.
- `counts`: totals per type, for a summary line.

`infer.py` reads only the clean tables. The tests check that every item's `(match_id, j)`
is a journey of the same map in the clean journeys with the same `user_id`, and that every
outcome sits at the journey's last movement sample.

### The types

| Type | What it means | How sure |
|---|---|---|
| `exit_zone` (in `zones`) | A spot where at least 3 surviving humans end. 4 or more journeys on 2 or more days is a likely exit, otherwise a possible exit. | likely or assumption |
| `extracted` | A human with no death who ends within 8 units of an exit zone. | as the zone |
| `disappeared` | A human with no death who ends away from every exit zone. | likely |
| `likely_fall_death` | A disappeared human whose last position is 8 or more units lower than the one before, within 10 seconds. Each journey gets only one of these three outcomes. | assumption |
| `kill_and_died_same_moment` | A `Kill` and a `Killed` in the same second: a self-kill or a trade with a human who has no file. | sure |
| `human_like_bot` | A numeric (bot) id whose file has `Position` or `Loot` rows. | sure |
| `untracked_opponent` | A human kill or death whose other side has no file in the data. | likely for bots, sure for humans |

Every human journey is exactly one of: died (in LILA's data), `extracted`, `disappeared`
or `likely_fall_death`. The script stops without writing if that does not add up. The
thresholds are named constants at the top of `infer.py`, and
`pipeline/tests/test_inferred_layer.py` checks the counts on the Feb 2026 sample. Spawn
areas are made by `pipeline/spawns.py` in the same load and served by `/api/spawns`.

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
  users/          parts of the Users page (table columns and rows, map toolbar, drawing, colours)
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
PHASES.md         the build log: what was done in each phase and what was learned
ARCHITECTURE.md   one page: stack, data flow, coordinate mapping, assumptions, trade-offs
DECISIONS.md      what was decided, by whom, and why the other options lost
INSIGHTS.md       three insights about the game (not written yet)
RAW_INSIGHTS.md   working notes on what the data shows about the game
REVIEWS.md        reviews of the build against LILA's checklist
```
