# Fantasy Smash implementation plan

Dec 18, 2026 · @Ryan

The application organized into a base set of features and the tiers built on top of it, in build order. Each tier only depends on the tiers before it. Feature details are in the design spec and the data model doc; this plan says what to build, in what order, and when each piece counts as done.

**Status (Dec 18, 2026):** the backend for Tier 0 items 0.3–0.6 and most of Base and Tier 2 exists and is tested without the game: database (0.5), season setup (0.6), stats parser on real replays (0.3), scoring (0.4), runner API and crash resume (B.1, B.5), settings lock (B.2), results pipeline and standings (B.3), fighter playoffs (B.4), leagues, snake draft, lineups with locks, head-to-head, rolling waivers, owner trades, fantasy playoffs (B.8–B.14), read APIs for pages (B.15), predictions (1.7), and voting with shares, game-day votes, chemistry, CPU trades, blind swaps and rivals (2.1–2.3, 2.5–2.7, 2.9 rivals only). In progress: the real runner (0.1, 0.2), simulation harness (0.7) and web app (B.15, read-only pages built). Not started: balance pass (0.8), stream and broadcast (B.6, Tier 1 except predictions), accounts beyond dev auth (B.7), item roster and identity votes, deployment.

**Crossed-out steps are finished:** everything in "Includes" and "Done when" is met and the evidence is recorded in docs/project-status.md or the README. Steps that are partly built or provisional are not crossed out.

## Current focus: friends first, stream later (December 19, 2026)

Ryan's decisions, **for now**:

- Put off the public stream and open public participation. Friends watch together on a TV or, once B.26 is built, on the site through an unlisted YouTube stream. They use the app on its deployed server.
- **League matches always play live, at normal speed.** Never play a league match ahead of time and show it as a replay. Fans must not be able to suspect that a result was known early.
- **Build nothing that only works locally.** Everything must carry over to a stream later. The TV shows the same live game and the same web page overlay that OBS would send to Twitch.

This changes the order of work. Nothing below is cancelled.

| | Steps |
| --- | --- |
| **Put off** | Sending to Twitch (part of B.6), the 24/7 broadcast (1.2), Twitch chat polls (1.6), Twitch extension (4.7), public stats API (4.8), cross-league leaderboard (3.7), the rented GPU server for the runner (part of B.16), and open public sign-up. Phone verification in 2.1 waits too |
| **Keep, shown on the TV for now** | The live game and scoreboard overlay (the rest of B.6), vote tallies (2.4), computer odds (1.3), postgame highlights of finished matches (1.4), blind swap reveals (2.7), rivals and identity (2.9) |
| **Needed sooner** | A database that doesn't expire on January 18, 2027 (B.27). Connect the runner to the live site (B.20), because friends use the deployed app while the runner stays on Ryan's PC. The friends-only YouTube stream (B.26). The match-night show (1.12 to 1.19, with storylines) |
| **Unchanged** | Balance, runner, results, crash recovery, fantasy leagues, voting (2.1 shares, 2.2), chemistry, item votes and the admin editor |

Balance simulations are not league matches. They keep running hidden and fast.

## Current focus: every feature in every game (December 22, 2026)

Ryan: "Every feature in one game must be in all." Test shows and all other matches are paused until this is done. What each game lacks, with the evidence, is in [game-parity.md](game-parity.md). Games: Melee, Smash 64, Smash Remix, Brawl, Smash 4 (Wii U), Smash 4 (3DS), Ultimate. A step is crossed out only when every game has it, or Ryan has accepted that a game can't.

| # | Step | Includes | Done when |
| --- | --- | --- | --- |
| P.0 | The site tells the truth meanwhile | The guide and scoreboard stop promising what a game doesn't do yet; "Best of 3" and "The pair" for teams of three | No page or graphic claims a feature its game lacks |
| P.1 | Team-only items (was 4.4) | Only the owning team can pick an item up, and CPUs don't chase items they can't use, in the six games that lack it. Unowned items such as Smash Balls stay open to all | In a real match in each game with all four items at a high rate, every pickup is by the owning team, and both teams pick up their own |
| P.2 | Home boost and chemistry boost | The league's handicap steps in Smash 64, Remix, Brawl and both Smash 4 games, on Melee's knockback table as Ultimate does | A 9 against 1 test shows the difference in each game, and the league's steps read back from memory |
| P.3 | Match time limit | The season's minutes in Smash 64, Remix, Brawl and both Smash 4 games; the site's rule decides the winner when time runs out | A short match in each game ends on time with the right winner and end reason |
| P.4 | Spike and item knockouts | +1 each, measured wherever they are missing | Each is seen and credited in a recorded match in each game |
| P.5 | How a knockout happened | Star, screen, side, top and bottom in the six games that lack it, for the pop-ups and highlights | Labels match the video in each game |
| P.6 | Team costumes and markers | Red and blue costumes in all seven games, or the nearest color a fighter has; Remix's markers in team colors | Frames from each game show both teams' colors |
| P.7 | Item frequency and Team Attack on 3DS | The voted frequency, and Team Attack set and read back; Brawl accepts every frequency an admin can choose | A 3DS match at each frequency shows a different rate |
| P.8 | Music, pictures and stray text | Brawl's stage music; pictures for 40 Ultimate fighters; no emulator text on Smash 64, Remix or Melee | Seen and heard in a recording |
| P.9 | Every stage starts, and a 3DS league match | The untested Smash 4 and 3DS stages; a full 3DS match through the league runner | Each stage starts a tracked battle, and the 3DS match is recorded on the site |
| P.10 | Balance runs in the other six games | Strengths and home advantage measured over many games. Not started until Ryan asks, as nightly runs are off | Reports like Melee's for each game |

