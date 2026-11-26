# LILA BLACK player journey tool

A web tool for level designers to see how players move, fight, loot and die on the three LILA BLACK maps, built from 5 days of match telemetry (10 to 14 Feb 2026).

Status: the data pipeline, database and API are done and live. The map viewer is being built on top of them.

- Live URL: https://lila-player-journey-phi.vercel.app
- How it was designed and why: `ARCHITECTURE.md` (in progress)
- What the data showed about the game: `INSIGHTS.md` (in progress)

## How it works

```
parquet files  ->  ingest script  ->  Postgres  ->  API routes  ->  website
(LILA's zip)       (Python)           (Neon)        (Next.js)       (React)
```

1. **Ingest script** (`pipeline/`). Reads the raw files, fixes the quirks in the data, checks the result and loads it into the database. It runs once per delivery of data, not on every visit.
2. **Database** (Postgres on Neon). Holds matches, player journeys, movement samples, events, and heatmaps that are already counted.
3. **API** (`src/app/api/`). The browser never downloads the dataset. It asks small questions (one map, one date range, one match) and gets small answers.
4. **Website** (`src/app/`). Draws the minimap, paths, markers, heatmaps and playback.

## Tech stack

| Part | Choice |
|---|---|
| Ingest | Python 3.13, pyarrow, pandas, psycopg |
| Database | Postgres 18 on Neon (free plan, created through Vercel) |
| API and website | Next.js 16 (App Router), React 19, TypeScript |
| Hosting | Vercel |

## Setup

You need Node 20 or newer, Python 3.11 or newer and a Postgres database.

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
| `python -m pytest pipeline` | Tests for the coordinate conversion and for the cleaned sample. |
| `python -m scripts.check_api <base url>` | Compares every API answer with what the pipeline produced. |
| `npm run dev`, `npm run build`, `npm run lint` | The usual Next.js commands. |

## API

All endpoints are `GET` and return JSON. Positions are fractions of the minimap picture: `u` from 0 (left) to 1 (right), `v` from 0 (top) to 1 (bottom).

| Endpoint | Returns |
|---|---|
| `/api/meta` | The maps, the days that have data, when the data was loaded. |
| `/api/matches?map=&from=&to=&limit=&offset=` | Matches on a map in a date range, one page at a time. |
| `/api/matches/<id>` | One match: every player's path and every event, for playback. |
| `/api/heatmap?map=&layer=&actor=&from=&to=` | A grid of counts. Layers: traffic, kills, deaths, storm, loot, last_seen. |
| `/api/events?map=&markers=&actor=&from=&to=&limit=` | Event markers across matches. Markers: kill, death, storm, loot. |
| `/api/paths?map=&actor=&from=&to=&limit=` | Paths of many players on a map, newest first. |

## Where things are

```
pipeline/
  extract.py      read the raw parquet files from the zip
  transform.py    every data quirk is handled here, one function each
  validate.py     checks that stop the load if the data cannot be trusted
  load.py         write to Postgres in one transaction
  schema.sql      the database tables
  coords.py       game coordinates to minimap coordinates
  maps.json       scale and origin of each map
  tests/          automated tests
scripts/
  check_api.py    end-to-end check of the live API
src/app/api/      the API routes
src/lib/          shared code (event grouping, database access, request checks)
public/maps/      web-sized minimap pictures
data/raw/         the zip LILA provided, untouched
PHASES.md         the build log: what was done in each phase and what was learned
```
