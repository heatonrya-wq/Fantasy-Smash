# Fantasy Smash design spec

Dec 18, 2026 · @Ryan

The complete design for Fantasy Smash as decided on Dec 17–18, 2026: an automated, hostless stream of CPU-vs-CPU Smash Bros. matches (Melee first) with a free fantasy league on top. This doc supersedes the earlier working spec and is the handoff document for implementation.

## 1. Product overview

Fantasy Smash has two layers, like the NFL and fantasy football.

- **Fighter league:** CPU-controlled characters play scheduled, streamed matches over a full season with conferences, divisions, standings and a playoff. Everything is automated: emulator, match setup, stream and stat collection.
- **Fantasy layer:** people draft those fighters onto fantasy teams and compete weekly head-to-head based on fighter performance. Fantasy owners are also shareholders who vote on how the CPU teams are run.

| Decision | Value |
| --- | --- |
| Season 1 game | Super Smash Bros. Melee (later: Smash 64, Brawl, Smash 4, Ultimate) |
| Who plays | In-game CPUs only |
| Stream | Hostless and fully automated, in the style of Twitch Plays Pokémon or a MUGEN showdown stream |
| Platform | Twitch for the public stream. An unlisted YouTube stream on the site comes first, for friends only (step B.26) |
| Money | Every league is free. No paid or prize leagues. Monetization is decided later and will not involve prizes |
| Growth | Must handle very fast growth, from a handful of leagues to a very large number |
| Target launch | February 2027 (placeholder) |

## 2. Fighter league rules (Melee, season 1)

A fighter is one character at one CPU level for a season, for example “Lvl 6 Samus”. Career stats follow the character across seasons.

### Fighters and match format

| Rule | Decision |
| --- | --- |
| Fighter pool | All 26 Melee characters, one fighter each |
| Zelda and Sheik | Separate fighters. The runner starts Sheik by holding A at stage load; a Gecko code blocks the CPU transform so each stays in one form (CPUs do transform in vanilla Melee) |
| Ice Climbers | Nana’s KOs and damage are credited to the Ice Climbers fighter |
| CPU level | Rolled once per season from a fixed range of 5–9, revealed before the fantasy draft |
| Format | 2v2 doubles; format may change between seasons |
| Partners | Fixed for the season (13 doubles teams); changed only by CPU trades |
| Team attack | Always on |
| Stocks and timer | Start at 4 stocks, 8 minutes; adjust after testing |
| Regular-season set | Best of three |
| Playoff set | Best of five |
| Fighter win/loss | The doubles team’s result counts for both partners |

### League structure

13 is prime, so the split can’t be even; this mirrors MLB’s 16/14 setup from 1998–2012 and is accepted. The league can be realigned any season the fighter count changes.

| Conference | Division | Teams |
| --- | --- | --- |
| A | A1 | 4 |
| A | A2 | 3 |
| B | B1 | 3 |
| B | B2 | 3 |

### Schedule

12-week regular season, 2 sets per team per week, no byes: 24 sets per team, 12 home and 12 away. A solver produces the schedule; it has been run and confirmed (see section 13). No team faces the same opponent in consecutive weeks, and a team’s two weekly sets fall on different days.

| Team in | vs each division rival | vs each rest-of-conference team | vs each other-conference team | Total |
| --- | --- | --- | --- | --- |
| A1 | 4 (3 teams = 12) | 2 (3 teams = 6) | 1 (6 teams = 6) | 24 |
| A2 | 5 (2 teams = 10) | 2 (4 teams = 8) | 1 (6 teams = 6) | 24 |
| B1 or B2 | 4 (2 teams = 8) | 3 (3 teams = 9) | 1 (7 teams = 7) | 24 |

### Playoffs

- 6 teams (12 fighters): in each conference, the 2 division winners plus 1 wildcard.
- The top 2 seeds get a first-round bye, so the playoff takes 3 rounds.
- Home field alternates within a set; the higher seed gets the extra home game (games 1, 3 and 5).

## 3. Stages, items and match fairness

Viewers could otherwise simulate matches in their own Dolphin and know results in advance. These rules keep outcomes uncertain, with a reason behind every random element.