**Approved December 22, 2026:** Pokémon and Assist Trophies dealt to teams in every game, steps S.1 to S.8 in [pokemon-assists-plan.md](pokemon-assists-plan.md).

## Tier map

**UI and hosting update (Dec 19, 2026):** the public Week 5 prototype includes an 11-section How to Play guide with the revised item rules. The site is a browser-local demo. Ryan authorized Tier 0, and docs/project-status.md records the runner proof and foundation validation to date.

| Tier | Name | What it delivers | Launch? |
| --- | --- | --- | --- |
| 0 | Foundation | Automated CPU matches, replay stats, database, simulation harness, season setup. Nothing user-facing | Required |
| Base | A playable season | The CPU league plays a full season on stream; people sign up, draft and play weekly head-to-head fantasy | Required |
| 1 | Broadcast and engagement | The 24/7 hostless broadcast: pregame/postgame blocks, live scoring, exhibitions, predictions, chat | Required |
| 2 | Fan ownership | Shares and voting: stage bans, items, trades, blind swaps, chemistry, rivals, team identity | Recommended for launch: it’s the core identity of the product |
| 3 | Rewards and social | Trophies, rings, playoff perks, highlight clips, recap cards, pick’em, leaderboards, auction drafts | After launch |
| 4 | Expansion | Exclusive items, training, bounties, the other four Smash games, Twitch extension, public API, monetization | After launch |

**Launch line (February 2027 placeholder):** Tier 0 + Base + Tier 1 + Tier 2. If time runs short, launch with Tier 2’s game-day votes (stage ban, stage protect, item frequency) and add trades, blind swaps and chemistry within the first weeks of the season, before the week-8 trade deadline matters.

## Tier 0: foundation

The machinery everything else stands on. Built and tested before any user-facing work.

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| 0.1 | Runner proof | Python + libmelee + Slippi Dolphin (NTSC 1.02); automated menus for 4 CPUs (characters, levels, teams, team attack, items, item frequency, handicap, stage); Sheik via hold-A; Gecko code blocking CPU transform; secret random frame delay; game-end detection; `.slp` saved | Nothing | Every item on the runner test list (design spec section 13) passes on Ryan’s PC |
| ~~0.2~~ | ~~Game adapter interface~~ | `launch`, `setupMatch`, `waitForEnd`, `extractStats`; Melee as the first adapter | 0.1 | The runner calls only the interface; no Melee-specific code outside the adapter. **Done Dec 19, 2026** |
| ~~0.3~~ | ~~Stats parser~~ | slippi-js stat lines and stock events; doubles attribution (KO credit by last hit, assists, team-kills, friendly damage); SDs; Ice Climbers merging | 0.1 | Normalized stat lines agree with an independent raw replay reader on 10+ real doubles replays, including team-kills and SDs. Ryan accepted automated comparison in place of hand review. **Done Dec 19, 2026** |
| ~~0.4~~ | ~~Scoring engine~~ | v1 scoring weights, per-game points, set averaging, +5 set-win bonus, weekly sums; rulesets versioned | 0.3 | Unit tests cover every scoring row and the 2–0 vs 2–1 averaging case. **Done Dec 18, 2026** |
| ~~0.5~~ | ~~Database~~ | Full migration (add the 10 missing tables to `001_init.sql`); migration runner; Melee catalog seed (26 characters, 29 stages, items, moves) | Nothing | Fresh database migrates and seeds in one command. **Done Dec 18, 2026** |
| ~~0.6~~ | ~~Season setup~~ | Admin tools: create season, roll levels (5–9), form 13 teams and divisions, assign home pools (2 stages per partner, every stage used) and exactly two items per team, leaving the rest on waivers, import the solver’s schedule | 0.5 | Season 1 can be created end to end from a script, using `generate.py` output. **Done Dec 18, 2026** |
| ~~0.7~~ | ~~Simulation harness~~ | Headless batch runs faster than real time; aggregates by matchup, level, stage, items and handicap | 0.1, 0.3 | About 500 games run overnight on Ryan’s PC (lowered from thousands of sets on December 19, 2026, with Ryan’s approval); results show upset rate, home advantage and handicap-step effects. **Done Dec 19, 2026** |
| 0.8 | Balance pass **Pending more simulation data** | Tune handicap steps and settings against the targets (Lvl 5 beats Lvl 9 \~20–25%, home +8%, full chemistry ≈ half a level) | 0.7 | Starting strengths set December 20, 2026: home 0.1875 of a step, half chemistry 0.125, full 0.25. Await more paired 5 vs 9 and 0.125 to 0.25 handicap games (the last is the same as full chemistry). Review uncertainty for all three before tuning. Targets met within a few points and numbers written back into the season config |

