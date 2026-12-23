# Fantasy Smash

Automated, hostless stream of CPU-vs-CPU Smash Bros. doubles with a free fantasy league on top. This repo holds the backend (Postgres + TypeScript API + worker), the season schedule generator, the replay parser and the UI prototype. Design docs are in `docs/`.

## Run it

```bash
docker compose up -d db            # or any Postgres 16 at DATABASE_URL
npm install
cd apps/api
npm run fixtures                   # sample .slp replays for parser tests (from slippi-js, LGPL-3.0; not committed)
npm test                           # 21 tests: unit, parser, and full-season end-to-end
DATABASE_URL=postgres://app@localhost:5432/smash npm run seed -- --until 2026-12-18T23:30:00Z
DATABASE_URL=postgres://app@localhost:5432/smash DEV_AUTH=1 ADMIN_TOKEN=dev-admin npm run dev
RUNNER_TOKEN=<printed by seed> npm run mock-runner   # plays mock games through the real Runner API
```

`npm run seed` builds the Melee catalog, season 1 from `db/seed/demo-season.json` (start date configurable with `--start`), a 6-team league ("Smash Bros Since 2003", users ryan, kenji, maya_m, dre, t_lee, og_sam), drafts it, registers a mock runner and, with `--until`, simulates play up to that time. `--reset` drops everything first. Each season is made once per database (table `seeded_seasons`), so one an admin deletes stays deleted.

Pass `--schedule <path>` to import a new file from `tools/schedule/generate.py`. The schedule's first Wednesday supplies the default start date. If you pass a different Wednesday with `--start`, the seed shifts the scheduled set dates along with the season. Each CPU team starts with two items, and unassigned catalog items make up the item waiver pool.

Dev auth: send `x-user-handle: <handle>` on requests; unknown handles are created as verified users. Admin routes need `x-admin-token`. Runner routes need `authorization: Bearer <runner token>`.

### Real accounts

Sign-in uses Clerk. The API checks Clerk's session token, sent as `authorization: Bearer <token>`, and creates the account on the first visit. Accounts need a verified email address. Settings are listed in `apps/web/.env.example`: the API needs `CLERK_SECRET_KEY` and `WEB_ORIGINS`, and refuses to start if `DEV_AUTH=1` is also set.

Admin routes accept either the admin token or a signed-in admin. Make someone an admin with the token, after their first sign-in:

```bash
curl -X POST -H "x-admin-token: $ADMIN_TOKEN" http://localhost:3000/admin/users/<handle>/admin
```

Send `{"isAdmin": false}` as JSON to take the role away. A signed-in admin can't add other admins.

The fake clock: `POST /admin/clock {"at": "..."}` pins the API's clock (and `/admin/tick`) for demos. The in-process worker (`WORKER=0` disables it) ticks on real time every 30 s.

## Layout

| Path | What |
| --- | --- |
| `db/migrations/` | `001_init.sql` (data model), `002_complete_schema.sql` (remaining tables, ordering, indexes, share view) |
| `db/seed/demo-season.json` | Solver output used by the seed and tests |
| `tools/schedule/generate.py` | OR-Tools schedule solver (12 weeks, 13 teams, rivalry weights, home/away balance, Wed-Sun slots) |
| `apps/api/src/domain/` | Pure rules: scoring, league sizes, snake order, round robin, CPU standings and tiebreaks, playoff seeding, chemistry, tallies, blind swap derangement, rolling waivers, trade veto, odds |
| `apps/api/src/parser/slp.ts` | Frame-based Slippi parser with doubles attribution (KO credit, assists, team-kills, partner damage, SDs, spikes, comebacks, shutouts, last standing) |
| `apps/api/src/services/` | DB-backed services: season setup, matches (settings lock, ingest, scoring, standings, playoffs), fantasy, votes, predictions, runner, tick (time-driven state machine), queries |
| `apps/api/src/app.ts` | HTTP routes |
| `apps/api/src/sim/` | Mock game generator and an HTTP mock runner |
| `apps/api/test/` | Unit, parser and end-to-end tests |
| `apps/web/` | Read-only web app: standings, schedule, playoffs, fighters, teams and set results |
| `prototype/` | Clickable UI prototype (static) |

## How a week runs (tick)

`tick(now)` is idempotent and runs every 30 s. Drafts also run every 2 s through `tickDrafts`, which starts scheduled drafts and picks for owners whose 90 seconds ran out:

1. Season goes `drafting -> regular` at week 1.
2. Weekly vote windows open at the start of each regular week (blind swap entry, rival), close at week end.
3. Game-day windows open 15 min before each set (home: protect a stage + item frequency; away: ban a home stage) and close 2 min before.
4. At close the set's settings lock (stage pools after bans/protects, home items, item frequency, effective levels and handicaps from chemistry, secret RNG delay, fighters per side) and a runner job is queued.
5. The runner claims the job, plays, and posts each game (stat lines or the raw `.slp`); the set completes and is scored when a side reaches the needed wins.
6. Accepted owner trades complete after the 24 h veto window; predictions settle when sets finish.
7. When a week has ended and all its sets are done: CPU standings snapshot, weekly fighter points, chemistry snapshots, each league's matchups and standings, rolling waivers, fantasy playoff scheduling, weekly votes applied (blind swaps execute with 2+ entries, CPU trades, rivals), fighter playoff rounds created after week 12.
8. Stale runner jobs go back to the queue (crash recovery resumes mid-set).

## Verified here (no game needed)