| Rule | Decision |
| --- | --- |
| Secret seed | Every game gets a secret random RNG state (a random number of frames waited on the menus) so no one can replay it exactly |
| Stage reveal | The stage is revealed only when the game loads |
| Home stage pool | The same number for every team, picked by hand to suit its fighters, and none shared between teams: 2 in Melee and Smash 4 for 3DS, 1 in Smash 64, 3 in the other games. The rest go unused (December 22, 2026; before that, 4 per team with repeats) |
| Hazard stages | Stay in the pools (Icicle Mountain, Big Blue, Poké Floats, etc.); the chaos is part of the fun |
| Regular-season stages | All games of a set draw from the home team’s pool |
| Playoff stages | Home field alternates; higher seed hosts games 1, 3, 5 |
| Team items | Exactly two items per CPU team. Remaining items start on waivers. |
| Items in a match | Both teams’ items appear, and each item can be used only by the team that owns it |
| Home handicap | The home team gets three sixteenths of a handicap step in the games it hosts (about 2.6% more knockback dealt, 2.5% less taken). Estimated at 57% of games, against a target of 58% |
| Random handicaps | Not used; every modifier must have an in-world reason (chemistry, training) |

### Item moves and exclusive use

Shareholders can vote to exchange one of their items for an item owned by another team. Both teams must approve. They can also vote to exchange one of their own items for an unassigned item on waivers. The outgoing item returns to waivers. Resolve competing claims in reverse CPU standings order, lowest-ranked team first. Each team keeps two items.

Weekly item ballots use the shares held when the window opened. Proposing an exchange does not cast a ballot. Each participating team must approve. A tied ballot is settled at random (Ryan, December 20, 2026), and an empty one keeps the item. At weekly settlement, resolve approved direct trades first by combined approval weight, then waiver claims from the lowest team up using the regular standings tiebreakers. For conflicts within a team's claims, higher approval weight wins. Equal support uses the proposal's primary question ID in ascending order. Each item moves at most once. Stale proposals are skipped. Changes start next week, so dropped items become available in the next window.

Melee’s item settings apply to the whole match, so any player can pick up any item. Test a Gecko mod with these goals:

1. Spawn only the two competing teams’ items.
2. Block pickups by the other team.
3. Tint items in their team’s colour.

The mod is built (`ITEM_CHECKS` in `tools/runner/match_codes.py`). Goals 1 and 2 are done, and CPUs do not go after items they cannot use. Goal 3, tinting, is not started. An item can still hit anyone, including its owner’s opponents and partner. Both teams bring their items in every match.

## 4. Chemistry, levels and balance targets

Chemistry is the trade-off on every CPU trade: a better fighter now versus weeks of lost cohesion. It also gives level changes an in-world reason.

### Chemistry (strengths set December 20, 2026; see balance-testing.md)

Off unless a season turns it on, since December 22, 2026 (Ryan). Seasons that had started keep it. The numbers below are what those use.

- Every pair starts the season neutral and builds chemistry by playing together.
- After 2 weeks (4 sets), half chemistry: an eighth of a handicap step.
- After 4 weeks (8 sets), full chemistry: a quarter of a handicap step in all, worth about half a CPU level.
- A newly traded pair plays at −1 level for 2 weeks (4 sets), then starts building from zero.
- Net effect: a trade costs about 6 weeks. A week-1 trade pays off by week 7; a week-7 trade never reaches full chemistry before the playoffs, which acts as a soft trade deadline.

### Levels

- The season level (5–9) is fixed and visible for drafting.
- Levels change only through chemistry and the training vote (training design is still open, section 14).

### Balance targets for simulation testing

| Target | Value |
| --- | --- |
| Lvl 5 team beats Lvl 9 team | About 20–25% of the time |
| Home advantage | About +8% win rate |
| Full chemistry | Worth about half a CPU level |

The simulation harness tunes handicap steps, chemistry rewards and item settings until these targets are met.

## 5. Viewer voting and shares

Fantasy owners are shareholders in the CPU teams their fighters play on and vote on how those teams are run.