## Base: a playable season

The smallest product that is still Fantasy Smash: the CPU league plays a full season on stream, and people play fantasy against their friends. No voting yet; home pools and items are fixed for the season.

### League runtime

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| ~~B.1~~ | ~~Runner service~~ | Runner API (heartbeat, claim job, locked settings, events, replay upload, game/job complete); job queue; runs scheduled league sets on its own | 0.2, 0.5 | A week of scheduled sets plays unattended on the dev PC. **Done Dec 19, 2026** |
| ~~B.2~~ | ~~Settings lock~~ | At each set’s countdown: stage pool from the home team’s pool, home items, levels, secret RNG delay; stage revealed at game load | B.1, 0.6 | Locked settings are stored before every set and never exposed publicly (seed, delay). **Done Dec 18, 2026** |
| ~~B.3~~ | ~~Results pipeline~~ | Worker jobs: parse replay → stat lines → fighter set points; set results; CPU standings with division and conference ranks, clinches, seeds | 0.3, 0.4, B.1 | Standings update within a minute of a set ending and match a hand count. **Done Dec 19, 2026** |
| ~~B.4~~ | ~~Fighter playoffs~~ | 6-team bracket (division winners + wildcards), top-2 byes, best of five, alternating home field with the higher seed hosting games 1, 3, 5 | B.3 | A simulated season runs from week 1 through the final. **Done Dec 18, 2026** |
| ~~B.5~~ | ~~Crash recovery~~ | Runner event log; resume a set from the last completed game; watchdog for stale heartbeats | B.1 | Killing Dolphin mid-set loses no completed games. **Done Dec 19, 2026** |
| B.6 | Basic stream | OBS controlled by the runner: live game, a simple scoreboard overlay (teams, levels, score, stage) as a browser source | B.1 | Every league set appears on Twitch with a correct scoreboard |
| B.26 | Friends-only YouTube stream | OBS, using B.6's setup, sends the game, its sound and the knockout pop-ups to YouTube as an unlisted live stream, which starts with the first league match of a night and ends after the last. The video plays on the live page for signed-in league members only. Live points are held back to match the video. Details below | B.6, B.7, B.20 | A practice match plays on the site on a friend's phone and computer with sound and pop-ups; a signed-out visitor gets neither the video nor its link; points never show before the moment on video; the game keeps full speed on Ryan's PC; a match night starts and ends its stream with no clicks, after its link is pasted |

**B.26, friends-only YouTube stream.** Ryan chose this on December 19, 2026, so friends can watch from anywhere without a public broadcast. Twitch stays the plan for going public.

- **Ryan does first:** turn on live streaming for the YouTube channel, which needs phone verification and can take up to 24 hours. Ryan also enters the stream key in OBS. The key never goes in chat, Git or logs.
- **Test first:** embed a short unlisted practice stream on the site before building the rest. YouTube may refuse to embed live streams from new or small channels. If it does, signed-in members get a Watch button that opens YouTube instead.
- **Privacy:** anyone with an unlisted link can watch, so the server must send the link only to signed-in league members.
- **Spoilers:** delay live points, knockout pop-ups, stocks, damage and results for everyone watching the video. The TV and the copy of the pop-ups that OBS captures stay immediate.
- **Going public later:** keep the stream's destination a setting, so moving to Twitch doesn't change the scene or the overlays.
- **Built December 19, 2026,** except the parts that need Ryan's YouTube account. Evidence and what is left are in docs/project-status.md.
- **One link per night:** an unlisted video only plays by its own ID, and YouTube makes a new one for each broadcast, so Ryan pastes the link. Since December 22, 2026 the app can make it by itself once Ryan has connected YouTube (docs/youtube-lives.md); it still has to be tried with the real channel.
- **Still open:** whether recordings stay on YouTube after a match. YouTube keeps them as unlisted videos by default.

