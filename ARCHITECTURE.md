# Architecture

A web tool that lets a level designer see how players move, fight, loot and die on the three LILA BLACK maps. Live at https://afterlilablack.afteraryan.com. This page covers what it is built with, how data gets from the parquet files to the screen, how game coordinates are placed on the minimap, the assumptions made, and the main trade-offs.

## What it is built with and why

The design rule: build it the way it would run on a live game, not only on this 5-day sample. A live game produces millions of rows a day, so raw files never reach the browser and heavy counting happens once, when data arrives.

| Part | Choice | Why |
|---|---|---|
| Ingest | Python 3.13, pyarrow, pandas | Reads parquet natively. Every data quirk is fixed in one file (`pipeline/transform.py`) and the result is checked before loading. |
| Database | Postgres on Neon | Filters by map, date, match and rectangle are index lookups. Heatmaps are stored already counted. |
| API and website | Next.js 16, React 19, TypeScript, on Vercel | One project and one deploy for the API routes and the pages. Vercel's network caches API answers. |
| Drawing | HTML canvas | Thousands of routes and markers with pan and zoom stay smooth, which DOM or SVG elements would not. |
| Checks | pytest (31 tests), Vitest (177 tests), GitHub Actions, `scripts/check_api.py` | The pipeline, the shared logic and every API answer are checked against the cleaned data. |

## How data flows from the parquet files to the screen

```
player_data.zip -> extract -> transform -> validate -> Postgres -> API routes -> browser canvas
                   (pipeline/, runs once per delivery)             (src/app/api)  (src/components)
```

1. **Extract** (`pipeline/extract.py`): reads every parquet file straight from the zip. One file is one player in one match.
2. **Transform** (`pipeline/transform.py`): fixes the quirks listed below and builds clean tables: `matches`, `journeys` (one player in one match), `positions`, `events`, and heatmap cells counted per match and per day on a 256 by 256 grid. Every position is converted to minimap coordinates here, once.
3. **Validate and load** (`validate.py`, `load.py`): row counts and sums are checked, then everything is written to Postgres in one transaction. `infer.py` and `spawns.py` add what is worked out from the data (likely exits, players who disappear, spawn areas) in separate tables, so LILA's rows are never changed.
4. **API** (`src/app/api/`): the browser asks small questions and gets small answers: one heat grid, the markers of the layers that are switched on, routes in pages, one match for playback. Every route takes the same filter (map, dates, match, humans, bots, duration). Large answers are capped and say whether they are complete.
5. **Browser**: draws the minimap, routes, markers, heatmaps and playback on a canvas. When it already holds a complete answer, filters, hover and box select are worked out in the browser with no request. Answers are cached by Vercel for an hour and by the browser for a day under a data version that changes with each ingest.

## How game coordinates are mapped to the minimap

The game world is 3D: `x` and `z` are the ground, `y` is height. The minimap is a top-down picture, so only `x` and `z` are used. Each map has a `scale` (world units the picture covers edge to edge) and an origin (the world position of the picture's bottom-left corner), taken from LILA's README and kept in `pipeline/maps.json`:

| Map | scale | origin x | origin z |
|---|---|---|---|
| Ambrose Valley | 900 | -370 | -473 |
| Grand Rift | 581 | -290 | -290 |
| Lockdown | 1000 | -500 | -500 |

```
u = (x - origin_x) / scale          0 = left edge, 1 = right edge
v = 1 - (z - origin_z) / scale      0 = top edge,  1 = bottom edge
```

- **`v` is flipped** because world `z` grows towards the north, while a picture counts rows from the top.
- **Positions are stored as fractions, not pixels.** The README says the minimaps are 1024 px, but the files are 4320, 2160 and 9000 px. A fraction is correct at any size, so the website ships 2048 px WebP copies and the canvas multiplies `u` and `v` by whatever size it draws at, at any zoom.
- **Converted once, in the pipeline** (`pipeline/coords.py`), and stored beside the raw `x, y, z`. Heatmap cells use the same numbers: cell = `floor(u * 256)`.
- **Checked against LILA's own example**: on Ambrose Valley, `x = -301.45, z = -355.55` gives `u = 0.0762, v = 0.8695`, which is pixel (78, 890) of a 1024 px picture, as the README says. Tests also check the corners and that north is up (`pipeline/tests/test_coords.py`). On screen, routes follow the roads and buildings of all three maps.
- Grand Rift's picture is 2160 by 2158 px. It is stretched to a square, which moves a point by at most 0.1% of the map.

## Assumptions where the data was ambiguous

| What the data showed | How it is handled |
|---|---|
| The time column is typed as milliseconds, but holds Unix time in whole seconds. Read as milliseconds, every match would be on 21 Jan 1970 and last under a second. | Read as seconds. Time in a match is seconds since its first row. If the export is ever fixed to real milliseconds, the pipeline detects it and converts. |
| The README says a numeric user id is a bot. 17 files from 3 numeric ids contain human-style rows (Position and Loot). | The README rule is kept. These journeys are flagged and shown as "Bots with human-style rows". |
| The event column is stored as bytes. | Decoded to text in the pipeline. |
| One file is delivered twice in two day folders, and 3 files hold their whole content twice. | One copy is kept. If two copies differed, the ingest would stop. |
| Some loot and kill rows repeat exactly, up to 7 times in one second. | Kept as one event with a count, because several pickups in one second can be real. Repeated movement rows are dropped. |
| There is no extraction event. 339 of 781 human journeys have no death row. | The last position is drawn as "last seen". Whether the player extracted or left is an inference, kept in separate tables and labelled as inferred. |
| The day folder is the UTC date, and some matches cross midnight. | A match belongs to the date it started on, shown in Philippine time (UTC+8), where the game launched. |
| Positions arrive about every 5 seconds, with some long gaps. | Playback moves a player in a straight line between samples. Samples more than 60 seconds apart are not joined. |
| An event's coordinates are where the player who logged it stood. | A kill is drawn at the killer's position and a death at the victim's. |
| 779 of 796 matches have one human file, and only 52 have bot paths. | "All matches on this map" is the default view. A Match Data Score shows how complete each match's data is. |

## Major trade-offs

| Decision | Considered | Chosen, and why |
|---|---|---|
| Where the data lives | Static JSON files shipped with the site (enough for 89,000 rows) | Postgres behind an API. The browser's download stays small however much data exists. Cost: a database to run, and a slow first answer when it has been idle. |
| Heatmaps | Count from raw rows on every request | Counted once at ingest into grid cells. Any date range is a sum of small rows. Cost: detail is limited to a cell, so zooming in asks for sharper tiles of the area in view. |
| Large answers | Always send every route and marker | Capped, and the answer says "showing N of M". Above the cap, markers come grouped per cell and the traffic heatmap carries the rest. |
| Filtering | Ask the server on every change | Worked out in the browser when it already holds the complete answer; the server is asked only when an answer was cut short. Cost: two code paths, kept in step by one shared filter definition and tests. |
| Drawing | SVG or DOM elements, or a map library | Our own canvas view. Full control of grouping, hit tests and playback. Cost: more code to maintain. |
| Who is a bot | Reclassify by behaviour | The README rule, with the exceptions flagged. LILA's labels stay intact and nothing is silently rewritten. |
| Inferred facts (exits, disappearances, spawn areas) | Mix them into the event data | Separate tables with a rule and evidence for each, always labelled as inferred on screen. |

More detail: `DECISIONS.md` (decisions and rejected options), `docs/API.md` (the API contract), `PHASES.md` (the build log and every data quirk).
