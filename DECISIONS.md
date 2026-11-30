# Decisions and why we took them

Notes for writing ARCHITECTURE.md later. Each entry says what was decided, when, by whom, what the other choices were and why they lost. Newest topic first.

---

## Topic: code quality clean-up (decided 30 Nov 2026)

The site is graded on code quality, so the code was tidied in a set of pull requests with one rule: nothing the site does or shows may change.

- **Order: CI first, then tests, then file splits, then small clean-ups.** CI (PR #33) and the tests (PR #34) cannot change the site, and once in place they guard every later change.
- **The Users page went in before the splits (Aryan).** PR #27 (Users page) merged before MapPage.tsx and globals.css were split, so the Users page did not have to be moved onto a new layout by hand, and UsersPage.tsx was split in the same pass as MapPage.tsx. PRs #17 and #18 are stale and were left alone.
- **Claude merges each clean-up pull request itself (Aryan),** once CI is green and a browser comparison of the preview with the live site is clean.
- **Test runner: Vitest 4 in a node environment, no jsdom.** The tests cover plain logic in `src/lib` and `src/lib/server`, so no browser environment is needed. Vitest 5 needs @types/node 22 and the repo pins 20. Tests sit in `__tests__` folders beside the code.
- **CI needs no secrets and no database.** The build does not connect to Postgres, because every API route reads the request first and Next.js leaves it to request time. `scripts/check_api.py` stays out of CI because it needs a running site. `npm run typecheck` runs `next typegen` first because the code uses the route types Next.js writes.
- **CSS: ordered plain files joined by `@import` in `globals.css`.** Not CSS modules: this project's Turbopack rule sends every `.css` file through the Tailwind loader as plain CSS, so modules do not work. Not regrouped by component: several later blocks override earlier ones, so the order must stay. The split was proven byte-identical first; unused rules were deleted in a separate commit. Three rules the old minifier dropped now reach the built CSS (calendar hover and end-day colour), but later rules with the same selector always override them, so nothing changes on screen. The duplicated calendar blocks were left as they are: merging them needs a visual check of a redesign.
- **The splits moved code only.** Left in place on purpose: the Map page's canvas `draw` and `near` hit test (they close over about 15 values and shared refs), a `useMapPageData` hook (it would return about 25 values), the picker's match list, `MapView.paintTools` and its input handlers, and on the Users page the column move, resize and visible-rows code. Each split was checked by an independent read of the diff and by comparing the Vercel preview with the live site in a browser (DOM, computed styles, canvas, screenshots). Results: the CSS split (#36) matched in computed styles in 19 page states; the match files split (#37) in more than 75 states (DOM, computed styles, canvas pixels); the Map and Users page split (#35) in about 120 states plus scans of the hover tips. Not reached by the browser tool: real fullscreen, and moving and resizing columns on the Users page.
- **Not done, and why.** Merging duplicated helpers (click-outside effects, sortable headers, the two saved-choices stores, the two player cards), moving `Inferred.tsx`'s inline styles to CSS, and replacing `<img>` with `next/image`: each can change behaviour or looks and needs its own visual check. They are in the unphased backlog of PHASES.md.

---

30 Nov 2026 (Aryan): the Human and Bot spawn areas rows moved from the "Spawn" group into the "Inferred" group of the Map side panel, because spawn areas are worked out by grouping first positions and the game does not log them. Only the panel changed: their look, hover cards, counts and default state are as before, their on or off choice still lives in the layer store, and the Inferred master switch now also hides them without losing that choice.

---

## Topic: the viewer reads only from the database (decided 29 Nov 2026)

### The question

Until 29 Nov 2026 the site had two data paths that did not touch each other. The viewer downloaded ready-made files from `public/data` (one file per map with every route and event, 345 KB compressed for Ambrose Valley) and did all filtering, heatmaps and playback in the browser. The Neon Postgres database and the API routes existed but nothing in the viewer called them. The first build review (REVIEWS.md, Review 1) scored system design 6 of 10 for exactly this.

### The two options that were compared

| | Option 1: same download, served from the database | Option 2: the browser asks only for what is on screen |
|---|---|---|
| What changes | One API route builds the same whole-map bundle from Postgres | Every view asks its own small question |
| Filters | Stay instant, done in the browser | Answered by the server when the browser does not hold the full answer |
| Risk to working features | Low | Higher, three pages change how they get data |
| At real scale | Fails | Works |

### Decision (Aryan, 29 Nov 2026): Option 2, database only

The test that settled it: do not judge by this sample. Assume a full month of data with every player's file in every match.

| | Sample | One month, every player's file (estimate) |
|---|---|---|
| Matches | 796 | about 4,800 |
| Journeys | 1,242 | about 240,000 |
| Movement rows | 72,849 | about 29 million |
| Ambrose Valley as one download | 345 KB compressed | 65 MB or more |

Option 1 cannot survive that: Vercel refuses any function answer over 4.5 MB, and no browser should draw 170,000 routes. Option 1 only moves today's file behind a database. LILA grades system design, so the design must be the one that works on real data.

### Costs we accepted

- On this small sample, some actions go from instant to a short wait. Measured on the live API on 29 Nov 2026: 0.12 to 0.4 s for an answer already cached, 0.3 to 0.8 s for a new question with the database awake, 1.5 to 2 s once when the free database was asleep (it sleeps after 5 minutes idle).
- The site now depends on the database being up. If it is down, the page shows an error with a Retry button.
- The design scales but the free Neon plan does not: a real month is about 2 GB or more and PHASES.md records the plan's limit as 1 GB.
- Vercel empties its cache on every deploy, so the first visitor after a deploy pays the uncached time.

### Rules of the design

1. **The browser never downloads everything.** It asks for the slice a view needs: a heat grid, the events of the layers that are on, routes only when routes are on, one match for playback.
2. **Metadata is downloaded.** The map list and the match table of a map (id, start, duration, humans, bots, score parts) are small and are needed by the picker and the Matches page anyway. About 17 KB compressed for Ambrose Valley's 566 matches, about 150 KB for a month.
3. **Every answer says whether it is complete or cut short.** The server caps large answers (routes, markers) and says so.
4. **What is already in the browser is reused.** If the browser holds the complete answer for the current map and layer, then hover, click, box select and filter changes are worked out in the browser with no request. Only when an answer was cut short does the browser ask the server (for a filtered answer, or "which players have something inside this rectangle").
5. **Caching in three layers.** Vercel's network keeps each distinct answer for an hour (the data only changes when the ingest runs). The browser's HTTP cache keeps every answer under the current data version (`v=`) for a day, across tabs, reloads and return visits; `/api/meta`, which carries the version, only a minute, so a new ingest or deploy is picked up within minutes (see "Answers are kept in the browser for a day" below). The tab's memory holds answers by URL, bounded to the most recently used. While a new answer loads, the old picture stays on screen, and a slider asks once on release.
6. **Above the caps the picture changes, not the request size.** Routes: the server returns up to a cap and says "showing N of M", and the traffic heatmap carries the rest. Markers: zoomed out, the server returns grouped counts per cell, zoomed in, single events in view. The caps sit above today's sample, so the current site looks the same.
7. **The ready-made files in `public/data` are deleted** once every page reads from the database (Aryan: "we should rely on the database only"). No silent fallback.

### Heatmaps

- A heatmap is one grid of counts (256 by 256 cells). Its size does not grow with the data.
- The Heatmaps page follows the picker's filters (dates, humans, bots, duration, unticked matches). The table counted per day cannot answer the match-level filters, so heat is also counted per match. The per-day table answers the common case (map and dates only); the per-match table is summed when a match-level filter is on.
- **Box on the heatmap (Aryan, 29 Nov 2026):** nothing extra is loaded until someone draws a box. On the first box the browser fetches the other five grids once (the card shows loading numbers), and every later box and resize is instant because the card's numbers are sums of cells inside the rectangle. Rejected: asking the server for the 12 numbers on every box, because every resize of the box would show loading again. Trade-off: sums are exact to one cell (about 3.5 m on Ambrose Valley).

### Heat detail on zoom (decided 29 Nov 2026)

**The question.** The Heatmaps page draws from the 256 by 256 grid of `/api/heatmap`. At 1x it looks the same as the old page, which had every event in the browser. At 16x it was softer: the old page showed small separate dots for single events, the grid merged them into blobs up to twice as wide, because one cell is about 3.5 m on Ambrose Valley.

**Decision (Aryan, 29 Nov 2026): detail only for the area zoomed into.**

- The first load stays exactly as it was: the whole-map grid.
- When the user zooms in and stops, the page asks the server for a sharper grid of only the part of the map on screen. Meanwhile the heat already on screen stays and then sharpens. A place already fetched is remembered and costs no request the second time.
- The server counts the points inside the area straight from the `events` and `positions` tables (both indexed on `(map_id, u, v)`). No database reload, no new table.
- Rejected: one very fine grid of the whole map sent up front. Its size grows with the data: traffic detail would be megabytes for a month of matches, and nobody looks at the whole map at 16x.
- Why: the answer stays small however much data exists (it is bounded by what one screen can show), the first load does not get heavier, and the cost is paid only by someone who zooms in.

**Design choices** (made by the agent building it, within the decision above):

- **Fixed tiles, like map tiles.** Level `L` splits the map into `2^L` by `2^L` tiles; each tile is answered as 256 by 256 cells (the map's heat grid), so level `L` has `256 * 2^L` cells across the map and an answer never holds more than 65,536 cells. Route: `/api/heatmap/tile?map&layer&level&x&y` plus the shared filter (docs/API.md). Reason: rectangles snapped to fixed tiles give the same URL to everyone and for every pan, so Vercel's cache and the browser's memory hit; a free rectangle would almost never repeat. Rejected: arbitrary `u0, v0, u1, v1` rectangles with a cell size (no cache hits, and the server would have to cap the cell count some other way).
- **Levels 1 to 4.** The renderer draws heat in pixels of 3 CSS pixels and switches the grid from points to a smooth surface when a data cell is wider than 1.5 heat pixels. At 16x on a 1440 by 900 window (a map area 844 px tall, 1.13 CSS px per map unit) a heat pixel is 2.6 map units; level 4 cells are 2.44 units (0.22 m on Ambrose Valley), 0.93 heat pixels, so single events draw as points, as sharp as the old page. Level 3 (4.9 units) would still be 1.9 heat pixels, too coarse. The page uses the coarsest level whose cells are at most 1.5 heat pixels: level 1 from about 1.6x, level 2 from 3.3x, level 3 from 6.5x, level 4 from 13x. On screen a tile is then 576 to 1,152 px wide, so a view needs 4 to 9 tiles. At 1x (fit) the page never asks for detail.
- **Same counting rule as the pre-counted tables, checked.** A row belongs to cell `floor(u * grid)` clipped to the map, event layers add up `n`, samples count 1, the actor is the player who logged the row. Levels are the whole-map grid times a power of two and the stored `u, v` are the same 32 bit numbers the pipeline counted, so fine cells add up to the coarse cells exactly. `scripts/check_api.py` checks every map, the six page layers plus `deaths:human`, four filters (none, two days, `humans=2-`, a day with bots and duration), all level 1 tiles and the busiest tiles of levels 2 to 4: no cell differs. `traffic` (each journey once per cell) and `last_seen` are refused, because they cannot be split into finer cells and still add up; the page does not use them.
- **What is drawn while tiles load.** When the view settles, the tiles of the needed level that are in memory are drawn at once; where one is missing, the part of a coarser tile already in memory is drawn instead (for example the 8x tiles after zooming from 8x to 16x), and only where nothing finer is in memory the whole-map grid. The "Loading heatmap" pill shows until the missing tiles are in, then the heat is drawn again. Inside a tile the fine cells replace the whole-map grid; outside the tiles (the margin drawn around the screen) the whole-map grid is drawn as before.
- **The colour rule does not change.** Colours are still scaled to the busiest spot in view, coarse or detailed. So the busiest spot is red before and after the tiles arrive; what changes is that a blob splits into the separate dots it was made of.
- **Asked only when the view settles,** with a margin of 10% of the view around it. A continuous zoom from 1x to 16x asks only for the 16x tiles. An answer for a view the user has left is not drawn (it stays in memory for later). Tiles are kept by URL, so a filter or layer change makes new keys and nothing has to be cleared; requests on their way are shared.
- **Hover uses the detail.** Where detailed tiles are drawn, the hover square can shrink to one fine cell, and its count comes from the tile. The box card keeps using the whole-map grids (sums over a box do not need finer cells).
- **A pan that stops before the mouse is let go now redraws the heat.** `MapView` (src/lib/mapview.ts) does not call `onIdle` after such a drag: the drag moves the view in the pointer handler, so the frame loop sees no change, and there is no glide. The old page then kept the stretched old picture, with blank heat past its edge. Fixed in `MapView` itself during the review of the branch: a drag now marks the view as changed for the next frame, so `onView` runs during the drag and `onIdle` once the hand stops, also before letting go. This also fixes the Map page, which asks for the visible rectangle of a cut-short layer in `onIdle`. The Heatmaps page's own workaround (listening for the pointer being let go) was removed.

**Measured (29 Nov 2026, `next dev` on a laptop in India, production Neon in Singapore).**

- Human Traffic on Ambrose Valley (the heaviest page layer), zooming 1x to 16x in steps of 2 on its busiest spot: 2x asks 4 level 1 tiles (54 KB compressed in all, the largest 20.6 KB compressed, 70 KB unpacked), 4x 6 level 2 tiles (43 KB), 8x 6 level 3 tiles (22 KB), 16x 9 level 4 tiles (17 KB, 0.6 to 3.9 KB each). Each answer 0.13 to 0.6 s. Panning at 16x asks 3 tiles (a new column or row, 2 to 6 KB). Zooming back out to 1x and in again to the same place: no request.
- In the database (`explain analyze`): level 4 traffic tile on the busiest spot with `dur=60-` (563 of 566 matches) 22 ms, using `positions_map_uv`; level 4 kills tile 9 ms using `events_map_uv`; level 1 traffic tile (a quarter of the map) 26 ms, read by a sequential scan, which Postgres rightly prefers when a quarter of the table is wanted; `humans=2-` (one match) 1.4 ms through the match's primary key.
- From "view settled" (the first tile request starts, in the view's idle callback) to "detail drawn" (the pill goes, right after the sharp heat is drawn), Human Traffic on Ambrose Valley, Chrome DevTools presets applied after the page had loaded, a fresh browser per run, 3 runs each:

  | Network | 1x to 16x in one step (9 level 4 tiles, 17 KB) | 1x to 2x (4 level 1 tiles, 54 KB) |
  |---|---|---|
  | No throttling | 0.77, 0.75, 0.74 s | 0.73, 0.68, 0.63 s |
  | Fast 4G | 0.65, 0.68, 0.67 s | 0.66, 0.68, 0.72 s |
  | Slow 4G | 1.26, 1.26, 1.28 s | 1.07, 0.97, 0.98 s |
  | 3G | 4.43, 4.38, 4.40 s | 3.24, 3.23, 3.24 s |

  The view settles 0.52 to 0.66 s after the wheel (the zoom glide, then 0.14 s of stillness). The local dev server speaks HTTP/1.1, so Chrome opens at most 6 connections and 9 tiles go in two rounds; under 3G each round pays the preset's 2 s of latency. Vercel serves HTTP/2, where all tiles can share one connection and go in one round (not measured here). Until the tiles arrive the coarse heat (or the coarser tiles) stays on screen, so a slow network delays sharpness, not the picture.
- At real scale the level 1 and 2 tiles are the costly ones: a level 1 tile reads a quarter of the map's rows, so its time grows with the data, while a level 4 tile covers 1/256 of the map (its index scan walks a strip 1/16 of the map wide). Vercel's cache absorbs repeats (the same URL for everyone). If it becomes slow, levels 1 and 2 can be pre-counted at load like the whole-map grid; levels 3 and 4 stay counted on demand.

### How loading is shown

| Case | What the user sees |
|---|---|
| A table loading for the first time | Skeleton rows in the shape of the real rows, with a slow shimmer, in the site's dark style. Only if loading takes longer than about 0.15 s. |
| Data already on screen and a filter changes | The old content stays, slightly dimmed, with a thin moving bar along the top of that panel. |
| A layer switched on, such as routes | The map picture is there at once. The toggle shows a small spinner where its count sits. Routes are drawn in batches, with a pill saying "Loading routes, 300 of 900". |
| A number not yet known | A grey chip the width of the number. |
| Something fails | A short message and a Retry button in the same place. |

Also: a request starts when the mouse rests on a map tile or a layer toggle, and panning, zooming and other toggles keep working while something loads.

### The inferred layer in the database

LILA's rows are never changed. Inferred things (exit zones, extracted, disappeared, likely fall deaths, bots with human-style rows, kills with no recorded other side) live in their own tables, loaded by the same ingest, with evidence stored as JSON, and are served by their own API route. Each item points at a real match id, user id and journey number.

### Design choices made while building the database and API (stage A, 29 Nov 2026)

Made by the agent building stage A, within the rules above. Each can be changed; the reason is given so ARCHITECTURE.md can explain it.

- **One filter, one URL.** Every data route takes the same filter in the query string: `map`, then optionally `match`, `days`, `humans`, `bots`, `dur`, `excl`, written `humans=2-10` (or `2-` for no upper limit). `src/lib/filter.ts` builds the one canonical form (fixed order, sorted lists, defaults left out, the data version `v` last) and is shared by the server and the browser. Reason: Vercel's cache keys on the exact URL, so two ways of writing the same question would each pay the uncached time.
- **Excluded matches by their first 8 characters.** `excl=e325a53a,29be90a4`, the full id only when two matches of a map share the first 8 characters (the server refuses an ambiguous one). Reason: 566 full ids are about 21 KB of URL; short ids keep a GET under about 9 KB for 1,000 exclusions. Above 1,000 the browser POSTs the same parameters as JSON, which is not cached. Rejected: always POST (no cache at all) and sending the ticked matches instead (just as long in the common case).
- **The data version in the URL.** `/api/meta` gives `version` (the last ingest run id) and the browser adds `v=<version>` to every URL. Reason: Vercel keeps answers for an hour and serves stale ones for a day; a new version makes new cache keys at once after a reload.
- **The website's date is its own column.** The website shows a match on the Philippine (UTC+8) date it started; the database's `day` is the UTC date it ended (how LILA files folders). They differ for 179 of 796 matches, so `matches.local_day` was added and the `days` filter uses it. Rejected: changing the website's dates to UTC (the dates people see would move).
- **Heat is counted per match, and summed per day from that.** `heat_match_cells` holds every layer per match; `heat_cells_local_day` is its sum per map and local day, rebuilt in SQL at load and checked cell by cell against the sum before the transaction commits. The heatmap route uses the per-day table when the filter is only map and dates, the per-match table when humans, bots, duration, unticked matches or one match is set. Both give the same grid, so the source never changes the picture. The first API's `heat_cells` (per UTC day) is kept unchanged so the live site keeps working; it equals the per-match sum per UTC day (checked by validate.py and a test).
- **The Heatmaps page's layers.** Its "Kill Locations" counts every Kill and BotKill row of humans and bots, "Death Locations" Killed and BotKilled without the storm, and "Human Traffic" and "Bot Traffic" count movement samples, not "players who crossed a cell". So two layers were added: `killed` and `samples`. The first API's `deaths` (storm included) and `traffic` (cells crossed) stay. Every sample counts, including the few the old files dropped because they were not part of a two-sample segment.
- **Caps above the sample, below Vercel's limit.** Events 25,000 (Ambrose Valley has 11,266), journeys 20,000, routes 5,000 over all pages in pages of 500, box 5,000 players. Each can be lowered by a parameter (to test the cut-short path) and raised to a maximum that stays under Vercel's 4.5 MB answer limit. Over the event cap the answer becomes counts per cell, not a bigger list. Why these numbers: today's site must look the same, and no screen can show more.
- **Compact rows.** Lists come as column names plus arrays, and rows point at matches by an index into the answer's own id list. Reason: a 36 character match id in each of 11,266 events would be most of the answer.
- **Rectangles in whole numbers.** A rectangle is `u0, v0, u1, v1` from 0 to 10000 and is compared with positions rounded the same way, so the server's box agrees with the browser's. A plain index on `(map_id, u, v)` of events and positions answers it; routes that cross a box without a sample inside it are found by widening the box by the map's longest line between two joined samples (`maps.max_step`, set at load).
- **Spawn areas are made by the pipeline, exactly as the old file.** The script behind `spawn_points.json` was never saved; it was recovered from the analysis chat's log. Its grouping walks points in an order that numpy's unstable sort decided, so `pipeline/spawns.py` copies that order to give the same ids. Centres are served exact, not on the old 1024 pixel grid (up to 5 units of 10,000 apart).
- **A spawn is the first movement sample.** The old Map page took the first sample of the first route segment, which differs for 9 journeys whose first sample is followed by a gap of more than 60 s. The first sample is where the player was first seen.
- **Single-sample journeys.** Three journeys have one movement sample. The old files left them out. The API keeps them in the journey summaries (they did spawn), but not in routes or box select, since there is no line to draw or step to.
- **Spawn areas and the inferred layer are counted over the delivery.** With one delivery holding all the data, as now, that is exact. With many deliveries they must be counted again over the whole database; noted in PHASES.md.
- **Previews share the production database.** The Neon integration on this project does not make a database branch per preview: every database variable is set for Production, Preview and Development, and old previews showed the new load right after the reload. So a pull request's preview always sees production data, and a reload is seen by every deployment at once. This is why every schema change had to be additive.

### Design choices made while moving the pages onto the API (stage B1, 29 Nov 2026)

Made by the agent building stage B1 (Matches, match pages, picker, search, Heatmaps), within the rules above.

- **The browser's memory is keyed by the request URL.** The URL is the canonical query with `v=` (the data version), so it is the same key Vercel's cache uses, and a new load of the data makes new keys at once. Answers stayed for the life of the tab (since 29 Nov 2026 the memory is bounded and the browser's HTTP cache keeps them a day, see "Answers are kept in the browser for a day"); requests on their way are shared; a failed request is not kept, so Retry asks again. Rejected: a data-fetching library (SWR, React Query): the needs are small (one cache, stale-while-loading, drop late answers) and a library would add its own caching rules on top of the URL rule.
- **Heat layers are kept one by one.** Each layer of a heat answer is stored under its own key (filter plus layer), so a question for several layers asks only for the missing ones, in one request. This is what makes "the first box loads five layers once, then every box is instant" work, and also makes switching back to a layer already seen free.
- **Heat is drawn from cells as points, or as a surface when zoomed in.** Each of the 256 by 256 cells becomes a point of its weight at the cell's centre and goes through the existing renderer (screen-fixed blur, colours scaled to the busiest spot in view). Where a cell is wider than 1.5 heat pixels (zoomed in) the counts are spread bilinearly between cell centres instead, so the picture never shows the grid. Trade-off: at 16x hot spots are softer and up to one cell off; at 1x the picture matches the old one.
- **The hover tip never shows a cell smaller than a data cell.** Zoomed in, the hover square stops shrinking at one data cell (about 39 map units), so "N per match" is a real count and not a share of a cell.
- **The box card counts cells whose centre is inside the box.** Sums use a running-total table per layer, so any box costs four lookups per layer. "Per match" divides by the `matches` of the answer; "vs. avg" is the box's share of the layer's total divided by the box's share of the map, as before.
- **The match tables of all three maps load together** (27 KB compressed) and build the same `Meta` as the old `meta.json`. The Matches page, the search and the picker need all of them, and the Map page uses their match numbers (`Match.k`) for every answer it holds.
- **A match page shows its match before the match tables arrive.** It asks for `/api/meta` (for `v=`) and then the match; the header, the playback and the tabs work from that one answer. "Match 3 of 566", the arrows and "Open in Map" wait for the match tables (grey chips until then).
- **No stale match under another match's name.** When the id changes, the old match is not kept on screen while the new one loads (unlike heat, where the old picture dimmed is right).
- **Journeys with one movement sample are left out of playback,** as the old files did: they have no route to draw and would count as a player who is never on the map.
- **Filter changes in the picker ask once.** The picker already applies its filters only on Apply; the heat request also waits 0.25 s while old heat is on screen, so quick changes ask once. Hovering a map tile, a heat layer link, Apply or a match row for 0.12 s starts the request early.

### Design choices made while moving the Map page onto the API (stage B2, 29 Nov 2026)

Made by the agent building stage B2, within the rules above. After this stage nothing on the website reads a file from `public/data`; the files are deleted (rule 7).

- **One request per layer, only while it is on.** Each of the seven event layers asks `/api/events` for its own group and actor (Kills by humans is `groups=kill&actor=human`), spawns and last positions ask `/api/journeys` per actor, routes ask `/api/paths` per actor, spawn areas `/api/spawns`, the inferred group `/api/inferences`. A layer that is off asks nothing; resting the mouse on its toggle starts its request early. Reason: the rule says the browser asks for what the layers that are on need, and one URL per layer keeps each answer cacheable on its own, so switching a layer off and on again, or back to a map already seen, costs nothing. Rejected: one events request for every group (101 KB for Ambrose Valley when the default view needs 35 KB of it).
- **Layer counts from a per-match table, `/api/counts`.** The side panel shows a count for every layer, including the ones that are off and were never downloaded, and the counts must follow the filters. `/api/counts` gives, per match, the count of every Map page layer (16 KB compressed for Ambrose Valley, about the size of the match table); the browser adds up the rows of the matches the picker keeps. So a filter change asks nothing, also for layers that are off. Rejected: the `counts` of `/api/events` (they follow the filter, so every filter change would ask again), and new columns on `/api/matches` (bot counts are not stored per match, and adding them would need a reload of the database).
- **Complete answers are filtered in the browser.** The first question for a layer is always the map's answer with no filter. When it says `complete`, the picker's filters (days, humans, bots, duration, unticked matches, one match) are applied to it in the browser, so they stay instant, as before. Checked: with the sample's caps, changing the filter on the Map page makes no request.
- **Cut short: ask the server with the filter.** When the map's answer was cut short, the layer asks again with the filter, 0.25 s after the filter settles. Until the answer arrives the layer's old markers stay, drawn at 45% strength, with the moving bar along the top of the map.
- **Events cut short are drawn as groups, then asked for by rectangle.** A grouped answer (counts per cell, with the mean position of the cell's events) goes through the same grouping and badges as the clusters of single events, so it looks the same; a cell is never shown as a single event, because it has no match or moment. From 2x zoom the layer asks again for the visible part of the map, widened to whole tiles (a tile is 10000 / 2^(level + 1) units for zoom 2^level, so small pans ask nothing new and equal views give equal URLs), with cells of 1/64 of the rectangle, 0.3 s after the view stops moving. Once the rectangle holds fewer events than the cap, its single events are drawn. The data note then says "Some markers are counts per place, zoom in to see each one".
- **Routes cut short: draw what came, and say so.** The server's first routes (in match order) are drawn and the data note says "Showing 300 of 552 human routes". Routes come in pages of 300 and are drawn as each page arrives, with the pill "Loading routes, 300 of 552". Spawns and last positions cut short say "Spawns and last positions of N of M humans".
- **Box select.** When every layer that is on is complete (and the routes, which decide who can be stepped to), the box is worked out in the browser exactly as before. Otherwise the list comes from `/api/box`; until it arrives the card shows a spinner in place of "1/10". The box's backdrop shows its players' whole journeys, so the first box also loads the routes, spawns and every event layer of the map once (the same answers as switching those layers on), as the Heatmaps box does for its five layers; later boxes are instant. When those answers are cut short, the backdrop shows what was returned and the card's top is not held (its height is not known). The Selected area card counts single events inside the box; for a layer cut short it asks `/api/events` for the box's counts (`cap=1&cell=10000` with the rectangle, 0.3 KB).
- **The selected player comes from their match.** Their card, route and every event come from `/api/matches/<id>` (about 2 to 7 KB, kept in memory), not from map-wide data, so they show even with the routes layer off. The match starts loading when the mouse rests on one of the player's markers for 0.15 s, and the players before and after the active one in a box are loaded ahead. While the next player's match loads, the last card stays, dimmed; the first time, a card of grey bars stands in its place. The notes about kills whose other side has no file (`untracked_opponent`) come from the same answer.
- **One match on its own uses that match's answer.** Open in Map from a match page, or a click on a match in the picker, draws every layer from `/api/matches/<id>` (already in memory after the match page) unless the map's complete answer for a layer is already here.
- **Journeys with one movement sample are shown as spawns.** Three journeys have a single sample (two humans on Ambrose Valley, one on Lockdown). The old files left them out; they are real players who were seen once, so their spawn marker is drawn, they count in Human spawns (554 instead of 552 on Ambrose Valley, 170 instead of 169 on Lockdown), and clicking them shows their card. They have no route, so they are not in the routes, a box cannot select them, and they do not count as last seen (none of the three is alive at its last sample).
- **Caps.** The page uses the API's own caps (events 25,000, journeys 20,000, routes 5,000, box 5,000), all above the sample, so the site looks as it did. Pages of 300 routes, so Ambrose Valley's 552 human routes come in two batches.
- **Testing knob.** The Map page's URL takes `?caps=low` (events 1,000, routes 300, journeys 300, box 50) or `?cap=N`, and sends those caps, so every cut-short path runs on the sample. It was used to check grouped events, zooming in to single events, "Showing 300 of 552 human routes", a filter change asked of the server, and box select by `/api/box`. Documented in docs/API.md.
- **The last comparison with the files.** `scripts/compare_api_with_files.py` was run one last time against a dev server at commit a5199af (29 Nov 2026), before the files were deleted: for all three maps it compared the match list and score parts, journeys and user ids, routes, events, spawn areas, the inferred layer, heat (no filter and two filters) and three box selects. Result: 0 differences, 35 notes, every note explained (positions off by 1 of 10,000 from rounding, the 3 single-sample journeys, spawn centres up to 5.1 units from the old 1024 grid, heat cells on a cell edge, 11 and 7 samples the files dropped). The script, the files and the scripts that built them (`build_viewer_data.py`, `build_match_score.py`, `build_player_ids.py`) were then removed; git history keeps them. `pipeline/infer.py` no longer writes files unless given `--out <folder>`, and the tests that read the files now check the same things against the clean tables (the spawn areas keep the old file's numbers inside the test).

### Answers are kept in the browser for a day (decided 29 Nov 2026)

**The decision (Aryan, 29 Nov 2026):** "Answers should be kept in the browser for longer than the life of the tab because I expect there will be frequent visits. I think it should update once a day, assuming that when we have real data, it'll also update once a day."

**The design.** The browser's own HTTP cache does the keeping; no new store was needed.

- Every data URL already carries `v=`, so a new ingest gives new URLs. An answer under the current `v` is sent with `Cache-Control: public, max-age=86400, s-maxage=3600, stale-while-revalidate=86400`: the browser keeps it a day, across tabs, reloads and return visits, and serves it from disk with nothing sent over the network. Vercel's part (`s-maxage`, `stale-while-revalidate`) is unchanged.
- `v` is now the ingest run id and the deployment (`3.dpl_...` on Vercel, `3.local` elsewhere), given by `/api/meta` as `v`. Reason: answers are kept a day, so a deploy that changes what a route answers (a new field, a fix) must not meet answers the browser kept from the deployment before. Vercel empties its own cache on every deploy; the browser does not, so the deployment has to be in the URL.
- The server only says "keep a day" when the request's `v` is the current one. It reads the last ingest run (one small query, run beside the route's own queries and remembered for a minute per server instance; `/api/meta` refreshes it). A request with no `v`, an old `v` or a made-up one gets the short header of before (`max-age=60`), so nobody can pin an answer for a day under a URL that does not change when the data does, for example by asking a future `v` before that ingest exists.
- `/api/meta` is the one answer checked often: `public, max-age=60, s-maxage=60, stale-while-revalidate=60` at first; changed on 30 Nov 2026, see "Meta is checked in the background" below.
- POST answers stay `no-store`. Error answers (400, 404, 500) now say `no-store` too; before they had no header, and a 404 may be kept by a browser by its own rules.
- `?caps=low` and every filter are part of the URL, so they are separate answers, kept the same way.
- Next.js 16 with `cacheComponents` keeps the route's own `Cache-Control`: checked with `curl -D -` on a production build (`next start`), see the numbers below.
- The tab's memory (`src/lib/api.ts`) stays the first layer and is now bounded: at most 600 answers or about 80 MB of JSON text, least recently used dropped first. A request on its way and `/api/meta` are never dropped. A view that still shows a dropped answer keeps it on screen (`useQuery` holds it), and asking again simply loads it again, from the HTTP cache.

**Worst case staleness for a returning visitor after an ingest or a deploy: about 4 minutes, one page load.** The page asks `/api/meta` on every load. Vercel's network may hold the old `/api/meta` for up to 1 minute plus 1 minute stale while it refreshes; the browser may hold its copy 1 minute plus, in Chrome, 1 more minute served stale while it refreshes in the background. After that the page gets the new `v` and asks new URLs. A tab left open keeps its `v` until it is reloaded, as before. Well inside the owner's "once a day".

**Rejected.**

- A store of our own in the browser (Cache Storage or IndexedDB). The HTTP cache already keeps the answers across visits once the header says so (measured below), with its own size limit and eviction. A second store would be more code that has to agree with the first.
- `max-age=86400` for every GET whatever its `v`. Simpler, but an unversioned URL, or a `v` asked before it exists, would then be pinned for a day with the wrong data.
- `immutable` on versioned answers. Not needed: within a day the browser does not ask anyway, and `immutable` would make a forced reload skip them too.
- Asking `/api/meta` with `no-cache` (revalidate on every load). It would cost one round trip on every page load with no ETag to make it small, for a gain of a minute.

**Measured** (29 to 30 Nov 2026, production build on this laptop, `next start` on port 3417, Playwright with Chrome and a persistent profile, the database in Singapore). Visit 1 starts with an empty profile and goes /map, /heatmaps/kill-locations (zoom in once, draw a box), /matches and one match's live map; the browser is closed, 125 s pass (so `/api/meta`, kept 60 s plus 60 s, is old), the browser is opened again on the same profile and the same steps are repeated. On visit 2 the only API request that went over the network was `/api/meta` (0.9 KB, on the first page; the later pages took it from the cache, under a minute old). Every other API answer came from the disk cache. Numbers in "Performance numbers", "First visit and return visit".

**A new version is picked up.** With `/api/meta` intercepted in the test (CDP, the database untouched) to answer version 4, every page asked new URLs (`v=4.local`), got them from the server and drew (the Map page in 1.5 s, the 12 layer answers over the network again). No console errors on any visit.

**What Vercel actually sends (checked on the live site, 30 Nov 2026).** Vercel removes `s-maxage` and `stale-while-revalidate` from a `Cache-Control` header that comes alone. A visitor gets `public, max-age=60` for meta and for data without the current `v`, `public, max-age=86400` for data under the current `v` (`x-vercel-cache: HIT` on the second request, still HIT with `age: 587` ten minutes later), and `no-store` for errors. So Chrome's extra minute of stale meta in the 4 minute estimate above never happened on Vercel; the browser lifetimes that matter (a minute, a day) are as designed. `scripts/check_api.py` now compares those lifetimes rather than the full header text, so it passes both locally and on Vercel.

### Meta is checked in the background (decided 30 Nov 2026)

**The problem.** Vercel adds an `Age` header to answers from its network (meta: often 10 to 60 s), and the browser counts it against `max-age=60`. So meta often arrived nearly or fully expired, and most page loads asked it again and waited: one 0.7 KB request, and one round trip before the first data request, because every data URL needs `v`.

**The change.** Meta is sent with two headers. `Cache-Control: public, max-age=60, stale-while-revalidate=240` for the browser, and `Vercel-CDN-Cache-Control: max-age=60, stale-while-revalidate=60` for Vercel's network (the same lifetime it had). Vercel's documentation ("Cache-Control headers", read 30 Nov 2026): when `Vercel-CDN-Cache-Control` is set, Vercel uses it for its own cache, does not pass it on, and passes `Cache-Control` on unchanged, `stale-while-revalidate` included. A browser that supports `stale-while-revalidate` (Chrome and Edge) then uses the meta it holds at once for up to 5 minutes after the meta was made, and asks for a fresh one in the background. Browsers without it behave as before.

**Worst case staleness after an ingest or a deploy: about 5 minutes, then one more page load** (was "about 4 minutes" on paper). Vercel's network may hand out the old meta for up to 2 minutes after it was made; a browser may use a copy it holds until 5 minutes after the copy was made. Every old copy was made before the ingest or deploy, so from about 5 minutes after it every page load gets the new `v`. Well inside the owner's "once a day".

**Weighed and not done.**

- A shorter lifetime in Vercel's network than in the browser, to keep `Age` small. It would not remove the wait on a return visit after more than a minute, and it would call the database more often.
- Remembering the last `v` in localStorage and starting data requests at once, rechecking meta in the background and reloading the data if `v` changed. It removes the round trip for every browser and every gap, but it is a new code path in every page's loading (two answers for one view when `v` changed) for a 0.7 KB request; the header change gets most of it for Chrome with no code path.

**Can only be confirmed after the merge.** Preview deployments are behind Vercel's login. After the deploy: `curl -s -D - -o /dev/null https://afterlilablack.afteraryan.com/api/meta` should show `cache-control: public, max-age=60, stale-while-revalidate=240` and no `vercel-cdn-cache-control` line (run twice: `x-vercel-cache: HIT` the second time); in Chrome DevTools, a reload of /map 2 minutes after the first should show `/api/meta` from "(disk cache)" followed by a background request for it. Checked before the merge: a local production build (`next start`) sends both headers, and `scripts/check_api.py` passes against it and against the live site.

### The zoom buttons stay where they are when a player card opens (decided 30 Nov 2026)

**The decision (Aryan, 30 Nov 2026):** when the player card opens, the zoom buttons stay exactly where they are without a card. If the card overlaps them, it overlaps them: the card is above them.

Before, the Map page moved the zoom buttons 396 px left and the Live Map 354 px left when a card was open; in a window about 1440 px wide they landed on the tool bar at the bottom centre. The two CSS rules that moved them are removed. The card has `z-index: 6` and the zoom buttons none, so the card covers them and a click there goes to the card. The Heatmaps page and its Selected area card are unchanged.

### The API for the Users page (decided 30 Nov 2026)

Made by the agent building the API, before the page itself. A user is a human account (a UUID user id); a journey is one user in one match. Bots are out of scope. Contract in docs/API.md (`/api/users`, `/api/users/journeys`, "Picked journeys").

- **Two answers, not one.** `/api/users` is the table, one row per user (245 users, 8 KB compressed). `/api/users/journeys` is every human journey (781, 34 KB compressed). The table is metadata, like the match table: the page needs it at once, it grows with the number of players, not with the number of matches, and it is downloaded whole and filtered in the browser. The journeys grow with every match (about 4,700 at a month, about 200 KB compressed; with every player's file in every match about 48,000), so they page and can be asked for a few users only (`user=`). Rejected: the journeys inside the users answer (every visit would pay for the longer list even when nobody opens a user), and the table worked out in the browser from the journeys (the same reason, and the page would wait for the larger answer before showing anything).
- **Time in a match is first row to last row.** `seconds` is `journeys.last_t - first_t`, rows of any kind, so the users table is one pass over `journeys` and `matches` with no lookup per journey. It differs from `endT - firstT` of `/api/journeys` for 9 of 781 journeys, by 1 to 6 seconds, where a loot or kill row comes after the last movement sample: the player was still in the match then. Rejected: `endT - firstT`, which needs the first sample and the death row of every journey (two index lookups each) for a difference of 26 seconds over 87 hours.
- **How a journey ended uses the ingest's `outcome`** (as `/api/matches/<id>`): killed by a player, by a bot, by the storm, alive at the last sample. The journeys answer also carries `died` coded as `/api/journeys`, so the two agree row by row (checked).
- **Drawing chosen journeys: `pick=` on the Map page's routes, not a new route.** `/api/paths`, `/api/journeys` and `/api/events` take `pick=e325a53a.0,29be90a4.3` (match id by its first 8 characters as in `excl`, then `j`). The answers keep their shapes, so the Map page's drawing code (`routesOf`, `endsOf`, `eventsOf`) reads them unchanged, and every rule those routes already have (caps, `complete`, the filter, POST for long lists, cache headers) applies. Rejected: a new `/api/users/draw` route giving routes, ends and events in one answer (a fourth shape to draw from, and one request even when the page shows only routes); and selecting by user (`user=` on the three routes), which cannot draw a few journeys of a user and gives the same URLs only when whole users are chosen.
- **Up to 500 picked journeys in a GET** (about 6 KB of URL, 300 journeys are 3.3 KB), so a choice of a few hundred is one cacheable URL; up to 5,000 in a POST, which `askRoute` sends by itself. The canonical form sorts the list, so the same choice in any order is the same URL.
- **The pick is joined on the first 8 characters.** An equality Postgres can sort or hash: 7 ms for the events of 554 picked journeys, against 97 ms with the first version, a `case` it could only loop over.
- **No schema change and no reload.** `journeys_user` answers `user=`; everything else is the tables as loaded.
- **Checked** (`scripts/check_api.py`): every value of the users table against the clean tables, the users' matches adding up to the 781 human journeys, every journey row against the clean tables and against `/api/journeys` per map, pages, and for every map routes, spawns, ends and events of picked journeys (a third of the humans, plus every journey of a match with two humans) equal to the same journeys in the map-wide answers. All of this was run against a local Postgres 16 behind a stand-in for Neon's HTTP protocol, whose answers to 19 existing URLs equal the live site's value for value.

### The Users page (30 Nov 2026)

Made by the agent building the page, on the API above, then changed after Aryan's review of the first screenshots (round 2, same day). For a designer comparing human users by behaviour: "these 5 who never came back, next to these 5 who keep coming back". Bots are not on the page.

- **Layout.** Rail, a Users panel, the map stage. "Users" sits in the rail under its own label, "Player data", with a two-person icon drawn in the style of the other view icons. The panel is 32% of the window, between 400 and 500 px, so the map keeps 59% of the space right of the rail at 1280 and 60% at 1440 (68% and more with the rail closed).
- **Three panel states, one control.** A small pair of chevrons straddles the panel's right edge: ‹ hides the panel (the map takes the width, and a › at the map's left edge brings it back), › lays the whole table over the map, and ‹ there brings the map back. The state is kept with the page's other choices. The Map and Heatmaps side panels got the same control with two states (shown, hidden), kept in the same store; nothing else on those pages changed. The rail keeps its own hamburger; every combination of rail and panel was checked at 1280, 1440 and 1920 (the map canvas always matches its stage).
- **Filters are a query, not sliders** (Aryan: "run all sorts of queries on any field ... combine filters with AND / OR ... look more like the site"). Rows of [field] [operator] [value] ×, with one AND or OR for the list and one level of groups with their own AND or OR, so "(matches = 1 and first seen before 13 Feb) or days ≥ 2" can be written. Every field of the table can be used: numbers take =, ≠, >, ≥, <, ≤, between ("Avg time" as m:ss); dates is, before, after, between, chosen from the days in the data; the user id contains or is; a map played or not played. A condition with no value does nothing, the count follows as one types, "Clear filters" empties it. Drawn with the site's own pill dropdowns (`Select`) and an input in the style of its search field, 32 px high like the Matches page's controls; with no condition the builder is one line ("+ Condition", "+ Group"). On a narrow panel the dropdowns shorten their labels rather than break the row. The histogram sliders are gone from this page (the map picker keeps them).
- **The query runs in the browser, and is ready not to.** It is one plain object (`Query` in `src/lib/userquery.ts`, kept in the page's saved state) and one pure function, `passesQuery`. The whole users table is already in the browser (245 rows, 8 KB; about 1,500 rows and under 100 KB at a month), and filtering 1,500 rows takes a few milliseconds, so asking a server would only add a round trip per keystroke. If the table outgrew one download, the same object would be sent to the server. The users table is an aggregate over journeys, so the server would then need a stored per-user table (one row per user, refreshed at load) with indexes on the fields, rather than an index on the raw journeys rows.
- **The table shows every field,** in the Matches page's table style (header, borders, row hover, sort arrows), with 32 px rows. Tick box, User and the Journeys strip stay on the left; the rest scrolls sideways: Matches, Days, Kills, Avg time, Loot, First seen, Last seen, then how journeys ended (killed by a bot, by a player, in the storm, no death logged; each headed by its strip colour, named in the tooltip) and matches per map (headed by the map's thumbnail). Every column sorts; default Matches, most first. Over the map the whole table fits at 1440 and the strip takes the width left over. A filter shortcut on the column headers was left out: it would add an icon to every header for something "+ Condition" already does in one click.
- **A strip of 49 matches fits.** Blocks are 6 px wide with 2 px between them and shrink to fit; above 18 matches the gaps go to 1 px, so every row keeps the same height.
- **Outcome colours are who ended the journey,** in the site's colours: killed by a player in the human yellow, by a bot in the bot purple, the storm in the storm blue, no death logged a hollow block.
- **Group colours** A turquoise `#40f0d0` and B pink `#ff5fd2`. A was orange at first and read weakly on Grand Rift's brown ground; turquoise was chosen from candidates drawn on all three maps (it is greener than the storm blue and bluer than the loot green). Selected users with no group are drawn in a neutral light grey (round 5 below; an own colour per user, used until then, was dropped). Markers take the route's colour as their outer edge, so no legend is needed on the map.
- **Selected and grouped rows** take a quiet tint of their colour. In those rows the blocks not drawn on the map (another map, or not First or Last) are drawn at 42%, plainly there and plainly weaker.
- **Groups.** Users are selected with a click and put in group A or B with the A and B chips of the Compare part of the row above the table (round 7 below; at first a tick put the user straight into an "active" group, then an "Add to A" or "Add to B" button did it). Filters never change the selection or the groups, except that opening a link with a filter and no selection selects the users the filter leaves (round 7). The eye menu (round 7) shows the selected users, group A or group B, always within the filters.
- **The map bar** (the Map page's floating toolbar) has three parts split by the toolbar's divider: the maps (thumbnail and the selection's journeys on it; none: dimmed, cannot be chosen; the default is the map with the most), All / First / Last (each user's every, first or last match over every map; the counts follow), and three marker toggles drawn with the site's glyphs: kills and deaths on, loot off (loot covered the map). Spawns and "last seen" ends always show; a death or storm death is the end of its journey and shows with Deaths. Only kills and loot are asked of the server, and only while on; deaths come from the journeys' ends. Each colour's routes are drawn as strong as its own number of journeys allows, and the colour with fewer journeys goes on top, so 5 one-match users are not buried under 94 journeys of 5 regulars.
- **Hover and click.** Hovering a row lights that user's journeys and dims the rest; hovering a block lights that journey (or its user, if the journey is not on the map). Hovering a route or marker marks its row and block. Clicking a block draws that journey alone, switches the map if needed and zooms to it; clicking it again (or Esc) goes back. Clicking a route or marker opens the Map page's player card (with its button to the match's Live Map); the journey then moves into the free part of the map beside the card, as the card's own "show route" does, and clicking a block while the card is open moves the card to that journey.
- **Asking.** The users table and every journey are asked once (8 KB and 34 KB compressed). The map asks `pick=` for the journeys on the map shown, 0.25 s after the selection settles; the old picture stays, with the moving bar, while the new one loads, and an unticked user disappears at once.
- **Text taken out in round 2:** the hover legend on the Journeys heading (the outcome columns now carry the colours), "Clear A" / "Clear B" (the × on each chip), "Route" in the map tooltip (the line already says the match), journey counts in the map buttons' tooltips (the button shows the count), first and last seen in the user id's tooltip (now columns), "Click to sort" in the heading tooltips. Kept although they repeat the strip, because they were asked for and sort: Matches (the strip's block count) and Days (its day groups).
- **Shared code.** Markers can take any edge colour (`edgeSprite`; `sprite` is unchanged). `PanelEdge` in `ui.tsx` is the panel control of all three pages. The map picker is as it was before this page.
- **Speed.** With the answers copied six times (1,470 users, about a month), on a production build: a filter step 20 to 65 ms to the next frame, a tick 30 to 55 ms, hovering a row redraws the map in the next frame. Rows redraw only when their own tick or strip changes; hover marks rows by class, with no React render.

**Round 3 (polish after the v2 screenshots, and fixes from a code review of the branch, 30 Nov 2026).**

- "Where" is said once: inside a group the first row has no word. "+ Group" shows only once a filter exists; the add button says "Filter". Over the map the builder keeps the width it has beside it (at most 460 px).
- The split view shows whole columns: the strip takes what is left beside the columns that fit (at least 110 px), so the visible part ends on a column's edge (Matches and Days at 1280, three columns at 1440). A thin shadow on the right edge says more columns are hidden. The outcome headings are the site's glyphs in the strip's colours (bot, human, storm bolt, last-seen pin).
- The two group chips have no box around them (the "active" chip's selection tint went with the active group in round 5). The count keeps clear of the panel's edge control; the add buttons and chips line up with the title.
- The map bar is centred in the room left of the zoom buttons, and the player card stops above the bar, so bar, zoom buttons and card never overlap (checked at 1280, 1440 and 1920, panel shown and hidden, card open and closed).
- Review fixes: `X-Canonical-Query` is sent only on GET answers (a POST's lists can make it larger than some HTTP clients accept). Picked events are asked with the events route's largest cap (100,000), and an answer still cut short says "Too many kills and loot to draw" instead of drawing nothing. Picked routes come in pages of 500, the route's default. A saved Users state is checked field by field on load (known fields, operators that fit, string values, one level of groups, groups A or B only, sort as key and direction), so an old or damaged one can never break the page. The table goes back to the top when the query, "Only ticked" (now "Only selected and grouped") or the sort changes. A failure of the journeys request shows the error with Retry in the table. Own colours were kept per user while ticked (dropped in round 5). Changing a field to or from "Avg time" clears the value, and "1:30:00" is not read as a time. The date choices and the dates shown come from the data's days (`localDays` of `/api/meta`), not a fixed list of five. Hover works out which journey is lit once per draw, not once per journey.

**Round 4 (after Aryan tried the preview, 30 Nov 2026).**

- **A journey card that steps.** The Map page's player card, reused, with two steppers in its right tab in the card's own style: users ‹ 2/7 › (the selected and grouped users in the table's order) and journeys ‹ 3/22 › (that user's journeys in time order, limited by All, First or Last, the set the map draws). Left and right step journeys, up and down step users, Esc closes, when the focus is not in a field. It opens from a row's user id (on that user's first journey), from a block (on that journey; the open one again closes it), from a route or marker on the map, or from the card button at the end of the map bar (on the first selected or grouped user's first journey on the map shown). The card has its normal width: only the users stepper is in its tab, beside the id and a small group marker (dot and A or B, as the chips); the journeys stepper has its own row under the tab, above the day and time it changes. Stepping stays on the map shown (round 5 below); the matches one step away start loading early.
- **The current journey is drawn the Map page's way.** Everything else is painted on a layer of its own and put on the map at 20%, as one picture; the journey goes on top with a dark edge (3 px line, 2.6 px edge at 85%) and its markers 1.15 times larger, as the Map page's selected player. Its row gets a stronger tint and a bar at its start, its block an outline. The earlier "a block draws its journey alone" is replaced by this: one way to look at one journey. Closing the card returns to the plain selection.
- **How journeys with no death logged ended, inferred.** `/api/users` gives `extracted`, `droppedOff` and `fell` per user and `/api/users/journeys` gives `inferred` per journey, from the inferred layer's `extracted`, `disappeared` and `likely_fall_death` (277, 57 and 5 of the 339 journeys alive at the last sample; per user they add up to `alive`, which stays as logged). Joined at query time from the `inferences` table: no schema change. `scripts/check_api.py` checks both answers against `/api/inferences` of every map. The page calls them Extracted, Dropped off and Fell; the Map page keeps its own names. Their column tooltips say "inferred, not logged", and a fall, the weakest of the three (the rule's confidence is "assumption"), adds "our assumption". On the card the "Last seen" line says, for example, "Extracted (inferred, not logged)".
- **The strip has six end colours:** killed by a player (human yellow), by a bot (bot purple), the storm (storm blue), extracted (green `#4fd66a`), dropped off (red `#ff4d4d`) and fell (white, the colour of the death glyph). The green and red are clear of the group colours (turquoise, pink); the own-colour list lost its red and lime for copper and a light green that is not the strip's.
- **Headings people can read.** The three death columns are the death glyph with who ended it (bot, player, storm bolt). Extracted and Dropped off use the inferred layer's own signs (an arrow out, a dash) in the strip's green and red; Fell is the death glyph with the inferred fall arrow. Kills and Loot are their glyphs. "Avg loot" (loot per match, one decimal) sits beside "Avg time" as a pair; total Loot stays. Every one has a tooltip, and the new fields are query fields too.
- **Alignment cannot drift.** The cause was that a heading's content and its cells' content did not share an edge: the sort arrow sat after a right-aligned label, and headings and cells had different paddings at the ends. Now each column has one width, set once on its `<col>`; heading and cells share one padding and one alignment; a right-aligned heading keeps its arrow on the left, so its label ends where the numbers end; the resize handle lies inside its own heading, so it adds no width. A browser check (`align.js` in the session's scratchpad) compares, for every column, the heading's content edge with the first and last visible rows' content edge: at 1280, 1380 with the rail hidden, 1440 and 1920, in the split and full views, scrolled to the left, the middle and the right, after a resize and after a move. All 33 measurements: 0 px.
- **Fell follows the storm column** by default (bot, player, storm, fell, extracted, dropped off). A saved order equal to the earlier default is read as never moved, so it gets the new one; an order the person made is kept.
- **Columns resize and move.** Drag the edge of a heading to resize (double-click resets); drag a heading sideways to move its column (a click without a drag still sorts). Tick box and User stay first. The fixed left part is tick box, User, and Journeys while it is the first column after User; moved elsewhere, Journeys scrolls with the rest (the simplest rule that keeps the fixed part a fixed width). Widths and order are kept in the saved state and checked on load. Every column keeps its width and the table scrolls sideways when they do not fit, in the full view too; only the strip takes room that would otherwise be left empty (and, in the split view while it is fixed, the room that makes the scrolling part show whole columns).

**Round 5 (selection, groups by hand, the map shown and view links, 30 Nov 2026).**

- **A selection is neutral; groups are assigned by hand.** This replaces the active group and the own colour per user. A click on a row (or its tick box) selects or deselects the user; selected users with no group are drawn in one neutral colour (`#dfe3ee`) in the row, the tick box and on the map. The actions appear only while users are selected, as in Airtable, Gmail and Linear, with no sentence explaining what to do: a selection bar shows "N selected", "Add to A", "Add to B", "No group" and an × that clears the selection. "Add to A" puts every selected user in group A (out of B if they were there) and empties the selection; the same for B (since round 7 the selection stays, and the bar is the Compare part of the row). Each Add button shows its group's count, muted. The row is one line of one height in every state, so the table never moves: in the split panel the bar takes that line in place of the legend and "Only selected and grouped", which come back when the selection is cleared; over the map, where there is room, they stay beside it. "No group" (shown only when the selection has grouped users) takes the selected users out of their group and keeps them selected. The header box selects every row in the list, or takes them all out when all are selected. The map shows the grouped users and the selected users together; "Only selected and grouped" shows the same set in the table, whatever the filters. A grouped row keeps a stronger tint and a 3 px bar in its group's colour when it is not selected, and says "Group A" or "Group B" on hover. Own colours were dropped because a user's colour changed meaning when a second group got users.
- **The map shown decides the card's journeys.** Stepping (the two steppers, the arrow keys, the card button in the map bar) goes only through journeys on the map shown, and the users stepper counts only selected and grouped users with a journey there, so the map never jumps while stepping. A card opens on another map only from a click in the table (a block, or the id of a user with no journey on the map shown); that map then becomes the chosen one, so the map stays when the card closes. The card button in the map bar is a plain button at full strength when the card is closed and has the selected look when it is open; it had the marker toggles' faint look and seemed disabled.
- **A link to a view lives in the address after "#".** "Share view" copies `/users#view=...`, which holds the filters, groups A and B, the selection, "Only selected and grouped", the sort, the map shown, All / First / Last and the marker toggles (`src/lib/userlink.ts`). The part after "#" is never sent to the server, so many users fit. Users are written as the shortest start of their id that no other user shares (8 characters or more). Opening a link reads the view once the users are loaded and replaces the page's saved choices with it. Until round 7 the address was then put back to plain `/users`; since round 7 the address always carries the view. A user the link names who is no longer in the data is left out. If the clipboard refuses, the link is put in the address bar to copy from there. "Share view" is the one filled button on the panel, in the site's primary blue.

**Round 6 (the summary bar, 30 Nov 2026).**

- **A summary bar at the bottom of the table,** as at the foot of an Airtable grid. It is a footer row of the same table, so it keeps the columns' widths, scrolls sideways with them, and the tick box, User and a fixed strip stay put in it as in the rows. It stays at the bottom of the box while the rows scroll; the last row scrolls to just above it, and with few rows an empty row keeps it at the bottom.
- **It summarises every user in the list,** after the filters and the eye menu (at first "Only selected and grouped"), not only the rows drawn. The User cell says how many ("245 users"); the strip has no figure.
- **The figures.** Count columns (matches, days, kills, loot, the six end columns, the map columns): None, Sum, Average, Median, Min, Max, Range, Standard deviation. Avg time and Avg loot: the same without Sum. First seen and Last seen: None, Earliest, Latest, Range (in days). Each value is written as the column's cells are (m:ss, one decimal for avg loot, one decimal for averages, medians and standard deviations of counts, thousands separators). Standard deviation is of the users in the list themselves (population), not an estimate for a larger group.
- **Defaults:** Sum for the counts, Average for the two average columns, Earliest for First seen, Latest for Last seen. A column set to None is empty and shows a faint "Summary" on hover.
- **Changing a figure:** a click on the cell opens a small menu above it in the site's menu style, with the current figure ticked; arrows move, Enter picks, Esc or a click outside closes. Only the columns the person changed are kept (`summary` in the page's saved choices, checked on load) and they go in the "Share view" link (key `f`); a link from before has none, so every column takes its default.

**Round 7 (links that open what they show, a card that stays put, Compare and the eye menu, 1 Dec 2026).**

- **Why a link looked unapplied.** Aryan opened view links and did not see their filters. Checked on the live site and locally with the `one-match`, `lockdown-players` and `loot-groups` links, in a fresh browser, with other filters saved from an earlier visit, by client-side navigation from another page and by pasting a link while on `/users`: in every case the filter was applied and shown in the query builder, and the count was right ("79 of 245" for `lockdown-players`). What was missing was everything else: the address went back to plain `/users`, so nothing said a link had been opened; nothing was selected, so the map stayed empty with its "Select users" note; and the card was closed. `loot-groups` (no filter, "Only selected and grouped" on) showed its 237 grouped users with only the pressed button to say why.
- **The address always carries the view.** Whenever the shareable part of the view changes (filters, groups, selection, what the table shows, sort, map, All / First / Last, markers, summaries, the open card), the address is replaced in place a moment later (`history.replaceState`, 300 ms after the last change, no new history entry) with `/users#view=...`; a new visitor's view is plain `/users`. "Share view" copies that same address. The address is read when the users load and on `hashchange` (a link pasted while on the page); the page does not read back the address it wrote itself, and does not write before it has read. Opening plain `/users` keeps the saved choices, and the address then fills in to match them.
- **Opening a link with a filter selects its users and opens the card.** A link with at least one working condition and no selection or groups selects the users the filter leaves, so their journeys draw. Once the journeys are loaded the card opens on the first selected or grouped user's first journey on the map shown (what the card button in the map bar does). A link with its own selection or groups is applied as it is. Only opening a link does this, not changing a filter. Reloading the address afterwards gives the same view, as the address then carries the selection and the card.
- **The card is in the link.** A new key `c` holds the open card's match id and player number, or 0 when the card is closed. A link without `c` (every link written before) opens the default card described above; so does a link whose journey is no longer among the users' journeys. The card stays component state; the link reader asks for it and it opens once the page shows the link's view.
- **The card's top does not move.** The card was centred on the map (`top` at the middle, moved up by half its height), so every journey of another length moved its top edge, its tabs and the steppers under the mouse. As on the Live Map, and as the Map page does while it steps through a box, the card's top is now held in one place (30 px from the top of the map) and each card grows downwards, stopping above the map bar. The steppers' numbers keep one width up to "999/999", so the chevrons do not shift when "9/79" becomes "10/79". Measured over 12 steps through journeys and users, with cards from 206 to 784 px high and while the next match was loading: the card's top, its tabs and all four step buttons stayed on the same pixel.
- **The row above the table: Compare and the eye menu** (Aryan's design). The selection bar, the A and B legend and "Only selected and grouped" are replaced by two parts on one line of one height.
  - **Compare**, on the left. Folded: a "Compare" button and the two groups' counts as coloured dots. It unfolds and folds only on a click on that button (selecting rows never does), and the choice is kept with the page's other choices. Unfolded, sideways from the button: the number selected, one chip per group, "None" and an × that clears the selection. A chip is the group's count, its legend and its action at once: with users selected it reads "+ A 3" and puts them in A, keeping the selection; with nothing selected it reads "A 3" and offers an × that empties the group. "None" takes the selected users out of their group and is inert while no selected user is in one.
  - **The eye menu**, on the right: an eye, what the table shows ("All", "Selected", "A", "A, B", "Selected, A, B") and a menu of four boxes, All, Selected, Group A, Group B, each with its count among the users that pass the filters. Ticking All unticks the others; ticking another unticks All; unticking the last of the three ticks All again. Several together show their union. **The filters apply in every case**: the old "Only selected and grouped" ignored them, which is the other reason a link could look unapplied. Saved choices and links from before read "Only selected and grouped" as Selected, Group A and Group B; a link keeps the choice under a new key `w`. While the table shows less than All, the eye button has the selected look.
  - **It never wraps.** When the row does not fit (the split panel, a big selection), it compacts one step at a time and only as far as needed: the number selected becomes a number pill (its title says "N selected"), the paddings shrink, then the eye's words and then the word "Compare" give way (icons, titles and the eye's selected look stay). The last two steps were not in the design; they are needed only with Compare unfolded at about 1280 px wide with a three-digit selection.

### The match page has no Statistics or Leaderboard tab (decided 30 Nov 2026)

**The decision (Aryan, 30 Nov 2026):** remove the Statistics and Leaderboard tabs completely, code included, not just hide them. A match page now has Live Map and Maps; old links to the two tabs redirect to the Live Map. The API keeps its fields.

### Delivery

One pull request into main (Aryan). The production Neon database is reloaded once, with Aryan's approval of 29 Nov 2026: existing tables keep their shape and new ones are added, so the live site keeps working while the pull request is open.

---

## Topic: the inferred layer (decided 29 Nov 2026)

- **Port, not rewrite.** PR #20's `pipeline/infer.py` was carried onto main unchanged in its rules (PR #23), because nothing in `pipeline/` had changed since it was written and its tests already checked the rules against the real data.
- **Real ids, not file positions.** Items first pointed at a match by its position in a static file. They now carry `match_id`, `user_id` and `j`, and `infer.py` no longer reads any viewer file.
- **Shown apart from LILA's data.** One "Inferred" group on the Map page with a master switch, a dashed look, and a hover card that shows the sentence, how sure we are and the evidence numbers. Only exit zones are on by default.
- **Kills with no recorded other side get no markers of their own** (about 2,565 items). They appear as a note in the player card beside the kill or death.

---

## Working rule

Options are compared on design, risk and behaviour, not on how long the code takes to write (Aryan, 29 Nov 2026).

## Performance numbers

Which numbers are from where: the first table and "First visit and return visit" below are from **a local production build** (measured for PR #24, before it was merged). After the merge, scenarios 1 and 2 and the return visit were measured again **on the live site**: see "Measured on the live site after the merge". On 30 Nov 2026 the start of a sleeping database was measured on the live site: see "Start of a sleeping database, measured on the live site" at the end of this section. Scenarios 3 to 12 were not measured on the live site: a run of all 12 scenarios was planned for 30 Nov 2026 and stopped on the owner's decision before it began, because the earlier results already answer the question and the machine was short on memory. So the table of all 12 scenarios is the one measured on a local production build, and scenarios 1 and 2, the first versus return visit and the cache headers are the parts measured on the live site.

### Before and after, local production build (29 Nov 2026)

Measured 29 Nov 2026 for the pull request, 16:48 to 17:48 UTC, with `measure-v2.mjs` (Playwright and Chrome 158, headless, 1440 by 900, a fresh browser cache for every run, median of 3 runs; Chrome DevTools network presets). The scripts and every raw result are in the session's scratchpad `perf` folder: `baseline-main-2.json` and `.md` (before), `after-api.json` and `.md` (after), `before-after.md`, `cold-local.json`.

**What was compared.** Before: the live site, https://afterlilablack.afteraryan.com, still on the ready-made files (main at the time, which includes PR #23). After: this branch, built with `npm run build` and served by `npm run start` on the laptop that ran the browser. The pull request's Vercel preview could not be measured: preview deployments are behind Vercel's login, which an automated browser cannot pass. So the "after" column is a local production build, and it is not a like-for-like deployment:

- Page files (scripts, styles, map pictures) come from localhost, so they pay only the emulated network, not the real one.
- Every API answer goes from this laptop in India to Neon in Singapore and is never a CDN cache hit. On Vercel the functions sit in Singapore next to the database and a repeated question is answered by the CDN, so the data part of the "after" times is pessimistic.
- Both runs ran at the same time, in two browsers on the same machine and network.

**Before and after, per scenario and network** (seconds until drawn, median of 3; KB transferred, compressed, everything in the window; number of requests):

| Scenario | Network | Before (s) | After (s) | Change | Before KB | After KB | Before requests | After requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. Open /map cold (Ambrose Valley) | No throttle | 1.10 | 1.08 | -0.02 s | 893 | 600 | 28 | 35 |
| 1. Open /map cold (Ambrose Valley) | Fast 4G | 1.96 | 1.96 | +0.00 s | 893 | 600 | 28 | 35 |
| 1. Open /map cold (Ambrose Valley) | Slow 4G | 7.33 | 6.04 | -1.28 s | 893 | 600 | 28 | 35 |
| 1. Open /map cold (Ambrose Valley) | 3G | 25.02 | 20.62 (2 ok) | -4.40 s | 893 | 600 | 28 | 35 |
| 2. On /map, switch to Lockdown through the map picker | No throttle | 0.28 | 0.48 | +0.20 s | 342 | 251 | 5 | 11 |
| 2. On /map, switch to Lockdown through the map picker | Fast 4G | 0.63 | 0.59 | -0.04 s | 342 | 251 | 5 | 11 |
| 2. On /map, switch to Lockdown through the map picker | Slow 4G | 2.52 | 2.06 | -0.46 s | 342 | 251 | 5 | 11 |
| 2. On /map, switch to Lockdown through the map picker | 3G | 8.80 | 7.02 | -1.78 s | 342 | 251 | 5 | 11 |
| 3. On /map, turn on Human routes | No throttle | 0.23 | 0.78 | +0.55 s | 0 | 186 | 0 | 2 |
| 3. On /map, turn on Human routes | Fast 4G | 0.25 | 0.94 | +0.69 s | 0 | 186 | 0 | 2 |
| 3. On /map, turn on Human routes | Slow 4G | 0.22 | 2.30 | +2.08 s | 0 | 186 | 0 | 2 |
| 3. On /map, turn on Human routes | 3G | 0.23 | 7.95 | +7.71 s | 0 | 186 | 0 | 2 |
| 4. Open /heatmaps/kill-locations cold | No throttle | 0.74 | 0.69 | -0.05 s | 840 | 499 | 29 | 32 |
| 4. Open /heatmaps/kill-locations cold | Fast 4G | 1.84 | 1.66 | -0.19 s | 840 | 498 | 29 | 31 |
| 4. Open /heatmaps/kill-locations cold | Slow 4G | 6.86 | 5.89 | -0.96 s | 840 | 498 | 29 | 31 |
| 4. Open /heatmaps/kill-locations cold | 3G | 23.79 | 20.29 | -3.50 s | 840 | 498 | 29 | 31 |
| 5. On the heatmap, draw a box with the area tool | No throttle | 0.01 | 0.62 | +0.61 s | 0 | 58 | 0 | 1 |
| 5. On the heatmap, draw a box with the area tool | Fast 4G | 0.03 | 0.64 | +0.61 s | 0 | 58 | 0 | 1 |
| 5. On the heatmap, draw a box with the area tool | Slow 4G | 0.01 | 0.95 | +0.94 s | 0 | 58 | 0 | 1 |
| 5. On the heatmap, draw a box with the area tool | 3G | 0.02 | 3.26 | +3.24 s | 0 | 58 | 0 | 1 |
| 6. Open /matches cold | No throttle | 0.40 | 0.77 | +0.37 s | 340 | 340 | 25 | 28 |
| 6. Open /matches cold | Fast 4G | 1.05 | 1.33 | +0.28 s | 326 | 340 | 25 | 28 |
| 6. Open /matches cold | Slow 4G | 3.50 | 3.98 | +0.48 s | 268 | 260 | 24 | 28 |
| 6. Open /matches cold | 3G | 11.82 | 13.62 | +1.80 s | 265 | 258 | 21 | 26 |
| 7. From /matches, click the first row to open its live map | No throttle | 0.76 | 0.59 | -0.17 s | 547 | 207 | 7 | 6 |
| 7. From /matches, click the first row to open its live map | Fast 4G | 1.57 | 1.02 | -0.55 s | 588 | 207 | 11 | 6 |
| 7. From /matches, click the first row to open its live map | Slow 4G | 5.74 | 3.27 | -2.47 s | 588 | 224 | 11 | 8 |
| 7. From /matches, click the first row to open its live map | 3G | 19.73 | 11.66 | -8.07 s | 588 | 224 | 11 | 8 |
| 8. On Human Traffic, zoom from 1x to 16x with the wheel | No throttle | 0.53 | 0.65 | +0.12 s | 489 | 499 | 1 | 5 |
| 8. On Human Traffic, zoom from 1x to 16x with the wheel | Fast 4G | 0.67 | 0.90 | +0.23 s | 489 | 499 | 1 | 5 |
| 8. On Human Traffic, zoom from 1x to 16x with the wheel | Slow 4G | 3.35 | 3.46 | +0.12 s | 489 | 499 | 1 | 5 |
| 8. On Human Traffic, zoom from 1x to 16x with the wheel | 3G | 12.04 | 12.26 | +0.21 s | 489 | 499 | 1 | 5 |
| 9. On /map, draw the first box with the area tool | No throttle | 0.09 | 1.02 | +0.93 s | 0 | 343 | 0 | 10 |
| 9. On /map, draw the first box with the area tool | Fast 4G | 0.10 | 1.19 | +1.09 s | 0 | 343 | 0 | 10 |
| 9. On /map, draw the first box with the area tool | Slow 4G | 0.08 | 3.17 | +3.09 s | 0 | 335 | 0 | 10 |
| 9. On /map, draw the first box with the area tool | 3G | 0.07 | 11.07 | +11.00 s | 0 | 335 | 0 | 10 |
| 10. On /map, draw a second box after a first one | No throttle | 0.04 | 0.04 | +0.00 s | 0 | 5 | 0 | 2 |
| 10. On /map, draw a second box after a first one | Fast 4G | 0.05 | 0.04 | -0.01 s | 0 | 5 | 0 | 2 |
| 10. On /map, draw a second box after a first one | Slow 4G | 0.04 | 0.04 | -0.00 s | 0 | 0 | 0 | 2 |
| 10. On /map, draw a second box after a first one | 3G | 0.05 | 0.04 | -0.00 s | 0 | 0 | 0 | 2 |
| 11. On /map, change the dates to 11 and 12 Feb in the picker | No throttle | 0.05 | 0.05 | -0.00 s | 0 | 0 | 0 | 0 |
| 11. On /map, change the dates to 11 and 12 Feb in the picker | Fast 4G | 0.05 | 0.04 | -0.01 s | 0 | 0 | 0 | 0 |
| 11. On /map, change the dates to 11 and 12 Feb in the picker | Slow 4G | 0.05 | 0.05 | -0.00 s | 0 | 0 | 0 | 0 |
| 11. On /map, change the dates to 11 and 12 Feb in the picker | 3G | 0.05 | 0.04 | -0.01 s | 0 | 0 | 0 | 0 |
| 12. On /map?caps=low, change the dates to 11 and 12 Feb (answers cut short, the server is asked) | No throttle | n/a | 0.43 | n/a | n/a | 28 | n/a | 2 |
| 12. On /map?caps=low, change the dates to 11 and 12 Feb (answers cut short, the server is asked) | Fast 4G | n/a | 0.43 | n/a | n/a | 28 | n/a | 2 |
| 12. On /map?caps=low, change the dates to 11 and 12 Feb (answers cut short, the server is asked) | Slow 4G | n/a | 0.82 | n/a | n/a | 28 | n/a | 2 |
| 12. On /map?caps=low, change the dates to 11 and 12 Feb (answers cut short, the server is asked) | 3G | n/a | 2.65 | n/a | n/a | 28 | n/a | 2 |

Scenarios 1, 4 and 6 are timed from navigation start; the others from the click, key or mouse release, after the page had fully loaded. "Drawn" is the same signal as in the first baseline (canvas unchanged for 1.5 s with nothing in flight, or a DOM condition such as the stepper showing "n/N"). One local run of scenario 1 on 3G timed out inside the harness although all 35 of its requests had finished (three separate 3G probes of the same load settled normally), so that median is of 2 runs. The first local run stalled inside the harness at scenario 7 (Slow 4G, the page kept answering), and the local server process later exited during scenario 12 without logging anything; scenarios 7 to 12 were measured again (scenario 12 on a rebuild that only adds the Map page selection fix of stage C).

**Reading.**

- **Opening a page got faster on slow networks, because less is downloaded.** The Map page downloads 600 KB instead of 893 KB (the whole-map file of 337 KB is gone): 7.3 to 6.0 s on Slow 4G and 25.0 to 20.6 s on 3G. Heatmaps: 840 to 498 KB, 23.8 to 20.3 s on 3G. A match from the Matches table: 588 to 224 KB, 5.7 to 3.3 s on Slow 4G and 19.7 to 11.7 s on 3G. Switching the map to Lockdown: 342 to 251 KB, 8.8 to 7.0 s on 3G. On Fast 4G and with no throttling these are within 0.2 s, except the match page, 0.5 s faster on Fast 4G.
- **The Matches page opens a little slower** (0.40 to 0.77 s with no throttling, 1.05 to 1.33 s on Fast 4G, 11.8 to 13.6 s on 3G): it waits for `/api/meta` (the data version) before it can ask for the three match tables, two round trips in a row instead of two files in parallel.
- **Things that were instant now wait once for the server.** On the live site the whole map was already in the browser. Now: turning on Human routes takes 0.8 s with no throttling, 2.3 s on Slow 4G and 8.0 s on 3G (186 KB, drawn in batches with the "Loading routes" pill); the first box on the Heatmaps page 0.6 s (58 KB for the other five layers; 3.3 s on 3G); the first box on the Map page 1.0 s (343 KB in 10 requests, the backdrop of whole journeys; 3.2 s on Slow 4G, 11 s on 3G). Each is paid once per tab: a second box took 0.04 s, as before, and turning a layer off and on again asks nothing.
- **Filter changes stay instant.** With the default layers the answers are complete, so changing the dates was worked out in the browser: 0.05 s and no request, the same as before. With `?caps=low` (answers cut short, so the server is asked) the same change took 0.43 s with no throttling or on Fast 4G, 0.82 s on Slow 4G and 2.65 s on 3G (28 KB in 2 requests), with the old markers dimmed meanwhile; the live site has no such knob, so there is no "before".
- **Zooming the heatmap to 16x** costs about the same (0.53 to 0.65 s with no throttling, +0.1 to +0.2 s throttled): both versions are dominated by loading the large map picture (489 KB); the new one also loads 4 detail tiles.
- **A sleeping database: replaced by the live site figure.** This was measured once on the local build (the first API request after 6.5 idle minutes took 1.56 s against 0.34 s, about 1.2 to 1.6 s more for the page). The live site figure of 30 Nov 2026 replaces it: see "Start of a sleeping database, measured on the live site" at the end of this section.
- **CDN caching.** The same Cache-Control header as on main. Measured on the live site's own API routes (main's versions, same header), because the preview could not be reached: a new URL was a MISS (`/api/meta` 0.97 s, a heatmap 0.27 s) and the same URL right after a HIT (0.12 s and 0.11 s). On Vercel, most of the "wait once" times above would be CDN hits for every visitor after the first.
- **Where it matters (first visits).** On Fast 4G and better, every difference is under about 1.1 s. On Slow 4G and 3G, opening the Map, Heatmaps and match pages or switching the map gains 0.5 to 8 s, the Matches page loses 0.5 to 1.8 s, and first-time actions (routes on, first box) lose 2 to 11 s. At a full month of data the old design could not load at all (the Ambrose Valley file alone would be 65 MB or more); the new one keeps each answer bounded.

### First visit and return visit (answers kept a day, 29 to 30 Nov 2026)

Measured with `visits.mjs` in the session's scratchpad `cache-check` folder (raw results `visits.json`, headers `headers.txt`): a local production build (`next start`), Playwright with Chrome and a persistent profile, one run per network profile, DevTools presets as above. Visit 1 starts with an empty profile; then the browser is closed, 125 s pass, and visit 2 opens the same profile. Steps in order: /map, /heatmaps/kill-locations, zoom in once, draw a box, /matches, one match's live map. Pages are timed from navigation start, the zoom and the box from the wheel or the mouse release; "drawn" uses the signals of `measure-v2.mjs`. Within visit 1 the later pages already reuse answers of the earlier ones (the match tables and `/api/meta`), which is why /matches asks nothing on either visit. KB are compressed bytes over the network; a request served by the browser cache counts 0.

| Step | Network | Drawn, visit 1 (s) | Drawn, visit 2 (s) | API requests over the network, 1 → 2 | API KB over the network, 1 → 2 | All requests over the network, 1 → 2 | All KB over the network, 1 → 2 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| /map | No throttle | 2.28 | 0.97 | 12 of 12 → 1 of 12 | 134.3 → 0.9 | 35 of 35 → 9 of 34 | 599.9 → 7.8 |
| /map | Slow 4G | 6.29 | 2.31 | 12 of 12 → 1 of 12 | 134.3 → 0.9 | 35 of 35 → 9 of 34 | 599.9 → 7.8 |
| /map | 3G | 20.68 | 6.60 | 12 of 12 → 1 of 12 | 134.3 → 0.9 | 35 of 35 → 9 of 34 | 599.9 → 7.8 |
| /heatmaps/kill-locations | No throttle | 0.48 | 0.18 | 1 of 5 → 0 of 5 | 3.9 → 0 | 13 of 31 → 12 of 31 | 18.1 → 9.5 |
| /heatmaps/kill-locations | Slow 4G | 1.30 | 1.34 | 1 of 5 → 0 of 5 | 3.9 → 0 | 12 of 30 → 11 of 30 | 17.4 → 8.9 |
| /heatmaps/kill-locations | 3G | 6.21 | 4.21 | 1 of 5 → 0 of 5 | 3.9 → 0 | 12 of 29 → 10 of 26 | 15.5 → 3 |
| heatmap: zoom in once | No throttle | 0.88 | 0.58 | 4 of 4 → 0 of 4 | 6.5 → 0 | 4 of 4 → 0 of 4 | 6.5 → 0 |
| heatmap: zoom in once | Slow 4G | 1.18 | 0.59 | 4 of 4 → 0 of 4 | 6.5 → 0 | 4 of 4 → 0 of 4 | 6.5 → 0 |
| heatmap: zoom in once | 3G | 2.76 | 0.59 | 4 of 4 → 0 of 4 | 6.5 → 0 | 4 of 5 → 1 of 8 | 6.5 → 1.9 |
| heatmap: draw a box | No throttle | 0.80 | 0.06 | 1 of 1 → 0 of 1 | 58.4 → 0 | 1 of 1 → 0 of 1 | 58.4 → 0 |
| heatmap: draw a box | Slow 4G | 1.03 | 0.06 | 1 of 1 → 0 of 1 | 58.4 → 0 | 1 of 1 → 0 of 1 | 58.4 → 0 |
| heatmap: draw a box | 3G | 3.23 | 0.05 | 1 of 1 → 0 of 1 | 58.4 → 0 | 1 of 1 → 0 of 1 | 58.4 → 0 |
| /matches | No throttle | 0.17 | 0.19 | 0 of 4 → 0 of 4 | 0 → 0 | 9 of 27 → 9 of 27 | 34.8 → 7.1 |
| /matches | Slow 4G | 0.76 | 0.75 | 0 of 4 → 0 of 4 | 0 → 0 | 7 of 21 → 7 of 21 | 6.4 → 0.5 |
| /matches | 3G | 2.27 | 2.21 | 0 of 4 → 0 of 4 | 0 → 0 | 7 of 21 → 7 of 21 | 6.4 → 0.5 |
| /matches/<id>/live-map | No throttle | 0.59 | 0.29 | 1 of 5 → 0 of 5 | 2.7 → 0 | 20 of 38 → 16 of 37 | 46.9 → 17.5 |
| /matches/<id>/live-map | Slow 4G | 2.58 | 2.12 | 1 of 5 → 0 of 5 | 2.7 → 0 | 20 of 38 → 18 of 39 | 46 → 18.8 |
| /matches/<id>/live-map | 3G | 10.04 | 8.03 | 1 of 5 → 0 of 5 | 2.7 → 0 | 20 of 33 → 15 of 31 | 38.2 → 6.4 |

- **On the return visit only `/api/meta` went over the network** (0.9 KB, once; the other pages took it from the cache, under a minute old). The rest that still went over the network are page files that revalidate: the HTML and Next.js route data (`?_rsc=`) and the map pictures (`max-age=0`, so the browser asks again each time).
- **The Map page draws in 1.0 s instead of 2.3 s with no throttling, 2.3 s instead of 6.3 s on Slow 4G, 6.6 s instead of 20.7 s on 3G**: it downloads 8 KB instead of 600 KB. The heat zoom and the box draw from the disk cache (box 0.06 s instead of 0.8 to 3.2 s). The match page gains 0.3 to 2 s; on 3G it and the Heatmaps page still take 4 to 8 s, spent on the HTML and route data, each a 2 s round trip on that preset.
- Before this change the same return visit would have downloaded every API answer again (the browser kept them 60 s); not measured, it follows from the header.

### Measured on the live site after the merge (29 Nov 2026, after PR #24)

All numbers in this part are from **the live site**, https://afterlilablack.afteraryan.com, after PR #24 was deployed (data version 3, `v=3.dpl_Hjrf4jHFK6YAphH7rca9GGcpu3xb`), measured from this laptop in India with the same scripts as above. Raw results in the session's scratchpad `live-check` folder (`before-after-partial.md`, `measure.log`, `visits-live.json`, `visits-live.log`).

**Opening /map and switching the map, live site before (files, 16:48 UTC) and after (database API, 18:56 UTC)**, seconds until drawn, median of 3 runs, fresh browser cache each run:

| Scenario | Network | Before (s) | After (s) | Change |
| --- | --- | ---: | ---: | ---: |
| 1. Open /map cold (Ambrose Valley) | No throttle | 1.10 | 0.85 | -0.25 s |
| 1. Open /map cold (Ambrose Valley) | Fast 4G | 1.96 | 1.66 | -0.30 s |
| 1. Open /map cold (Ambrose Valley) | Slow 4G | 7.33 | 6.05 | -1.28 s |
| 1. Open /map cold (Ambrose Valley) | 3G | 25.02 | 20.83 | -4.19 s |
| 2. On /map, switch to Lockdown through the map picker | No throttle | 0.28 | 0.28 | 0.00 s |
| 2. On /map, switch to Lockdown through the map picker | Fast 4G | 0.63 | 0.53 | -0.10 s |
| 2. On /map, switch to Lockdown through the map picker | Slow 4G | 2.52 | 2.02 | -0.50 s |
| 2. On /map, switch to Lockdown through the map picker | 3G | 8.80 | not measured | |

Transferred with no throttling: /map 893 KB in 28 requests before, 599 KB in 35 after; the switch 342 KB in 5 before, 249 KB in 11 after. First contentful paint of /map did not change (0.30 to 0.32 s with no throttling, 6.77 to 6.80 s on 3G). On the live site the API answers come from Vercel's functions in Singapore next to the database, so the "after" times are a little better than the local build's (scenario 1 with no throttling: 0.85 s live against 1.08 s local).

**First visit and return visit on the live site** (no throttling, persistent Chrome profile, 90 s between the visits):

| Step | Drawn, visit 1 (s) | Drawn, visit 2 (s) | API requests over the network, 1 → 2 | API KB over the network, 1 → 2 |
| --- | ---: | ---: | ---: | ---: |
| /map | 1.85 | 0.75 | 12 of 12 → 1 of 12 | 128 → 0.8 |
| /heatmaps/kill-locations | 0.23 | 0.22 | 1 of 5 → 1 of 5 | 3.6 → 0.7 |
| heatmap: zoom in once | 0.72 | 0.57 | 4 of 4 → 0 of 4 | 5.3 → 0 |
| heatmap: draw a box | 0.42 | 0.06 | 1 of 1 → 0 of 1 | 51.6 → 0 |
| /matches | 0.21 | 0.21 | 1 of 4 → 0 of 4 | 0.8 → 0 |
| /matches/<id>/live-map | 0.65 | 0.26 | 2 of 5 → 0 of 5 | 3.2 → 0 |

- On the return visit the only API answers that went over the network were `/api/meta` (0.7 to 0.8 KB, on /map and again on the Heatmaps page): with `Age` counted against `max-age=60`, the copy from /map was already expired a page later. That is what "Meta is checked in the background" above addresses; its effect on Vercel is not measured yet.
- Every data answer of the return visit came from the browser's disk cache. /map drew in 0.75 s instead of 1.85 s and downloaded 1.6 KB in all instead of 599 KB.

**Headers as a visitor gets them on the live site:** meta `public, max-age=60`; data under the current `v` `public, max-age=86400`, `x-vercel-cache: HIT` on the second request and still HIT with `age: 587` ten minutes later; data without the current `v` `public, max-age=60`; errors `no-store`.

### Start of a sleeping database, measured on the live site (30 Nov 2026)

**The question.** Neon's free plan stops the database after 5 minutes without queries. How much longer does the first request take when the database was asleep?

**How it was measured.** Direct requests with `curl` from the laptop in India to https://afterlilablack.afteraryan.com (Vercel's network answered from Mumbai, `bom1`; the functions run in Singapore, `sin1`, next to the database). Each try: 6.5 minutes in which this laptop sent no request to the live site's `/api/`, then one request that Vercel's cache could not answer (a unique, harmless query value, `x-vercel-cache: MISS` checked), then right after it 3 more requests of the same route and size, each also a MISS, as the warm comparison. Two routes: `/api/meta` (616 bytes, the first thing every page asks) and `/api/matches?map=AmbroseValley&limit=5000` (18.6 KB compressed, the first data answer of most pages). Times are time to first byte; every request is a new connection, so DNS, TCP and TLS are in both the cold and the warm numbers. One try first sent a request that fails before it reaches the database (`/api/counts?map=!`, a 400), so the function was already running and only the database start was left in the cold request. Script and raw results: `cold-try.mjs`, `cold-tries.json` and `cold-tries.log` in the session's scratchpad `live-speed` folder.

| Try | Wait (UTC) | Route | Cold request (s) | Warm, median of 3 (s) | Extra (s) | Was the database asleep? |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 1 | 10:44 to 10:51 | `/api/meta` | 1.04 | 0.35 | +0.69 | Yes, it looks cold. Nothing known used the database during the wait. |
| 2 | 10:51 to 10:57 | `/api/matches` | 1.67 | 0.24 | +1.44 | Yes, it looks cold. Nothing known used the database during the wait. |
| 3 | 10:57 to 11:04 | `/api/meta` | 0.26 | 0.33 | none | Probably not: it looks warm. Nothing known used the database during the wait; another visitor of the site or of a preview may have, or the database had not stopped yet. |
| 4 | 11:04 to 11:11 | `/api/matches` | 0.57 | 0.90 | none | Disturbed: the deploy of PR #28 and #29 (ready at 11:09) happened inside the wait. It looks warm. The warm requests were slower than the cold one, as the new deployment's functions were still starting. |
| 5 | 11:11 to 11:17 | `/api/meta` | 0.34 | 0.22 | +0.12 | Disturbed: a pull request preview, which uses the same production database, was loaded at about 11:13 to 11:17, inside the wait. It looks warm. |
| 6 | 11:17 to 11:24 | `/api/matches`, function started first | 1.14 | 0.48 | +0.66 | Yes, it looks cold, although the deploy of PR #30 (ready at 11:18:30) fell inside the wait. The request that does not reach the database took 0.87 s against 0.22 s once warm, so the function itself was starting too; it was started before the cold request, so the +0.66 s is the database alone. |

**Reading.**

- **The first visitor after 5 or more quiet minutes waits about 0.7 to 1.4 s longer for the first API answer** (three tries that were really cold: +0.69 s for `/api/meta`, +1.44 s and +0.66 s for `/api/matches`). In try 6 the database alone accounted for 0.66 s; a function that is also starting (after a deploy or a long quiet spell) adds up to about 0.65 s more.
- **It is paid once.** As soon as one request has woken the database, the next requests a fraction of a second later took 0.2 to 0.5 s, the usual time from India.
- **Most quiet spells will be shorter than they look here.** Data answers under the current `v` are kept by Vercel's network for an hour and then served while being refreshed, so a page whose answers are already in Vercel's cache needs the database only for `/api/meta`. A full page load could not be measured (see below), so how much of the 0.7 to 1.4 s a whole page adds is not known from these tries.

**Limits.**

- Direct requests with `curl`, not a full page load in a browser. The browser try (load /map after 6.5 quiet minutes, then again warm) and the run of all 12 scenarios on the live site were stopped before they started, on the owner's decision.
- Only 3 of the 6 tries were clean and cold: one for `/api/meta` and two for `/api/matches`. Tries 4 and 5 were disturbed by our own deploy and preview; try 3 looks warm for a reason we could not see.
- Whether the database was asleep is read from the times; Neon's own state was not checked. Three other local copies of this project had dev servers running on the laptop, but none of them has a database address configured, so they could not have woken it.
- The deployments: tries 1 to 3 ran on the deployment of PR #25, try 4 straddled the deploy of PR #28 and #29, try 5 ran on that deploy, and try 6 straddled the deploy of PR #30. No API route changed in those pull requests.