### Fantasy

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| B.7 | Accounts | Managed auth (Clerk) with email verification; profile (handle, display name, avatar); an admin role on Ryan’s account for running seasons, with the shared admin token kept for scripts | 0.5 | Sign up, sign in, edit profile; an admin account can use the admin routes and other accounts can’t |
| ~~B.8~~ | ~~Leagues~~ | Create and join (public or invite code), 2–12 teams, roster/starter/playoff defaults from the league-size table, commissioner settings before the draft | B.7 | A 2-team and a 12-team league both get correct defaults. **Done Dec 19, 2026** |
| ~~B.9~~ | ~~Snake draft~~ | Scheduled live draft, pick timer, autopick queue, levels shown, exclusive ownership enforced | B.8 | A 6-team draft finishes with every pick valid; a disconnected owner autopicks. **Done Dec 19, 2026** |
| ~~B.10~~ | ~~Rosters and lineups~~ | Weekly lineups; each fighter locks at the start of its first set of the week | B.9, B.3 | Locked fighters can’t be moved; unlocked ones can until their set starts. **Done Dec 18, 2026** |
| ~~B.11~~ | ~~Head-to-head~~ | Weekly matchups from the regular season schedule; scores from starters’ weekly points; fantasy standings | B.10 | Week results match the sum of starters’ set totals. **Done Dec 18, 2026** |
| ~~B.12~~ | ~~Waivers~~ | Rolling priority; claims processed weekly after the last set and before the next lineup lock | B.11 | Priority rotates correctly over several weeks. **Done Dec 18, 2026** |
| ~~B.13~~ | ~~Owner trades~~ | Propose, accept, 24-hour veto (majority of other owners; none in 2–3 team leagues), week-8 deadline | B.11 | Vetoed trades don’t execute; deadline enforced. **Done Dec 18, 2026** |
| ~~B.25~~ | ~~Owner roster management~~ | Free agents, waiver claims and order, trade offers, review, history and inbox links | B.12, B.13, 1.8 | Owners can manage claims and trades on the site and see outcomes. **Done Dec 19, 2026** |
| ~~B.14~~ | ~~Fantasy playoffs~~ | Cutoffs by league size (none / top 2 / top 3 with bye / top 4), ending before the fighter playoffs | B.11 | Correct bracket for 3-, 6-, 8- and 12-team leagues. **Done Dec 18, 2026** |
| B.15 | Fighter and league pages | Season schedule, standings, bracket, CPU team pages, fighter pages (level, stats, game log, points), set pages with stat lines | B.3 | Every stat a fantasy owner needs is visible without leaving the app |

### League admin

Admins can edit anything about the league from the website. Edits are saved and used by the matches that are played. Ryan approved B.17 to B.19, B.21 and B.22 on December 19, 2026.

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| ~~B.17~~ | ~~Admin editor: the CPU league~~ | Admin pages, hidden from everyone else. Fighters: level, character, team. Teams: name, colors, logo, division, home stages, items. Game rules: stocks, timer, team attack, item frequency, handicaps, best of 3 or 5, chemistry. Schedule: date, time, home and away teams; add, cancel or replay a match. Edits follow the rules below | B.2, B.7 | An admin can change each item on the site and it survives a restart; the next real Melee match uses the new level, stage, items and rules, confirmed from its replay; non-admins are refused on every admin page and route. **Done Dec 19, 2026** |
| ~~B.18~~ | ~~Admin editor: results and scoring~~ | Match winner, game scores and player stats; points for each stat, applied from now on or to the whole season; standings, fighter points and fantasy results recalculate | B.17, B.3 | Standings, fighter points and fantasy results after a correction match a hand count, including for a week that was already final. **Done Dec 19, 2026** |
| ~~B.19~~ | ~~Admin editor: fantasy leagues~~ | Any league’s settings, owners, rosters, lineups, draft picks and matchups | B.17, B.8–B.14 | An admin can change each item in a league they don’t own, and no fighter ends up on two rosters in one league. **Done Dec 19, 2026** |
| B.20 | Connect the runner to the live site | The Melee runner plays the live site’s scheduled matches, so admin edits there reach real games | B.1, B.17 | A match edited on the live site is played with the new settings and its result appears there |
| ~~B.21~~ | ~~Admin tools for the whole league~~ | One match’s own rules, items and exact stages; separate playoff rules; chemistry effects and each pair’s chemistry; nicknames and pictures; whose home each stage is; reroll or balance levels; all teams on one screen; season name, calendar, divisions, wildcards; new seasons from a copy or preset; presets; votes on or off, their times, stages banned and protected; fantasy sizes, pick time, waivers, trade deadline and veto; pause; admins, suspensions and names; announcement | B.17 | Each tool works on the site, is refused to everyone else, and reaches the next match, season or league that uses it. **Done Dec 19, 2026** |
| ~~B.22~~ | ~~Test mode~~ | Test seasons with their own clock. An admin jumps to the next event (votes opening or closing, a match, a draft pick, a trade, a week end), or to the end of the week, the playoffs or the season. Matches get made-up results and test owners draft for themselves. Only admins see a test season, and a real season can’t be jumped | B.17 | A whole season runs from draft to champion by jumping, and the real season is unchanged. **Done Dec 19, 2026** |
| ~~B.30~~ | ~~Guided season run-through~~ | A test season with several leagues, made in one click. Test owners draft, set lineups, vote, trade, veto and claim. A guide says what is happening, why and what comes next. Play, pause and speed, stops at chosen moments, and controls for vote shares, vote results, match winners, trades and how each owner acts. Games get made-up results | B.22, B.24 | A whole season with three leagues runs from drafts to champions. Every kind of vote passes, fails and ties. Shares, votes, points, matchups and standings match a separate calculation after every step. Real seasons don't change. **Done Dec 20, 2026** |
| B.23 | Admin tools that need the runner | A costume for each fighter in the game; let Zelda and Sheik transform, or not. The runner has to take both from a match’s settings first | B.20, B.21 | A real match shows the chosen costume, and Zelda transforms only when it is allowed |
| ~~B.24~~ | ~~Voting pages~~ | Owners vote on the site, see countdowns, permitted tallies and results, and propose fighter trades | 2.2, B.21 | An owner casts and changes a vote on the site, and a test season’s next match uses the result. **Done Dec 19, 2026** |

