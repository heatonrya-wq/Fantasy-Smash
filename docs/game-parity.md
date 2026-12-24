# What each game still lacks, December 22, 2026

Ryan asked for the "only the owning team can use an item" rule in every game, and for a thorough list of anything else missing. Checked in each game's runner code and in recorded frames. Cross a cell off only with evidence from a real match.

| Feature | Melee | Smash 64 | Remix | Brawl | Smash 4 | 3DS | Ultimate |
|---|---|---|---|---|---|---|---|
| Only the owning team can pick up an item | yes | yes | yes | yes | yes | yes | yes |
| Home boost and the handicap part of chemistry | yes | yes | yes | yes | yes | yes | yes |
| Match time limit (site says 8 minutes) | yes | yes | yes | yes | yes | yes | yes |
| Spike knockouts (+1) | yes | yes | yes | built, none seen | yes | yes | yes |
| Item knockouts (+1) | yes | yes | yes | yes | yes | yes | yes |
| How a knockout happened (star, screen, side, bottom) | yes | yes | yes | yes | yes | yes | yes |
| Voted item frequency | yes | yes | yes | yes | yes | yes | yes |
| Team Attack set by the runner | yes | yes | yes | yes | yes | yes | yes |
| Fighters in team costumes | yes | yes | yes | yes | yes | yes | yes |
| Markers in team colors | yes | yes | yes | yes | yes | yes | yes |
| Balance measured from many games | yes | no | no | no | no | no | no |

Also:

- The scoreboard says "Red costumes" and "Blue costumes" in every game, which is untrue in all seven.
- Brawl shows "Battlefield" as the song on Mario Circuit. The stage menu, which the runner skips, probably picks the song. Not yet confirmed by ear or in memory.
- Fixed: Brawl's frequency table had no `very_low` or `very_high`. They now play as low and high, the ends of what Brawl offers.
- Stats a game can't measure are saved in `unmeasured`, but the API and website never show it, and the guide promises those points in every game.
- The site calls a regular match between teams of three "Best of 3", though all three games are always played, and calls the three "The pair".
- 40 of Ultimate's 96 fighters have no picture on the show.
- Pokémon and Assist Trophies that leave items off a match's list: kept out in Ultimate only (built December 23, 2026, not yet seen in a battle; docs/pokemon-assists-plan.md). The other games haven't been looked through for them.
- Fixed: Melee's FPS counter is gone. The BizHawk line under Smash 64 and Remix is switched off and still needs a look.
- Smash 4 (Wii U): 20 stages started a battle in the stage check; the rest were not run. 3DS: no league set has been played through the runner service, and its stages have not all been checked.

## Where computer players still try what they can't do (December 23, 2026)

Ryan wants computers to leave alone what they can't do. Ultimate has it (U20 in [game-modifications.md](game-modifications.md)); nothing is built for the other games. This is read from how each change works, not counted in battles. The negative traits exist in Ultimate only, so in the others it comes down to changing form and the other team's items.

| Game | Changing form | The other team's items |
|---|---|---|
| Melee | **Still tries.** Zelda and Sheik press down special and get their neutral special (M9). | Leaves them alone (M6) |
| Smash 64 | Nobody changes form | Leaves them alone (N6) |
| Remix | Not looked through | Leaves them alone |
| Brawl | **Still tries.** Zelda, Sheik, Samus and Zero Suit Samus go through the whole change and come out the same (B6), which costs them the most time. | Leaves them alone (B7) |
| Project M | **Still tries**, the same four through the same code | Same code as Brawl, unproven |
| Smash 4 (Wii U) | We block nothing | **Probably still tries.** Taking one is refused, but the choice is not changed (W4): 3,632 refused reaches in one check |
| Smash 4 (3DS) | We block nothing | Leaves them alone (D7) |

If it is built, Brawl comes first, because a computer there loses the whole length of the change. Melee's loses nothing but its choice of move.

## Evidence, December 22, 2026

Development battles on the match PC, level 9 fighters. "Owned" gave each team half of the items at the highest frequency; "free" gave them to nobody, to show the rule makes the difference. "9 v 1" set one team's handicap to 9 and the other's to 1.

| Game | Owned items | Free items | Clock | 9 v 1 | Knockouts |
|---|---|---|---|---|---|
| Smash 64 | 19 of 19 pickups by the owners | Both teams took all four kinds | 3:00 battle ended on time | 6-0 in 37 s | Item knockouts, how each one happened, and a spike in a 20-stock 9 v 1 battle |
| Remix | 23 of 23 by the owners | Not run | Ended on time | 6-0 in 35 s | Star, side, bottom, one item knockout, 8 spikes (forced: the test drops a fighter beside the stage after a real downward hit) |
| Brawl | 7 of 7, then 15 of 15 by the owners, both teams | Both teams took the same kinds | Ended on time | 6-0 | Star, screen, side, top, bottom, 4 item knockouts |
| Melee | Already done | Already done | 1:00 battle ended on time | Already done | Already done |
| Ultimate | 52 of 52 by the owners | Not run | Already done | Already done | Side, bottom, top, star, 2 spikes, 6 item knockouts |
| Smash 4 | 8 of 8 by the owners, 3,632 reaches refused. An earlier recording had another test's owners in the game, most likely from a test pack left in that copy of Cemu (deleted before it was read); a battle now refuses to start then | 11 pickups, 6 and 5 by the two teams | 3:00 battle ended on time | Won with 3 stocks to 0 | Side, top, bottom, 1 spike, 3 item knockouts (forced: the test script sets damage and drops fighters) |
| 3DS | 21 of 21, then 32 of 32 by the owners | 25 pickups, 11 and 14 by the two teams | 8:00 and 1:30 battles ended on time | 6-0 in 69 s | Side, top, bottom, star, 1 spike, 4 and 6 item knockouts |

