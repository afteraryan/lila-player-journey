# Architecture

A browser tool for level designers to see how players move, fight, loot and die on the LILA BLACK maps.

## What it is built with and why

The sample is 5 days of data and could be shipped to the browser whole. Over a month of a live game it gets far too large for that, so the data lives in a Postgres database on a server and the browser asks for only the part a view needs.

- **Python ingest (pyarrow, pandas):** the standard tools for parquet. The data is cleaned once, when it arrives, not on every visit.
- **Next.js, React, TypeScript on Vercel:** the API and the website are one codebase and share the same filter code, and a public link needs no server to manage.
- **HTML canvas:** thousands of routes and markers stay smooth under pan and zoom.

## How data flows from the parquet files to the screen

1. **The zip** holds one parquet file per player per match, in a folder per day.
2. **Clean and load** (`pipeline/`, once per delivery): the files are read from the zip, the quirks listed under assumptions are fixed, positions are converted to minimap coordinates, heatmaps are counted on a grid, and the result is checked and written to Postgres.
3. **API** (`src/app/api/`): reads Postgres and gives small answers, such as one heat grid, the markers of the layers that are on, or one match for playback.
4. **Browser** (`src/components/`): draws the minimap, routes, markers and heat on a canvas.

## How game coordinates are mapped to the minimap

Only world `x` and `z` are used (`y` is height). Each map's `scale` and origin come from LILA's README. A position becomes a fraction of the picture, from 0 to 1:

```
u = (x - origin_x) / scale          0 = left edge, 1 = right edge
v = 1 - (z - origin_z) / scale      0 = top edge,  1 = bottom edge
```

- **Why `1 -` in `v`:** in the game a bigger `z` is further north, but a picture counts its rows from the top down. Without the flip, north would be drawn at the bottom.
- **Why fractions and not pixels:** the README says the minimaps are 1024 px, the real files are 4320, 2160 and 9000 px. A fraction is right at any size.
- **Checked against LILA's example:** on Ambrose Valley, `x = -301.45, z = -355.55` gives pixel (78, 890) of a 1024 px picture, as the README says.

## Assumptions where the data was ambiguous

- **Time** is typed as milliseconds but holds Unix seconds, so it is read as seconds.
- **Bots:** 17 files from numeric ids contain human-style rows.
- **Repeats:** a file delivered twice is kept once; loot or kill rows repeated within a second become one event with a count.
- **Where an event is drawn:** an event's coordinates are where the player who logged it stood, so a kill marker sits at the killer and a death marker at the victim.
- **Dates:** day folders are UTC. A match belongs to the day it started, shown in Philippine time, because LILA's email says the game is in tech launch in the Philippines.
- **Spawn areas, extraction points and fall deaths are not logged.** They are worked out from positions: where journeys begin, the few fixed spots where surviving players stop, and journeys that end right after a fall. They are stored apart from LILA's rows and labelled as inferred.

## Major trade-offs

| Decision | Alternative considered | Chosen, and why |
|---|---|---|
| Where data lives | Static JSON files in the browser | Postgres behind an API: downloads stay small at any data size. Cost: a database to run. |
| Heatmaps | Count raw rows per request | Counted at ingest, so any date range is a sum of cells; sharper tiles load on zoom. |
| Filtering | Ask the server every time | Done in the browser when the answer is complete. Cost: two code paths, kept in step by tests. |