Rules for every admin edit:

- **Timing:** settings lock 2 minutes before a match. An edit applies to the next match that isn’t locked. An admin can re-lock a locked match that hasn’t started. A match being played finishes on its old settings.
- **Impossible values are refused:** anything Melee can’t run, such as level 12 or a team with three fighters.
- **History:** each change records who made it, when, and the old and new values. Undo is offered where it is still possible.

### Production

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| B.27 | Keep the live database | A paid database plan with automatic backups. The free database expires **January 18, 2027**, 12 days after Season 2 starts | Ryan's go-ahead on cost | A backup is restored to a spare database and matches the live one. Do this before January 18 |
| B.28 | Production sign-in | A Clerk production setup on our own domain, in place of the development keys; bot protection on; throwaway and plus-sign email addresses refused; two-step sign-in required for admins | B.7, a domain | A new person signs up on the live site with production keys, and an admin can't get in without the second step |
| B.29 | Protection from floods | A firewall or request limit in front of the website. The API has its own limit per visitor, but nothing stops a flood aimed at the website itself | B.16 or a domain | A flood of page requests from one address is refused and the site stays up for others |
| B.16 | Deployment | Runner on a rented GPU server; API, worker, web, Postgres and Redis on a separate server; replays in object storage; backups | B.1–B.15 | Two-week unattended soak test with no lost sets |

## Tier 1: broadcast and engagement

Turns the stream into a 24/7 hostless channel and makes the app feel live.

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| 1.1 | Live updates | WebSocket channels (`set`, `league`, `matchup`, `user`, `overlay`); live set scores and fantasy points during sets | B.3 | Fantasy matchup scores move within seconds of each game ending |
| 1.2 | Broadcast blocks | Wed–Sun schedule at 7:00 / 7:45 / 8:30 PM ET; \~45-minute blocks: pregame matchup card, stage reveal, game breaks, postgame | B.6, 1.1 | A full night of blocks runs with correct scene changes and no host |
| 1.3 | Computer odds | Simulation-based win probability shown in the pregame card | 0.7, 1.2 | Odds appear for every league set |
| 1.4 | Postgame highlights | Auto-cut KO highlights from replay frames and stock events; fantasy point leaders; standings changes | 1.2, 0.3 | Each postgame shows the set’s KOs and top scorers |
| 1.5 | Exhibitions | Runner plays non-league matches whenever no league set is due; zero fantasy impact | B.1 | The stream never sits idle between blocks |
| 1.6 | Twitch chat polls | Chat bot for unweighted exhibition votes (characters, stage, items) | 1.5 | Chat votes set the next exhibition’s settings |
| 1.7 | Predictions | Free points ledger and balance, picks on league sets and exhibitions until lock, settlement, season leaderboard | B.3, 1.5 | Points settle correctly after each set; leaderboard updates |
| ~~1.8~~ | ~~League chat and notifications~~ | Chat with system announcements (draft, trades, waivers, results); in-app notifications | B.8 | Members get announcements for every league event. **Done Dec 19, 2026** |
| 1.10 | Live player scores | The back end updates fighters’ points, fantasy matchup scores and league standings in real time during a game, from the same live feed as the stats overlay. A fighter’s points are the average of the set’s games, so nothing counts toward a user’s fantasy score until the whole set is complete (decided by Ryan on December 19, 2026). During a set, live points are shown next to the score, marked as provisional, and never added to it. Asked for by Ryan on December 19, 2026, for later | 1.1, 1.11, B.11 | Live points move within a second or two of a knockout. A user’s score changes once per set, when it is complete, and equals the official result, including after a lost connection or a replayed game |
| 1.11 | Live stats overlay | Live points, damage and stocks for all four fighters on the scoreboard; pop-ups over the game for each kind of knockout and bonus | B.6, B.20 | Each live total equals the official result at the end of every game; pop-ups appear within a second; the game does not slow down; a failed overlay never stops a match |
| 1.9 | Draft projections | Projected fantasy points per fighter from simulations, shown in the draft room | 0.7, B.9 | Every fighter has a projection before the draft |

