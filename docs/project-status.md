# Project status, December 18, 2026

Start at AGENTS.md, which says how to find the project root. Keep game files outside version control. The records below were made on the match PC unless they say otherwise.

## Levels, handicaps and chemistry for one match (December 22, 2026)

An admin can give one match its own handicap, home handicap, and a level or handicap for each fighter, or leave chemistry out (`sets.overrides`: `baseHandicap`, `homeHandicap`, `chemistry: false`, `fighters: { id: { level, handicap } }`). A fighter's own numbers replace the season's and the chemistry's; the home boost still comes on top. No migration. Test: `apps/api/test/match-rules.e2e.test.ts`.

## Waivers and vetoes a season can set (December 22, 2026)

Season settings under Fantasy, no migration. Seasons without them work as before.

- `fantasy.waivers`: `week` (the default) or `day`. Daily claims run at `fantasy.waiverHour` in New York, on claims made before that time, and again when the week ends. A claim waits for the week's end if either fighter has played, or is about to. The new fighter takes the released one's lineup place, so nobody moves up from the bench. The admin's "Run waivers now" follows the same two rules.
- `fantasy.vetoes`: how many vetoes block a trade. Blank means more than half of the other owners. It is never more than the other owners there are, and it counts for trades already under review.
- The guide reads these, the veto hours, the waiver order and the trade deadline from the season it describes.
- Test: `apps/api/test/daily-waivers.e2e.test.ts`.

## Ultimate in the league, December 21, 2026
- Branch `ultimate-league`: Ultimate catalog (96 fighters with ten Miis, 115 stages, 75 items), `npm run seed -- --game ultimate`, Ultimate Season 1 on staging, the How to Play guide, the season switcher and a fresh Ultimate season in the admin New season form. Matches run 11:30 pm to 1:30 am ET every night after Brawl's (docs/season-options.md). Details in docs/multi-game-plan.md. The emulator adapter is branch `ultimate`.
- Runner (branch `ultimate`, G.5): Ultimate 13.0.5 plays in the runner's Eden copy with our Skyline plugin. From the title screen it sets up a 2v2 of four CPUs at the asked levels on the right teams in about 50–90 seconds, under the saved "4 Stock - 8:00" ruleset (Team Attack on, Smash Ball only), and traces stocks, damage and KO credit live. A full match on December 21, 2026 ran from title to result at about 98% speed; the KO credit matched the game's own counts. The command center and league runner pick it up like the other games once the Ultimate base NSP is chosen in the app (done on the match PC). A recorded match (OBS, as the command center records) saved a video of the match. Pyra, Mythra and all ten Mii builds play since December 21, 2026: the Miis are saved Mii fighters in the runner's save, each in its costume (tools/runner/README.md), and the plugin now also sets each CPU's level in the game's player record (P2 was playing at level 3 before).
- Full league rules (branch `ultimate-rules`, December 21, 2026; Ryan: "complete ALL of those, in order, except the balance match tests"): every match now plays on its own stage with its own item list, item frequency, stocks and time, the league's handicap, and Pokémon Trainer's Pokémon staying themselves after a KO. Damage is credited. The TV and stream give Ultimate a 16:9 picture with the teams under it. The installer includes Eden, Skyline and the plugin, and `ultimate_pc.py` sets up another PC, league Miis included. Ultimate's balance games are left out at Ryan's request, so G.5 stays open. Details and evidence: docs/multi-game-plan.md, G.5.

## UI before Step 0
- The active demo is prototype/index.html. Open directly or serve its directory locally. The old chat preview uses an extracted copy and should be replaced with a server rooted here after handoff.
- Edit app.js, season.js, guide.js, shell.html and arcade.css. From prototype run node build.cjs and node test.cjs. Do not edit the generated HTML by hand.
- Keep the Melee-style offset bars, gold edges, yellow selection, wireframe background and compact broadcast scores. The bar face overlaps a half-ring with a straight, flat edge. The SVG cap in app.js and CSS in arcade.css share the bar height. Check idle and selected states on desktop and mobile.
- The Week 5 demo uses local browser storage and 26 custom fighter insignia. No live multiplayer. Tests passed for profiles, sets, lineup locks, swaps and draft. Browser checks covered menu alignment, phone layout, search, voting and draft persistence.
- Awaiting user UI validation. Step 0.1 runner proof has not started in this UI thread. Check for other agents' work before starting.

## Read-only web app (B.15), December 18, 2026

Ryan approved a first version of the real web app, built on the `web-app` branch apart from the Tier 0 work. It shows standings, schedule, playoffs, fighters, CPU teams and set results from the API, using the prototype's look. Validation and the API gaps found are in `apps/web/README.md`. Sign-in, drafting, lineups, voting, league pages and hosting are not part of it. Awaiting Ryan's review.

## Hosting
The standalone demo is live at https://fantasy-smash.oakounce128.chatgpt.site and accessible to anyone with the link. It uses the existing Sites project appgprj_6b25badfd3d48191afb30d92fd233a9b with public access. Only prototype/index.html was copied into the deployment as dist/index.html, alongside the required Sites hosting manifest. Exclude the repo, agent notes, credentials and game files from future publications.

## Handoff verified December 18, 2026

Restored Fantasy-Smash-Project.zip from the earlier session into the project folder. Writes succeeded there. The existing ISO stayed in place and is ignored by Git. Its local SHA-256 is 0DE05981A34156B9CEDCEF73C73D4244AC05CF6149AB3C9CFED917698819E464.

The rebuilt prototype, standalone Fantasy-Smash.html and response from http://127.0.0.1:49314/ matched byte for byte. The existing server may serve a separate copy. Use prototype/index.html for future edits after rebuilding. Serve only the standalone HTML if starting a new preview. The Node UI checks passed. Backend and runner were not tested in this handoff.

Next review the right ends of the menu bars in idle and selected states with Ryan. Preserve the rectangular face overlapping the half-target. Wait for UI sign-off before proposing Step 0.1.

## Publishing retry, December 18, 2026

The existing Fantasy Smash Site was owner-only with zero versions and no live URL. The prototype Node tests passed. The Sites workflow could not open its source repository. Git reported that the workspace proxy at 127.0.0.1 refused the connection to git.chatgpt-team.site on port 443. No deployment or access change occurred. Retry with the same Site when its Git endpoint is reachable from the workspace.

## Publication verified, December 18, 2026

Retried with fresh source credentials after network access was enabled. Reused the existing Sites project and set its audience to public (anyone with the link). Sites confirmed deployment succeeded, and get_site confirmed the live URL and public access.

- Live URL: https://fantasy-smash.oakounce128.chatgpt.site
- Saved version: 1, appgprj_6b25badfd3d48191afb30d92fd233a9b~appgver_f879db81ce5c81919c51cef48d32b8b6
- Deployment: appgdep_6b25c231b2708191944b51340962a606
- Source commit: 92e9b9765fe5e8f0e2475c4bb206efc9b5e0c9ec
- Local publishing checkout: .sites-publish/.sites-checkout. Its tracked source contains only .openai/hosting.json and dist/index.html. Use the Sites workflow here for future publication; prototype/index.html remains authoritative.
- Validation: node test.cjs passed in prototype. The copied HTML matched prototype/index.html byte for byte. The saved archive contained two files: the HTML and required hosting manifest. No ISO, backend, credentials or project documentation was uploaded.
- An unauthenticated HTTP request returned 200 with text/html. The served page preserved the complete original HTML, with only a Cloudflare challenge script inserted by hosting. No new interactive browser QA was performed for this unchanged prototype.

Publication is complete. UI sign-off and Step 0.1 remain pending as recorded above.

## Game guide published, December 18, 2026

Ryan requested an organised explanation of Fantasy Smash with selectable detail sections, followed by the existing implementation plan. Added How to Play to the main menu and navigation. The guide is live at https://fantasy-smash.oakounce128.chatgpt.site/#about with 11 directly linkable sections: overview; drafting and weekly play; CPU league; stages and items; scoring; shares and voting; trades and chemistry; playoffs and rewards; broadcast and predictions; demo and roadmap; FAQ.

The content distinguishes current local practice actions from planned live features and provisional balance values. Scoring reads the existing demo weights; league defaults match apps/api/src/domain/leagueRules.ts, including the nine-team correction. Source lives in prototype/guide.js, embedded by build.cjs into the standalone prototype/index.html. Navigation supports browser history, keyboard focus, previous/next sections and a sticky horizontal section selector on phones. The existing menu-bar geometry was retained.

- Site: appgprj_6b25badfd3d48191afb30d92fd233a9b; public access retained.
- Saved version: 2, appgprj_6b25badfd3d48191afb30d92fd233a9b~appgver_a2d3bb98dafc81918c3fda8f3b37ebb4.
- Deployment: appgdep_6b25c4ac6d188191bf828ba2c455c9ba; Sites returned succeeded and the live URL.
- Source commit: 1beddff0b22f67644d0966978f9746c6c5cda763.
- Checks: prototype build, JavaScript syntax checks and Node tests passed. Tests cover direct routes for all 11 sections, active selection, unknown-section fallback, unchanged practice state and existing screen/lineup/draft behaviour.
- Browser validation: desktop screenshots, all 11 section selections at 390 × 844, FAQ expansion with Enter, main-menu arrow-key wrapping and Enter, selected-content focus/scrolling, and zero captured console errors. The live guide and its phone layout were verified after deployment; no document-level horizontal overflow was observed. Temporary viewport overrides were reset.
- Publishing retained only dist/index.html and the required hosting manifest. No backend, ISO, credentials or documentation was uploaded.

### Step 0.1 runner proof proposal

Ryan subsequently authorized all of Tier 0. See the progress record below for the current state.

Proposed work: inspect and pin the existing Python and Dolphin/Slippi installations, create an isolated runner environment, implement local four-CPU match setup and replay capture, and run the design-spec runner checklist. The game file remains local. The current read-only inventory found Python 3.10 and Docker, no installed libmelee in Python 3.10, and Dolphin-related folders; the correct Slippi Dolphin executable/build is not yet verified. No runner tools were installed and no game was launched during the guide work.

Acceptance: automate characters, levels, teams, team attack, items/frequency, handicap and stage; verify outcome variation from frame delay; verify Sheik startup and blocked transformations over repeated games; reliably detect game end and parse saved .slp files; measure headless speed; and verify recovery from a mid-set crash without losing completed games. Record actual evidence and unresolved failures before requesting approval for Step 0.2. Subsequent work follows docs/implementation-plan.md through foundation, the playable season, broadcast/engagement and fan ownership, with per-step validation.

## Item rules and Tier 0 progress, December 19, 2026

Ryan approved work across all of Tier 0. The guide now explains the two-item team roster, shareholder-approved item trades, and one-for-one waiver swaps with priority for the lowest-ranked CPU teams. Both teams can bring their own items if the exclusive-use mod passes testing. The current match settings continue to use the home team's items. Item vote and waiver settlement implementation belongs to Step 2.8, with exclusive use still tracked separately in Step 4.4.

- Published the updated guide to https://fantasy-smash.oakounce128.chatgpt.site/#about-stages-items as Sites version 3, source commit `28cac202209631ca83879a5a212d3429bc710eec`, deployment `appgdep_6b25c7b416748191ba69fc954a15f90c`. Verified HTTP 200 and the new text in the served artifact. The archive contained only the standalone HTML and the required hosting manifest.
- **0.1 partial.** Installed libmelee 0.47.3 and official Windows Slippi Dolphin 3.7.0 into isolated project-local directories. `tools/runner/smoke.py` connects to the game-state stream and all four controllers, sets four different CPU levels, and starts a four-CPU free-for-all on Battlefield using the local disc image. Both full matches ended on stocks. The backend parsed both completed replays, confirmed CPU levels 5, 6, 8 and 9 in the first, and produced four stat lines and 15 stock events for each. The second run exercised the finalized replay check. Slippi reset the requested 6× speed to 1×, and the run took 222 seconds including startup. Automated doubles settings, items, handicap, Sheik and transform checks, delay variation, headless speed and emulator crash recovery remain open. The current libmelee character helper explicitly rejects selecting Sheik as a CPU, so verify a separate setup path for that match.
- **0.2 open.** The real game adapter is still pending the doubles runner proof.
- **0.3 partial.** The replay parser and API ingestion passed with public Slippi replay fixtures, including a real doubles match. Fixed fixture paths on Windows so these tests execute. The ten hand-checked doubles replays and real runner replays remain open.
- **0.4 verified.** Existing tests cover every scoring row, set averaging, and the set-win bonus.
- **0.5 verified.** Fresh PostgreSQL 16 databases migrated and seeded with the documented seed command. Added the missing move seed from the existing Slippi move library. A fresh seed verified 26 Melee characters, 29 stages, 30 items and 30 named moves. Real doubles replay ingestion and type checking passed again after that addition.
- **0.6 verified.** Generated and imported a fresh 156-set OR-Tools schedule, shifted to a new Wednesday. SQL verified 26 fighters, 13 teams, 26 rostered items, two items per team, and the four unassigned waiver items. The full 21-test API suite passed, including the season run and real replay ingestion. API type checking and prototype tests also passed.
- **0.7 and 0.8 open.** The real headless doubles harness and balance calibration require completed, repeatable doubles matches. The mock season verifies the service workflow. Real win-rate and balance targets still require emulator data.

