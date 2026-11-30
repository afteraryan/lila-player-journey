# Architecture

A browser tool for level designers to see how players move, fight, loot and die on the LILA BLACK maps: https://afterlilablack.afteraryan.com. Built as it would run on a live game: raw files never reach the browser, and heavy counting happens once, at ingest.

## What it is built with and why

- **Python ingest (pyarrow, pandas):** reads parquet natively; every data quirk is fixed and checked in one place.
- **Postgres on Neon:** filters by map, date, match and area are index lookups; heatmaps are stored already counted.
- **Next.js, React, TypeScript on Vercel:** API and pages are one deploy, and Vercel caches API answers.
- **HTML canvas:** thousands of routes and markers stay smooth under pan and zoom.

## How data flows from the parquet files to the screen

1. **Ingest** (`pipeline/`, once per delivery) reads each file (one player in one match), fixes the quirks below, converts positions to minimap coordinates, counts heatmaps on a 256 by 256 grid and loads Postgres.
2. **API** (`src/app/api/`) gives small answers: one heat grid, the markers of the layers that are on, routes in pages, one match for playback. Every route takes the same filter; large answers are capped and say so.
3. **Browser** (`src/components/`) draws on a canvas. With a complete answer in hand, filters, hover and box select need no request.

## How game coordinates are mapped to the minimap

Only world `x` and `z` are used (`y` is height). Each map's `scale` and origin come from LILA's README.

```
u = (x - origin_x) / scale          0 = left edge, 1 = right edge
v = 1 - (z - origin_z) / scale      0 = top edge,  1 = bottom edge
```

- **`v` is flipped:** world `z` grows towards north, a picture counts rows from the top.
- **Fractions, not pixels:** the README says 1024 px, the real files are 4320, 2160 and 9000 px. A fraction is right at any size, so the canvas multiplies by the size it draws at.
- **Converted once** in `pipeline/coords.py` and checked against LILA's example: Ambrose Valley `x = -301.45, z = -355.55` gives pixel (78, 890) of 1024.

## Assumptions where the data was ambiguous

- **Time** is typed as milliseconds but holds Unix seconds, so it is read as seconds.
- **Bots:** 17 files from numeric ids contain human-style rows. The README rule is kept (numeric id is a bot) and they are flagged.
- **Repeats:** a file delivered twice is kept once; loot or kill rows repeated within a second become one event with a count.
- **No extraction event:** a journey with no death ends as "last seen"; exits are inferred and labelled as inferred.
- **Dates:** day folders are UTC; a match belongs to the day it started, shown in Philippine time.

## Major trade-offs

| Decision | Alternative considered | Chosen, and why |
|---|---|---|
| Where data lives | Static JSON files | Postgres behind an API: downloads stay small at any data size. Cost: a database to run. |
| Heatmaps | Count raw rows per request | Counted at ingest, so any date range is a sum of cells; sharper tiles load on zoom. |
| Filtering | Ask the server every time | Done in the browser when the answer is complete. Cost: two code paths, kept in step by tests. |
