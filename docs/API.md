# The data API

Everything the website shows comes from these routes. The data is cleaned once by the ingest script (`pipeline/`) and lives in Postgres; the browser asks for slices. This page is the contract: a frontend can be built from it without reading the route code.

Written 29 Nov 2026 for the branch `viewer-on-database`. Data version at the time of writing: 3. Since stage B2 (29 Nov 2026) the website reads only these routes: the ready-made files that were in `public/data` are deleted.

## Conventions for every route

| Thing | Rule |
|---|---|
| Positions | Whole numbers 0 to 10000 on the minimap: `u` from the left edge, `v` from the top edge (the encoding the old viewer files used). |
| Times | `t` is seconds since the match's first row. Match starts (`start`) are Unix seconds (UTC). |
| Dates | `day` is the local date (UTC+8, Philippine time) the match started. This is the website's date and what the `days` filter uses. `utcDay` is the UTC date the match ended (how LILA files its folders). They differ for 179 of 796 matches. |
| Rows | Lists come as `columns` (names) plus `rows` (arrays in that order) to keep answers small. |
| Match ids in rows | Rows that point at a match carry `m`, an index into the answer's own `matchIds` list (not into any other answer). |
| Cut short | Every list that can be cut short has `total` (how many exist), `cap` (the most this answer will give) and `complete` (true when nothing was left out). |
| Errors | `400 {"error": "..."}` for bad input (every parameter is checked), `404 {"error": "..."}` for an unknown map or match, `500 {"error": "Something went wrong on the server."}`. |
| Caching | Depends on `v=`, see "Caching" below. In short: a GET under the current `v` is kept a day by the browser, `/api/meta` a minute (then used up to 4 more minutes while it is checked in the background), anything else a minute; POST answers and errors are never stored. |
| Canonical query | Every filtered GET answer sends back `X-Canonical-Query`, the canonical form of the question (see below). A POST answer does not: its lists are too long for a header. |
| Unknown parameters | Ignored. |

## The shared filter

Every data route (matches, heatmap, events, journeys, paths, box, inferences) takes the same filter. It mirrors `Scope` in `src/lib/store.ts`.

| Parameter | Format | Meaning | Default |
|---|---|---|---|
| `map` | `AmbroseValley`, `GrandRift`, `Lockdown` | The map. Required. | none |
| `match` | full match id (UUID) | One match only. Every other filter parameter is then ignored. A match that is not on `map` gives 0 matches. | none |
| `days` | `2026-02-10,2026-02-12` | Local dates the matches started on. | every day |
| `humans` | `lo-hi` or `lo-` | Human files in the match, `lo` to `hi` inclusive; no `hi` means no upper limit. | `0-` |
| `bots` | `lo-hi` or `lo-` | Bot files in the match. | `0-` |
| `dur` | `lo-hi` or `lo-` | Match duration in seconds. | `0-` |
| `excl` | `e325a53a,29be90a4` | Matches left out (unticked in the list): the first 8 characters of each match id, or the full id when two matches of the map share their first 8 characters. A short id that stands for two matches gives a 400 asking for the full id. | none |
| `v` | the `v` from `/api/meta` (for example `3.dpl_abc`) | Does not change the answer. Put it in every URL: a new load of the data or a new deploy gives new cache keys, and only an answer under the current `v` is kept a day by the browser (see "Caching"). | none |

Mapping from the website's `Scope`: `days[i] === true` gives the date `2026-02-10` plus `i` days; leave `days` out when every day is ticked. `hum: [a, b]` gives `humans=a-b`, or `humans=a-` when `b >= NMAX` (20); leave it out for `[0, NMAX]`. Same for `bot`. `dur: [a, b]` gives `dur=a-b`, or `dur=a-` when `b >= DURMAX` (900); leave it out for `[0, DURMAX]`. `excl` gives `excl=` with `exclId(id, allIdsOfTheMap)` for each id. `match` gives `match=`.

Use `canonicalQuery(filter, routeParams, version)` from `src/lib/filter.ts` to build the query. It works in the browser and is what the server uses for `X-Canonical-Query`. Canonical form: `map`, `match`, `days`, `humans`, `bots`, `dur`, `excl` in that order, then the route's own parameters in alphabetical order, then `v`. Lists sorted and without repeats, defaults left out. Equal questions then give equal URLs, so Vercel's cache answers them.

`isMatchLevel(filter)` (same file) says whether a filter needs per-match answers: true when `match`, `humans`, `bots`, `dur` or `excl` is set.

### Long excluded lists: POST

A GET may carry at most 1,000 excluded ids (about 9 KB of URL); more gives a 400. Beyond that, POST the same parameters to the same path as a JSON object. Values are the strings the query string would hold, or arrays for lists:

```
POST /api/heatmap
{"map": "AmbroseValley", "excl": ["e325a53a", "29be90a4", ...], "layers": "kills,killed"}
```

POST answers are not cached by Vercel (`no-store`); keep them for the rare long list. A frontend can avoid it: when more than half the matches are unticked, it is usually cheaper to send the other filters and fewer exclusions, but the API does not offer an "only these matches" list.

### Caching

Decided 29 Nov 2026 (DECISIONS.md, "Answers are kept in the browser for a day"). Headers set in `src/lib/server/http.ts`:

| Request | `Cache-Control` | Browser keeps it | Vercel's network keeps it |
|---|---|---|---|
| `GET /api/meta` | `public, max-age=60, stale-while-revalidate=240`, plus `Vercel-CDN-Cache-Control: max-age=60, stale-while-revalidate=60` | 1 minute, then for up to 4 more minutes it may use it once more while it fetches a fresh one in the background | 1 minute, then serves it stale for up to 1 more minute while it fetches a fresh one |
| A data GET whose `v` is the current one | `public, max-age=86400, s-maxage=3600, stale-while-revalidate=86400` | 1 day | 1 hour, then stale for up to 1 day while it fetches a fresh one |
| A data GET with no `v`, or a `v` that is not the current one | `public, max-age=60, s-maxage=3600, stale-while-revalidate=86400` | 1 minute | as above |
| Any POST | `no-store` | no | no |
| Any 400, 404 or 500 | `no-store` | no | no |