## Version control and runner proof, December 18, 2026

Ryan asked for version control and for the plan to continue. The project root is now a local Git repository on `main`, with no remote. The disc image, replays, emulators, Python environment and `.sites-publish` (which has its own repository) are ignored.

Ryan also asked that the runner never take over the PC. Emulators now start on a hidden desktop at low priority. A check during the hidden load tests found no emulator windows on the visible desktop. Keep this behaviour for all future emulator work.

Step 0.1 against the design spec's runner test list:

| Check | Result |
| --- | --- |
| Automated setup for four CPUs | Passed. Two different doubles setups played to the end, and the replays matched every requested setting. Team attack was also confirmed from play: 74 to 140 partner damage per fighter when on, zero when off |
| Outcome varies | Passed. The same seed gave identical positions, damage and actions for all 897 frames compared. Different seeds diverged by about frame 100. Seeds also differ on every launch. `run_set.py` picks a secret seed and delay for each game |
| CPU Sheik start | Passed, set directly rather than by holding A |
| Transform block | One full match each way: 14 transformations with the block off, 0 with it on. **The check over a few hundred games is still open** (`transform_soak.py`) |
| Game end and replay | Passed. Every match left to finish was detected, saved and parsed |
| Faster than real time | Passed at about 2.2 times real time, without graphics, at low priority with a game running on the PC |
| Crash recovery | Passed. Killing Dolphin in game 2 replayed only game 2. Killing the runner in game 2 left no emulator behind, and a restart resumed at game 2 |

Notes for later steps:

- Fast runs use the official mainline Slippi 4.0.0-beta.21, downloaded to `.runner-local/mainline-beta21` with its published SHA-256 confirmed (`973c4a9a71c5946a1872253fcfed6a21b8123bb73cfd03862e53c5577b3c5d43`). Slippi 3.7.0 stays at normal speed. Choose and pin one build for the season.
- 2.2 times real time is too slow for the Step 0.7 goal of thousands of sets overnight. That step needs several emulators at once or a faster build.
- Handicap values reach the game. Their effect on results is unmeasured and belongs to Steps 0.7 and 0.8.
- Costumes default to each character's first colour. Team colours still need a costume table before the stream.
- The item catalog can now take its internal IDs from `match_codes.py`. Add them with the Step 0.2 adapter.

## Step 0.2 and the six-week season test, started December 18, 2026

Ryan asked for the long transform test to run alongside other work, with its games representing whole weeks of a season.

- **Step 0.2:** `tools/runner/adapter.py` defines the game interface and `melee_adapter.py` implements it. The set runner and the new API runner service use only the interface. 10 runner tests pass. The emulator crash tests were done before this change and must be repeated through the service once the season test frees the emulator.
- **Season test:** weeks 1 to 6, 78 best-of-three sets, about 195 games. Six weeks covers neutral, half and full chemistry. It uses the real season setup with seed 2027 and the Season 1 schedule, with no votes cast. The season clock moves straight from set to set.
- **Where it runs:** results are in `.runner-local/season-soak`, and the code is a frozen Git worktree in `.runner-local/soak-src`. Stopping is safe: `bash .runner-local/season-soak/run.sh` resumes from the last accepted game.
- **Database:** the Docker container `fantasy-smash-test-db` on port 55432. On the match PC, the container `fantasy-db-1` belongs to a different project and must not be used.
- **Limit:** Zelda and Sheik are on one team each, so about 60 of the 195 games test the transform block.
- The item catalog now holds the internal item IDs.

### Step 0.2 finished, December 19, 2026

- **Interface:** `service.py` and `run_set.py` use only the methods in `adapter.py`. The one Melee reference in the service is where it picks the adapter for `--game melee`. Melee code is in `melee_adapter.py` and the files it uses.
- **Real use:** the second season test plays through it. Its first 12 finished games matched every requested setting. All 18 runner tests pass.
- **Crash test through the service:** the season's emulator was killed during game 2 of a set. The service reported the failure, kept game 1, replayed only game 2 and finished the set 2-0. The database holds each game once.

### Transform block progress (Step 0.1 stays open)

No transformations in the 24 finished season and batch games with Zelda or Sheik, about 87 fighter-minutes. As a control, the same counter finds 13 in the one saved game played with the block off (the earlier check reported 14; the difference is unexplained). The target is a few hundred games.

### Second season test

The first season test was dropped at 15 of 78 sets with Ryan's approval, because it ran without working handicaps, themed stages or team-only items. Its files are kept. The new one is in `.runner-local/season-2`, with its code frozen in `.runner-local/season2-src` and database `season_2`. Resume it with `bash .runner-local/season-2/run.sh`. It uses the one-step home boost, which early results suggest is too strong, so do not read its standings as balanced.

**Finished December 19, 2026.** All 78 sets (178 games) played, with no setting mismatches and no duplicate games. The only failed game was the deliberate crash test. The runner log ends with a connection error because the season server closes first; this is harmless.

- **Home advantage is far too strong:** the home team won 145 of 178 games (81%) and 71 of 78 sets (91%). The target is about 58%. This includes the one-step home boost, themed stages and any advantage from ports 1 and 2, so it does not isolate the boost.
- **Home boost alone:** the paired `handicap:1` test stood at 77% +/- 13 points after 31 of 60 games. Results are in `.runner-local/batches/home-step`. Whole handicap steps look too coarse, so the next idea is to set a smaller knockback ratio directly. Chemistry uses the same steps and needs the same review.
- **Transform block:** no transformations in this season's 53 games with Zelda or Sheik. With the earlier season and batch games, that is 75 games.

## Step 0.3 parser check on real doubles, December 18, 2026

Checked the parser against 20 finished four-CPU replays from the runner (207 stocks lost, 29 team-kills, 7 self-destructs): 18 doubles matches and the two early free-for-alls. `tools/runner/raw_stats.py` works out the same stats from the raw replay bytes and shares no code with the parser. `compare_stats.py` compares the two. Every KO, assist, self-destruct, team-kill and item KO agrees. Damage agrees within 3% per fighter per game. An assistant also reviewed the evidence for the self-destructs, item KOs and spikes; **Ryan has not yet hand-checked any replays**.

Bugs found and fixed in `apps/api/src/parser/slp.ts`:

- **Item KOs** were never counted. They now cover item-switch items, swings of held items, and Pokémon.
- **Cloaking Device:** a cloaked fighter can be launched without taking damage. Those KOs were scored as self-destructs.
- **Grabs, pummels and throws** were credited to nobody, because the game leaves its last-hit field empty.
- **Off-screen damage** (1% a second) was credited to the last attacker and extended their KO credit.

Ryan accepted Step 0.3 for now on December 18, 2026, with these two rules as provisional:

- A KO counts for an opponent who hit the fighter within 10 seconds of the death, even if an ownerless Bob-omb explosion came in between.
- A spike is any bottom-blast-zone KO within one second of the hit.

**LATER:** validate both against how the Melee community defines KO credit, self-destructs and spikes (including meteor smashes), then adjust the parser and scoring if needed. Ryan may also still watch some replays.

Games played by the season test are scored by its frozen copy of the old parser. Re-parse the saved replays before using its stats. Set results and chemistry are unaffected, because winners are decided by stocks.

On Node 20, the API tests need `NODE_OPTIONS=--experimental-detect-module`.

## Season test interruption, December 18, 2026

The season test (weeks 1-6) stopped making progress after 12 sets and was restarted the same evening. No finished game was lost. Opening Slippi's replay player caused it: the player creates controller pipes with the runner's names, so the runner's menu inputs went to the wrong emulator. After the third timeout, cleanup hung because libmelee waits forever for its connection worker.

Fixed in `tools/runner/match.py`: the runner waits while those pipes exist, and cleanup stops the emulator and worker itself. Both were checked on the real emulator. It also chooses the stage again if the stage-select screen stays up, for two earlier timeouts there. That cause is a guess, and the retry has not been seen to trigger yet.

The frozen season copy has this fix too. Its API and parser are unchanged.

## Step 0.7 simulation harness, started December 18, 2026

`tools/runner/batch.py` plans, runs and reports simulation batches. It covers level gaps, handicap steps and full chemistry. Each matchup is played twice with the advantage swapped, so fighter strength and start positions cancel out. Four unit tests cover it with a simulated game. **No batch has run on the real emulator yet**, because the season test is using it.

Open before 0.7 and 0.8 can finish:

