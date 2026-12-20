# Balance testing

How we measure what each league setting is worth. Tool: `tools/runner/batch.py` (Step 0.7). Targets are in design spec section 4.

## What the games must get right

| Setting | State on December 18, 2026 |
| --- | --- |
| Handicap | **Was broken until commit e42ae84.** Melee turns the handicap into knockback ratios on a menu we skip, so every match before that ran at 1.0. This covers all 15 sets of the first season test. The ratios are now set from the game's own table, and the replay checker tests them. |
| Team-only items | Built. Every pickup, catch and CPU item search goes through five calls to one game function, plus one for items used by touch. Our code answers "no" when the item belongs to the other team. A fighter can still knock an enemy shell or Bob-omb away by attacking it, and any item can still hit anyone. |
| Home handicap | Three sixteenths of a step (0.1875) for whoever hosts the game, approved by Ryan on December 20, 2026. Fitting every boost size together puts it at about 57% of games (54 to 60), against a target of 58%. See Home boost below. |
| Chemistry | Half is an eighth of a step and full a quarter step, with no extra level, approved by Ryan on December 20, 2026. It was a full step, then a full step and a level, estimated at 85% and 93% of games. The target for full is half a level, about 59%. A new pair still plays a level lower. |
| Part steps | Handicaps can be fractions. Knockback dealt and taken change by an even percentage between two whole steps. The game's own handicap number, which only affects escape times, stays at the lower whole step. |
| Themed home stages | Built, effect unknown. |

## Home boost

All paired games up to December 20, 2026:

| Boost (steps) | Games | Won | Fitted |
| --- | --- | --- | --- |
| 0.0625 | 90 | 50% | 52% |
| 0.125 | 90 | 49% | 54% |
| 0.1875 | 90 | 49% | 57% |
| 0.25 | 102 | 70% | 59% |
| 1 | 48 | 81% | 81% |

**Do boosts under a quarter step work?** Yes. Ryan asked, because the three smallest won only 133 of 270 games. The same match was replayed with the same random seed at each size, so the first hits were identical apart from the boost. Launch speeds of the same two hits, at no boost, 0.0625, 0.125, 0.1875, 0.25 and 1:

- dealt by the boosted team: 2.3312, 2.3518, 2.3725, 2.3935, 2.4146, 2.6827
- taken by the boosted team: 1.2429, 1.2323, 1.2218, 1.2114, 1.2011, 1.0837

These match the intended ratios (2.6% more dealt and 2.5% less taken at 0.1875). In four matches, five of the six hits that came before the games diverged changed by the intended ratio to four decimals. The sixth, the one listed first above, was the second in a row on the same victim and changed slightly more (2.67% at 0.1875). Winning 133 or fewer of 270 would happen about 4% of the time if the fitted line is right, so it looks like bad luck, but it is not proven. Knockouts in those games rose with the boost (+0.2, +0.3, +0.4 a game), at 2.4 +/- 1.9 per step against 2.7 +/- 0.7 for the larger boosts. Stocks lost were too noisy to tell.

Check the home boost again on January 5, 2027, before Season 2 starts. Full chemistry is the same quarter step that the nightly games test, and half chemistry the same eighth, so neither needs its own experiment.

## Speed

- Drawing is skipped during matches. On the same match, one emulator went from 1.85x to 3.76x real time, and CPU use fell from 1.6 to 1.3 cores.
- With the same seed, drawn and undrawn games are identical until drawing uses a random number (hit sparks do). After that the luck differs. The rules do not: off-screen damage still works, and an early comparison of damage, stocks and self-destructs looked similar. It needs more games.
- Each emulator has its own controller pipes, so several can run at once, and Slippi's replay player no longer interferes.
- Emulators run at low priority and give way to everything else. Four at once filled the CPU and left 0.6 GB of memory. Two at once also slowed the PC too much for Ryan, so **run one emulator at a time in total, limited to two cores**. Ryan is fine with slower results (December 19, 2026).

## Measuring every setting