- **The current `v`** is `<last ingest run id>.<deployment>` (the deployment is `VERCEL_DEPLOYMENT_ID` on Vercel, `local` elsewhere). The server checks a request's `v` against it (one small query, run beside the route's own and remembered for a minute per server instance). So a made-up or future `v` cannot pin an answer for a day, and a deploy that changes what a route answers never meets answers the browser kept from the deployment before.
- **What Vercel sends on.** When `Cache-Control` is the only cache header, Vercel uses it for its own cache and removes `s-maxage` and `stale-while-revalidate` before the answer reaches the browser: on the live site the data answers arrive as `public, max-age=86400` and `public, max-age=60`. When `Vercel-CDN-Cache-Control` is also set, Vercel uses that one for its own cache, does not pass it on, and passes `Cache-Control` on unchanged (Vercel's documentation, "Cache-Control headers", read 30 Nov 2026). `/api/meta` uses that, so its `stale-while-revalidate=240` reaches the browser.
- **Why `/api/meta` has a browser `stale-while-revalidate`.** Vercel adds an `Age` header (how long its network has held the answer, up to a minute or two), and the browser counts that against `max-age=60`, so meta often arrived nearly or fully expired and was asked again, blocking, on most page loads; every data URL waits for its `v`. With `stale-while-revalidate=240` a browser that supports it (Chrome and Edge do) uses the meta it has at once for up to 5 minutes after it was made, and checks it in the background. Other browsers ignore the directive and behave as before.
- **What a returning visitor sees after a new ingest or deploy: at most about 5 minutes of the old data, on one more page load.** The page asks `/api/meta` on every load. Vercel's network may hand out the old meta for up to 2 minutes after it was made; the browser may use a copy it holds until 5 minutes after the copy was made (1 minute fresh, then once more while it refreshes in the background). A copy is always made before the ingest or deploy, so from about 5 minutes after it, every page load gets the new `v`, asks new URLs and shows the new data. An open tab keeps the `v` it started with until it is reloaded.
- **How to confirm on Vercel after a deploy:**
  - `curl -s -D - -o /dev/null https://afterlilablack.afteraryan.com/api/meta`: expect `cache-control: public, max-age=60, stale-while-revalidate=240` and no `vercel-cdn-cache-control` line. Run it twice: the second has `x-vercel-cache: HIT` and an `age`.
  - In Chrome DevTools (Network, "Disable cache" off), load /map, wait 2 minutes, load it again: `/api/meta` shows "(disk cache)" and a second, background request for it follows.
  - `python -m scripts.check_api https://afterlilablack.afteraryan.com` passes.
- **Testing knobs and filters** (`?caps=low`, `cap=`, every filter) are part of the URL, so they are separate entries and are kept like any other answer.
- **In the tab** (`src/lib/api.ts`), answers are also kept in memory by URL, up to 600 answers or about 80 MB of JSON text; past that the least recently used answers that have arrived are dropped (never a request on its way, never `/api/meta`). Asking for a dropped answer again simply loads it again, from the browser cache when it is there.

### The legacy date range

`from` and `to` (UTC dates the matches ended, `YYYY-MM-DD`) from the first API still work on every filtered route and narrow the filter further. The website should use `days`.

## Routes

Example values in the JSON below are real answers (shortened with `...`). Example sizes and times are for Ambrose Valley (566 matches, the largest map), measured on 29 Nov 2026 against `next dev` on a laptop in India talking to the production Neon database in Singapore. "Size" is the gzip-compressed body.

### GET /api/meta

The maps, their dates and the data version. No parameters. `version` is the id of the last ingest run; `v` is what to put in data URLs as `v=` (the version and the deployment, see "Caching"). Kept by the browser for a minute only.

```json
{
  "version": 3,
  "v": "3.dpl_abc",
  "timeZone": "UTC+8",
  "maps": [
    {
      "id": "AmbroseValley", "name": "Ambrose Valley", "image": "/maps/AmbroseValley.webp",
      "scale": 900, "originX": -370, "originZ": -473, "heatGrid": 256, "matches": 566,
      "days": [{"day": "2026-02-10", "matches": 200, "humans": 196, "bots": 125}],
      "localDays": [{"day": "2026-02-10", "matches": 145, "humans": 143, "bots": 85}]
    }
  ],
  "localDays": ["2026-02-10", "2026-02-11", "2026-02-12", "2026-02-13", "2026-02-14"],
  "dataLoadedAt": "2026-11-29T13:47:28.829Z"
}
```

`days` per map are UTC end dates (kept for the first API); `localDays` per map are the website's dates. The top-level `localDays` is every website date that has data.

### GET /api/matches?map=...[&filter][&limit=1000][&offset=0]

The matches of a map that pass the filter (with no filter: all of them), oldest first (by start, then id). For the map picker, the Matches page and the match tables.

| Parameter | Default | Max |
|---|---|---|
| `limit` | 1000 | 5000 |
| `offset` | 0 | |

```json
{
  "map": "AmbroseValley", "total": 566, "offset": 0, "limit": 1000, "complete": true, "next": null,
  "columns": ["id", "start", "dur", "humans", "bots", "files", "fights", "both", "day", "utcDay", "kills", "deaths", "storm", "loot"],
  "rows": [["e325a53a-2e3c-46ba-9288-777fe508e8b7", 1770681535, 744, 1, 0, 1, 4, 0, "2026-02-10", "2026-02-10", 5, 0, 0, 31]]
}
```

- `start` Unix seconds; `dur` seconds; `humans`, `bots` files of each kind.
- `files`, `fights`, `both`: the Match Data Score parts (`scoreOf(files, both, fights)` in `src/lib/data.ts`), counted in the pipeline with the rule of the old `scripts/build_match_score.py`; they were equal to the old `public/data/match_score.json` for every match when it was last compared (29 Nov 2026).
- `kills`, `deaths`, `storm`, `loot`: totals of the match's human rows (deaths include the storm).
- `complete` true and `next` null when there is no further page; otherwise `next` is the offset of the next page.

Example: `/api/matches?map=AmbroseValley`, 19 KB, 0.11 s warm.

### GET /api/heatmap?map=...&layers=...[&filter]

One or several heatmaps in one call, each a grid of counts on a 256 by 256 grid, following the full filter.

`layers` is a comma list of `name` (humans and bots together) or `name:human` / `name:bot` (who logged the row):

| Name | Counts | Heatmaps page layer |
|---|---|---|
| `kills` | Kill and BotKill rows, at the killer (weight `n`) | Kill Locations = `kills` |
| `killed` | Killed and BotKilled rows, at the victim (deaths without the storm) | Death Locations = `killed` |
| `storm` | KilledByStorm rows | Storm Deaths = `storm` |
| `loot` | Loot rows | Loot Pickups = `loot` |
| `samples` | movement samples recorded in the cell | Human Traffic = `samples:human`, Bot Traffic = `samples:bot` |
| `deaths` | Killed, BotKilled and KilledByStorm rows | (the first API's deaths layer) |
| `traffic` | journeys that crossed the cell, each journey once per cell, lines between samples filled in, no line across gaps over 60 s | (the first API's traffic layer) |
| `last_seen` | the last sample of each journey with no death row | |

The six Heatmaps page layers in one call: `layers=kills,killed,loot,samples:bot,samples:human,storm`.

The old form `layer=deaths&actor=human|bot|all` still works (default `traffic`, `human`).

```json
{
  "map": "AmbroseValley", "grid": 256, "matches": 566, "source": "local_day",
  "layers": {
    "kills": {"max": 12, "total": 1791, "cells": [21, 90, 1, 27, 99, 1]}
  }
}
```

- `cells` is a flat list of triples `gx, gy, count`, sorted by `gx` then `gy`. `gx` 0 is the left column, `gy` 0 the top row. A cell spans `10000 / grid` units (about 39, or 3.5 m on Ambrose Valley): cell of a point is `floor(u * grid / 10000)`.
- `max` the largest cell, `total` the sum of all cells, `matches` the number of matches the filter keeps (for "per match" numbers).
- `source`: `local_day` when the filter is only map and days (summed from `heat_cells_local_day`), `match` when any match-level filter is set (summed from `heat_match_cells`). Both tables hold the same counts (checked at load), so the grid does not depend on the source.

Examples: `layers=kills` 3.6 KB, 0.10 s; the six page layers 63 KB, 0.35 s; the six layers with `humans=2-` (per-match path) 0.5 KB, 0.27 s.

### GET /api/heatmap/tile?map=...&layer=...&level=...&x=...&y=...[&filter]

One tile of a sharper heatmap, for the part of the map the Heatmaps page is zoomed into (added 29 Nov 2026, "heat detail on zoom"; see DECISIONS.md). The answer has a fixed largest size however much data exists.

The tile scheme works like map tiles. Level `L` splits the map into `2^L` by `2^L` tiles; `x` is the column and `y` the row, both from 0 at the top left. Each tile is answered as `side` by `side` cells, where `side` is the map's heat grid (256). So level `L` has `256 * 2^L` cells across the whole map, and a tile never holds more than 65,536 cells. Level 0 is `/api/heatmap` itself.

| Level | Tiles | Cells across the map | One cell on Ambrose Valley (900 m) | Used by the page (1440 by 900 window) |
|---|---|---|---|---|
| 1 | 2 by 2 | 512 | 1.76 m | from 1.6x |
| 2 | 4 by 4 | 1,024 | 0.88 m | from 3.3x |
| 3 | 8 by 8 | 2,048 | 0.44 m | from 6.5x |
| 4 | 16 by 16 | 4,096 | 0.22 m | from 13x up to 16x |

| Parameter | Meaning | Limits |
|---|---|---|
| `layer` | one layer, `name` or `name:human` / `name:bot` | `samples`, `kills`, `deaths`, `killed`, `storm`, `loot`. `traffic` (each journey once per cell) and `last_seen` are refused: they cannot be split into finer cells and still add up |
| `level` | detail level | 1 to 4 |
| `x`, `y` | the tile | 0 to `2^level - 1` |
| filter | the shared filter, as every route | |

```json
{
  "map": "AmbroseValley", "layer": "kills", "level": 4, "x": 8, "y": 8,
  "side": 256, "grid": 4096,
  "rect": {"u0": 5000, "v0": 5000, "u1": 5625, "v1": 5625},
  "max": 3, "total": 143,
  "cells": [2, 139, 1, 2, 208, 1, 5, 185, 2]
}
```

- `cells` is a flat list of triples `gx, gy, count` inside the tile, sorted by `gx` then `gy`, each from 0 to `side - 1`. The cell's column on the whole map is `x * side + gx`; its centre in map units is `(x * side + gx + 0.5) * 10000 / grid`.
- `rect` is the tile in map units (0 to 10000). The first and last tiles of a row or column also count rows that lie just outside the map, in their edge cells, as the whole-map grid does.
- Counted from the raw rows inside the tile (`events` and `positions`, both indexed on `(map_id, u, v)`), with the rule of the pre-counted tables: a row belongs to cell `floor(u * grid)` clipped to the map; event layers add up `n`; `samples` counts movement samples; the actor is the player who logged the row. Because `grid` is the whole-map grid times a power of two, the cells of a tile added up in blocks of `2^level` by `2^level` give exactly the cells of `/api/heatmap` for the same filter. `scripts/check_api.py` checks this for every map, the six page layers plus `deaths:human`, four filters, all four level 1 tiles and the busiest tiles of levels 2 to 4.
- The same cache headers as every route. Tiles are fixed, so the same place at the same level is the same URL for everyone.
- A filter too long for a URL is POSTed to `/api/heatmap/tile` as for the other routes.

Measured 29 Nov 2026 (`next dev` on a laptop in India, production Neon in Singapore, gzip): Human Traffic on Ambrose Valley, the heaviest page layer, while zooming from 1x to 16x in steps on its busiest spot: level 1 tiles 6.6 to 20.6 KB compressed (the largest answer seen, 70 KB unpacked, 0.6 s), level 2 2.6 to 13.5 KB, level 3 1.7 to 7.1 KB, level 4 0.6 to 3.9 KB, 0.13 to 0.4 s each. In the database (`explain analyze`): a level 4 traffic tile on the busiest spot with a match-level filter 22 ms (bitmap scan of `positions_map_uv`), a level 4 kills tile 9 ms (`events_map_uv`), a level 1 tile (a quarter of the map, read by a sequential scan, which is cheaper there) 26 ms.

### GET /api/events?map=...[&groups=kill,death,storm,loot][&actor=all][&u0&v0&u1&v1][&cap=25000][&cell=157][&pick=...][&filter]

Event markers of a map.

| Parameter | Meaning | Default | Limits |
|---|---|---|---|
| `groups` | `kill` (Kill, BotKill), `death` (Killed, BotKilled), `storm` (KilledByStorm), `loot` (Loot) | all four | |
| `actor` | who logged the row: `human`, `bot`, `all` | `all` | |
| `u0`, `v0`, `u1`, `v1` | a rectangle, whole numbers 0 to 10000, edges inside; all four or none | the whole map | `u1 >= u0`, `v1 >= v0` |
| `cap` | the most single events to return | 25000 | 1 to 100000 |
| `cell` | cell size in map units for the grouped answer | 157 (about 10000 / 64) | 1 to 10000, and at most 128 by 128 cells in the rectangle (a 400 otherwise) |
| `pick` | only the events of these journeys, see "Picked journeys" below; `counts` follow it too | every journey | |

`cap` is above the sample's largest map (Ambrose Valley has 11,266 event rows) so the whole map comes as single events today. Lower it (for example `cap=1000`) to test the grouped answer. Legacy: `markers` = `groups`, `limit` = `cap`.

Answer with `total <= cap` (single events):

```json
{
  "map": "AmbroseValley", "groups": ["kill", "death", "storm", "loot"], "total": 11266, "cap": 25000,
  "counts": {"kill": {"human": {"rows": 1641, "n": 1658}, "bot": {"rows": 133, "n": 133}}, "death": {...}, "storm": {...}, "loot": {...}},
  "complete": true,
  "columns": ["m", "t", "g", "otherHuman", "bot", "u", "v", "j", "n"],
  "rows": [[0, 45, 3, 0, 0, 6184, 5657, 0, 1]],
  "matchIds": ["e325a53a-2e3c-46ba-9288-777fe508e8b7"]
}
```

- Row fields are the old file's `e` rows in the same order: `g` is the index into `groups` (0 kill, 1 death, 2 storm, 3 loot; always this fixed list, whatever was asked), `otherHuman` 1 when the other side was a human (Kill or Killed), `bot` 1 when a bot logged the row, `j` the journey number in the match, `n` identical rows in the same second merged into one. Order: match start, match id, `t`, `j`.
- `counts` is always every group and actor inside the filter and rectangle, whatever `groups` and `actor` say: `rows` events and `n` their weight. The Map page's layer counts are the `n` values (killH = `counts.kill.human.n`, storm = both actors of `counts.storm`).
- `total` counts rows of the asked groups and actor.

Answer with `total > cap` (grouped):

```json
{
  "map": "AmbroseValley", "groups": [...], "total": 11266, "cap": 1000, "counts": {...},
  "complete": false, "cell": 157,
  "cellColumns": ["cx", "cy", "g", "bot", "n", "rows", "u", "v"],
  "cells": [[13, 6, 3, 0, 1, 1, 2183, 1040]]
}
```

One entry per cell, group and actor: `cx = floor(u / cell)`, `cy = floor(v / cell)`, `n` the weight, `rows` the events, `u, v` their mean position (where to draw the group). Ask again with a rectangle (and possibly a smaller cell) when zoomed in.

Examples: whole map 101 KB, 0.74 s warm (0.87 s cold); `cap=1000` grouped 13 KB, 0.21 s.

Counts of a rectangle only: `cap=1&cell=10000` with a rectangle gives `counts` for every group and actor inside it and at most one cell per group and actor (about 0.3 KB). The Map page's "Selected area" card uses this for layers whose markers were cut short.

### GET /api/journeys?map=...[&actor=all][&cap=20000][&pick=...][&filter]

One summary row per journey (one player in one match) with at least one movement sample: enough for spawns, last-seen markers, death ends and counts without routes.

```json
{
  "map": "GrandRift", "total": 111, "cap": 20000, "complete": true,
  "counts": {"human": {"journeys": 57, "alive": 27}, "bot": {"journeys": 54, "alive": 32}},
  "columns": ["m", "j", "user", "bot", "died", "firstT", "firstU", "firstV", "lastT", "lastU", "lastV", "endT", "endU", "endV", "samples"],
  "rows": [[0, 0, "d68da910-a610-40fa-9439-b709d6b667a0", 0, 0, 0, 3522, 8036, 206, 4773, 6324, 206, 4773, 6324, 35]],
  "matchIds": ["..."]
}
```

- `user` the player id (UUID for a human, a number as text for a bot). `bot` 1 for a bot (LILA's rule: numeric id).
- `died`: 0 no death row, 1 killed (Killed or BotKilled), 2 killed by the storm.
- `first*`, `last*`: the first and last movement samples.
- `end*`: where the journey ends. For `died` 2 the first storm death row, for `died` 1 the first Killed or BotKilled row; `endT` is the later of that row's time and `lastT`, as `src/lib/data.ts` did. With no death, the last sample.
- `samples`: movement samples. Three journeys have a single sample (two on Ambrose Valley, one on Lockdown); the old files left them out. They have no route and do not appear in `/api/paths` or `/api/box`.
- `counts.*.alive` is the "last seen" count (journeys with no death row).
- Order: match start, match id, `j`.
- `pick` keeps only the journeys it names (see "Picked journeys" below); `counts` follow it too.

Example: whole map 36 KB, 0.21 s.

### GET /api/paths?map=...[&actor=all][&limit=500][&offset=0][&cap=5000][&pick=...][&filter]

Routes for drawing, in pages, in the old file format.

| Parameter | Default | Limits |
|---|---|---|
| `limit` (page size) | 500 | 1 to 2000 |
| `offset` | 0 | |
| `cap` (most journeys over all pages) | 5000 | 1 to 20000 |
| `pick` | every journey | only the journeys it names, see "Picked journeys" below |

```json
{
  "map": "AmbroseValley", "total": 836, "cap": 5000, "offset": 0, "limit": 500, "complete": true, "next": 500,
  "columns": ["m", "j", "bot", "segs", "times"],
  "rows": [[0, 0, 0, [[7093, 5271, 6813, 5310]], [[0, 20]]]],
  "matchIds": ["..."]
}
```

- Only journeys with two or more samples. Order: match start, match id, `j` (the same order on every page).
- `segs`: segments, each a flat `[u, v, u, v, ...]` list; a new segment starts after a gap of more than 60 s; a segment of one sample is dropped. `times`: per segment, the time of each sample. Exactly what the old `scripts/build_viewer_data.py` produced for the viewer files.
- `total` journeys that pass the filter; `complete` true when `total <= cap`; `next` the offset of the next page, null after the last page within the cap. "Loading routes, 500 of 836" is `offset + rows.length` of `min(total, cap)`.

Examples: first page (500) 152 KB, 0.26 s; all 836 with `limit=2000` 223 KB, 0.23 s.

### GET /api/matches/&lt;match id&gt;

One whole match for playback (MatchPage, LiveMap).

```json
{
  "match": {"id": "...", "map": "AmbroseValley", "day": "2026-02-10", "utcDay": "2026-02-10", "start": 1770681535,
            "startedAt": "2026-02-09T23:58:55.000Z", "durationS": 744, "humans": 1, "bots": 0,
            "files": 1, "fights": 4, "both": 0, "kills": 5, "deaths": 0, "stormDeaths": 0, "loot": 31},
  "journeys": [
    {"j": 0, "userId": "2c551757-8e8e-4278-b979-d90f4b995285", "bot": false, "mixedSignals": false, "outcome": "alive_at_last_sample", "died": 0,
     "kills": 5, "loot": 31, "samples": 125,
     "firstT": 0, "firstU": 7093, "firstV": 5271, "lastT": 744, "lastU": 6287, "lastV": 5502,
     "endT": 744, "endU": 6287, "endV": 5502,
     "segs": [[7093, 5271, 6813, 5310, ...]], "times": [[0, 20, 25, 30, ...]]}
  ],
  "events": {"columns": ["t", "g", "otherHuman", "bot", "u", "v", "j", "n", "kind", "x", "y", "z"], "rows": [[45, 3, 0, 0, 6184, 5657, 0, 1, "Loot", 186.53825, 114.39057, -82.13893]]},
  "inferred": {"columns": ["j", "user", "type", "t", "u", "v", "confidence", "text", "evidence", "otherSide"], "rows": [...]}
}
```

- Journeys in `j` order (humans first, then bots, each by user id). Names such as "Human 2" and "Bot 3" are the website's to make, as `src/lib/data.ts` does.
- `outcome`: `killed_by_storm`, `killed_by_player`, `killed_by_bot`, `killed` (a bot whose killer is unknown), `alive_at_last_sample`. `mixedSignals` true for the 17 bot-id journeys with human-style rows.
- `events` rows ordered by `t`, `j`; `g` as in `/api/events`; `kind` the raw event name; `x, y, z` world coordinates. The kill and death pairing (`Ev.other`) is not stored: the website pairs them as `src/lib/data.ts` does today.
- `inferred`: every inferred item of the match, `untracked_opponent` included (see `/api/inferences` for the fields).
- Unknown id: 404. Not a UUID: 400.

Example: the match with the most files (fbbc5d02, 16 files), 7 KB, 0.25 s. (The JSON above is the first match of Ambrose Valley, e325a53a.)

### GET /api/box?map=...&u0&v0&u1&v1&layers=...[&cap=5000][&filter]

The players a box drawn on the Map page selects, with the rule of `useBoxed` in `src/components/map/parts.ts`: everyone with something of a switched-on layer inside the rectangle. The page needs this only when its own data for the map was cut short (`complete: false` somewhere); otherwise it should work it out in the browser.

| Parameter | Meaning |
|---|---|
| `u0, v0, u1, v1` | the rectangle, required, whole numbers 0 to 10000, edges inside |
| `layers` | required, the Map page's layer ids that are on: `killH killB deathH deathB storm lootH lootB` (an event of that layer inside), `spawnH spawnB` (the first movement sample inside), `lastH lastB` (the last sample of a journey with no death inside), `routeH routeB` (a route sample inside, or a route line crossing the box) |
| `cap` | default 5000, 1 to 40000 |

```json
{
  "map": "AmbroseValley", "total": 292, "cap": 5000, "complete": true,
  "columns": ["m", "j", "user", "bot", "t"],
  "rows": [[0, 0, "2c551757-8e8e-4278-b979-d90f4b995285", 0, 50]],
  "matchIds": ["..."]
}
```

- `t`: the time of the player's first thing in the box (for a route: the first sample inside, or the sample before the line that crosses in).
- Order as the Map page steps through them: match start, match id, `t`, `j`.
- Players with a single sample are left out (the page cannot show or step to them).
- One difference from the old page: a spawn is the journey's first sample. The old page used the first sample of the first route segment, which differs for 9 journeys (8 on Ambrose Valley, 1 on Lockdown) whose first sample is followed by a gap of more than 60 s. In the compared boxes the result was the same.

Example: `layers=killH,routeH,spawnH&u0=4000&v0=4000&u1=6000&v1=6000`, 11 KB, 0.60 s.

### GET /api/counts?map=...[&filter]

For every match of the filter, how many things each Map page layer holds. The Map page asks for it once per map (no filter) and adds up the rows of the matches the picker keeps, so every layer's count follows the filters at once, also for layers whose markers were never asked for.

```json
{
  "map": "GrandRift", "matches": 59, "zones": 4, "areaH": 5, "areaB": 6,
  "columns": ["m", "spawnH", "spawnB", "lastH", "lastB", "routeH", "routeB", "killH", "killB", "deathH", "deathB", "storm", "lootH", "lootB",
              "extracted", "disappeared", "likely_fall_death", "kill_and_died_same_moment", "human_like_bot"],
  "rows": [[0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0]],
  "matchIds": ["..."]
}
```

- One row per match of the filter, in match start order; `m` indexes `matchIds`.
- `spawnH`, `spawnB`: journeys with at least one movement sample. `lastH`, `lastB`: those with no death row. `routeH`, `routeB`: those with two or more samples (what `/api/paths` serves).
- The seven event layers are the summed `n` of their rows (as `/api/events` counts them): `killH` Kill and BotKill logged by a human, `deathH` Killed and BotKilled, `storm` KilledByStorm of both actors, `lootH` Loot, and the same logged by a bot.
- The five inferred marker types count the items of `/api/inferences` per match (`untracked_opponent` is not counted). `zones`, `areaH` and `areaB` are the map's numbers of exit zones and of human and bot spawn areas (map-wide, not per match).

Example: Ambrose Valley, 566 rows, 16 KB, 0.15 s.

### GET /api/spawns?map=...

The spawn areas (pipeline/spawns.py), counted over every loaded day. They do not follow the filter.

```json
{
  "map": "GrandRift",
  "areas": [{"id": "H1", "bot": false, "starts": 15, "u": 1133, "v": 4333, "worldX": -224.2, "worldZ": 39.3,
             "died": 9, "diedFirst3Min": 2, "reachedExit": 6, "disappeared": 0}]
}
```

- Humans first (H1, H2... most starts first), then bots (B1, B2...). `died`, `diedFirst3Min`, `reachedExit`, `disappeared` are null for bot areas.
- `u, v` is the exact centre. The old file stored it on a 1024 pixel grid, so it is up to 5 units away from `px * 10000 / 1024`. The radius is the website's to draw, as today: `(20 + 5 * sqrt(starts / most)) * 10000 / scale`.

Example: 0.6 KB, 0.10 s.

### GET /api/inferences?map=...[&types=...][&user=...][&cap=10000][&filter]

The inferred layer (`pipeline/infer.py`), kept apart from LILA's data.

| Parameter | Meaning | Default |
|---|---|---|
| `types` | some of `extracted`, `disappeared`, `likely_fall_death`, `kill_and_died_same_moment`, `human_like_bot`, `untracked_opponent` | every type except `untracked_opponent` |
| `user` | one player's id | none |
| `cap` | the most items | 10000 (1 to 15000) |

`untracked_opponent` (one item per human kill or death whose other side has no file: 1,924 on Ambrose Valley, 2,565 in all) is left out by default. Ask for it by name, best with `match=` (one match) or `user=` (one player); `/api/matches/<id>` also carries it.

```json
{
  "map": "AmbroseValley",
  "rules": {"extracted": {"name": "Reached an exit", "how": "...", "confidence": "likely"}},
  "zones": [{"id": "exit1", "confidence": "likely", "name": "likely exit", "x": 195.9, "z": -69.9, "u": 6288, "v": 5521,
             "journeys": 46, "medianMinute": 9.4, "days": 5, "spread": 4.8}],
  "counts": {"died": 315, "exit_zone": 6, "extracted": 199, "disappeared": 38, "human_journeys": 554, "human_like_bot": 14,
             "likely_fall_death": 2, "untracked_opponent": 1924, "kill_and_died_same_moment": 2,
             "combat_events_checked": {"Kill": 2, "Killed": 2, "BotKill": 1656, "BotKilled": 296},
             "combat_events_untracked": {"Kill": 2, "Killed": 2, "BotKill": 1642, "BotKilled": 295}},
  "types": ["disappeared", "extracted", "human_like_bot", "kill_and_died_same_moment", "likely_fall_death"],
  "total": 255, "cap": 10000, "complete": true,
  "columns": ["m", "j", "user", "type", "t", "u", "v", "confidence", "text", "evidence", "otherSide"],
  "rows": [[0, 0, "99df3d28-0252-442b-90cc-5d2ab89e8fb1", "extracted", 628, 6317, 5555, "likely", "Last seen at minute 10.5, 4.0 units from ...", {"zone": "exit1", "distance": 4, "minute": 10.5}, null]],
  "matchIds": ["..."]
}
```

- `rules` (every type, plus `exit_zone`), `zones` and `counts` are for the whole map and every loaded day; `items` follow the filter, `types` and `user`.
- `confidence`: `sure`, `likely` or `assumption`. `text` one plain sentence for the hover card. `evidence` the numbers behind it (a JSON object; whole numbers come back without `.0`). `otherSide` only for `untracked_opponent`: `untracked bot` or `untracked human`.
- Order: match start, match id, `j`, `t`, `type`.

Examples: default types 17 KB, 0.48 s; `types=untracked_opponent` for the whole map 40 KB, 0.30 s.

### GET /api/users[?limit=5000][&offset=0]

The users table for the Users page (added 30 Nov 2026): one row per human user, over every map and every loaded day. A **user** is a human account (a UUID user id, `is_bot` false); a **journey** is one user in one match. Bots are left out. Like the match table this is metadata: the page downloads it once and sorts and filters it in the browser. It takes no match filter.

| Parameter | Default | Limits |
|---|---|---|
| `limit` | 5000 | 1 to 20000 |
| `offset` | 0 | |

```json
{
  "total": 245, "offset": 0, "limit": 5000, "complete": true, "next": null,
  "maps": ["AmbroseValley", "GrandRift", "Lockdown"],
  "columns": ["user", "matches", "days", "firstDay", "lastDay", "kills", "loot", "byPlayer", "byBot", "byStorm", "alive", "extracted", "droppedOff", "fell", "seconds", "perMap"],
  "rows": [["0019c582-574d-4a53-9f77-554519b75b4c", 3, 1, "2026-02-11", "2026-02-11", 0, 17, 0, 2, 1, 0, 0, 0, 0, 1264, [2, 1, 0]]]
}
```

- `matches` matches played (each is one journey: no user has two files in one match). `days` distinct local days (`matches.local_day`, UTC+8) of those matches; `firstDay` and `lastDay` the first and last of them.
- `kills`, `loot`: summed over the user's journeys (the journey's own counts, as `/api/matches/<id>` gives them).
- `byPlayer`, `byBot`, `byStorm`, `alive`: how the journeys ended, the `outcome` of `/api/matches/<id>` (`killed_by_player`, `killed_by_bot`, `killed_by_storm`, `alive_at_last_sample`). The four add up to `matches`.
- `extracted`, `droppedOff`, `fell` (added 30 Nov 2026): how the journeys alive at the last sample were inferred to end, from the inferred layer (`/api/inferences` types `extracted`, `disappeared` and `likely_fall_death`, `pipeline/infer.py`). Inferred, not logged. The three add up to `alive`; `alive` stays as logged. Today 277, 57 and 5 of 339.
- `seconds`: seconds in the match summed over the journeys. A journey's seconds are its last row minus its first row, movement or event (`journeys.last_t - first_t`). `seconds / matches` is the average. This is not exactly `endT - firstT` of `/api/journeys`: for 9 human journeys a loot or kill row comes 1 to 6 seconds after the last movement sample, and those seconds count here (26 seconds over all 781 journeys).
- `perMap`: matches on each map, in the order of `maps`.
- Order: user id. `complete` and `next` page as in `/api/matches`; `getAllUsers` (`src/lib/users.ts`) follows the pages.

Example: 245 users, 23.9 KB unpacked, 8.3 KB compressed, 3 ms in the database.

### GET /api/users/journeys[?user=...][&limit=5000][&offset=0]

Every human journey, oldest match first, for the Users page: each user's list of journeys, and the match id and `j` that pick journeys to draw (see "Picked journeys").

| Parameter | Default | Limits |
|---|---|---|
| `user` | every user | human user ids, comma separated; at most 200 in a GET (about 7.4 KB of URL), up to 5000 in a POST |
| `limit` | 5000 | 1 to 20000 |
| `offset` | 0 | |

```json
{
  "total": 781, "offset": 0, "limit": 5000, "complete": true, "next": null,
  "maps": ["AmbroseValley", "GrandRift", "Lockdown"],
  "outcomes": ["alive_at_last_sample", "killed_by_player", "killed_by_bot", "killed_by_storm"],
  "inferred": ["none", "extracted", "dropped_off", "fell"],
  "columns": ["u", "m", "j", "map", "start", "day", "outcome", "died", "seconds", "kills", "loot", "samples", "inferred"],
  "rows": [[0, 0, 0, 0, 1770681535, "2026-02-10", 0, 0, 744, 5, 31, 125, 1]],
  "userIds": ["2c551757-8e8e-4278-b979-d90f4b995285"],
  "matchIds": ["e325a53a-2e3c-46ba-9288-777fe508e8b7"]
}
```

- `u` indexes `userIds`, `m` indexes `matchIds`, `map` indexes `maps`, `outcome` indexes the fixed `outcomes` list. `died` is coded as in `/api/journeys` (0 no death row, 1 killed, 2 storm).
- `inferred` indexes the fixed `inferred` list: how a journey alive at its last sample was inferred to end (`extracted`, `dropped_off` for the inferred layer's `disappeared`, `fell` for `likely_fall_death`), `none` for a journey that died. Inferred, not logged; `outcome` stays as logged.
- `start` the match start (Unix seconds), `day` its local day. `seconds` as in `/api/users` (they add up to it). `samples` the movement samples: a journey with fewer than 2 has no route (3 today).
- Order: match start, match id, `j`, as every map-wide answer.
- The same journey (match id and `j`) on its map has the same `user` and `died` in `/api/journeys` (checked by `scripts/check_api.py`).

Example: all 781 journeys, 81.8 KB unpacked, 33.8 KB compressed (most of it is the 781 match ids, which do not compress), 2 ms in the database. One user, 0.4 KB.

### Picked journeys: `pick=` on /api/paths, /api/journeys and /api/events

What the Users page draws for chosen journeys of one map (they may belong to many matches): the route, the spawn, the end and the kill, death and loot events. Instead of new routes, the three Map page routes take `pick`, so the answers have exactly the shapes the Map page draws from (`routesOf`, `endsOf`, `eventsOf` in `src/lib/mapdata.ts`).

`pick=e325a53a.0,29be90a4.3`: each journey is its match id and `j` joined by a dot. The match id is written as in `excl`: its first 8 characters, or the full id when two matches of the map share them (`exclId`); a short id that stands for two matches gives a 400 asking for the full id. A journey not on the map picks nothing. `pick` narrows the shared filter (send `map` alone for the plain case). In the canonical query the list is sorted and without repeats: build it with `pickText` (`src/lib/filter.ts`) or `pickFor` (`src/lib/users.ts`).

A GET may carry at most 500 picked journeys (about 6 KB of URL); up to 5000 go in a POST of the same parameters (`askRoute` does this by itself). A few hundred stay a GET, so the same choice is the same URL and is cached as every answer is.

| What | From | Field |
|---|---|---|
| route | `/api/paths?map=..&pick=..` (pages of 500, as the Users page asks) | `segs`, `times` (journeys with 2 or more samples) |
| spawn | `/api/journeys?map=..&pick=..` | `firstU`, `firstV` (the first movement sample) |
| end | the same answer | `endU`, `endV`, `endT`, `died` |
| kills, deaths, loot | `/api/events?map=..&groups=kill,death,loot&pick=..&cap=100000` | the event rows (add `storm` for storm deaths). The Users page asks the largest cap so picked journeys come as single events, and asks only the groups whose markers are on; over the cap the answer is cells and the page says the markers are not drawn. |

Example, the first 300 human journeys of Ambrose Valley (3.3 KB of `pick`): routes 290 KB unpacked, 106 KB compressed, 0.07 s; spawns and ends 40 KB, 16 KB, 0.02 s; kills, deaths and loot 190 KB, 54 KB, 0.05 s (local Postgres 16 behind the Neon HTTP protocol, so without the round trips to Singapore). In the database the pick costs a sort or hash of the picked ids against the map's matches (about 1 ms for 554 picks), then index lookups per journey: 7 ms for the events of 554 journeys, 21 ms for their routes.

## Caps and why these numbers

| Route | Cap | The sample's largest map | Why |
|---|---|---|---|
| events | 25,000 single events, up to 100,000 by parameter | 11,266 rows on Ambrose Valley | Above today's sample so the page looks the same; at about 30 bytes a row compressed to 8, 25,000 rows stay near 250 KB. Above it the picture changes to grouped counts, not the request size. |
| journeys | 20,000, up to 35,000 | 836 | Summary rows are about 45 bytes compressed and 110 unpacked; 20,000 is under 1 MB compressed, 35,000 is 3.8 MB unpacked. |
| paths | 5,000 journeys over all pages, up to 20,000; pages of 500, up to 2,000 | 836 | Nobody reads 5,000 overlapping lines; the traffic heatmap carries the rest. Pages keep each answer near 150 KB and let the page draw in batches. |
| box | 5,000 players, up to 40,000 (about 90 bytes a row unpacked, 3.6 MB) | 385 in the compared boxes | The card steps through players one by one. |
| inferences | 10,000 items, up to 15,000 | 2,179 with every type | About 220 bytes an item unpacked (the sentence and its evidence), so 15,000 is 3.3 MB. |
| matches | page of 1,000, up to 5,000 | 566 | The default page must hold a whole map of the sample. |
| users | page of 5,000, up to 20,000 | 245 | The users table is metadata, downloaded whole like the match table; about 100 bytes a user unpacked, so 20,000 is 2 MB. |
| users/journeys | page of 5,000, up to 20,000 | 781 | About 105 bytes a journey unpacked with its match id, so 20,000 is 2.1 MB. A month (about 6 times the sample) is about 4,700 journeys, one page of about 200 KB compressed. |
| pick | 500 journeys in a GET, 5,000 in a POST | | 500 entries are about 6 KB of URL, like the 1,000 short ids of `excl`. The answers keep their own caps. |

Vercel refuses any function answer over 4.5 MB (the body before compression); every maximum above stays under it for this data's row sizes, measured unpacked on 29 Nov 2026 (journeys 110 bytes a row, events 32, routes 840, box 90, inferences 220, matches 100). The maxima of journeys, box and inferences were lowered that day (from 100,000, 50,000 and 50,000), because at those sizes the answer would have been 10 MB, 4.3 MB and 10 MB.

The grouped answer of `/api/events` is bounded by its cells: `cell` must leave at most 128 by 128 cells in the rectangle (the whole map at the default 157 is 64 by 64), so it stays at most one entry per cell, group and actor.

One answer is not bounded this way: `/api/heatmap` with many layers at once. Each layer is at most 65,536 cells (about 0.9 MB unpacked when every cell has something), and the Heatmaps page asks for six at once when a box is drawn. Today's layers are sparse (the six together are 63 KB compressed); at a full month the traffic layers would fill most cells, and six full layers would come near the limit. Splitting that request per layer would fix it.

## How the Map page uses the caps (stage B2)

The Map page first asks for the whole map's answer with no filter, one layer at a time. If it says `complete`, the page keeps it and applies the picker's filters itself. If it was cut short, the page asks again with the filter (and, for events zoomed in, with the visible rectangle widened to whole tiles), and a drawn box is answered by `/api/box`. With the sample data every default answer is complete, so the second path only runs with lower caps.

**Testing knob:** the Map page's own URL takes `?caps=low` (events 1,000, routes 300, journeys 300, box 50) or `?cap=N` (every one of those caps N). The page then sends `cap=` on those requests, and every cut-short path runs on the sample: grouped event counts, "Showing N of M routes", a filter change asked of the server, and box select through `/api/box`. Example: `/map?caps=low`.

## Tables behind the routes

| Table | Holds | Used by |
|---|---|---|
| `maps` | map id, name, scale, origin, picture, heat grid, `max_step` (longest line between two joined samples) | meta, box |
| `matches` | one row per match, plus `local_day`, `files`, `fights`, `both_logged` | everything (the filter) |
| `journeys` | one row per player in a match | journeys, paths, box, matches/id, users, users/journeys |
| `positions` | movement samples, with `map_id` | journeys, paths, box, matches/id |
| `events` | kills, deaths, storm deaths, loot | events, box, journeys (death ends), matches/id |
| `heat_cells` | heat per map and UTC day, the first six layers (unchanged, for the first API) | not used by the new routes |
| `heat_cells_local_day` | heat per map and local day, all eight layers | heatmap with only map and days |
| `heat_match_cells` | heat per match, all eight layers | heatmap with a match-level filter |
| `spawn_areas` | spawn areas | spawns |
| `inference_rules`, `exit_zones`, `inferences`, `inference_counts` | the inferred layer | inferences, matches/id |
| `ingest_runs` | one row per load; `run_id` is the data `version` | meta |

`/api/counts` reads `events`, `journeys`, `inferences` and `exit_zones`.


## Measured size and time

Ambrose Valley, 29 Nov 2026, `next dev` on a laptop in India, production Neon database in Singapore, `curl --compressed` (the dev server answers gzip; Vercel would use brotli, a little smaller). The cold column was run in order after the database had been idle for over 6 minutes: only the first request (meta, 1.02 s) paid the wake-up. On Vercel (Singapore, next to the database) times will be lower; a repeated question is answered by the CDN cache.

| Request | Size (gzip) | Warm | First request after 6 min idle |
|---|---|---|---|
| `/api/meta` | 0.6 KB | 0.11 s | 1.02 s |
| `/api/matches?map=AmbroseValley` | 18.7 KB | 0.11 s | 0.29 s |
| `/api/heatmap?map=AmbroseValley&layers=kills` | 3.5 KB | 0.10 s | 0.30 s |
| `/api/heatmap?map=AmbroseValley&layers=kills,killed,loot,samples:bot,samples:human,storm` | 61.4 KB | 0.35 s | 0.73 s |
| `/api/heatmap?map=AmbroseValley&humans=2-&layers=kills,killed,loot,samples:bot,samples:human,storm` | 0.4 KB | 0.27 s | 0.12 s |
| `/api/events?map=AmbroseValley` | 98.8 KB | 0.74 s | 0.87 s |
| `/api/events?map=AmbroseValley&cap=1000` | 13.0 KB | 0.21 s | 0.29 s |
| `/api/journeys?map=AmbroseValley` | 34.9 KB | 0.21 s | 0.80 s |
| `/api/paths?map=AmbroseValley` | 148.2 KB | 0.26 s | 0.29 s |
| `/api/paths?map=AmbroseValley&humans=1-&limit=2000` | 217.5 KB | 0.23 s | 0.23 s |
| `/api/matches/fbbc5d02-dd79-42fb-bba5-d768023891c8` | 7.0 KB | 0.25 s | 0.14 s |
| `/api/box?map=AmbroseValley&layers=killH,routeH,spawnH&u0=4000&v0=4000&u1=6000&v1=6000` | 10.9 KB | 0.60 s | 0.80 s |
| `/api/spawns?map=AmbroseValley` | 0.6 KB | 0.10 s | 0.11 s |
| `/api/inferences?map=AmbroseValley` | 16.5 KB | 0.48 s | 0.54 s |
| `/api/inferences?map=AmbroseValley&types=untracked_opponent` | 39.4 KB | 0.30 s | 0.44 s |

In the database every query of these routes takes under 50 ms (`explain analyze`); the rest is round trips to Neon over HTTP and building the JSON.