| Rule | Decision |
| --- | --- |
| Shares | 1 share per rostered fighter on a CPU team; rostering both partners gives 2 |
| Scope | Global: every owner in every fantasy league votes on the one shared CPU league |
| Where votes happen | On the website/app, not Twitch chat, because votes need verified accounts and share weights |
| On stream | The overlay shows live tallies and the countdown |
| Game-day votes | Open shortly before each game and close at the pre-game countdown, so results add last-minute uncertainty |
| Trade votes | Weekly window. Each side votes on its own offer. An empty ballot does not approve a fighter trade. |
| Tied votes | One of the tied choices is picked at random when voting closes, for every kind of vote (Ryan, December 20, 2026). The result is saved and never drawn again. |
| Website tallies | Hidden until close by default. Admins may show current weighted game-day totals to eligible team voters. Weekly totals always stay hidden until close. |
| Anti-farming | One share per account per fighter (no matter how many leagues), verified accounts only (email for now; phone comes with step 2.1), account must be active in a league |
| Captain role | None |
| Notifications | Shareholders get a push notification when their team’s window opens |

### Season 1 vote types

- **Trade:** a CPU trade between two teams; both teams’ shareholders must approve.
- **Force trade:** a blind swap. Shareholders vote to throw one of their fighters into the week’s blind swap pool, without choosing a replacement (rules below).
- **Stage ban:** ban a stage from the opponent’s home pool.
- **Stage protect:** protect a stage in your own pool from bans.
- **Item roster:** vote on a trade with another CPU team or a one-for-one swap from waivers. Both teams approve direct trades. The lowest-ranked teams have first waiver priority.
- **Item frequency:** low, medium or high for home games.
- **Training:** spend the training budget (design open, section 14).
- **Rival declaration:** rivalry games get extra stakes and stream billing.
- **Stage songs:** which song plays on each home stage that has more than one of its own. Vote shares set the odds from the next week, and votes carry over until changed. See docs/music-votes.md.
- **Team identity:** name, colours, costumes, walkout music.

### Blind swaps (force trades)

Off unless a season turns them on, since December 22, 2026 (Ryan).

A force trade is always a blind “fuck it” moment: you know who you’re dumping, never who you’re getting.

1. During the weekly trade window, a team’s shareholders vote on whether to enter one of their fighters into the blind swap pool, and which one.
2. When the window closes, the swap only goes through if at least two teams entered the pool that week. If only one team entered, nothing happens and nothing is lost.
3. With two or more entries, the entered fighters are shuffled at random among the entering teams so that no team gets its own fighter back. With exactly two teams, they simply swap.
4. There is no level restriction: a Lvl 5 can come back for a Lvl 9, or the reverse.
5. Every team that receives a new fighter takes the new-pair chemistry penalty (section 4).
6. The result is revealed on stream at the start of the next week’s first broadcast block.

Regular trades still exist separately: a chosen swap between two teams that both teams’ shareholders approve.

### Exhibition polls

Unweighted and run through Twitch chat (for example “!stage 3”), open to anyone. They set exhibition characters, stage and items. A later option is a Twitch extension where viewers link accounts and vote on stream with their shares.

## 6. Fantasy layer

Fantasy is fighter-only: people draft fighters, never stages, items or teams. Each fighter can be on only one fantasy team per league (exclusive ownership).

### League size

Leagues can have 2 to 12 teams. Roster size scales so about 24 of the 26 fighters are drafted. Playoffs get harder to make as leagues grow, and prizes are bigger in bigger leagues.

| Teams | Rostered | Starting | Fantasy playoff |
| --- | --- | --- | --- |
| 2–3 | 12 / 8 | 6 / 5 | None: best head-to-head record wins |
| 4–6 | 6–4 | 4–3 | Top 2, final in week 12 |
| 7–8 (a 9-team league rosters 2 and starts 2: 9 × 3 would need 27 fighters) | 3 | 2 | Top 3, #1 seed gets a bye, weeks 11–12 |
| 10–12 | 2 | 2 | Top 4, weeks 11–12 |

A 6-team league is the reference size: 4 rostered, 3 starting, 24 fighters drafted, 2 free agents.

### Rules

| Rule | Decision |
| --- | --- |
| Competition | Weekly head-to-head |
| League types | Public and private |
| Draft | Snake by default; auction as a league option |
| Waivers | Rolling priority: worst team claims first, a successful claimer moves to the back. Claims process weekly, after the week’s last set and before the next lineup lock |
| Owner trades | Allowed. Blocked if a majority of the other owners veto within 24 hours (no veto in 2–3 team leagues). Deadline week 8. Voting shares move with the fighter immediately |
| Lineup lock | Each fighter locks at the start of its first set of the week |
| Season end | The fantasy season ends before the fighter playoffs |
| Fighter playoff perks | Owners whose fighters do well in the fighter playoffs get perks (section 8) |

