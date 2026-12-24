# Past seasons

Asked for by Ryan on December 23, 2026: one place for the seasons played by hand before this website. `/past-seasons` has one big story, the four seasons and all stories; `/past-seasons/<season>` a season; `/past-seasons/<season>/<week>` a week, with the results beside what was written at the time. The big story also stands on the home page (`past` in `HOME_PARTS`).

| Season | Address | Documents | Where the words come from |
|---|---|---|---|
| Melee, 2012 | `melee-2012` | `weeks/` | the week papers |
| Smash 64, 2015 | `smash-64` | `n64/` | "Game Results with Cade's Comments", What to Expect |
| Ultimate, 2020 | `ultimate-2020` | `ultimate/` | Cade's State of the League, week 8 |
| Melee fighters in Ultimate, 2023–24 | `melee-ultimate-2023` | `melee-ultimate/` | none by people |

The documents are on the match PC, in `Past seasons` in the games folder (tools/runner/folders.py), with an inventory in `notes.md`. They never go into Git. No database: the pages read `apps/web/lib/past-seasons/*.json`.

## Correcting something

- **A result, roster or text:** correct the document (for a `.docx`, the `.docx.txt` beside it is what is read), then run `python tools/past-seasons/build.py` with the runner's Python. It needs nothing installed. It stops with a list when a record, score or total doesn't add up. A slip that is really in the document goes into `KNOWN` there.
- **A story:** `apps/web/lib/past-seasons/stories.ts`. A quote must be on the page the story links to.
- **The champion of 2012:** in `melee_2012()`; take the note away once Cade confirms Luigi.
- Then `npx tsx --test test/past-seasons.test.tsx` in `apps/web`.

## Decisions

- Nothing is invented. Week 14 and the playoffs of 2012 say "Missing".
- Words are shown as written, typos included. Left out without a mark: one line in `SSBMFW6` and one sentence in `SSBMFW7` (Ryan). Last names are cut. Texts written by ChatGPT are not shown; that includes Special Games of 2023–24, which reads like it but isn't labelled.
- Spreadsheet dates are turned back into the records that were typed (`tools/past-seasons/sheets.py`).
- 2012 winners come from the change in the printed standings, because games were won on fractions ("17-17"). The winners of week 15 were read by hand, because week 14 is lost.
- In 2020 a team could win with fewer points. The rule isn't written down.
- An owner's total stays as printed. Where the starters give another sum, the page says so.

- Told by Ryan on December 23, 2026, and in no document: the Smash 64 season was in 2015, and it ended early because Cade's brother took the N64. The brother is not named.
- `weeks/` holds every paper twice; the copies in `weeks/Weeks` are not read.

## Slips in the documents

2012:

- Owner totals against the sum of the starters: week 1 Cade 119 (126), week 2 Corydon 84 (94, with five starters listed), **week 3 Corydon 153 (133, and Cade had 144)**, week 7 Corydon 138 (118), week 8 Cade 120 (118), week 12 Cade 102 (118). Only week 3 changes who won.
- Week 1: Kirby has 25 points on the roster and 15 in the result. The page shows 15.
- Week 7: Kirby printed 3-3, really 3-4.
- Week 16: "Ganondorf beats Link in Temple 20-24". The page gives Ganondorf 24.
- Luigi is 14-2 on the last page and "only one loss" in later texts.

Smash 64: Link at Luigi in week 5 is Saturday on the schedule and Friday on Luigi's sheet; the page says Saturday. `Standings.docx` was not updated for the last game (Link 4-1, Jigglypuff 1-4). The pages count the games.

2023–24, `Fantasy Smash.xlsx` against the main workbook: week 6 Pichu 14 (18), Kirby and Luigi swapped; week 10 Marth and Roy swapped, which gives Ryan 79 instead of 77 and changes no place. Bench points follow the game. Dr. Mario is printed 2-0 before week 3 and 3-0 before week 4, and lost week 1.

## Later

Old records on today's fighter pages, a record book, old predictions beside what happened, the original documents to open.
