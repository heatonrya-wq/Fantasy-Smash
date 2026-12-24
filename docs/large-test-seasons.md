# Automatic test seasons

An automatic season plays a whole test season with up to 500 leagues (the API takes up to 1,000) without anyone doing anything. Every simulated owner has an account and uses the real API: making and joining leagues, drafting, voting, lineups, free agents, trades, vetoes, chat and page views. It ends with a report.

## Use it

1. On the match PC, open the Fantasy Smash app, go to **Rehearsal** and press **Open test site**, or run `npm run test-site` from the project folder. Docker has to be on, with the container `fantasy-smash-test-db` (made once with `docker run -d --name fantasy-smash-test-db -e POSTGRES_USER=app -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55432:5432 postgres:16`). The first start makes the database `fantasy_test_site` with one season for each game.
2. Sign in. Only this PC can reach the test site, so whoever signs in there becomes an admin of it.
3. In **Admin → Test mode → Automatic season**, choose the season to copy, the size, which matches to play for real and the speed. Press **Start the season**.
4. The page shows progress and errors. **Pause**, **Continue** and **Stop and show the report** work at any time. More matches can be chosen under **Play for real** while it runs.

The live site has its own database and pairing, and an automatic season never touches either. On staging, the page points to the guided run-through instead.

## Playing real matches

The run waits when it reaches a chosen match. In the match PC app, press **Find seasons**, choose the one marked "(test site)" and press **Start**. **Games only** skips every countdown, vote and break. The rest of the show plays normally without it. When the match ends, the run goes on by itself and the PC waits for the next chosen match. **Make up the result instead** lets the run go on without the PC.

## Speed

- **Fast** moves the clock as soon as everyone has acted. It measures how the server copes with the work, but nobody can be late.
- **Rush** also runs draft night, the opening match and the final at real speed. Everyone who drafts has the draft page open and refreshing every three seconds, and everyone votes in the last two minutes. The report counts picks and votes that came too late.

## The report

A run passes when it finished, every request was answered, no pick or vote was late, and every league adds up. The league check (`audit` in `bigSeason.ts`) counts each fantasy score again straight from the saved games, and looks for unscored weeks, rosters of the wrong size and unfinished leagues.

The owners, the API and the database share one PC, so response times show which requests are slow compared with others. They don't show how fast hosting would be. Signing in through Clerk isn't tested either: simulated owners use developer sign-in on a second copy of the API that only this PC can reach.

## How it works

| File | What |
| --- | --- |
| `apps/api/src/sim/testSite.ts` | Starts the test site: database, seasons, pairing, API (port 3310) and website (port 3400) |
| `apps/api/src/services/testRuns.ts` | What the admin page can ask for. Runs start only with `TEST_RUNS=1` and a database on this computer |
| `apps/api/src/sim/bigRun.ts` | One run in its own process. It goes on when the site restarts. Logs are in `.runner-local/test-runs` |
| `apps/api/src/sim/loadApi.ts` | The owners' own copy of the API |
| `apps/api/src/sim/bigSeason.ts` | The run: the season's clock, the owners, the measurements and the league check |
| `apps/web/components/run-panel.tsx` | The admin page |
| `tools/control/testsite.py` | The match PC's button and its separate pairing |

`test_runs` (migration 025) keeps the plan, progress and report. A run that stopped answering for 30 seconds shows as **Cut off**, and **Continue** picks it up from the saved season.

## Results

- **10 leagues, 4 weeks, Fast (December 22, 2026, automatic test):** finished in 199 s with every score matching: 85 owners, 57 matches, 3,261 votes, 34 trades and 10,714 requests, none refused or failed. Slowest to answer were making a league (2.0 s median, 6.2 s at worst, all ten at once), accepting a trade (3.2 s at worst) and a fantasy team's page (0.4 s median, 2.4 s at worst). Finishing a week took 2.0 s median and 5.6 s at worst.
- **100 leagues, 4 weeks, Fast (December 22, 2026, on the match PC beside other jobs, memory low):** passed in 15 min 21 s: 805 owners, 57 matches, 31,899 votes, 231 trades and 105,141 requests, none refused or failed. The matchup and fantasy team pages took 1.1 to 1.2 s median, 3.7 s for the slowest 5%. Closing a week took 20 s median and 89 s at worst, because each fantasy team was scored and saved with its own questions to the database. Those are now asked per league; not measured again yet.
- 500 leagues have not been run yet.

Problems the runs found, all fixed:

- Ten waiver claims or trade offers at the same moment froze the whole API until it was restarted. Each held a database connection while it waited for a second one, and there are ten. Read what a transaction needs from the pool before opening it (`apps/api/test/many-at-once.e2e.test.ts`).
- A season of one or two weeks left no regular week before three- and four-team fantasy playoffs, so closing the first week failed. Playoffs now shrink to fit (`fitPlayoffs`).
- Correcting a finished week scored it with today's rosters, so a starter who had been traded since lost the points earned that week. A finished week now keeps its own lineup.