There are about a trillion combinations, so we cannot play them all. The `random` experiment mixes every setting, and `batch.py effects` estimates what each one adds. Swapped pairs (`levels:9v5`, `handicap:1`, `chemistry:full`) measure one thing precisely. Pairs that matter together, such as a fighter on a certain stage, are not modeled yet.

## Nightly runs

Ryan asked for nightly runs on December 19, 2026. The Windows scheduled task **Fantasy Smash nightly games** starts `tools/runner/nightly.py` at midnight and stops by 8:00 AM.

- **Load:** one hidden emulator on two cores at below normal priority. A new game waits while less than 700 MB of memory is free.
- **Pace:** about 60 games an hour on two cores, so about 480 a night. The most in one night is 600.
- **Games:** from the night of December 21, 2026, half mix every setting, including levels (Ryan's request, for the level results). The rest are swapped pairs testing four home boosts evenly: a sixteenth, an eighth, three sixteenths and a quarter of a step (Ryan's request, because a quarter may be too strong). That is about 60 games for each boost a night, good to about 13 points either way. If the mix changes, the same day gets a second folder.
- **Even, not random:** each game takes whatever has been played least, counting every earlier night (Ryan's request, December 20, 2026). That covers fighters, stages, items, pairs of levels, boosts and item frequency. Among the least-played fighters it picks the four whose partners, opponents, levels and stages have come up least. Ties are settled at random, and results are never looked at, because that would skew them.
- **When it runs:** Ryan must be signed in (locked is fine) and the PC on or asleep. The task wakes it. If the PC is off at midnight, that night is skipped. It also skips if another emulator is running.
- **Results:** `.runner-local/nightly/report.txt` is rewritten each morning from every batch so far. `nightly.log` records each night. Replays are not kept, only each game's settings and stats.
- **Pause or resume:** `Disable-ScheduledTask 'Fantasy Smash nightly games'`, or `Enable-ScheduledTask`.

`batch.py stats` reports settings, fighters, items, levels, stages, partners and fighters by stage, each with a margin of error. Partner and stage results are wins beyond what the fighters, levels, items and boosts already predict.

At about 480 games a night, the 325 partner pairs get about 3 games each and the 754 fighter and stage pairs get about 2.5 each. At 100 games a pair the margin is still about 10 points, so expect broad fighter, item and level results within days, and reliable pairs after about a month (partners) to six weeks (stages).

## Levels and pairs of levels

Ryan asked for this on December 20, 2026. The Results page has **Levels**, **Level pairs** and **Level lead**, and `batch.py stats` prints the same.

- **Levels and Level pairs:** the chance to win an otherwise even match against an average team, meaning any two levels from 5 to 9. Fighters, items, boosts and ports are taken into account. Each level and pair starts on a straight line and leaves it only as far as its games show.
- **Level lead:** plain results by how many more levels one team had in total.
- **What counts:** only games between teams with different levels say anything about levels. The boost tests give all four fighters the same level, so only the `random` half of a night adds much, about 215 games.
- **Season matches are left out.** Their fighters always have the same level, so a good fighter looks like a good level. In the 223 Season 2 test games, Level 6 seemed better than Level 8 for that reason.

## Head-to-head records

Run `python tools/runner/batch.py matchups .runner-local/nightly/2026-12-19` from the project root with the runner environment. Supply additional batch folders to combine nights. Add `--min-games 5` to hide matchups played fewer than five times. Each row groups the same two doubles rosters even when players switch ports or teams switch sides. The record and win percentage read from the first roster's perspective. These are raw game outcomes across all settings. Use the paired experiments to estimate the effect of a single setting.

## Fantasy points

The Results page and `batch.py stats` also show what each setting does to fantasy scoring, in points per game, without the +5 for winning a set. A fighter's number is what that fighter scores against an average one. Any other number is what each fighter on the team with it gains. Scores come from the stats each game already records, using the rules in `apps/api/src/domain/scoring.ts`. A test fails if the two sets of rules stop matching. It uses the default rules, so a season with edited scoring will differ.

After 107 games: a full handicap step adds 2.9 +/- 0.7 points per fighter and a level on both fighters adds 1.4 +/- 0.5. With about 55 fighters and items listed, two or three will look clear of zero by luck, so treat single results as hints until there are more games.