## 7. Scoring (v1)

Points are counted per game and averaged across the set, so a 2–0 sweep and a 2–1 set count equally. A set win adds +5 after averaging. A fighter’s weekly score is the sum of its two set scores. Weights will be tuned from simulation data.

| Stat (per game) | Points |
| --- | --- |
| Game win (team result) | +3 |
| KO on an opponent (last hit gets credit) | +2 |
| KO assist (damaged the victim that stock, didn’t finish) | +1 |
| Stock lost | 0 (was −1 until December 22, 2026) |
| SD | −2 |
| Team-kill (KO’d own partner) | −3 |
| Each own stock left at game end | +1 |
| Every 100% damage to opponents | +1 |
| Every 100% damage to own partner | −1 |
| Spike or meteor KO | +1 |
| Item KO | +1 |
| Shutout (team wins without losing a stock) | +2 |
| Comeback (team wins from its last stock vs 2+ opponent stocks; not for a side that gave up more stocks than the other for trait points) | +2 |
| Last fighter standing | +1 |

A strong Lvl 9 game is about 11 points; a strong week with two set wins about 30. A fighter that SDs repeatedly can score negative. Highlight bonuses are deliberately small because they are mostly luck.

### Stats available from Slippi replays

| Group | Stats | Source |
| --- | --- | --- |
| Outcome | Kills, stocks lost, total damage | slippi-js built in |
| Per stock | Damage taken, duration, % at death, blast zone | Built in |
| Neutral and punish | Openings, conversions, combos, openings per kill, damage per opening, neutral win, counter-hit and trade ratios | Built in |
| Actions | Attacks by type, grabs, throws, rolls, dodges, ledge grabs, techs, wavedashes, dash dances, L-cancels, inputs per minute, taunts | Built in (mostly near zero for CPUs) |
| SDs | Deaths with no recent opponent hit | Computed from frames |
| Doubles | Damage to partner, team-kills, KO credit, assists | Computed (built-ins assume 1v1) |
| Highlights | Spikes, kill move, kill %, 4-stocks, comebacks, item KOs, last standing | Computed |
| Context | Stage, character, game length | Replay metadata |

## 8. Prizes, perks, predictions and social

All rewards are cosmetic and social. There are no paid or prize leagues, which also removes any gambling concern about betting on CPU outcomes.

### League champion prizes

| League size | Champion gets |
| --- | --- |
| 2–3 | Basic profile trophy |
| 4–6 | Trophy + championship ring (collectible across seasons) |
| 7–9 | Ring + animated profile flair for next season |
| 10–12 | Ring + flair + permanent title (e.g. “12-Team Champ S1”) |

Runners-up and playoff teams in larger leagues get lesser versions (silver ring, playoff badge). A public leaderboard across all leagues weights wins in bigger leagues more heavily. No stream shoutouts: the stream has no host.

### Fighter playoff perks

For owners whose fighters do well in the fighter playoffs, after the fantasy season ends:

- Trophy case tiers per fighter held: made playoffs, semifinals, finals, champion
- Championship rings for owners of the two title-winning fighters
- Auto-generated highlight clips of the fighter’s playoff KOs, cut from replay frames and shareable
- League chat announcements when the fighter advances, with unlockable stickers and emotes
- A playoff pick’em with its own leaderboard and badges
- A shareable season recap card
- No keeper rights (nothing that affects competition)

### Predictions

Viewers predict every match, league sets and exhibitions, with free prediction points that have no cash value. There is a season leaderboard with badges.

### Social

League chat with system announcements, notifications, profile trophy cases, and shareable cards.

## 9. Stream and broadcast

The stream runs 24/7 with no host. League sets are scheduled events; exhibitions fill everything in between.

| Rule | Decision |
| --- | --- |
| Match days | Wednesday through Sunday |
| Sets per day | 2 on Wednesday and Thursday, 3 on Friday, Saturday and Sunday (13 per week) |
| Start time | First match 7:00 PM ET; matches at 7:00, 7:30 and 8:00 PM (changed from 45 minutes apart on December 19, 2026; built in step 1.13) |
| Between blocks and off-days | Nonstop exhibition matches with no fantasy impact; chat votes set characters, stage and items |
| Predictions | Free prediction points on every match |