Battles with every item switched on and owned, at very high frequency:

- **Smash 64:** 8 minutes, 60 pickups, all by the owners, 12 of 16 kinds (Bob-omb was seen in an earlier battle). Heart Container, Ray Gun and Green Shell did not come up; on that stage (6) the game gives them 4, 7 and 5 of 172, so they are rare, not missing.
- **Remix:** 6 minutes, 45 pickups, all by the owners, 16 of 29 kinds. Super and Poison Mushrooms appeared but are not noted as pickups: they work on touch, through the same check as the Starman (`ftMainSearchHitItem`), which the team rule covers.

- **Brawl:** 8 minutes, 71 pickups, all by the owners, 22 of 48 kinds. Items that are eaten or attach themselves were missing from the list. They go through the same search the team rule already blocks, and since December 22 the game also writes them down (brawl_codes.py). That record hasn't been seen in a battle yet.

3DS freezes (December 22, 2026): Azahar "did not answer" while the stage test loaded save states. Azahar's log shows one load taking 7 seconds, longer than the 3.5 our calls wait, after which it carried on; another time the program closed at a load, cause unknown. Matches never use save states. Four full battles in a row, launched as league matches are, on Boxing Ring, Prism Tower, Gaur Plain and Arena Ferox all finished with nothing wrong. A slow or crashed start is now tried again, and a silent Azahar ends the battle after a minute instead of never. Stocks taken from a teammate no longer count as falls on 3DS.

Skipped at Ryan's word, so still unproven: a Brawl spike KO, the shared-stock fix on Smash 4 and 3DS in a live battle, Melee's new sound level (Smash 4's measured -17.4 LUFS on its December 22 stream, as meant), and Ultimate's rule that CPUs leave the other team's items alone.

How each game does it:

- **Smash 64 and Remix:** `tools/runner/n64_codes.py` and `ssb64/match.lua`.
- **Brawl:** `tools/runner/brawl_codes.py` puts a short routine in free memory and points three places in the fight module at it: the reach for an item, touching one, and a CPU's choice of one to chase. `ftManager::getTeam` returns the player's number, not the team; the team is the second word of the fighter's `ftOwner` data. Handicaps use the damage reaction multiplier in each player's init data, the clock is at init + 0x18, and `Game.details` reads the item in hand, the last hit and the way the fighter died.
- **Melee costumes and colors:** `TEAM_COSTUMES` and `TEAM_COLORS` in `match_codes.py`. The replay check compares the costumes.

## Lessons from the Smash 4 test show (December 22, 2026)

- The show ran 53 minutes for one match. Each launch took about 2 min 15 s behind the title card, and game 3 needed four starts. The PC's 16 GB of memory was full, so Windows swapped to D:, the drive the games load from, while a folder copy, a disk scan and tests ran. Run nothing else during a show.
- Smash 4, 3DS and Ultimate are now launched ahead of time (`LEAD_SECONDS` in `tools/control/league.py`) and wait at the stage select until their cue, while the countdown or break screen stays up. A test season hands a game over early, but not before votes close.
- Smash 4 and 3DS stay in the picture for `ENDING_SECONDS` after the last knockout.
- OBS was told twice at once to start the stream when the PC stalled, and crashed. `stream_guard.lua` now goes by the clock.
- The highlight clips of games before an OBS crash are kept.
- Tested with unit and API tests only; the next show is the first look at all of it.

## Lessons from the 3DS test show (December 22, 2026)

- Mushroom Royals beat Dream Land Legends 2–1. The last knockout stayed in the picture, and the reel (a title, curtains, three labelled clips) played without going back to the result. All three clips were from game 3, see below.
- Updating the staging site during a show made its pages reload without their ticket, so the scoreboard went blank. The ticket is now kept for the tab. Still never push staging during a show.
- Game 3 did not start for 8 minutes: at normal speed the last light pushes on the stage select did not move the cursor, so PictoChat 2 (a corner tile) was missed on every start. Pushes now get longer and harder while the cursor stays put. Checked in a battle on PictoChat 2: chosen on the first start.
- The 3DS game sets some fighters' knockback multiplier (handicap, home and chemistry boosts) back to 1 during a battle. It happened in all three games, to fighters with stocks left too. The cause is not known; it is not a knockout or an item pickup. The runner now sets it again within a sample and writes `handicapsPutBack` ([frame, player, value]) in the trace. In the check battle it was needed once, held to the end, and no setting was wrong.
- Restarting the show lost the clips of games 1 and 2, because the list was only in memory. It is now in `stream/clips.json`, with the match it belongs to. Unit tests only so far.