- **Speed.** Season games average 103 seconds (35 an hour). Measuring one experiment to about 4 points either way needs roughly 800 games, or about 23 hours. Thousands of sets a night needs parallel emulators or a faster build. Controller pipe names are shared, so parallel emulators need a way around the menus first.
- **Home stages are now themed** (Ryan's decision, December 18, 2026). The list is `MELEE_HOME_STAGES` in `apps/api/src/seed/catalog.ts`. The stages may not make CPUs play better, so the +8% home target still has to be measured and may need another source. The running season test and the prototype still use random stages.
- **Home is always ports 1 and 2.** An advantage from start positions would look like home advantage. `batch.py report` measures it separately.

### Direction from Ryan, December 18, 2026

- Faster parallel testing is a priority.
- **Eventually:** measure every league setting (fighters, levels, stages, items, item frequency, handicap, chemistry, home perks) and how much each helps or hurts. There are far too many combinations to play each one, so sample settings at random and fit a model of each effect and the important pairs.
- The runner PC has 6 cores and had about 2 GB of memory free with one emulator running, so expect a few emulators at once, not dozens.
- More home-advantage ideas are under discussion. None is decided.

## Backend step audit, December 18, 2026

Ryan asked which backend steps are finished. Crossed out B.2, B.11, B.12, B.14 and 2.3. The evidence is `apps/api/test/plan.e2e.test.ts`, which passed once over a full mock season with leagues of 3, 6, 8 and 12 teams. It takes over two minutes.

Bugs reproduced with a temporary script, then fixed the same day. The list describes the old behaviour; the fixes follow it.

- **Lineup locks (B.10):** trading a fighter who already played moves this week's points to the new owner. One trade changed the week's scores from 84-64 to 43-105.
- **Trade deadline (B.13):** a trade proposed in week 8 can still be accepted in week 10.
- **CPU trades (2.6):** two approved trades for the same fighter in one week leave one team with 1 fighter and another with 3.
- **League size (B.8):** a 12-team league that drafts with 3 teams keeps the 12-team rules, such as 2-fighter rosters and a 4-team playoff.
- **Private leagues (B.8):** anyone with the league ID can read a private league's chat. The draft, matchup, standings and roster routes have no membership check in the code either.

The fixes:

- A trade involving a fighter who has played this week waits until the week is finalized. Otherwise each arriving fighter takes the departing fighter's lineup slot. A trade whose fighter has left the roster now expires instead of being retried forever.
- The week 8 deadline also applies to accepting a trade. One accepted in time can still finish later.
- A fighter moves between CPU teams at most once a week. Blind swaps come first, then the approved trade with the most approval votes; the others are rejected.
- Starting a draft resets the league's rules to the defaults for the number of teams in it.
- Every read route for a private league needs a member or the commissioner. `season.e2e.test.ts` now signs in for those reads.

`apps/api/test/fixes.e2e.test.ts` passes. It covers each fix, league defaults for 2, 3, 6 and 12 teams, lineup locks, a majority and a minority veto, and the history and chemistry penalty after a CPU trade. It plays only week 1 and takes under a minute. The full-season tests run several times faster if the local test database has `synchronous_commit` off. With that evidence B.10, B.13 and 2.6 are crossed out too.

The web app now has public league pages: standings, matchups, draft board and rosters. The page tests pass against both simulated seasons, and private leagues show as not found. B.15 stays open because owners in private leagues can't see their own league until sign-in exists (B.7).

Ryan's rule for all agents: run tests in the background and never wait on them.

Other steps left open:

| Step | What is missing |
| --- | --- |
| B.1 | A full week on the real runner without a restart |
| B.3 | Clinches before the regular season ends |
| B.5 | Crash tests repeated through the runner service |
| 1.7 | Exhibition predictions |
| 2.1 | Real phone verification and the activity requirement |
| 2.2 | Notifications when a vote opens |
| 2.5 | Chemistry on the pregame card |
| 2.7 | The reveal at the next week's first block |
| 2.9 | Team name, colours, costumes and music votes |

## Hosted integrated preview, December 19, 2026

Published the current API-backed frontend from `e5fc292` to the owner-only staging Site at https://fantasy-smash-staging.oakounce128.chatgpt.site. Sites project `appgprj_6b260d77f7c88191a19fe023b9dc3933`, deployment `appgdep_6b260e08df048191a1299f23d4842f44`. Verified hosted HTTP 200 responses with real render output for standings, a fighter, a completed set and leagues. Anonymous access returned HTTP 401. The deployment contains the web Worker build and hosting manifest.

The temporary API connection uses a Cloudflare Quick Tunnel to a loopback relay against the seeded simulation API. The relay serves only the public GET paths the frontend needs. Verified that identity and admin requests return 404 and POST returns 405. The tunnel and local API must keep running to use the preview. The public prototype remains on the existing Site. Permanent cutover requires an external Fastify and PostgreSQL host. Ryan confirmed there is no hosting account yet.

The API Docker image built from a restricted context of roughly 500 KB. On an isolated PostgreSQL 16 database, all three migrations and the demo seed passed. The image ran as a non-root user, returned HTTP 200 for health, served the 13 CPU teams, and rejected both development identity and admin requests. The isolated test containers were stopped after verification. The preview relay and temporary tunnel remain running for review.

## Snake draft (B.9), December 19, 2026

Ryan approved this step. Drafts now run themselves:

- A draft starts at its scheduled time, once the league has two teams. The commissioner can start it earlier. It must be scheduled before the season starts.
- Each pick gets 90 seconds (`drafts.pick_seconds`). When time runs out, the owner gets the first available fighter from their queue, else the highest level left. Late picks are refused.
- The worker checks drafts every 2 seconds (`tickDrafts`), because the main loop's 30 seconds is too slow.
- The league page shows the scheduled time, who is picking, the countdown and which picks were automatic. Picking on the site needs sign-in (B.7).

Evidence: `apps/api/test/draft.e2e.test.ts` runs a 6-team draft with one absent owner. It finishes with 24 different fighters, follows the queue in order and skips a fighter someone else took. It also covers late picks, two workers at once, an early start and a league waiting for a second team. A draft on the real clock started 1.3 seconds after its scheduled time and made its first automatic pick 91 seconds later. The page was checked at 1280 x 850 and 375 x 812.

## Leagues (B.8), December 19, 2026

Ryan approved this step. Before the draft, the commissioner can change the league's name, visibility, size and draft time (`PATCH /v1/leagues/:id`). Roster size, starters, vetoes and playoffs follow the size. Owners can leave, and the commissioner can remove anyone else (`DELETE /v1/leagues/:id/teams/:teamId`). The commissioner can't leave. Everything is fixed once the draft starts.

Evidence: `apps/api/test/league-settings.e2e.test.ts` covers each change, refusals for other users and bad values, and the lock at the draft. `fixes.e2e.test.ts` checks the defaults for 2 and 12 teams. The web app has no settings page yet, because it needs sign-in (B.7).

## Accounts (B.7, built, waiting for Clerk keys), December 19, 2026

Ryan chose Clerk and asked for an admin account in the plan. The API checks Clerk session tokens, creates an account on the first visit, and refuses signed-out visitors, expired or forged sessions, sessions from other sites, unverified emails and suspended accounts. Owners can change their handle, display name and picture. Members can open their private leagues on the site. An admin role, given only with the admin token, opens the admin routes to a signed-in account. Test-only sign-in can't run alongside real sign-in.

Evidence: `apps/api/test/accounts.e2e.test.ts` runs Clerk's own token check against throwaway keys, with only the profile lookup faked. The profile form, the unverified and signed-out views and a private league were also checked on the running site the same way.

B.7 stays open until a real sign-up, sign-in and profile picture have been tested with Ryan's Clerk keys, and Ryan's account has the admin role.

## Render staging API, December 19, 2026

Ryan asked this agent to take over the deployment. The other agent had already put a staging API and database on Render's free plan, from code before B.8. It answers health and season requests, and refuses admin and test-only sign-in requests. The Render settings and start script are now in `tools/hosting/render`.

The current Worker build was run locally against the Render API. The menu, standings, schedule, playoffs, fighters, a fighter, a finished set and leagues all loaded, and an unknown fighter gave a 404. The Worker build passes with the sign-in code included and no Clerk keys.

The updated staging image was built and started twice on a throwaway PostgreSQL 16 database, once empty and once as a restart. Both times it served 13 teams from one season and refused signed-out, test-only and admin requests.

Left to do:

1. ~~Push the prepared staging commits.~~ Done, see below.
2. Set the staging Site's `API_URL` to the Render address and publish the current Worker build. This needs the Sites tools in ChatGPT. Until then the Site depends on the tunnel and API on Ryan's PC, so keep both running.

Ryan then approved running the website on Render's free plan too, so that it doesn't depend on a PC. It is in the same `render.yaml`, so the push above creates it. The website image passed all 9 page tests on mid-season data under Render's 512 MB memory limit. Against the live Render API, 10 page addresses loaded, and an unknown fighter gave a 404.

Ryan pushed the staging commits on December 19, 2026, and Render deployed both services from `566361c`. The website is live at https://fantasy-smash-web-staging.onrender.com. Ten live page addresses loaded and an unknown fighter gave a 404. The live API refused signed-out, test-only, made-up-token and admin requests. The demo season stopped after opening night with 2 of 156 sets played, while the header follows the calendar and says Week 5.

## Real sign-in and admins, December 19, 2026

Ryan signed up on the local copy with real Clerk keys through Google. The account was created with a verified email, and it now has the admin role there. Ryan also wants a friend to be an admin. Both need to sign up on the Render website once sign-in is on there, because the local copy has its own database.

Still to check before B.7 is done: saving a profile and picture with a real account, and the admin role on the Render website.

## League, draft and lineup pages, December 19, 2026

Ryan approved these pages. On the website, signed-in owners can now:

- create a league, or join one with an invite link, a code or a public league's page
- as commissioner, change settings, remove teams and start the draft
- queue fighters before and during the draft, and pick when it is their turn
- choose starters, with fighters locked once they have played that week

Leagues can only be created before a season starts, so the staging start script adds Season 2, starting January 6, 2027. It becomes the season the website shows. Staging runs drafts only (`WORKER=drafts`), because nothing there plays the matches.

Evidence: two signed-in browsers, one at phone size, went from creating a league to a saved Week 1 lineup using only the site. The database was built the way staging starts. The run also checked a late draft time, a wrong invite code, leaving and rejoining, the queue after a reload, automatic picks, and that a friend can't edit the owner's lineup. The sessions used throwaway keys, not real Clerk accounts. `league-settings.e2e.test.ts` covers the new API checks.

Still without pages: waivers, trades, voting, predictions, the message board and admin actions.

Ryan asked the agent to push this one, and Render deployed it from `ba7f73d` on December 19, 2026. On the live site the main pages load, Season 2 is open for leagues, and signed-out visitors are sent to sign in before creating or joining. No real account has created a league there yet. A push to the staging repository has to name its owner's GitHub account: `git -c credential.https://github.com.username=<owner> push origin main`.

## Admin editor added to the plan, December 19, 2026

Ryan wants admins to be able to edit anything about the league, with edits saved and used in played games. He asked for it to be added to the plan. It is steps B.17 to B.20, and Ryan approved building B.17 the same day.

What the current code does, checked by reading it:

- Already reaches a match: character, level, handicap, home stages, items, item frequency, stocks, timer, team attack and best of 3 or 5.
- Admins can only create and set up seasons, register runners, void a match, correct ten player stats, and change who is an admin. There are no admin pages.
- Stocks, timer and team attack are read when the runner asks for the match, not when its settings lock. B.17 has to lock them too, or an edit could change a match partway through.
- Best of 3 or 5 is copied onto each match when it is scheduled, so changing the rule must also update matches that haven't been played.
- Team, stage and item changes are stored by week, so a change in the middle of a week needs its own handling.
- Voiding a match doesn't recalculate standings that are already final, and a stat correction can't change who won.
- The audit log doesn't record which admin made a change.

The live site doesn't play matches, so edits there won't reach real games until B.20.

## Admin editor for the CPU league (B.17), December 19, 2026

Finished December 19, 2026. The last check, a real Melee match played with edited settings and confirmed from its replay, is recorded in the next section.

Signed-in admins get an Admin link to `/admin`, with fighters, teams, game rules, schedule and history. How it works:

- Every edit and every settings lock take turns, so a match can't lock halfway through an edit. Rules and characters are now copied when settings lock, like levels and items already were.
- Team changes are swaps, because each team has two fighters. Characters also swap, and only until either fighter has played; after that, past results would show the wrong character.
- Teams can have any number of items, including none, and one or more home stages. Ryan asked for this on December 19, 2026; new seasons still start with two items and four stages. A team that loses an item gets one that was given up, if there is one.
- Handicaps go in quarter steps, matching the 0.25 home boost.
- Cancelling a match refunds its open predictions. Replaying keeps the old games on record but stops counting them.
- History shows who changed what, with old and new values. Undo goes through the same checks and is refused if the value changed again later.

Checks:

- API: the editor's 3 tests pass, covering each edit, the refusals, undo, locks, replays and playoffs. The season, plan, accounts, league settings, rules, fixes and draft tests pass with it, and 15 domain tests.
- Browser: an admin edited a fighter, team, rules and matches, reloaded and undid a change. Every admin page gave another account a 404 and sent a visitor to sign in. No sideways scrolling at phone width.
- Runner settings without an emulator: after edits to levels, a partner, a character, stages, items and every match rule, then an API restart, the runner was given exactly the edited values.

Limits: predictions already settled on a match that is later cancelled or replayed are not reversed. Weeks that are final can't be edited until B.18. The live site plays no matches until B.20.

Pushed to the live staging site on December 19, 2026 with Ryan's approval. Both deploys are live; signed out, the six main pages return 200, admin pages go to sign-in and the admin API returns 403. Not yet checked there with a real admin account.

## Admin tools, corrections, fantasy editing and test mode, December 19, 2026

Ryan picked these from a list of 36 ideas and asked for every tool whose feature already exists, with the rest on the roadmap. He also asked for a way to jump the clock to the next event, to try a whole season alone. They are steps B.18, B.19, B.21 and B.22.

Decisions:

- **Test seasons are separate.** They keep their own clock in `seasons.test_now`, only admins see them, and the Melee runner never gets their matches. A real season can't be jumped.
- **New seasons stay hidden** until an admin opens them to everyone.
- **Settings that decide what already happened lock:** the calendar once a match has locked, divisions and wildcards once the playoffs start.
- **Corrections recalculate everything after them,** including final weeks, seeds and later rounds. A winner can't change once the next round was played with the old one.
- **Points belong to a version.** Changing them in one season ties every other season to the version it was using.
- **Home stages stay with the team** when a fighter leaves, and belong to nobody until an admin says whose they are. The design spec still lists this as an open question.
- **Waiting for the runner (B.23):** costumes in the game, and letting Zelda and Sheik transform. **Voting pages** are B.24; the settings for votes work now.
- **How we work:** every feature gets its own branch and conflicts are resolved when merging, so agents no longer avoid each other's files.

Checks:

- The whole API suite passed on the code merged with main: accounts, admin editor (4), admin tools (6), rules and schedule logic (16), draft, fixes, league settings, plan, league rules, runner, test season and a full real season (6 minutes). 3 parser tests passed. The 8 parser tests and 1 replay test that need fetched replay files were skipped; this work doesn't touch the parser.
- The test season suite runs a season from draft to champion, then checks corrected results, playoff seeds and fantasy scores against separate counts, undoes them, and checks that the real season didn't change.
- In a browser, on a production build: every admin section saves and is refused to visitors and other accounts; visitors can't see a test season; the draft clock, league, lineup, a refused and a saved result correction, history, the champion and the way back to the real season all work. Jumping from week 1 to the end of the season took 31 to 36 seconds.
- At 360 and 390 pixels wide no admin page is wider than the screen. The item editor on Teams was, and was fixed.
- Item votes (2.8) were merged in and now work for teams with any number of items, and follow a test season's own clock. Both are tested.
- Found and fixed along the way: fighters in a match had no fixed order, so an edited one jumped down the list.
- Live on Render since December 19, 2026, 5:11 PM ET (806724f), with Ryan's approval. The public pages load, Season 2 is intact, and the admin pages are refused when signed out.
- A real match played with edited settings (hidden, normal speed, December 19, 2026, 5:54 PM ET): fighters, levels, stage, items, item frequency, stocks, timer, team attack and handicaps all matched, checked against the edits and again from the replay. This closes B.17.

## Runner service, results and crash recovery (B.1, B.3, B.5), December 19, 2026

Ryan approved finishing these together. League matches must always play live, so a finished game must never be played again because of a connection problem.

**B.1 Runner service**

- The second season test played weeks 1 to 6 on the real runner: 78 sets and 178 games, with every setting correct. The service was never restarted. Nobody touched weeks 3 to 6. The season clock jumped from set to set, so this does not show a week in real time.
- New: the service waits out a lost connection or a server restart instead of stopping. Before, an API that went away between games ended the service, and one that went away during an upload threw the finished game out and played it again.
- If its reply was lost but the game was recorded, the service moves on. If the API gave the set back to the queue during a long outage, the service takes it back, unless another runner has it.
- Checked with the real service and API, using a saved replay in place of Melee. The server was killed three times during a week: 26 sets and 52 games over two weeks, none lost and none played twice.

**B.3 Results pipeline**

- Standings are worked out from finished sets on every request, so they change as soon as the last game is uploaded.
- Hand count: a separate script worked out records, division ranks and conference ranks from the runner's own game log. All 78 team-weeks of the season test match.
- New: clinches before the season ends (`earlyClinches` in `apps/api/src/domain/cpuLeague.ts`): bye, division, playoff spot or eliminated. They count set wins only, so one that depends on a tiebreaker shows up later but is never wrong. A test plays out 12 endings for every clinch in 160 part-finished seasons. The standings page has a Status column, and migration 008 allows the new value.

**B.5 Crash recovery**

- The emulator was killed mid-set during the season test, and only that game was replayed (see Step 0.2).
- `apps/api/test/runner.e2e.test.ts`: a runner that goes silent for over two minutes loses its set. Another runner carries on from the next game, and the first can no longer record into it.
- Fixed: a runner that died before its first heartbeat was never marked offline.
- Not covered: if the runner's PC dies after a game ends but before its upload, that game is played again.

The full-season, league-plan, rules, admin editor, replay and standings-page tests all pass with these changes. The full-season test once ran out of time while sharing two cores with other tests, and passed on its own.

## Command center, December 19, 2026

Ryan asked for a local page to run games from, opened by a taskbar icon that also starts it when it is down. It is in `tools/control` (see its README) and is the one tool that is local on purpose.

Checked:

- The launcher took 1.8 seconds with the server down and 0.2 seconds with it up.
- A full match ran through the real play code on the hidden desktop, sped up and silent: the balance games stopped, the match finished with every setting confirmed from its replay, and the balance games started again. Stopping a second match partway also worked.
- Requests from other sites and impossible matches are refused (`tools/control/test_control.py`).

Not checked yet: a match in a visible window with sound, and full screen. Ryan's first match will show that. The league runner (`service.py`) does not take the one-emulator lock yet; that belongs with live league matches.

## Step 0.3 replay validation, December 19, 2026

Step 0.3 completed December 19, 2026. Ryan waived manual review and accepted the independent automated comparison of 18 real doubles matches. No manual review was performed. This supersedes the two provisional rules from December 18 for newly parsed games. No stored results were recalculated.

- [Melee KO property](https://www.ssbwiki.com/KO#KO_property) and [self-destructs](https://www.ssbwiki.com/Self-destruct) describe last-hit credit clearing after recovery. Use the recorded owner on stock loss. A self-hit or cleared owner normally yields an SD. Keep the ten-second fallback only for missing data or instance-only grabs and throws. Grounded idle or movement clears that throw fallback. A timed fallback is still an approximation.
- [Spikes](https://www.ssbwiki.com/Spike) and [meteor smashes](https://www.ssbwiki.com/Meteor_smash) both launch down. The combined fantasy bonus requires negative attack Y on the credited hit and a bottom exit within 60 frames. This is a scoring heuristic. It cannot identify the original hitbox angle or distinguish meteor cancellation. Missing velocity earns no bonus.
- Checked 18 finished doubles games, 72 fighter lines and 237 deaths. Opponent KOs changed from 188 to 151, team-kills from 35 to 30, SDs from 14 to 56, assists from 169 to 137, item KOs from 14 to 10 and spikes from 9 to 2. Review the large SD change before applying to old seasons. Weights unchanged.
- The independent raw-byte reader now includes follower attacks on the leader's port and distinguishes recurring 1% ticks from pummels and hits with hitlag. Repeated ticks also appeared on stage every 24 frames. Both readers agreed exactly on KOs, assists, stocks lost and remaining, SDs, team-kills, item and spike KOs. Opponent and partner damage agreed within 0.2 per fighter. Both readers use the same scoring policy, so agreement alone cannot validate that policy.
- Node 20 with NODE_OPTIONS=--experimental-detect-module, parser and domain suites 27 passed, zero skipped. API TypeScript check passed. No emulator, deployment or live database changes.

### Optional replay spot checks

Local worksheets in .runner-local/replay-review-0.3/lines.csv and stocks.csv contain all 18 matches with relative replay paths. Ports start at 1, playerIndex, victim and killer start at 0. Record an independent tally before checking the expected lines if revisiting the results. Compare all four fighters including friendly damage and assists, then mark reviewed and record discrepancies here. Frames are Slippi frame numbers. The first two replays are in apps/api/test/fixtures, the others under .runner-local/batches/first/replays.

| Replay | Check at frame | Expected event | Reviewed |
| --- | --- | --- | --- |
| runner_cloaking.slp | 12764 | P4 Spike by P1 | Waived |
| runner_pokemon.slp | 7315 | P1 SD | Waived |
| Game_20261218T235307.slp | 9182 | P2 KO without spike bonus by P3 | Waived |
| Game_20261218T234840.slp | 6609 | P1 Team-kill by P2 | Waived |
| Game_20261218T235457.slp | 8252 | P2 KO without spike bonus by P4 | Waived |
| Game_20261218T234521.slp | 6479 | P3 KO without spike bonus by P1 | Waived |
| Game_20261219T000608.slp | 3453 | P1 Team-kill by P2 | Waived |
| Game_20261218T234802.slp | 5047 | P3 SD | Waived |
| Game_20261218T235508.slp | 7250 | P2 KO without spike bonus by P3 | Waived |
| Game_20261219T000736.slp | 1817 | P4 Spike by P2 | Waived |

## Step 0.7 simulation harness completed December 19, 2026

Ryan accepted the other agent's validation and requested no repeat run. This closes the earlier 0.7 entry. See `docs/balance-testing.md` for the prior speed measurements, nightly schedule and experiment settings. The documented pace is about 60 games per hour, or an estimated 480 in eight hours. No new overnight total was measured during closeout.

The existing batch and nightly tools cover hidden accelerated games, resumable batches, level upsets, home and port effects, handicap steps, stages, items and partner effects. Added `batch.py matchups` for head-to-head records from saved games, grouping both doubles rosters across side and port swaps. No changes to the schedule, emulator or season settings. Tuning belongs to 0.8.

## Step 0.8 pending more data, December 19, 2026

Ryan deferred balance changes. Review sample counts and uncertainty for level 5 vs 9 upsets (20–25%), the quarter-step home boost (+8 percentage points after accounting for ports and stage) and full chemistry (about half a level). Nightly runs cover random settings and the home boost. Check for enough paired levels:9v5 and chemistry:full games separately before choosing adjustments. No settings changed.

## Step 2.8 item roster votes completed December 19, 2026

Signed-in users can open Item votes & waivers from a CPU team page. Shareholders can propose an exchange and vote using the existing weekly eligibility snapshot. Both sides must approve direct trades. Waiver priority is reverse CPU standings at settlement. See the design spec for tie and conflict rules. The existing weekly worker applies the changes from the following week. The two-item check applies to shareholder exchanges, including when an admin edit invalidates a proposal. No new migration.

The item-vote API integration test, domain suite and admin-editor suite passed (20 tests, none skipped). The temporary PostgreSQL season retained 26 assigned items across 13 two-item teams with prior ownership intact. Covered a delayed weekly opening, authorization, hidden open tallies, weighted approval, missing second approval, ties, conflicting claims, a stale ownership record and the closing deadline. API and web TypeScript checks passed. A server-render check covered the two exchange choices and a saved ballot. No hosted deployment or signed-in browser test performed.

## Step 2.2 My Votes completed December 19, 2026

The signed-in dashboard at `/votes` covers stage bans, stage protection, item frequency, rival declarations, blind swaps, fighter trades and item exchanges. The main menu and navigation count unanswered questions. The inbox uses the weekly or game-day eligibility snapshot and each season's own clock. Open tallies are withheld from both the listing and tally route. Closed history shows the user's selection and winning choice. The incoming blind swap fighter stays private.

Migration 010 queues in-app alerts for the opening questions and subsequent proposals. Browser notifications are optional and generic on the lock screen. See apps/web/README.md for setup. After merging the admin and test-season work at 806724f, the API type check passed, all 19 tests in domain, item-votes, vote-inbox and test-season passed, and both dashboard rendering tests passed. A clean dependency install and standalone Next.js production build passed. The tests cover ballot changes, cutoff, eligibility, weights, hidden totals, test time, history, retries and expired subscriptions. Browser delivery was simulated. No real device delivery or signed-in browser check. Claude deployed 806724f separately. This feature needs a later deployment.

## B.24 Voting pages completed December 19, 2026

My Votes shows countdowns based on the API time and a fixed test clock that moves with the admin controls. Eligible game-day voters see weighted option totals only if the admin enables votes.liveGameDayTallies (off by default). Weekly totals remain private until close. Results show all options, including multiple selected stages. Weekly fighter offers use the voter snapshot and current week rosters, check both windows against the season clock, reject reciprocal duplicates and present each offer from the voting team's perspective. A tie leaves the fighters in place.

Four API scenarios passed (voting pages, inbox, item votes and trade/lock regressions), along with three web tests, API type checking and the standalone Next.js production build. Local headless Chromium used an isolated copy of the site with a development account in place of Clerk and a temporary PostgreSQL database. At 390 by 844, changed Low to High, saw the two weighted votes move and proposed a fighter trade. Confirmed both teams received ballots and the page fit the viewport. At 1280 by 850, used Jump to next event, opened Recent results and checked that the completed test match locked High. The API test also rejected a late ballot and verified no runner jobs. No real matches, live accounts or deployment involved.

## Runner connected to the live site (B.20), December 19, 2026

Built on the `live-matches` branch, which stopped part-way at its usage limit.

- **How it works:** an admin makes a code on Admin → Match PC and pastes it into the command center. League matches then play live at their scheduled times, on a screen with the scoreboard or hidden, and each game goes straight to the site. Matches that are overdue play first.
- **Practice matches** use two league teams' real settings and never count.
- **Match PC page:** whether the PC is on, what it is playing, what is waiting, and this week's failed games or wrong settings.
- **The live server now runs the whole league clock** (`WORKER=1`), not only drafts. Season 1 is a demo, so the start script pauses it. Otherwise the PC would have been given its old, unplayed matches.
- **Menu freeze explained:** Dolphin freezes in the menus when it has to draw on a hidden desktop. Hidden matches therefore never draw. One game on a real screen also stopped in the menus (December 19, 2026, game 2 of a practice match), while its window was still parked off the screen. The runner started it again by itself.

Checks, using a local copy started with the live start script and the real runner, hidden, at normal speed:

- With the full clock running, Season 1 stayed paused and none of its matches were queued.
- A practice match used settings edited through the admin routes (level 3, 1 stock, 3 minutes, no team attack). Its replay matched them.
- The connection was cut for 150 seconds during game 1. The site put the match back in the queue, the PC took it back, and the finished game was sent once and not replayed. The match ended with one result per game, and the Season 2 standings did not change.
- A scheduled league match began on time, to the second. The player was killed twice in game 2. The first restart crashed because of a missing import, which was fixed and is now tested. After that only the cut-off game was played again. The match ended 1–2 with games 1, 2 and 3 recorded once each, points for all four fighters, and every replay matching its settings.
- Runner tests (28), command center tests (9) and the scoreboard and practice test pass. The Match PC page is refused to visitors and other accounts, and fits a phone.
- **Not checked yet:** the game window beside the scoreboard on a real screen. Only Ryan starts visible matches, so a practice match from the command center is the check. Live on Render since December 19, 2026, 5:50 PM ET (44639a1), with Ryan's approval: the full clock is on, Season 1 is paused, and the runner routes refuse callers without a key. B.20 stays open until a match played through the live site shows its result there.

## 1.8 League chat and notifications, December 19, 2026

Open League chat from the league page. Public chat is readable by visitors. Only members can post or read private chat. The latest 200 entries refresh every eight seconds while visible. Messages are plain text up to 1,000 characters. Migration 011 adds database triggers so draft starts, picks (including automatic picks), draft completion, trade status changes, waiver awards and weekly results arrive with the underlying transaction. A changed score posts a correction. Repeating the same score adds nothing. Unsuccessful waiver claims go only to the claimant.

The main menu and tabs link to Inbox. It lists unread alerts first and lets owners mark one or the displayed batch as read. New chat goes to other members and announcements go to every member. Membership controls access to league previews and unread counts. Existing vote alerts link to My Votes. League messages use in-app delivery only. The migration covers new events going forward. The next Render release needs the migration, API and web updates together.

After integrating 44639a1, all five API scenarios passed (draft, trades and privacy, chat, season corrections, vote inbox), as did five web rendering tests, API type checking and the standalone web build. The extended chat test confirmed delivery to both members, private losses, no duplicate score on rerun, account-scoped reads, 101 alerts across batches and removal of private previews after leaving. Local headless Chromium with a development identity and disposable PostgreSQL database sent a message at 390 by 844, verified the composer cleared and the page fit, marked an alert read and followed the desktop link back to chat. Live Clerk and Render deployment remain outside this check.

## B.25 Owner roster management, December 19, 2026

After the draft, owners can open Manage roster from the league, their team or the inbox. The four sections cover sortable free agents with fighter stats, pending waiver claims and order, offers and vetoes, and transaction history. Two-way offers support equal numbers of fighters. Team owners can withdraw their own offers, accept or reject incoming ones, and vote on other owners' accepted trades during review. The API uses the season clock and the league's configured deadline, priority and veto rules. Claims are private until awarded. Only the two parties see a proposed offer's fighters. As in 1.8, league announcements identify the teams and trade status. History uses completion time where recorded and otherwise falls back to acceptance or submission.

The owner API and web changes need to ship together with the 1.8 inbox and migration 011. No additional database migration. The December 19 Render release at 44639a1 predates both features. This branch has no deployment or live account changes.

The standalone production build and seven web rendering tests passed. Local Chromium used a disposable database and a development identity in an isolated web copy. At 390 by 844 the owner submitted and cancelled a waiver claim and sent and withdrew an offer. At desktop width the owner opened an incoming offer from Inbox, accepted it and verified history and ownership. An initial run used different dates in the fixture and API. With synchronized clocks the trade completed before lock. Advancing the clock to a locked week separately confirmed the accepted trade stayed pending without changing the roster.

API type checking and all four final API scenarios passed (transactions, trades and locks, league chat, and vote inbox). The four-owner scenario covers simultaneous interest in one fighter, rolling priority, private losses, cancellation, rejecting and withdrawing offers, vetoes, two-for-two settlement and notifications. A regression initially failed when its randomly chosen current shareholder was absent from the weekly voter snapshot. The fixture now selects an eligible user from that snapshot. No voting rules changed.

## Live stats overlay (1.11), December 19, 2026, in progress

On the `live-stats` branch. Not live and not merged: Ryan tries it on a test copy first.

- **How it works:** `tools/runner/live-stats.ts` follows the recording while the game writes it, with the same parser as the official result (`trackGame` in `slp.ts`). The PC posts the whole game so far to `/runner/jobs/:id/live`. The API turns it into points with the season's own weights, keeps it in memory only, and sends it to everyone watching over `/v1/live/stream`. The official result still comes only from the finished recording.
- **Pages:** `/live` shows points, stocks and damage for each fighter. `/live/overlay` has only the pop-ups on a clear background, for OBS or for the command center, which shows it as a see-through window over the game.
- **Decision (Ryan):** live visuals are tested by Ryan on the match PC alongside the site work, before any push.
- **Bug found:** a recording that was cut off, for example by closing the game window, was accepted as a win for whoever was ahead. The API now refuses it and the game is played again. The live site still has the old behaviour until the next push.

Checks so far: on five real recordings the live tracker gave the same stats and knockouts as the finished parser, and live totals equaled the recorded results through the test copy. The pop-up window stays hidden if its page is missing, if the site is down, or if it cannot be see-through. Still to check: pop-ups over a real game on a screen, and whether the game keeps its speed.

- **Scoring decision (Ryan):** keep averaging a set's games. Nothing counts toward a user's fantasy score until the whole set is complete. Points shown during a game are labelled "This game", and "Match" between games.
- **Pop-ups redesigned after Ryan's first try:** small, up for 5.5 seconds, and clear of the clock and the damage numbers. The knocked-out fighter's own face comes in from the edge they left by, with a short blast streak, star glint or screen crack. Drawn mascots were tried and rejected by Ryan: no cartoon characters.
- **Fighter faces:** the 26 default stock icons in `apps/web/public/faces` come from Slippi's launcher (github.com/project-slippi/slippi-launcher), chosen by Ryan. They are Nintendo's artwork. Without a picture, a pop-up shows the fighter's name. The 17 Smash Remix fighters without a Melee face (Marina, Sonic, Dedede, Goemon, Crash, Wario, Wolf, Conker, Banjo & Kazooie, Lucas, Dark Samus, Lanky Kong, Peppy, Slippy, Dr. Luigi, Dragon King, Ebisumaru) use Remix's own stock icons, read from the running game through the decomp's structs and scaled up with whole pixels by `tools/runner/remix_faces.py` (Ryan, December 21, 2026).
- **Tests before release (December 19, 2026):** all 20 API suites pass with nothing skipped, including the full season and the reviewed recordings. Website unit tests 7 of 7, page checks 8 of 9 with one skipped (no public league). The page checks assumed a fully simulated season, so they now leave out practice matches and expect the simulated label only on simulated results.
- **Game speed with pop-ups:** six games Ryan watched ran at full speed. Each recording took 3 to 12 seconds more than its game time, startup included, whatever its length. Short stutters would not show in this measure. Ryan's verdict on the pop-ups is still open.
- **Live on Render since December 19, 2026, 7:13 PM ET (dd88aec), with Ryan's approval.** Includes live points and pop-ups, the refusal of cut-off games, league chat with migration 011, and roster management. Checked: public pages, the overlay page and a fighter face load; the live score stream connects through the API and the website; live updates without a runner key are refused; signed-out visitors are sent to sign in. Not checked: league chat and roster pages while signed in.
- **Still open for 1.11 and B.20:** one match played through the live site, with its result showing there and the pop-ups appearing within a second.

## Live fantasy scores (1.10), December 19, 2026, waiting for a real league match

- **What people see:** while a league match is played, the matchup card, the fantasy team page and the lineup show each starter's points so far in green, next to the score and marked "live". Bench fighters and practice matches never show. Standings, matchups and team pages reload by themselves when a match is recorded.
- **Rule (Ryan):** live points are the average of the match's games so far, without the bonus for winning the match. They are never added to a score. The score changes once, when the whole match is recorded.
- **How it works:** `liveStats.ts` adds `week`, `over` and each fighter's `matchPoints` to the live stream, and sends a `result` event after a match is saved. `GET /v1/leagues/:id/matchups` lists both teams' starters until the week is final. `components/live-scores.tsx` does the rest. Pages also reload after a lost connection, and every 30 seconds as before. Live points disappear after 5 minutes without news.
- **Checked:** `live-scores.e2e.test.ts` covers a cut-off game played again, a server restart in the middle of a match, a result sent twice and an update that arrives late. The score changed once, and the last live points equaled the official average. In a browser with four pages open, live points appeared within 0.1 seconds of the update, and scores and standings were right 0.7 seconds after the match was recorded, also after a restart. All API suites, website tests and type checks pass.
- **Still to check:** the same with real Melee games in a league match, and the owner's lineup page while signed in. The step stays open until then.

## Friends-only YouTube stream (B.26), December 19, 2026, waiting for Ryan's YouTube account

- **Privacy (Ryan's request):** the stream shows only the game window, its sound and the site's scoreboard and pop-up pages, never the desktop. A virtual machine was ruled out: the match PC had 0.7 GB of memory free, and the game and OBS would have to share the graphics card with it. Instead a private, portable OBS gets its whole setup from `tools/control/stream.py` at every start, and `stream_guard.lua` stops the stream if anything else could be shown. With a desktop capture added on purpose, OBS refused and recorded nothing. OBS opened no network port, which matters because Windows Firewall is off on the match PC.
- **Who can watch:** `/v1/live` says only that there is a video and how late it is. `GET /v1/live/video` gives the ID to admins and people with a team in a league of an open season. Others are asked to sign in or join.
- **No spoilers:** the live page and the fantasy pages hold live points back by the video's delay. Someone who opens the live page mid-match sees the video at once and the scoreboard after the delay. With the delay at 15 seconds, the scoreboard measured 15 to 16 seconds behind. Signed-out visitors and the TV are not delayed. Official pages, such as a match's result or the standings, are not delayed: reloading one within seconds of the end can show the result early.
- **The TV and OBS open `/live?tv`,** which never shows the video and never waits, even when signed in. Without it, a signed-in OBS page put the video inside the video.
- **On the page:** on a wide screen the video fills the window, because the scoreboard is already in the picture. On a phone the scoreboard sits under it. A public YouTube live stream played inside the page at both sizes.
- **Checked with real Melee games,** recording to a file instead of YouTube: the game played off every screen, the menus were never in the picture, the sound was there, and 25 seconds of video covered 25 seconds of the game's clock. OBS lost 6 frames (0.1%) to lag. A whole best of 3 ran through the league program against a test site: three games, each result recorded, and the stream and the site's video both ended by themselves. One later recording showed character select after the last knockout, so the game is now taken off the stream when the match ends. Checked frame by frame: "Game!" is followed by the scoreboard page within half a second.
- **Sound:** raised 3 times, because it was quiet. In a match it peaks at -8.6 dB with no clipping, and it is silent outside the match.
- **Wrong stream key:** after about a minute the command center says YouTube isn't getting the video.
- **Menu freeze:** with OBS attached to the game from the start, five starts in a row froze in the menus while tests were loading the PC. Now OBS leaves the game alone until stage select, after the menu where it froze. Four of five starts since then worked the first time, and the fifth was the older freeze described under 1.11, which the runner got past by itself.
- **Lag at the start of games, fixed December 19, 2026:** every game started with an empty settings folder, so Dolphin built its shaders again while the match was already on. In the first 5 seconds the game froze for up to a second at a time. The runner now keeps the shaders in `ShaderCache` next to the emulator and copies them in and out (`keep_shaders` in `tools/runner/match.py`). A two-stock game with OBS recording then ran at about 60 frames a second from its first second, with fighters and a stage not used in the tests, and games open about 6 seconds sooner. Once a game of a minute or so has filled Dolphin's general shaders, new fighters don't freeze either. After an emulator or graphics driver change, the first game may lag once.
- **Countdown on the stream, December 19, 2026:** once games started without lag, the stream missed "Ready" and began at 7:59, because OBS needs 1 to 3 seconds to attach. It now attaches on the stage-select screen, with the game outside the picture and silent, and shows it when the match starts. Four starts in a row with different fighters and stages did not freeze. In the two looked at frame by frame, the countdown was there and the menus were not.
- **Live scores from the first second, December 19, 2026:** in a recorded practice game the scores started 19 seconds after "Go!", so the first knockout had no pop-up. The program that reads them takes seconds to load and started with the match, when the PC is busiest. It now starts while Melee is loading (`live` in `tools/runner/melee_adapter.py`). In the next recorded game the scores were there at "Go!" and the first knockout had its pop-up and points.
- **Graphics driver:** updated from 560.94 to 621.47 on December 19, 2026, because the old one was too old for OBS. OBS now encodes on the graphics card at 1080p60, 6000 kbps. In a one-stock test game, 40 seconds of video covered 40 seconds of the game's clock, and 14 of 5,508 frames (0.3%) were lost. With an older driver it falls back to the processor at 720p60.
- **On the live site since December 19, 2026, about 9:07 PM ET (fb16d90),** merged and pushed by Codex at Ryan's request. The live page loads, and the video address asks signed-out visitors to sign in.
- **Left to do:** stream to Ryan's real channel, check that YouTube lets that channel's unlisted streams be embedded, measure the real delay and set it, watch on a friend's phone and computer, and run a whole match night.

- **First real stream, December 21, 2026:** Ryan's channel was approved. A rehearsal and then a practice match (Glacier Kings 2–0 Ghost Lights) went to unlisted YouTube streams, OBS connected at once, YouTube showed stream health Excellent, and the practice video played inside the staging live page next to the scoreboard. Found and fixed on branch `stream-fixes`:
  - Embedding set in the live dashboard's Edit window didn't stick, so the site showed "Video unavailable". Set it on the stream's Video details page. The PC now checks with YouTube's oEmbed answer and warns when embedding is off.
  - The practice game started 9 seconds before OBS reached YouTube. The first game now waits until YouTube has had the video for the delay plus 20 seconds.
  - The stream stopped 0.2 seconds after the last clip, and viewers lost the third clip. The PC now lets clips finish and keeps the result up 12 seconds before stopping.
  - The recording showed "Coming up Game 3" for about 6 seconds at 2–0. A result was saved part-way through the live page's 15 reads. `/v1/live` now reads one database snapshot (`snapshot` in `apps/api/src/db.ts`).
  - On a phone, the test-season bar on /live was hidden behind the match controls, and the live page covered the site's own "Back to the real season" button. Which season is shown is kept per device. The live page's test bar now has "Back to the real season", says "Test season · only you see it", and sits above the phone controls.
  - The desktop app's YouTube link box showed the link from when the window opened; saving then would have put an old link back. It now follows the saved link.
  - The rejected 12:43 AM game was a practice match stopped part-way. The site refused the cut-off recording as designed.
- **Still left:** measure the real delay and set it, watch on a friend's phone with a non-admin account, check the fixes with another practice match, and run a whole match night.

## YouTube lives that make themselves, December 22, 2026, waiting for Ryan's Google steps

- Built on branch `claude/auto-streams-675fd7`, migration 033. A set time before each match night, and at the start of a streamed test season or practice match, the match PC makes the live itself. How it works, Ryan's steps, decisions and what only a real test can show: docs/youtube-lives.md.
- Checked only against a pretend YouTube. No real live was made and nothing on the channel was changed.

## Live now banner and Live tab, December 19, 2026

- While a runner is playing a match or about to start one, including practice matches, the home page shows a banner linking to `/live`, and every other page has a Live tab. Otherwise neither is shown. Pages check every 30 seconds during a season.
- `/v1/live` has `onNow`, which is true in that time. The banner leaves the score out while there is a video, because the video is behind the game.
- Pushed to the live site (c323866) at Ryan's request before testing. Afterwards the live, video and live score API tests and 5 web tests passed, seven live pages returned 200, and a local practice match showed the banner and tab at desktop and phone sizes. Not yet seen on the live site with a real match.

## Security fixes, December 19, 2026

After a security review, Ryan asked for every fix that needs no infrastructure change. The rest are steps B.27 to B.29 and 2.1 in docs/implementation-plan.md.

- **Request limits** (`apps/api/src/limits.ts`): each visitor gets 600 requests a minute, 120 of them changes and 10 of them attempts to join a league. The match PC gets 6,000. Programs on the same computer have no limit. Counts live in memory, so they only work with one API server.
- **Who is asking:** the website tells the API each visitor's address, proved with a key made from the Clerk secret that both services already have. If only one service has that secret, everyone on the website shares one limit.
- **Sizes:** public requests can be 64 KB, admin and runner requests 1 MB, and recordings 20 MB. The runner's token is checked before a recording is read.
- **Live connections:** 20 per visitor, 500 in total.
- **Website headers:** other sites can't show this one in a frame, and browsers must use HTTPS.
- **Voting:** a verified email is enough (migration `012_vote_without_phone.sql`). Ryan dropped the phone requirement for now. Before this, nobody who signed up could vote, because Clerk had phone numbers turned off.
- **Removed** `@fastify/static` and `@fastify/cors`, which nothing used. The first had a high-severity warning.
- **Checked:** type checks, the website build, all 57 API tests (the recording tests ran separately with the recordings in place) and the website's unit tests. The new headers were seen on the built site. On the live site since December 19, 2026, about 11:00 PM ET (cbcb310). There, the join, request and upload limits worked, made-up addresses didn't get around them, and the website shared the limit of the visitor using it. Not yet tried from a second network while another is blocked.

## Saved match videos, December 19, 2026

Ryan asked for a way to save any match played from the command center. "Save a video" is on both the League matches and Quick match tabs, and the choice is remembered.

- **What is saved:** one video per match in the Videos folder under "Fantasy Smash", named after its date and fighters. A best of 3 is one file, ending 10 seconds after the match. League and practice videos look like the stream, with the scoreboard and pop-ups. Quick match videos show only the game, because the website doesn't know about those matches.
- **How:** the same private OBS as the YouTube stream, with the same limits on what it can show. It needs no YouTube account, and it can save while it streams.
- **Quick matches** now use the emulator copy that OBS looks for, and their window grows to nearly the height of the screen when a video is being saved.
- **Refused:** a hidden match, which has no picture, and less than 5 GB of free space.
- **Not checked:** saving while sending to YouTube, which waits for the account.
- **Checked with real matches:** two quick matches, one stopped part-way (its video still plays), and a best-of-3 practice match on a throwaway site. That one became a single 8:46 video of 403 MB with both games, live scores, pop-ups and the result, though one game failed to start and was replayed. Closing OBS took about a minute after that match, after the result was sent. Repeated twice, it took one second.

## Match-night show (1.12 to 1.17), December 19, 2026, live on the site

Ryan approved the plan, the storyline list and a mostly straight tone with some lighthearted lines. Season 1 history doesn't count, and nothing about fantasy leagues or owners is shown, because everyone shares one stream.

- **The server decides the screen** (`apps/api/src/services/show.ts`) from the schedule and the match being played: opening, pregame, each game, each break, postgame, wrap-up. The stream starts 10 minutes before the first match and ends after the wrap-up. A match that runs long pushes the next one back.
- **Storylines** (`storylines.ts`): all possible lines are worked out from the season's records, then at most 3 are shown before a match and 1 in each break and wrap-up. Trades, swaps and item changes always come first. No line appears twice in a night, and a joke runs at most once in ten days.
  - Fixed December 21, 2026: `/v1/live` failed on the first look at a pregame, break or wrap-up screen, because the lines were saved inside the read-only snapshot added that day (7fd3f6a). They are now chosen in the snapshot and saved right after it (`keepStories`); every viewer gets the lines saved first. `show.e2e.test.ts` opens each of those screens with 25 viewers at once.
- **Stepping through a show:** in a test season, an admin presses "Next part of the stream" on the live page. Real seasons can't be moved.
- **Times:** matches are at 7:00, 7:30 and 8:00 PM ET. Migration `013_match_night.sql` and `015_practice_is_not_a_start.sql` moved Season 2, leaving matches an admin moved by hand. 013 alone skipped it, because two practice matches had been played. On the live site afterwards (13ae823, December 19, 2026), all 156 matches kept their date, order and teams, and no team plays twice at once.
- **Music:** three placeholder tracks made by `tools/control/make_music.py`, in a folder outside Git.
- **Tests:** all of the API's, including 6 new show tests and the ones that use real recordings; control 20; runner 35; website unit tests 10. The show tests run a night with a 2-0, a long match, a cancelled match and a restart; check storylines against separate counts; compare every "clinched" and "knocked out" line of a 12-week season with who really made the playoffs; step through its whole playoffs; and make every kind of storyline come up. The migration was run on a season with the old times: every match kept its date, order and teams, a hand-moved match stayed, and no team played twice at once.
- **Looked at:** every screen at 1920 x 1080, and the pregame and wrap-up at phone size.
- **Real OBS recording:** the music faded out within a second of a game coming up, was fully silent through it, and came back after. OBS refused to go on with a sound file from outside the folder. There was no real game in this recording.
- **Not checked:** a real match night with real Melee games (1.19), and the website's page tests, which need a seeded database.

## Knockout clips (1.18), done December 20, 2026

- **Built:** `tools/control/highlights.py` picks the moments from the live stats, and the private OBS saves and plays them. They play on the stream and in test-season shows, recorded or streamed. Next segment ends them.
- **Real match:** one off-screen practice match (Marth and Luigi against Roy and Jigglypuff, 2-0) against a throwaway local site, recorded to a file. All 17 clips held the knockout they were saved for, and every knockout by an opponent got one. The best three played from 15 seconds after the match, two of them ending on "Game!", with the live scoreboard beside them and no menus.
- **Speed:** the game ran at 59.96 frames a second in both games while clips were saved. OBS missed 28 of 29,519 frames (0.1%).
- **Guard:** it ignored a file from outside the clip folder. With that filter taken out, it ended the recording and blocked the stream.
- **Missing clip:** skipped after 5 seconds, with the result on screen meanwhile. Nothing was left in the clip folder afterwards.
- **Faults found in real OBS and fixed:** OBS can't jump to the middle of a clip, and a clip sometimes never appeared when the file was changed while the player was being hidden.
- **Tests:** control 29, runner 35.
- **Not checked:** clips during a whole test-season show and on YouTube (1.19).

## December 20, 2026 — Selectable test-season rehearsals

Ryan approved a Command Center rehearsal that skips downtime, lets him advance show segments, plays games at normal speed and requires a separate YouTube opt-in each time. See tools/control/README.md for use and docs/data-model-and-apis.md for the session contract. Migration 016 adds a private broadcast lease without changing the schedule.

The rehearsal integration test used disposable PostgreSQL and a real doubles Slippi recording. It checked opening, elapsed clock time, pregame, vote close, game claims and restart, private scores, replay duration, the break and postgame, and isolation from the public feed. The first run passed 14 API tests. After integrating the Android changes, the production build, 17 web tests, 24 command center tests and 8 targeted API tests passed. A Chromium test with simulated command center responses confirmed that enabling the regular stream does not opt a rehearsal into YouTube and that Next segment sends the correct command.

No real match, recording or YouTube broadcast was started during these checks. Full broadcast validation remains open under 1.19.

### Android web app deployment, December 20, 2026

Ryan approved deploying Android 1–4. Render release `d3120af` from `bb5f0e6` served the standalone manifest, all three PNG icons, phone navigation and mobile alert worker at https://fantasy-smash-web-staging.onrender.com/. The mobile subscription endpoint required sign-in. The production build, 17 web tests and 5 API tests passed before deployment.

On the hosted site Chromium reported no manifest or installability errors. The dock fit at 320, 390 and 430 px and disappeared at 1280 px. More opened and My Team reached the sign-in form. The Android device checks in apps/web/README.md remain open, including actual installation, completing sign-in, saving lineups, stream playback and notification delivery. Hosted push key configuration was not verified.

## Home boost and chemistry strengths, December 20, 2026

Ryan approved these starting strengths. The evidence is in docs/balance-testing.md.

- **Home boost:** 0.1875 of a handicap step, was 0.25.
- **Chemistry:** half 0.125 and full 0.25 of a step, with no extra level. They were 1, and 1 plus a level. A new pair still plays a level lower for 4 matches.
- **Finer steps:** handicaps now go in sixteenths on the admin pages. They went in quarters.
- **Seasons:** migration `017_balance_strengths.sql` updates seasons that haven't started, Season 2 included, unless an admin chose other values. Presets saved earlier keep their own values.
- **Season 2 was on a full home step:** it was made before the quarter-step default, and 017 looked only for a quarter. `018_first_home_default.sql` covers the first default of 1, unless an admin set it by hand.
- **Real hits checked:** the same match with the same seed at six boost sizes. Launch speeds change by the intended amount even at a sixteenth.
- **Tests:** API 67 (one fixed, below), website 17, runner 37, control 29, and type checks. `pages.test.ts` needs a running site and was not run. The test of calling the playoff race replayed a finished season with nothing left to play, so it could call the race too early and fail by chance. It now puts later matches back to unplayed, and passed three times in a row. The live show was not affected.
- **Deployed** December 20, 2026 with migration 018, because the live Season 2 still had a full home step. It now reads 0.1875 and its schedule is unchanged.
- **Not done:** played as a league match with the new strengths.

## How to Play guide, December 20, 2026

Ryan asked for the old About page back on the deployed site, updated for the current game and covering everything a player needs to know.

- **Where:** `/about` and `/about/<section>`, 13 sections. It is in the main menu, the top navigation and the phone's More sheet as How to Play. Anyone can read it.
- **Source:** `apps/web/components/guide.tsx`. Match rules come from the season's settings, and scoring and league sizes from `apps/api/src/domain`. Everything else is hand-written, so **update the guide in the same change as any rule it describes**. The copy in `prototype/guide.js` stays with the demo.
- **Left out:** win chances, projections, prediction points, exhibitions, the practice draft, Twitch and planned rewards, because they aren't part of the game now.
- **Checked against the code and the live schedule:** scoring and knockout credit, the draft, lineups and locks, waivers, both kinds of trades, votes and ties, chemistry, home boost, items, both playoffs, and the show's timing. In the live Season 2 schedule every team plays twice a week on different days with 12 home matches.
- **Tests:** 20 web tests, the type check and the production build pass. At 320 px no section scrolls sideways.

## Guided season run-through (B.30), December 20, 2026

Ryan asked for a full test of a season with several leagues and voting, shown in real time with an explanation of what is happening and controls over what happens next. He approved the plan on December 20, 2026.

- **Where:** Admin, Test mode, Guided run-through. It copies a season into a test season only admins see, with up to 6 leagues of 2 to 12 owners.
- **Test owners** (`apps/api/src/services/testOwners.ts`) use the same functions as real owners, so every rule applies to them. Each acts in one of five styles: steady, trader, loyal, casual, or never shows up.
- **The guide** (`services/guide.ts`) compares the season before and after each step and writes down what changed and why, in `test_log`. What an admin steers is in `seasons.test_run` and is marked "You set this".
- **Steering a vote** sets the shares for each option. Real people's ballots always stay, and test owners' ballots make up the rest. Steering applies to the vote that is open, never to rosters.
- Alerts from a guided season stay in the inbox but don't count as new. Test seasons never send alerts to phones.

Checked:

- `test/guided.e2e.test.ts` plays a season one step at a time and works out everything again from the raw ballots, rosters and stat lines. A six-week run with leagues of 8, 4 and 2 owners passed at every step: 83 matches, 35 fantasy matchups, 1 blind swap, 1 trade between CPU teams, 5 item exchanges, 3 owner trades, 1 veto, 16 claims won, three league champions and a CPU champion. Each of the 7 kinds of vote passed and tied. The four that can fail (blind swap, rival, item exchange, CPU trade) also failed; stage and item frequency votes have no choice that changes nothing. The real season was the same before and after. The suite plays four weeks, or `WEEKS=6`; `STORY=1` prints the guide's story.
- In a browser, on a throwaway copy: set-up, play, pause, all speeds, stopping at my pick and my votes, drafting, a 7-share vote that changed the blind swap, a forced tie, a match's winner, an offer to me, skipping to the week's end, skipping to the season's end and its champion, and a 375-pixel-wide phone screen.
- The whole API suite (60 tests), 20 web tests, type checks and the production build pass. `apps/web/test/pages.test.ts` was not rerun, because only admin pages changed.
- **Seen in the run:** votes often tie, because only a few owners hold shares in a team. A tie goes to the option listed first, which favors the first choice: 65 of 249 match votes tied in one six-week run, and "Low" items won 44 of 82 votes, 19 of them on ties.
- **Ties are now random:** Ryan asked for that after the run, for every kind of vote. One tied choice is drawn when voting closes and saved with the result. My Votes and the guide say when it happened.


## Website, installed web app and offline Quick Match, December 20, 2026

Home uses the same navigation as other pages. The season overview links to the relevant schedule week and standings. The guide opens on the selected topic. Quick Match groups team and match settings separately and shows the recording folder when recording is selected. The standalone Windows package is separate.

The guide, mobile and messages suites passed (12 tests). Isolated Chromium fixtures for Home and offline Quick Match fit 320, 375, 768 and 1280 CSS pixels with no page overflow. The tablet and desktop tabs stayed on one row with Live and both counters. Checked the recording disclosure without launching a game. Web TypeScript passed excluding vite.config.ts, which could not resolve @cloudflare/vite-plugin in this checkout. No signed-in or live-site checks, installer changes or deployment.

## Weekly headliner, December 20, 2026

Admin → Schedule lets an admin select a match by week, set a title and mark a holiday special. Home shows the current week and Schedule shows the chosen week. The last scheduled eligible match is the default. Practice matches, postponed and void matches, and unfilled slots are excluded. The title and holiday flag stay with the week if its match becomes ineligible. This is display only. No timing or scoring changes.

Migration 020 required. Isolated Postgres API test passed on Node 22 (selection, fallback, permissions, persistence, week boundaries and audit record). Web rendering test and API and web TypeScript checks passed. No signed-in browser or production validation. No deployment.

## Match PC election and release, December 20, 2026

Migration 021 assigns priorities to named PCs. Admin → Match PC makes a separate code for each name. Reusing an inactive name rotates its credential. Lower numbers take priority with a name tie-break. Pairing and opening the application do not participate in the election. A manually enabled desktop renews every eight seconds. One active session owns the scheduled queue, keeps the current set through a priority change and yields between sets. After 60 seconds without renewal the next eligible PC can resume a set using the games already recorded. Practice and rehearsal use separate paths.

Removed dormant prediction routes and automatic point settlement from this release. No records were deleted. The public schedule headliner uses migration 020. Node 22 isolated database tests passed for priority, stale assignment rejection, parallel election, admin access, reassignment and headliners. Web production build (webpack) and type checks passed.

Render release f91be8b from d7c901f was pushed and verified on December 20, 2026. The hosted health check reported matchPcVersion 2. Season 2 returned 12 headliners and the Week 1 schedule rendered a headliner. The desktop uses the existing site URLs and manual pairing. The live scoreboard integration test now proves an unselected legacy runner stays idle and that an explicitly enabled named PC can finish a match. All five live, live-score, rehearsal, recovery and video tests passed serially following a parallel database connection interruption.

## Smash 64 G.1 partial validation, December 20, 2026

The source command center now supports Smash 64 quick matches, balance runs and separate results. The installed desktop release is unchanged. See [G.1 evidence](multi-game-plan.md#g1-progress-december-20-2026-step-still-open) for the 20 unattended adapter games, 135 verified stock losses and two additional balance-worker games with items on and off. All 107 tests across the runner, audit, control, desktop, session and balance suites passed. The hidden desktop verified the US game file. A source startup check now compiles TypeScript without starting the live reader. A visible match and video comparison remain open before moving on to G.2.

## Highlight reel, December 21, 2026

- **Decision (Ryan):** highlights must be clearly labelled, have graphics introducing them, and never return to the final score between clips.
- **Built:** a title, a frame naming who knocked out whom, the damage, the game and the stage, a curtain between clips, and the final score once at the end. The page is `/live/highlights` (`apps/web/components/reel.tsx`); `tools/control/stream_guard.lua` plays the clips under it.
- **Checked:** a full Melee test-season show was recorded on December 21 with the real game (best of 3, ended 2-0). Three clips played in one 32-second reel. Frames taken every tenth of a second across the change from clip 2 to clip 3 never showed the final score. The labels matched the clips checked at full size. A broken clip file was skipped in an earlier OBS test. That show had already passed its opening and pregame, so those two screens are not in its recording.
- **Not checked yet:** stopping the reel early, and game speed measured while the clips are being saved.
- **Smash 64 test season:** Admin, New season, can now make a private test season for the original Smash 64: 12 fighters in 6 pairs. A real season for it is still refused.

## Lines the show writes by itself are checked against what happened, December 22, 2026

The Remix show said "Mascot Mayhem needed all 3 games" about a 3–0 win. Teams of three always play every game, so the number of games says nothing about how close a match was. Every generated line and graphic was read for claims that could be wrong. These changed:

- Wrap-up: a match is "level going into the last game" only if it was. Otherwise it is a clean sweep or just the score. A 3–1 win no longer counts as "without dropping a game".
- "New leaders" compares with the table before the night, and "most points this season" also counts the night's other matches.
- A shared top score is called shared. "Now they find out who got the better deal" is only for the first meeting since the trade.
- Teams of three are no longer called a pair, and chemistry no longer counts matches together, because an admin can adjust that number.
- Votes: Smash Ball results read "voted Smash Balls on" (they read "chose on items"). A ban on a protected stage says it didn't happen.
- Highlights: "Game winner" is only for a knockout that took the last stock, not one before time ran out. Three knockouts in a clip are no longer a "Double KO".
- The test panel no longer says "first to 2 wins" about matches that always play three games.

## Home stages suit their teams and none is shared, December 22, 2026

Ryan asked for stages that make sense for each team, handed out evenly in every game, with none shared between teams, even if some fighters then bring one or none. `HOME_STAGES` in `apps/api/src/seed/themes.ts` holds the picks. Each team has two in Melee, one in Smash 64, three in Smash Remix, Brawl, Smash 4 for Wii U and Ultimate, and two in Smash 4 for 3DS. Left over: 3 in Melee, 3 in Smash 64, 8 in Remix, 2 in Brawl, 1 in Smash 4, 2 on 3DS and 19 in Ultimate.

Where a series has too few stages, the team gets the closest match, for example F-Zero's Big Blue for Falco or Remix's Tal Tal Heights for Goemon. Before this, only Melee's stages followed the fighters. `giveHomeStages` changes each season once, when staging starts, unless it has already played. Later changes by an admin stay. With a single home stage there is no vote to protect or ban one.

## Losing a stock is free, December 22, 2026

Ryan approved dropping the −1 for each stock lost, in every league. A fighter already misses the +1 for each stock left at the end, so the losing side paid twice. In the matches played so far, 10 of 40 fighter scores were zero or below before the win bonus. Self-destructs (−2) and knocking out a partner (−3) still cost points, so a very bad game can still go below zero.

`apps/api/src/services/stockLoss.ts` moves each existing season once when staging starts, past matches included, through the same versioned change an admin can make and undo. New seasons use the new points. An admin can still give a lost stock points for one season.
## The stream starts in the right game, and Smash 64 matches no longer repeat, December 22, 2026

The stream was always set up for Melee first. A show in any other game went off the air for about ten seconds and restarted as its first match began, which also split its recording in two (Smash 64 at 08:07 and Remix at 08:52). The match PC now opens the show's own game before the stream starts, for test seasons and real nights. `tools/control/test_control.py` checks that the first match no longer restarts it.

Smash 64 and Smash Remix start every match from the same random numbers, so the same settings gave the same match: games 1 and 2 of the Smash 64 test show were identical. `ssb64_adapter.py` now sends a new number for each game and `match.lua` writes it to the game's random seed (`sSYUtilsRandomSeedPtr`). On the real emulator the same number gives the same match and another number a different one.

## Every game is on screen before its countdown, December 22, 2026

Ryan saw Smash 64 appear only after GO on the stream. OBS needs a second or two to take hold of a game, and every game except Melee started that only once its battle was running. Now each adapter calls `frame.near()` while the game is still in its menus and `frame.show()` when the battle loads. The menus stay out of the picture.

| Game | Shown when | Seen in a real recorded start |
|---|---|---|
| Melee | in game (unchanged) | Ready, GO |
| Smash 64, Smash Remix | the runner script starts the battle; it writes a new `loading` line in `ssb64.raw.jsonl` | black while it loads, then the whole countdown |
| Brawl | half a second after its first fighter arrives | the stage, 3, 2, 1, GO |
| Smash 4 (Wii U) | a stage is chosen | tip screen, 3, 2, 1, GO |
| Smash 4 for 3DS | a stage is chosen | tip screen, then the countdown from 3 |
| Ultimate | the versus screen loads | versus screen, 3, 2, 1, GO |

Brawl keeps its last menu picture on screen while a stage loads, and its scene number changes 3 seconds too early, so the first fighter's arrival is the signal.

Smash 4 took over 2 minutes to boot and had to start again while another program read recordings from the same disk. Leave that disk alone during a Smash 4 show.

Smash Remix Season 1 kept its placeholder teams because a finished exhibition counted as a league match. Exhibitions no longer count, for new team names or for whether a team swap costs chemistry.

## Teams that belong together, December 22, 2026

- **Decision (Ryan):** every team in every league gets a name that fits its fighters, and the teams should make sense. Until now only Melee Season 2's pairs had been chosen. All other seasons were random, and every league shared the same placeholder names.
- **Built:** the teams, names, short names and colors for all seven games are in `apps/api/src/seed/themes.ts`. New seasons start with them. `apps/api/src/services/teamThemes.ts` also gives them once to seasons that still have only placeholder names, when the staging API starts.
- Fighters keep their levels, so team strength changes with the grouping. A season with a locked or played match keeps its fighters and only gets names (Melee Season 1). Names an admin chose are left alone. Each fighter move and name change is in Admin, History, where it can be undone.
- Test: `apps/api/test/team-themes.e2e.test.ts` (every game's list uses every fighter once, names are unique, levels and home stages are kept).

## Every feature in every game, Melee, Smash 64, Remix and Brawl part, December 22, 2026

- **Decision (Ryan):** every feature one game has must work in all seven. League matches wait until then. Steps P.0 to P.10 in the implementation plan; what is left is in docs/game-parity.md.
- **Smash 64, Remix and Brawl now have:** team-only items, handicaps for home and chemistry boosts, the season's time limit, item knockouts and how each knockout happened. The numbers from the test battles are in docs/game-parity.md.
- **Costumes and markers:** Melee, Smash 64 and Brawl fighters wear their team's red or blue, from each game's own Team Battle table. Melee showed computer players a faded "CP"; they now get bright P1 to P4 markers in their team's color. Remix wears its own table's team costumes too (seen in frames; Fox's red is orange-red).
- **Spikes:** built in Smash 64, Remix and Brawl. Smash 64 credited one in a 20-stock battle at handicap 9 against 1. Remix credited 8 in a short battle with forced drops. The guide says Brawl lacks spike points until one is seen there.
- **Brawl:** the first version asked the game for a fighter's team and got the player's number, so one fighter took the wrong team's items and two got none. The test battle caught it. Memory being cleared after time ran out also counted as lost stocks, and no longer does.
- **One heavy job at a time (Ryan):** test battles, builds and full test sets of all agents take turns through `tools/runner/turn.py`, and agents work on things that need no run meanwhile.
- **Website and command center for every game:** an admin can start a fresh season of any game (Smash 64 as a test only), with its own team sizes, Smash Balls and match times. Seasons of the later games were saved with Melee's match times in their settings, so their playoffs would have been set for Melee's hours; migration 024 corrects them. How to Play now describes the game of the season you are looking at. The desktop app offers the home advantage in every game except the two Smash 4 games, which wait for step P.2.
- **Forced spikes in tests:** the test scripts, never the adapters, move a fighter beside the stage right after a real downward hit, so a spike shows in a short battle instead of by luck.

## Season structure in the admin center, December 22, 2026

- **Decision (Ryan):** the whole structure of a season is set in Admin, because his friend runs the league without back-end access. Branch `season-structure`, migration `028_season_structure.sql`.
- **New season:** an admin chooses the number of teams (4 to 48), fighters on each team (2 to 6) and which characters are in, for any game and for copies and presets. The form says at once when characters, stages or items don't go round. The site names the teams, lays out the divisions, adds match times if a week is too full, and fits league rosters and playoff places. The admin rearranges teams in All teams before opening the season. These sizes are fixed once a season exists.
- **Who plays:** in teams of more than two, teammates take turns in the team's order (All teams), so everyone plays within a best of three. Game rules can make the first two play every game, or stop a match once it is won. A locked match keeps the order and choice it locked with.
- **Playoffs:** division winners and wildcards, the best of each conference, or the best of the season; seeds by division winners first or by record; the best left against the worst, or a fixed bracket; and the order of the tiebreakers. The number of teams decides the rounds and byes. All of it can change until the playoffs start.
- **Calendar during a season:** only weeks that haven't begun change. New days or times move matches and keep their teams and predictions. More weeks add matches, fewer remove them, and drafted fantasy leagues get more matchups or earlier playoffs. A different number of matches a week makes new ones. Predictions on removed matches are paid back. The start date is fixed once a match has locked.
- **Also fixed:** Balance the teams and Reroll all levels left out the third fighter of a trio. In seasons with an even number of teams, teams opposite each other in the schedule never met.
- **Not a setting:** matches stay two against two. One against one and three against three need each game's runner, stats and screens changed and tested, game by game.
- Tests: `season-structure.e2e.test.ts`, `trio.test.ts`, `domain.test.ts` (clinching is checked for every way into the playoffs), `apps/web/test/season-shape.test.ts` and `guide.test.tsx`.

## Uploading pictures in the admin center, December 22, 2026

- An admin chooses a team logo or fighter picture from their computer or phone instead of pasting a web address. The browser makes a copy of at most 512 pixels first, so a phone photo fits.
- Pictures are kept in the database (migration `030_pictures.sql`), so they survive deploys and are in the backups. The server reads the file's own bytes to tell what it is, and refuses anything but PNG, JPEG, WebP and GIF. SVG is refused because it can carry a script.
- The website serves them at `/pictures/<id>`. A picture's address never changes, so undoing a change brings the old picture back. Web addresses saved earlier keep working.
- Test: `apps/api/test/pictures.e2e.test.ts`.

## Seasons without teams, December 22, 2026

- **Decision (Ryan):** an admin can make a season with no teams, where every fighter competes alone, one against one. Branch `singles` (API and website, no migration) and branch `singles-runner` (the match runner).
- **In the form:** New season, "Change the teams or who is in", then "No teams: every fighter competes alone". It takes 12 to 96 fighters. The API refuses it, and the form greys it out, for any game that isn't in `SINGLES_GAMES` (`apps/api/src/domain/singles.ts`). **Add a game there only after its one-against-one battle has been played and checked.** Open since December 22, 2026: Melee, Smash 64, Smash Remix and Brawl, each after one hidden battle at full speed. A look at normal speed in a window is still to do for all four.
- **Assists:** only for a knockout by a partner, as How to Play says and Melee does. Until December 22, 2026 the other games also gave one when a fighter self-destructed or was knocked out by their own partner soon after a hit.
- **How it works:** the season's settings hold `singles: true`. Each fighter still has a row in `cpu_teams`, named after them with their own short name and color, so the schedule, standings, votes and home stages work as before. `services/singles.ts` renames the row when the fighter's character or nickname changes. Two fighters can trade places in the schedule until one of them has played.
- **Stages and items:** each fighter has one home stage. Fighters share stages when a game has too few. If there are fewer items than fighters, nobody starts with one and all of them wait on waivers.
- **Left out:** chemistry, team trades, blind swaps, stage bans and protects (there is only one home stage), and points that need a partner. A match stops once someone has won it.
- **On the site:** a fighter's page takes the place of the team page. Tables, stories, stream cards and How to Play speak of fighters.
- Tests: `apps/api/test/singles.e2e.test.ts` plays a whole season, and `season-shape.test.ts` and `guide.test.tsx` cover the website.

## The site's name, colors, menu and home page, December 22, 2026

- **Request (Ryan):** everything a season's admin needs is set from the admin center. Branch `site-look`, no migration.
- **Where:** Admin, Site, "Name and colors". It sets the site's name, description, logo, three colors (links and buttons, background, boxes), the words and links in the menu, and which parts the home page has and in what order. "Reset everything" goes back to the standard look.
- **How it works:** `site_settings` row `look`, holding only what differs from the standard (`apps/api/src/domain/look.ts`, shared with the website). `colorsOf` in `apps/web/lib/look.ts` turns the colors into the CSS variables at the top of `globals.css`. With nothing set, no variable is set.
- **Rules:** colors that make text hard to read are refused. Home, Live and Leagues always stay in the menu. A hidden page still opens from links to it.
- **Also uses the name:** page titles, the live scoreboard, the highlight reel, the installed app (`app/manifest.ts`) and phone alerts. Not covered: "Fantasy Smash" in How to Play, and the match PC's app, which keeps its own name.
- Tests: `apps/api/test/look.e2e.test.ts`, `apps/web/test/look.test.tsx`, `mobile.test.tsx`.

## Bigger teams: up to four at once, and equal turns, December 22, 2026

- **Decision (Ryan, through the coordinator):** in Smash 4 Wii U and Ultimate, teams of up to four play all at once, and bigger teams take turns. In every other game, teams of three or more take turns. Playing time is even, and every size works in every game. Branch `big-teams`, no migration.
- **How many at once:** `TOGETHER` in `apps/api/src/domain/teamSize.ts`, two for any game not listed. **Ultimate has 3 since December 23, 2026,** after three real battles of three against three passed the runner's checks. Raise it to 4, and add Smash 4 Wii U, only after a battle of four against four has been played and checked there. Until then bigger teams take turns. A match keeps the number it was locked with. **Turning it on in a game doesn't change seasons that exist:** new seasons get the setting `lineup.together`, and an admin can switch it on in an older one under Game rules.
- **A team of five or six, four at once:** one or two sit out each game, in order.
- **Equal turns:** a team's order moves on by one fighter each match. Before this, a team of four or five always gave the same fighters the extra game in a best of three.
- **When nobody has to take turns,** a match ends once it is won, as with teams of two.
- Tests: `apps/api/test/big-teams.e2e.test.ts` plays seasons of fives (two at once), fours and sixes (four at once); `trio.test.ts`.

## Primetime and holiday specials, December 22, 2026

- **Request (Ryan):** special primetime games, for example on holidays, built if they didn't exist. Before this, an admin could pick a week's headliner, title it and tick "Holiday special", which only changed the label and color of the card on Home and Schedule. No time slot, no holiday calendar, nothing on the match page, the live page or the stream.
- **Now, in Admin, Schedule:** the same form suggests the holidays that fall inside the season. One button fills in the match, the title and a free time that day, and the admin saves. Any match can get its own time without a holiday too. Migration `031_primetime.sql`.
- **It is a real league match, moved,** never an extra one. Rules, teams, items and points are the same. It works for every game and for seasons already running, playoffs included, until the match starts.
- **Defaults chosen:** one special a week (the headliner). An hour free on each side, counting every season on the site because one PC plays them all. 9 PM ET is suggested first, then 8, 10, and earlier hours. The match stays in its own week, so standings and lineups keep their weeks. Nothing becomes a special by itself: an admin presses the button.
- **Votes:** moving a match cancels votes already open on it, and they open again before the new time, as with any moved match.
- **Putting it back:** emptying the time, or picking another match, returns it to its usual time unless that has passed. Undoing the move in History, or moving the match by hand, also ends primetime; the title stays. A replayed special stays special. New match days or times leave it where it is. A different number of matches a week makes new matches, so the special has to be set again.
- **Where it stands out:** its own colors and name on Home (from the week before), Schedule, team and match pages, the live page, and the stream's opening, pregame, final and side panel. More than two hours from other matches, it gets its own opening and wrap-up.
- Code: `apps/api/src/domain/holidays.ts`, `services/specials.ts`, `setHeadliner` in `services/admin.ts`. Tests: `apps/api/test/headliner.e2e.test.ts`, `apps/web/test/headliner.test.tsx`.

## Draft room: what to know about a fighter, December 22, 2026

- **Request (Ryan):** more data about the characters while drafting (partner, partner level, stages, items and so on) without clutter.
- **List:** level, CPU team and partners with their levels on two lines, and points per game once anyone has played (last season's until then). Your own fighters' partners are gold. Sort by name, level or points; filter by team, level and still available.
- **Details, beside the list (a sheet on a phone):** partners and who drafted them, division, home stages, team items, Pokémon and Assist Trophies, matches and home matches, the first three opponents, averages this season, and the same character's points per game last season. Chemistry, a lower level for new partners, taking turns and "Never plays" show only when they apply.
- **Chosen from what moves points:** level, partner, who plays at all, home games (home boost and stages) and items nobody else can pick up. No odds, projections or advice. Leagues have no positions, so there is nothing about them.
- **Small refreshes:** the page still refreshes every 3 seconds with names, levels and picks only. Details load once per visit from `/draft-facts/<season>`, and again if a fighter changes teams or level. The open fighter, search, filters and scroll position stay through picks and the start of the draft.
- **One source:** `GET /v1/seasons/:id/fighter-cards` is shared with the fighter hover card (`fighterCards.ts`). `GET /v1/seasons/:id/team-sheets` (`teamSheets.ts`) adds only what the draft needs per CPU team. With an older API the list works and the details show what the page knows.
- Looked at in a running draft at 1280 and 375 px: an arriving pick keeps the open fighter and the scroll position, and the partner mark follows picks. On phones Draft and Queue stack, because side by side they were cut off.
- Tests: `apps/api/test/team-sheets.e2e.test.ts`, `apps/web/test/draft-room.test.tsx`.