### The match-night show (December 19, 2026)

Ryan approved this format and asked for all of it. A night runs about 90 minutes with three matches, or an hour with two (Wednesday and Thursday). Every screen is a page on the site, so the TV and the stream show the same thing.

| Time | On screen |
| --- | --- |
| 6:50 PM ET | Opening: countdown, tonight's matches, standings, music |
| 6:55 | Pregame: teams, levels, chemistry, recent form and up to three storylines. Last call for votes |
| 6:58 | Votes close, and what won is shown. The stage itself stays secret |
| 7:00 | Game 1. The stage is revealed when it loads |
| Between games | About 1 minute: score, the best fighter of the game, fantasy points, one storyline |
| After a match | 2 to 3 minutes: winner, best knockouts, top fantasy scorers, changes in the standings. Then the next match's pregame |
| 7:30 and 8:00 | Matches 2 and 3, the same way |
| About 8:20 | Wrap-up: results, top fighters, standings, the story of the night, the next matches. Then the stream ends |

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| ~~1.12~~ | ~~Show timeline~~ | The server decides which screen is on from the schedule and the match being played. The match PC opens the stream 10 minutes before the first match, leaves about 1 minute between games, and ends after the wrap-up. A match that runs long pushes the rest back | B.26 | A test clock runs a 2-match and a 3-match night in the right order, including a 2-0, a match that runs long, a cancelled match and a restart halfway. No match starts before its scheduled time. **Done Dec 19, 2026** |
| ~~1.13~~ | ~~Matches 30 minutes apart~~ | 7:00, 7:30 and 8:00 PM ET in place of 7:00, 7:45 and 8:30, for new seasons and for Season 2, which hasn't started. Matches an admin moved by hand keep their time | 0.6 | All 156 Season 2 matches keep their date, order and teams. No team plays twice at once. Vote closing and lineup locks follow the new times. **Done Dec 19, 2026** |
| ~~1.14~~ | ~~Opening and pregame screens~~ | Opening countdown with tonight's matches and the standings; pregame card; which votes are open and the time left, then what won. No vote counts before closing | 1.12, 2.2, 2.5 | Both screens match the site's own pages for the same teams. The secret stage and unfinished vote counts never reach the page or the public API. **Done Dec 19, 2026** |
| 1.15 | Break and postgame screens | After each game: score, best fighter, fantasy points. After each match: winner, top scorers, changes in the standings | 1.12, 1.10 | Every number equals the official result, checked on real recordings for a 2-0 and a 2-1. Standings show only once the match is recorded |
| ~~1.16~~ | ~~Wrap-up screen~~ | Tonight's results, the night's top fighters, standings, the next matches. No fantasy leagues or owners, because everyone shares the stream | 1.15 | Correct after a 2-match night, a 3-match night and the last night of a week. **Done Dec 19, 2026** |
| ~~1.16a~~ | ~~Storylines~~ | Short lines written from the season's own records, with fixed sentences and no AI. The list and its limits are below | 1.14 to 1.16 | Every line is checked against separate counts from the records. No screen goes over its limit and nothing is said twice in a night. A test season shows each kind. **Done Dec 19, 2026** |
| ~~1.16b~~ | ~~Step through a show~~ | In a test season, an admin's "Next part of the stream" moves from screen to screen: opening, pregame, votes closed, each game, each break, postgame, wrap-up, next night. Only that admin sees it | 1.12 | A whole 2-match and 3-match night can be stepped through on the live page. Real seasons can't be moved. **Done Dec 19, 2026** |
| 1.17 | Music | Plays on every screen except the games, and fades out before "Ready". Played by OBS from one folder on the match PC. Music files stay out of Git | 1.12 | Never heard over a game. The privacy guard allows sound files from that folder only. The stream still works with the folder empty |
| ~~1.18~~ | ~~Knockout highlights~~ | OBS keeps the last few seconds of the game in memory and saves a clip at each knockout. The postgame screen plays the best three. Clips are deleted after the night | 1.15 | Clips show the right knockouts from a real match. The game keeps full speed while they are saved. The guard allows only clips from that folder. A missing clip never holds up the show. **Done Dec 20, 2026** |
| 1.19 | Full rehearsal | A whole 3-match night against a test copy of the site, with real Melee games, recorded to a file | 1.12 to 1.18 | The recording is checked screen by screen: right order, right numbers, no menus, no desktop, sound right throughout. Then one night on the real YouTube stream |

