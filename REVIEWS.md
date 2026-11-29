# Reviews of the build

Each review of the build is recorded here, newest first, with the exact version that was reviewed.

---

## Review 1: the build scores about 8 out of 10 against LILA's checklist

### What was reviewed and when

| | |
|---|---|
| Reviewer | Claude Fable 5.2, medium effort |
| Date | 29 Nov 2026 |
| Time | Between 07:54 and 08:22 IST (02:24 to 02:52 UTC). The exact minute was not recorded. |
| Version reviewed | The live site, https://afterlilablack.afteraryan.com, taken to be running `origin/main` at commit `855e606` (every push to main deploys). The deployed commit itself was not read from Vercel. |
| Last PR merged before the review | #21 "Select players with a box on the Map page and step through them in the card" (branch `player-card-followups`), merged 29 Nov 2026 at 07:53 IST (02:23 UTC) |
| PRs merged at that point | 16 (numbers 3 to 16, 19 and 21) |
| PRs open and not in this review | 6 (numbers 1, 2, 17, 18, 20 and 22) |
| Scope | The build only. README, ARCHITECTURE.md and INSIGHTS.md were left out on request. |
| Yardstick | The checklist in `PHASES.md`, "What LILA asked for". The original brief (a Google Doc) was not opened. |

### How it was checked

- Read the viewer source: the Map, Heatmaps, Matches and match pages, playback, the data loader and the filter store.
- Opened the live site in Chrome: the Map page (with and without routes), two heatmaps, the Matches table, the map and matches picker, and playback of match `fbbc5d02` (1 human, 15 bots).
- Requested every page and two API addresses on the live site. All returned 200. The browser console showed no errors.
- Ran the pipeline tests: 13 passed.
- Ran ESLint on `src`: clean.

### Overall result

About 8 out of 10. All eight must-have features work on the live site. The main weakness is that the viewer does not use the database and API that were built for it.

### Must-have features

| # | Requirement | Score | What was found |
|---|---|---|---|
| 1 | Load and parse the parquet data | 9 | The pipeline's 13 tests pass, including the coordinate check against LILA's own example. |
| 2 | Journeys on the correct minimap | 8 | Routes follow the roads, so the mapping is right. But routes are switched off by default, so the first screen shows no journeys at all. |
| 3 | Humans and bots look different | 9 | Yellow solid against purple dashed, and the same two colours ring every marker. |
| 4 | Kill, death, loot and storm markers | 9 | Four distinct icons, grouped with counts when zoomed out. |
| 5 | Filter by map, date and match | 8 | All three work. The picker shows no match ID, and filters are not in the URL, so a filtered view cannot be shared. |
| 6 | Timeline playback | 9 | Play, scrub, 0.5x to 16x, kill feed, per-player timeline and follow camera all worked. |
| 7 | Heatmaps for kills, deaths and traffic | 8.5 | All three exist, plus storm deaths and loot, and they respect the filters. There is no colour scale, and kills and deaths have no human or bot split. |
| 8 | Hosted at an open link | 9 | Every page returned 200 with no console errors. |

### What LILA grades (documents left out)

| Criterion | Score | Why |
|---|---|---|
| System design | 6 | Nothing in the viewer calls `/api/`. It downloads a whole map file (1 MB for Ambrose Valley, 345 KB compressed), which breaks the project's own rule that the browser never downloads everything. |
| Attention to detail | 9 | Data quirks are handled and shown to the user: untracked players, "no death logged", the Match Data Score, and the note when kills outnumber deaths. |
| End-to-end execution | 8 | Raw zip to live site works, but the database and API sit beside the viewer path. |
| Product thinking | 8.5 | The area-select tool, measuring tool, spawn areas and last-seen layer all answer real level-design questions. |
| Code quality | 7 | `src` lints clean and is well commented. But there are no frontend tests, no CI, a 918-line `LiveMap.tsx` and a 3,800-line `globals.css`. |

### Fixes that would raise the score most

1. Wire at least one view to the API. Heatmaps are the natural fit, because the pre-counted table already exists.
2. Turn human routes on by default. The assignment is a journey tool, and the first screen should show journeys.
3. Add a colour scale to the heatmaps.
4. Show and search match IDs in the Map picker (already in `aryannotes.md`).

### What was not checked

- Narrow windows: the browser would not resize, so phone width was not tested.
- The local type check failed only because `@heroicons/react` was missing from the local `node_modules`. It was not rerun after an install.
- The code was read on local `main` at `c106a11`, two commits behind the live site. The changes in PR #21 were seen on the live site but their code was not read.
