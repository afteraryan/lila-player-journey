# Decisions and why we took them

Notes for writing ARCHITECTURE.md later. Each entry says what was decided, when, by whom, what the other choices were and why they lost. Newest topic first.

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
5. **Caching in three layers.** Vercel's network keeps each distinct answer for an hour (the data only changes when the ingest runs). The browser remembers every answer it has. While a new answer loads, the old picture stays on screen, and a slider asks once on release.
6. **Above the caps the picture changes, not the request size.** Routes: the server returns up to a cap and says "showing N of M", and the traffic heatmap carries the rest. Markers: zoomed out, the server returns grouped counts per cell, zoomed in, single events in view. The caps sit above today's sample, so the current site looks the same.
7. **The ready-made files in `public/data` are deleted** once every page reads from the database (Aryan: "we should rely on the database only"). No silent fallback.

### Heatmaps

- A heatmap is one grid of counts (256 by 256 cells). Its size does not grow with the data.
- The Heatmaps page follows the picker's filters (dates, humans, bots, duration, unticked matches). The table counted per day cannot answer the match-level filters, so heat is also counted per match. The per-day table answers the common case (map and dates only); the per-match table is summed when a match-level filter is on.
- **Box on the heatmap (Aryan, 29 Nov 2026):** nothing extra is loaded until someone draws a box. On the first box the browser fetches the other five grids once (the card shows loading numbers), and every later box and resize is instant because the card's numbers are sums of cells inside the rectangle. Rejected: asking the server for the 12 numbers on every box, because every resize of the box would show loading again. Trade-off: sums are exact to one cell (about 3.5 m on Ambrose Valley).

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

(Filled in from the measurements made for the pull request: before and after, by network speed.)