- **Build order:** top to bottom. Each step can go live without the ones after it.
- **Replaces** the scene changes of 1.2 and all of 1.4 for now. The 24/7 channel, exhibitions and computer odds stay put off.
- **Spoilers:** the site's pages stay in step with the video, as in B.26. The TV and OBS are never delayed.
- **A failed screen never stops a match:** the scoreboard shown today is the fallback.
- **Music for now:** Ryan left the first tracks to Claude. They are made by a script on the match PC, so nothing is downloaded and nobody else owns them. Any file put in the folder replaces them.

#### Storylines

Ryan approved this list on December 19, 2026. Only the current season counts, so Season 2 starts with no history. Mostly straight, with the odd joke. Never a prediction or a win chance.

| Kind | Examples | Needs |
| --- | --- | --- |
| Changes, always first | A fighter trade and the record since; facing an old team or partner; an item swap and the item's first match; a blind swap; a new home stage; a level change. With the vote that approved it, once it has closed | The team's first three matches after the change. A vote share needs 3 votes |
| The two teams | Winning or losing runs; meetings this season; rivals; home record; record on this stage, once it is showing | A run of 3; 1 earlier meeting; 3 home matches; 3 games on the stage |
| What's at stake | First against second; a win that clinches or a loss that ends the season; chemistry about to change | 3 matches each for the table |
| Fighters | One fighter's knockouts of another; a milestone within reach; hot or cold form; most self-destructs in the league; knocking out your own partner | 5 knockouts; 4 matches for form; 3 self-destructs |

- **Limits:** three lines before a match, one between games, one at the wrap-up. At most two about the same team unless both changed, and nothing twice in a night. A line shown at a team's last match drops down the list.
- **All the possible lines are worked out first,** then the best are kept. What was said is saved, so it stays the same all night.

## Tier 2: fan ownership

Fantasy owners become shareholders who run the CPU teams. Build order matters here: game-day votes first, then the systems that change team rosters.

| # | Feature | Includes | Depends on | Done when |
| --- | --- | --- | --- | --- |
| 2.1 | Verified shareholders | Phone verification, which needs phone numbers turned on in Clerk. Ryan dropped the requirement for now on December 19, 2026, so a verified email is enough to vote and one person could vote through several accounts. To bring it back, add `phone_verified` to the `current_shares` view again and make the API check for a phone after the email is verified; shares derived from rosters (one per account per fighter, any number of leagues); activity requirement | B.7, B.10 | A user’s share count per CPU team is correct across multiple leagues |
| ~~2.2~~ | ~~Vote engine~~ | Vote windows (game-day and weekly), eligibility snapshot at open, weighted ballots, change-until-close, tally, apply result; push notifications on open | 2.1 | A window opens, takes weighted votes, closes on time and records results. **Done Dec 19, 2026** |
| ~~2.3~~ | ~~Game-day votes~~ | Stage ban (opponent’s pool), stage protect (own pool), item frequency; results feed the settings lock | 2.2, B.2 | Locked settings reflect the vote every time. **Done Dec 18, 2026** |
| 2.4 | Vote overlay | Live tallies and countdown on stream during pregame | 2.2, 1.2 | Viewers see the vote move in real time |
| 2.5 | Chemistry | Pairs build from neutral: an eighth of a handicap step at 2 weeks, a quarter step at 4 weeks; new pairs −1 level for 2 weeks; weekly snapshots; meters on team pages and pregame card | B.3, 0.8 | Chemistry state matches the rules for every team each week |
| ~~2.6~~ | ~~CPU trades~~ | Weekly window; proposals; both teams’ shareholders must approve; membership history; chemistry penalty | 2.2, 2.5 | An approved trade moves fighters and starts the penalty; a rejected one changes nothing. **Done Dec 18, 2026** |
| 2.7 | Blind swaps | Weekly pool; each team votes whether to enter and which fighter; executes only with 2+ entries; random shuffle with no team getting its own fighter back; no level limit; chemistry penalty; reveal at next week’s first block | 2.2, 2.5, 1.2 | One entry cancels the round; 2+ entries always produce a valid shuffle |
| ~~2.8~~ | ~~Item roster votes~~ | Approve one-for-one CPU team item trades on both sides and vote on item waiver swaps | 2.2 | Two items stay on each team, lowest-ranked CPU teams get first waiver priority, and ownership history updates. **Done Dec 19, 2026** |
| 2.9 | Rivals and identity | Rival declaration (extra billing on stream); team name, colours, costumes, walkout music | 2.2, 1.2 | Votes change what appears on stream and team pages |
| 2.10 | Stage songs | Weekly vote on the song for each home stage with two or more of its own, in every game that has them; vote shares set the odds, votes carry over, play history on the team page (docs/music-votes.md) | 2.2 | Every game listed there plays the voted song, confirmed in two stages per game |