**For now (December 19, 2026):** the stream runs on match nights only, for friends. The format of a night is under "The match-night show" in docs/implementation-plan.md. The block below is the plan for the public channel.

### Broadcast block (about 45 minutes per league set)

1. **Pregame (\~10 min):** matchup card with levels, chemistry meters, home pool and items, computer odds from simulations, recent form. The game-day vote window is open with live counts on screen.
2. **Stage reveal** right after votes close.
3. **The set:** best of three with 1–2 minute breaks showing score, stats and the next stage reveal.
4. **Postgame (\~5 min):** auto-cut KO highlights, fantasy point leaders from the set, standings changes.
5. **Intermission:** exhibitions until the next block.

All graphics are web pages from the site, loaded by OBS as browser sources and fed live over WebSockets.

## 10. Multi-game support

All five games will eventually be supported. Melee ships first, but nothing in the system may assume Melee.

### Season decisions (December 20, 2026)

- Each game has its own fighter league, fantasy leagues and visual identity within the shared interface. Integrated fighter leagues and fantasy rosters spanning multiple games are ideas for future review.
- Smash 4 is one game (`smash4`). A season can use Wii U, 3DS or potentially both. Keep one roster and standings, record the platform for each match and check stage availability on that platform. How to assign platforms in a mixed season remains open.
- Every fighter participates every season. Choose the team format separately for each game. For odd rosters, options include rotating a bench or using larger teams so everyone plays.
- Balance fantasy scoring separately for each game using statistics it can reliably measure. Every game includes chemistry and home advantage. Determine their effects through game-specific testing.
- Support overlapping seasons even though we expect them to be uncommon. Decide hardware needs after measuring performance and scheduling demand.

### Technical requirements

- Every season, character, stage, item, fighter and stat line carries a `game_id`. Catalogs are data per game, not code.
- Per-game config holds what differs: level range, roster sizes and starters, match format, playoff size, scoring weights.
- The runner talks to games only through an adapter interface: `launch`, `setupMatch`, `waitForEnd`, `extractStats`. Each game has its own adapter and parser that output the same normalized stat line, with game-specific stats in a JSON extras field.
- Scoring rules refer only to stat keys; a game that lacks a stat never scores it.
- Each Match PC runs one match at a time. Overlapping seasons can share a PC at different times. Simultaneous matches require separate PCs.
- Game version, emulator build and any mods are pinned per platform for each season.

| Game | Runs on | Stats from |
| --- | --- | --- |
| Melee | Slippi Dolphin + libmelee | `.slp` replays |
| Smash 64 | Mupen64Plus | Memory reading (tracker to be built) |
| Brawl | Dolphin | Memory reading |
| Smash 4 | Cemu (Wii U), Azahar (3DS) | Platform-specific memory readers |
| Ultimate | Switch emulator | A Skyline plugin inside the game; memory reading or computer vision as fallback |

Ultimate will run on an emulator. The emulators are legal; the Switch keys and firmware they need are a legal gray area (section 15).

## 11. Technical architecture and stack

Keep it simple to start. Stats are global and leagues are views of them: each match is processed once and every league scores it, so processing cost doesn’t grow with the number of leagues.

### Components

| Component | Technology | Role |
| --- | --- | --- |
| Runner | Python + libmelee, headless Slippi Dolphin, OBS via obs-websocket, Docker on Linux | Claims the next set, fetches locked settings, plays games, uploads `.slp`, reports results, switches OBS scenes, runs exhibitions when idle |
| API | TypeScript, Node, Fastify; REST + WebSockets | Leagues, drafts, rosters, lineups, waivers, trades, votes, predictions, schedule, runner endpoints |
| Worker | Same TypeScript codebase, BullMQ jobs | Parses `.slp` with slippi-js, scores, updates standings and chemistry, processes waivers, opens and closes votes |
| Web app and overlays | Next.js | Fantasy site, draft room, fighter and league pages, voting, stream overlays |
| Database | Postgres | Source of truth |
| Cache and queue | Redis | Job queue, live vote counts, pub/sub |
| File storage | S3-compatible object storage | Every `.slp` replay |
| Auth | Managed provider with email verification; phone comes with step 2.1 | One verified account per person |
| Schedule | Offline Python script with OR-Tools CP-SAT | Generates each season’s schedule |

### Hosting

