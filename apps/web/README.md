# Fantasy Smash web app

Read-only pages for the CPU league, built with Next.js: main menu, standings, schedule, playoffs, fighters, CPU teams, set results and public fantasy leagues. Pages are rendered on the server from the public `/v1` API. The browser never calls the API, and no page needs an account.

## Run it

Start Postgres and the API first (see the root README), then from the repository root:

```bash
API_URL=http://127.0.0.1:3000 npm run dev:web     # http://localhost:3400
npm -w apps/web run build                         # production build
API_URL=http://127.0.0.1:3000 npm -w apps/web run start
```

`API_URL` defaults to `http://127.0.0.1:3000`. On Node 20 the API needs `NODE_OPTIONS=--experimental-detect-module`.

For simulated data, run `npm run db:seed -- --until <time>` against an empty database. For a finished season, seed until `2027-03-01T12:00:00Z` and pin the API's clock to the same time with `POST /admin/clock`. Set `WORKER=0` so the API doesn't advance the season by itself.

## Test it

The tests compare rendered pages with the database, so they need a running site and the database behind it:

```bash
WEB_URL=http://127.0.0.1:3400 DATABASE_URL=postgres://app@localhost:5432/smash npm run test:web
npm -w apps/web run typecheck
```

They expect simulated data, because they check the "Simulated result" label. Run them on both a mid-season and a finished season: the upcoming-set test is skipped when every set has been played.

## Layout

| Path | What |
| --- | --- |
| `app/` | One folder per page, plus the layout, error and not-found pages |
| `app/globals.css` | Base look copied from `prototype/arcade.css`, with page additions at the end |
| `components/` | Shared pieces. `menu`, `nav` and `fighter-table` run in the browser |
| `lib/api.ts` | API client |
| `lib/types.ts` | API response shapes, written by hand. Update them when `apps/api/src/services/queries.ts` changes |
| `lib/seeds.ts` | Playoff seeds, using the rules in `apps/api/src/domain/cpuLeague.ts` |
| `lib/marks.ts` | Fighter insignia from the prototype |

## Behaviour

- The newest season that has been set up is shown.
- Pages refresh every 30 seconds while the tab is visible, until the season is complete.
- Simulated results are labelled on set pages and in the header.
- Times are Eastern.

## League pages

They show public leagues only: standings, weekly matchups, the draft board and each team's roster. Private leagues need sign-in (B.7) and show as not found. The seed creates only a private league, so its league list is empty; to see the pages, set `leagues.visibility` to `public` in a local test database.

## API gaps

Found while building. None blocks these pages, and the API was not changed.

- No season-wide flag says whether results are simulated. The header checks the latest finished set.
- A fighter's game log doesn't say which side they played on, so it shows both teams. This matters after a trade or blind swap.
- Set details don't include each game's fantasy points, only the set average and total.
- No fighter has a projection yet (Step 1.9), so that column stays hidden.

## Validation, December 18, 2026

- Two simulated seasons: one at week 5 with 56 of 156 sets played, and one complete with all 161 sets, including playoffs.
- Standings, all 26 fighters' points, KOs and game logs, stat lines for 12 sets in each season, every week's schedule, all 13 team pages and the playoff bracket match the database.
- The type check and production build pass.
- Checked in a browser at 1280 x 850 and 375 x 812. No page scrolls sideways on a phone. Per-game stat tables scroll inside their own box.
- League pages were added later the same day. On both seasons, standings, every finished matchup, all six rosters and the draft board match the database.
- Not tested with real runner results.