- Full season end to end through HTTP: setup, private league with invite code, 6-team snake draft with autopick, lineups, every regular week, a runner crash and resume, game-day votes, a forced blind swap (no fighter returns to its team, chemistry penalty applied), predictions, a waiver claim, an owner trade with one veto (not a majority), the 6-team fighter playoff (Bo5), and the fantasy final.
- A real doubles `.slp` uploaded through the runner endpoint becomes stat lines, stock events and points; duplicate uploads are rejected.
- Parser invariants on real replays (every death credited once; team-kills credited to a partner), KO credit matching slippi-js on 1v1 replays, Ice Climbers handled, no-contest detection.

## Decisions made while building (review these)

- **9-team leagues roster 2, not 3.** 9 x 3 = 27 exceeds the 26 fighters; the spec table was wrong.
- **No BullMQ yet.** A DB-polling `tick` covers everything idempotently; move to a queue when load requires it.
- **Prediction payout:** a winning pick returns stake / probability of the pick (probability clamped 5-95%). Odds are a placeholder logistic calibrated to the balance targets until the simulation harness exists.
- **Handicap baseline** is a season config value (`baseHandicap: 5`) pending how Melee's handicap behaves for CPUs.
- **SD rule:** a death is an SD if the victim wasn't hit in the last 10 s of that stock. **Spike rule:** bottom blast zone within 1 s of the hit. Both are constants in the parser to tune on real CPU replays.
- **Item KOs** are not detected from replays yet (needs item ownership on hit); mock data fills them.
- **Home pools stay with the team** when a fighter is traded or blind swapped (open question in the spec).
- **Trades must be even** (same number of fighters each way) so rosters stay a fixed size.
- **Auction drafts** return 501 (Tier 3).
- **Dev auth** stands in for the managed provider; every user it creates is marked verified.
- Weeks run Monday-Sunday in America/New_York; match days Wed-Sun, every day in Ultimate. No match is before a season's start date (docs/season-rules.md).

## Not built yet

Web app sign-in, drafting, lineups and voting (the read-only pages are in `apps/web`), real runner (needs the ISO), OBS/broadcast, Twitch chat polls, exhibitions scheduling, object storage for replays, simulation harness, notifications delivery, awards/perks (Tier 3).

## API

63 routes. Request and response shapes are in `src/app.ts` and the services.

| Method | Path |
| --- | --- |
| GET | `/health` |
| GET | `/v1/me` |
| PATCH | `/v1/me` |
| GET | `/v1/me/shares` |
| GET | `/v1/me/notifications` |
| GET | `/v1/games` |
| GET | `/v1/games/:game/characters` |
| GET | `/v1/games/:game/stages` |
| GET | `/v1/games/:game/items` |
| GET | `/v1/seasons` |
| GET | `/v1/seasons/:id` |
| GET | `/v1/seasons/:id/standings` |
| GET | `/v1/seasons/:id/schedule` |
| GET | `/v1/seasons/:id/bracket` |
| GET | `/v1/seasons/:id/fighters` |
| GET | `/v1/cpu-teams/:id` |
| GET | `/v1/fighters/:id` |
| GET | `/v1/sets/:id` |
| GET | `/v1/games/:id/replay` |
| GET | `/v1/leagues` |
| POST | `/v1/leagues` |
| GET | `/v1/leagues/:id` |
| PATCH | `/v1/leagues/:id` |
| DELETE | `/v1/leagues/:id/teams/:teamId` |
| POST | `/v1/leagues/:id/join` |
| POST | `/v1/leagues/join-by-code` |
| GET | `/v1/leagues/:id/draft` |
| POST | `/v1/leagues/:id/draft/start` |
| POST | `/v1/leagues/:id/draft/picks` |
| GET | `/v1/fantasy-teams/:id/draft-queue` |
| PUT | `/v1/fantasy-teams/:id/draft-queue` |
| GET | `/v1/fantasy-teams/:id` |
| PUT | `/v1/fantasy-teams/:id/lineups/:week` |
| GET | `/v1/leagues/:id/free-agents` |
| POST | `/v1/leagues/:id/waiver-claims` |
| DELETE | `/v1/waiver-claims/:id` |
| POST | `/v1/leagues/:id/trades` |
| POST | `/v1/trades/:id/accept` |
| POST | `/v1/trades/:id/reject` |
| POST | `/v1/trades/:id/cancel` |
| POST | `/v1/trades/:id/veto` |
| GET | `/v1/leagues/:id/matchups` |
| GET | `/v1/leagues/:id/standings` |
| GET | `/v1/leagues/:id/messages` |
| POST | `/v1/leagues/:id/messages` |
| GET | `/v1/vote-windows` |
| GET | `/v1/vote-questions/:id/tally` |
| PUT | `/v1/vote-questions/:id/ballot` |
| POST | `/v1/cpu-teams/:id/trade-proposals` |
| POST | `/v1/sets/:id/predictions` |
| GET | `/v1/me/predictions` |
| GET | `/v1/leaderboards/predictions` |
| POST | `/runner/heartbeat` |
| POST | `/runner/jobs/claim` |
| GET | `/runner/jobs/:id/settings` |
| POST | `/runner/jobs/:id/events` |
| POST | `/runner/jobs/:id/games/:n/replay` |
| POST | `/runner/jobs/:id/games/:n` |
| POST | `/runner/jobs/:id/fail` |
| POST | `/admin/seasons` |
| POST | `/admin/seasons/:id/setup` |
| POST | `/admin/runners` |
| POST | `/admin/tick` |
| POST | `/admin/clock` |
| POST | `/admin/sets/:id/void` |
| PATCH | `/admin/stat-lines/:gameId/:fighterId` |