- **Development** starts on Ryan’s PC with the same Docker containers.
- **Live runner:** a rented GPU server, never Ryan’s PC. First choice is a Hetzner GEX44 (RTX 4000 SFF Ada, unlimited traffic, flat monthly price, located in Germany; check current pricing). Alternative: AWS g4dn.xlarge on demand (spot instances can be shut off mid-stream).
- **Website, worker, Postgres, Redis:** a separate small server with Docker Compose; move the database to a managed service when traffic justifies it.

### Life of a set

1. The schedule marks a set as due; the API opens its game-day vote window.
2. Votes close at the pre-game countdown; the API locks the set’s settings (stage pool after bans, items, levels and handicaps, secret RNG delay).
3. The runner claims the set, applies the settings, reveals the stage on stream and plays game 1.
4. After each game the runner uploads the `.slp`; the worker parses it into stat lines and fantasy points and pushes live updates to the site and overlays.
5. When the set ends, the worker records the result and updates standings, chemistry and weekly fantasy scores.

### Reliability

The runner logs every state change. If Dolphin crashes mid-set, it restores the score from the log, reloads and continues from the last completed game. A watchdog job flags stale runner heartbeats and re-queues stuck jobs.

### Simulation harness

The runner can play headless matches faster than real time for thousands of sets overnight. Uses: calibrating balance targets, live computer odds on stream, and projected fantasy points for draft rankings. Only aggregates are stored.

## 12. Data model and APIs