## Tier 3: rewards and social

After launch. Everything here is cosmetic or social; nothing changes competition.

| # | Feature | Includes | Depends on |
| --- | --- | --- | --- |
| 3.1 | Prizes by league size | Trophy (2–3 teams), ring (4–6), flair (7–9), permanent title (10–12); lesser versions for runners-up and playoff teams | B.14 |
| 3.2 | Trophy case and profiles | Public profiles with trophies, rings, titles and flair | 3.1 |
| 3.3 | Fighter playoff perks | Trophy tiers per fighter held, championship rings, league chat announcements, unlockable stickers and emotes | B.4, 1.8 |
| 3.4 | Highlight clips | Shareable clips of a fighter’s playoff KOs cut from replays | 1.4 |
| 3.5 | Season recap cards | Shareable card: team, best fighter, biggest week, playoff results | B.14 |
| 3.6 | Playoff pick’em | Bracket picks during the fighter playoffs, with leaderboard and badges | B.4 |
| 3.7 | Cross-league leaderboard | Champions ranked with wins in bigger leagues weighted more | 3.1 |
| 3.8 | Auction draft | Nominations, bidding, budgets as a league option | B.9 |

## Tier 4: expansion

After launch, roughly in order of value. Several items still need design decisions (marked).

| # | Feature | Includes | Depends on |
| --- | --- | --- | --- |
| 4.1 | Standby runner | A second runner that takes over if the primary fails | B.16 |
| 4.2 | Training budget (needs design) | Candidates: boost and fatigue, points from losses, stage specialist, banking | 2.2, 2.5 |
| 4.3 | Bounty votes (needs design) | Bounty on an opposing fighter; the team that KOs it collects training points | 4.2 |
| 4.4 | Exclusive-items mod (now P.1) | Test a Gecko mod that lets both playing teams bring their two items, restricts use to the owning team, and makes CPUs ignore unusable items | 0.1 |
| 4.5 | Second game | Adapter, parser, catalog and config for the next Smash game (Smash 64, Brawl, Smash 4 or Ultimate). Local steps G.0 to G.6 are in docs/multi-game-plan.md | 0.2 |
| 4.6 | Remaining games | The other adapters; a runner per game for overlapping seasons | 4.5 |
| 4.7 | Twitch extension | Viewers link accounts and vote with their shares on stream | 2.2 |
| 4.8 | Public stats API | Read-only API for community tools | B.15 |
| 4.9 | Monetization (needs design) | Non-prize revenue: ads, subs and bits, premium tier, cosmetics, merch | Tier 3 |

## Cross-cutting rules for every tier

- **Game-agnostic:** every row carries `game_id`; nothing outside a game adapter or catalog may assume Melee.
- **Secrets stay secret:** RNG seeds, frame delays and vote results before close never reach a public API, page or overlay.
- **History, not overwrites:** memberships, rosters, pools and items keep from/to weeks so any past week can be rebuilt.
- **Tests with each feature:** scoring, schedule, waivers, playoffs, vote tallies and blind swap shuffles get unit tests; the runner gets the test list in the design spec.
- **Everything automated is audited:** admin actions and stat corrections write to the audit log.
- **Mock data is labelled:** until the runner exists, generated results use `source = 'mock'`.
- **Keep it simple:** one TypeScript codebase for API, worker and web; one Python runner; Postgres and Redis. No extra services until traffic demands them.

## Android web app

| Step | Includes | Done when |
| --- | --- | --- |
| Android 1. Install and phone navigation | Standalone manifest, launcher icons, Android launch colors, bottom navigation and installation help | Android installs over HTTPS and opens standalone, sign-in and team access work, phone navigation fits and desktop tabs still work. Browser checks recorded in apps/web/README.md. Device and sign-in checks remain open. |
| Android 2. Dashboard and team management | Team selection, matchup and points, voting and inbox counts, lineup changes and reset | Owner can switch teams and save a valid lineup on a phone. Check persistence after a reload and keep locked fighters unchanged. |
| Android 3. Live viewing and chat | Phone scoreboard, league chat alongside the player, TV layout preserved | A signed-in viewer can read and post in the right league without interrupting playback. Check with a real broadcast. |
| Android 4. Push notifications | Separate device opt-in in Inbox, draft and match reminders, results and open voting deadlines | Delivery, retries and unsubscribe pass in isolation. Verify Android receives a real alert, opens the right page and stops after unsubscribe. |
| Android 5. Optional Play Store distribution | Not approved | Decide whether to distribute through the store after device validation. |

Android 2–4 were approved together. Implementation and provisional validation are recorded in apps/web/README.md. Keep each step open until its device checks pass.