The full table definitions and endpoint lists are in [Fantasy Smash data model and APIs](https://claude.ai/artifact/8yoZYL4X7vLFVuSfzyaLM5), and as a runnable Postgres migration in `001_init.sql` (delivered with this doc). The migration adds four small changes to that doc: `cpu_teams.short_name`, `vote_questions.prompt`, `game_stat_lines.game_win`, and `'mock'` as a stat source for results generated before the runner exists. Both the doc and the migration model force trades as blind swaps (blind\_swap\_rounds, blind\_swap\_entries); cpu\_trades holds only regular two-team trades. It is a first draft and does not yet include stat\_definitions, fighter\_week\_points, playoff\_bracket\_slots, fantasy\_standings, prediction\_balances, exhibition\_polls, user\_unlocks, sim\_batches, sim\_results or fighter\_projections; add those from the data model doc.

### Conventions

- Postgres, UUID primary keys, `timestamptz` in UTC.
- Seasons scope the CPU league; per-game and per-season settings live in JSON config.
- History is kept with from/to weeks (team memberships, roster entries, stage pools, item ownership), so chemistry, trades and past standings can be rebuilt.
- Derived data (standings, weekly points, chemistry) lives in snapshot tables rebuilt by jobs.
- Exclusive ownership is enforced by a partial unique index on open roster entries per league.
- Shares are derived from rosters (a view), and snapshotted when a vote window opens.
- RNG seeds and vote results before close are never exposed publicly.

### Table groups

| Area | Tables |
| --- | --- |
| Catalog | games, characters, stages, items, moves, stat\_definitions |
| Season | seasons, season\_weeks, conferences, divisions, fighters |
| CPU teams | cpu\_teams, cpu\_team\_memberships, chemistry\_snapshots, home\_stage\_pool\_entries, item\_ownerships, rivalries |
| Matches | sets, set\_locked\_settings, match\_games, game\_participants, broadcast\_blocks |
| Stats and scoring | game\_stat\_lines, stock\_events, scoring\_rulesets, fighter\_set\_points, fighter\_week\_points, cpu\_standings, playoff\_bracket\_slots |
| Fantasy | users, leagues, fantasy\_teams, drafts, draft\_picks, draft\_queues, roster\_entries, lineup\_slots, fantasy\_matchups, fantasy\_standings, waiver\_claims, owner\_trades, owner\_trade\_items, owner\_trade\_vetoes |
| Voting | current\_shares (view), vote\_windows, vote\_eligibility, vote\_questions, vote\_options, ballots, cpu\_trades, blind\_swap\_rounds, blind\_swap\_entries |
| Predictions and social | prediction\_balances, prediction\_ledger, predictions, exhibition\_polls, awards, user\_unlocks, league\_messages, notifications |
| Ops | runners, runner\_jobs, runner\_events, sim\_batches, sim\_results, fighter\_projections, audit\_log |

### API surfaces

- **Public REST** (`/v1`): account, catalog, season, CPU teams, fighters, sets and replays, leagues, draft, rosters and lineups, waivers, trades, matchups and standings, chat, voting, predictions, leaderboards, profiles.
- **WebSocket channels:** `set:{id}`, `vote:{windowId}`, `league:{id}`, `matchup:{id}`, `user:{id}`, `overlay:{runnerId}`.
- **Runner API** (token auth, runner pulls work): heartbeat, claim job, get locked settings, post events, replay upload URL, game complete, job complete/fail, sim results, exhibition poll results.
- **Admin API** (audited): create season, roll levels, create teams, assign pools and items, import schedule, advance phase, void or replay set, correct stats, new scoring version, moderation, register runners, queue sim batches.
- **Background jobs:** open\_vote\_window, close\_vote\_window, queue\_runner\_job, parse\_replay, score\_set, finalize\_week, process\_waivers, complete\_owner\_trade, settle\_predictions, award\_perks, refresh\_projections, runner\_watchdog.

## 13. Build plan, status and runner test list

### Status as of Dec 18, 2026

| Piece | State |
| --- | --- |
| Season schedule generator (`tools/schedule/generate.py`) | Working. Generates the 12-week schedule with rivalry weighting, 12 home/12 away per team, Wed–Sun slots at 7:00/7:30/8:00 PM ET, 2/2/3/3/3 sets per day, no team twice in one day, no back-to-back repeat opponents. Solves in about 30 seconds |
| Demo schedule (`demo-season.json`) | Generated with a start of Nov 18, 2026, so the current date falls in week 5 for demo data. Real season 1 uses `--start 2027-02-03` |
| Postgres migration (`001_init.sql`) | First draft; loads cleanly into Postgres 16 (57 tables and views, including the blind swap tables). Missing tables listed in section 12; no seed data or application code uses it yet |
| API, worker, web app, runner | Built Dec 18: TypeScript API with 63 routes, worker tick, season setup, scoring, fantasy (draft, lineups, waivers, trades, playoffs), voting (game-day and weekly, blind swaps, CPU trades), predictions, runner API with crash resume, and a frame-based doubles .slp parser. 21 tests pass, including a full simulated season through HTTP and a real doubles replay upload. Web app and real runner not started |

### Build order

1. **Runner proof** (Ryan’s PC): libmelee boots Dolphin with the NTSC 1.02 ISO, sets up a 2v2 CPU match with chosen levels, teams, team attack, items and handicaps, plays it and saves the `.slp`.
2. **Stats parser:** slippi-js stat lines plus doubles attribution, SDs, team-kills, assists and Ice Climbers merging.
3. **Simulation harness:** headless batch runs for balance and projections.
4. **League core:** seasons, CPU teams, schedule import, standings, scoring.
5. **Fantasy core:** auth, leagues, snake draft, rosters, lineups, rolling waivers, owner trades.
6. **Stream:** OBS scenes, overlay pages, broadcast block flow, exhibitions.
7. **Voting:** shares, game-day and weekly votes, chemistry.
8. **Go live:** move the runner to the GPU server, soak-test for two weeks, launch.

Deferred past launch: exclusive-items mod, adapters for the other four games (the architecture supports them from launch), training budget, bounties, prediction leaderboard extras, highlight clips, a public API, a Twitch extension.

### Runner proof test list

- [x] Menus fully automated for 4 CPUs: characters, levels, teams, team attack, items, item frequency, handicap, stage
- [x] Random frame delay before match start changes the game’s outcome (seed works)
- [x] Sheik starts as a CPU (set directly in match setup instead of holding A)
- [ ] Gecko code blocks CPU transform; no CPU Zelda or Sheik transforms over a few hundred simulated games
- [x] Game end detected reliably; `.slp` saved and readable by slippi-js
- [x] Headless runs faster than real time for the simulation harness
- [x] Crash recovery: kill Dolphin mid-set and resume from the last completed game

## 14. Open questions and parked topics

### Decide from test data

- **Chemistry numbers:** proposed values in section 4; confirm against the balance targets.
- **Scoring weights:** v1 in section 7; tune from simulated point ranges by level.
- **Stocks and timer:** start at 4 stocks, 8 minutes; adjust to what’s most fun to watch.

### Parked for discussion

- **Training budget.** Ideas on the table: boost and fatigue (+1 level for one set, −1 the next); training points earned mostly from losses, as a catch-up mechanic; stage specialist (+1 level on one chosen stage); banking unused points for a playoff push.
- **Bounty vote.** Put a bounty on an opposing fighter; the team that KOs it collects training points.
- **Exclusive-items mod.** Scope and timing (section 3).
- **Home stages after a trade or blind swap.** Each home stage is tied to one partner. Decide whether the incoming fighter brings its 2 stages and the departing fighter’s 2 leave, or the pool stays as it was.

### Decide before launch

- **Monetization** without prizes: candidates include ads, Twitch subs and bits, a premium fantasy tier, cosmetics, merch.
- **Roster size and starters** for the other four games.
- **Season 1 format details** beyond 2v2.
- **Nintendo exposure:** how much monetization risk to accept (section 15).

### Watch once live

- First-round drafts will look alike because levels are revealed.
- Owners voting stage bans that hurt their fantasy opponents; global voting should dilute this.
- Free agency may be thin: the 2 undrafted fighters are usually the weakest, though chemistry and trades can make them valuable mid-season.

## 15. Risks

| Risk | Notes |
| --- | --- |
| Nintendo | Twitch Plays Pokémon ran with normal Twitch monetization without action from Nintendo. Nintendo has, however, acted specifically on Smash: a 2020 cease-and-desist to The Big House over online Melee via Slippi, and the 2022 Smash World Tour shutdown. Plan: same monetization level as TPP, kept low-key at first; read Nintendo’s community guidelines before launch |
| Emulation | Emulators are legal; Switch keys and firmware for Ultimate are a legal gray area. Ryan owns every game, bought at launch. The images are downloaded copies of games he owns, not dumps of his own discs (corrected December 20, 2026). Melee's matches the standard NTSC 1.02 fingerprint. Images are never committed, packaged or uploaded |
| Team-kill attribution | With team attack always on, crediting friendly damage and team-kills from last-hit data is the hardest part of the parser |
| CPU transform | CPU Zelda/Sheik transform in vanilla Melee; the Gecko code fix must be verified before season 1 |
| Version drift | Game version, emulator build, Gecko codes and plugin hooks must be pinned per season |
| Exact replays | Without the secret per-game RNG delay, anyone copying the setup could replay matches before they stream |
| Vote farming | Mitigated by one share per account per fighter, verification, and league activity requirements |
| Runner downtime | A GPU server outage stops the league; mitigated by crash recovery, a watchdog, and the option of a standby runner |

## 16. Rejected ideas and why

Recorded so they don’t get rebuilt by accident.

| Idea | Why rejected |
| --- | --- |
| Random handicaps or match modifiers | Modifiers need an in-world reason; chemistry and training provide that instead |
| Hidden game-day level form (±1 secret) | Folded into chemistry and training rather than pure randomness |
| Captain role | Not wanted |
| Hard team level cap on trades | A yes/no gate, not a real trade-off; chemistry replaced it |
| Stages and items as fantasy roster positions | Treating a stage as a player feels wrong; fantasy stays fighter-only |
| Two levels of the same character (Lvl 9 Fox and Lvl 5 Fox) | Boring and muddles identity |
| Shares instead of exclusive ownership; a second CPU league | Smaller default leagues chosen instead |
| Paid or prize leagues | Not wanted; also avoids gambling concerns over CPU outcomes |
| Stream shoutouts for winners | The stream has no host |
| Keeper rights as a playoff perk | Prizes stay cosmetic; nothing affects competition |
| FAAB waivers | Rolling priority chosen for simplicity |
| One event per fighter per week with byes | 13 teams can’t split byes evenly over 17 weeks; replaced by 12 weeks × 2 sets with no byes |
| 17-week season | Same reason |
| Ultimate on a real Switch with capture card and computer vision | Ultimate will run on an emulator |
| Running the live runner on Ryan’s PC | Too risky for a 24/7 stream; development only |
| Force trade with a chosen target (any fighter, or equal-or-lower level) | Either identical to a regular trade or exploitable (everyone grabs the best Lvl 9); replaced by blind swaps |

## Related documents

- [Fantasy Smash data model and APIs](https://claude.ai/artifact/8yoZYL4X7vLFVuSfzyaLM5): full table definitions and endpoint lists
- [Fantasy Smash league spec](https://claude.ai/artifact/RXBPA8p41a1rxuZyZq2V94): the earlier working spec, superseded by this doc
