# Pokémon and Assist Trophies for teams: plan for every game

December 22, 2026. Asked for by Ryan, who approved every step the same day: "This needs to be implemented everywhere: Web app, every game, etc before you're done."

Each team is dealt its own Pokémon and Assist Trophies. When a fighter opens a Poké Ball or Assist Trophy, one of its own team's comes out.

## The rules

Ryan decided:

- They are assigned at random, not drafted. An admin can change them.
- **Ultimate, December 23, 2026 (Ryan):** its 32 standard teams get items, Pokémon and Assist Trophies that suit them instead: `THINGS` in `apps/api/src/seed/themes.ts`. New Ultimate seasons deal by it. Test Ultimate gets it once, when the API starts, as one change an admin can undo under Changes. It stops for good once a match locks or the change was made (`giveThings` in `services/teamThemes.ts`). "Deal again" is still random. No team has one of the four Assist Trophies that leave items, or Sandbag.
- Legendaries come out of ordinary Poké Balls. They are dealt from the same pool as every other Pokémon, with no separate Master Ball picks.

Approved with the plan:

1. **Balls and trophies belong to nobody.** Every match has them, like Smash Balls, at the match's item frequency. Anyone can pick one up. They leave the pool of items that teams own.
2. **What comes out belongs to the team of the fighter who opened it.** If a ball is reflected or caught, the game's own idea of its owner decides.
3. **No two teams in a season have the same one.** The leftovers wait on waivers.
4. **Each of a team's picks is equally likely,** rare ones included. With two, the same one can come out twice in a row.
5. **They change hands like items:** weekly swap votes, waivers and admin moves, always Pokémon for Pokémon or Assist Trophy for Assist Trophy.
6. **A Pokémon can hurt whoever the game lets it hurt.** We change who comes out, not how it behaves. Whether partners are hit with Team Attack on is measured in each game and written in the guide.
7. **Master Balls (both Smash 4s and Ultimate) are switched off** in seasons with this feature, since Poké Balls already bring out the legendaries.

## How many each team gets

Every game keeps enough items for two per team after Poké Balls, Assist Trophies and Master Balls leave the item pool.

| Game | Teams | Pokémon in the game | Each team | Left over | Assist Trophies in the game | Each team | Left over |
|---|---|---|---|---|---|---|---|
| Melee | 13 | 29 | 2 | 3 | none | – | – |
| Smash 64 (tests only) | 6 | 13 | 2 | 1 | none | – | – |
| Smash Remix | 13 | 13 | 1 | 0 | none | – | – |
| Brawl | 13 | 30 | 2 | 4 | 27 | 2 | 1 |
| Smash 4 (Wii U) | 13 | 40 | 2 | 14 | 39 | 2 | 13 |
| Smash 4 (3DS) | 13 | 40 | 2 | 14 | 39 | 2 | 13 |
| Ultimate | 32 | 55 | 1 | 23 | 59 | 1 | 27 |

- **Remix has no spares.** Leaving out even one Pokémon would leave a team without. One team also gets Goldeen, which does nothing.
- **Ultimate can't give two each:** that needs 64.
- Counts for Melee, Smash 64, Remix and Brawl come from the decompilations, headers or Remix's source. Brawl's Pokémon and Assist Trophy counts also match the switches our runner sets. Smash 4's and Ultimate's come from SmashWiki, read through a summary, and are **checked against the game** when its catalog is made. SmashWiki also lists version differences for some Smash 4 unlocks.
- Project M has 13 teams and is meant to follow Brawl's row and method. It isn't proven there yet.

## What the code shows for each game

"Known" was read in source or in our own runner. "To find out" is a guess until the game's trial.

### Melee: the simplest

- **Known:** `it_8027AB64` (doldecomp/melee, `it_279C.c`) picks the Pokémon at the moment the ball opens, and the ball's owner is at hand there. The game already has a rule setting that forces one Pokémon or a list of them. Mew and Celebi are a separate 1 in 251 roll, once a match, if unlocked.
- **Known trap:** with four fighters in the battle the game turns Ditto into Goldeen. Ditto isn't one of the 29.
- **Method:** a Gecko code at the choice, beside the team-items code in `match_codes.py`. It reads the owner's team and returns one of that team's.
- **To find out:** whether every Pokémon's model is in memory in a normal battle, and whether replays still play back in step.

### Smash 64 and Remix: also simple

- **Known:** both places where a ball opens (`itmball.c`) check `dITManagerForceMonsterKind` first. 0 means random; any other number forces that Pokémon. The new Pokémon then takes the ball's team and player. Mew normally needs an unlock and a 1 in 151 roll; forcing skips both.
- **Known:** Remix replaces only the random choice (`Item.asm`), so forcing should work there too. Its source has slots for more Pokémon, but none are switched on.
- **Method:** a hook at each of the two places in `n64_codes.py` that sets the number from the ball's team just before it is read.
- **To find out:** that our Remix version matches the source read, and that there is room left in the code area we use.

### Brawl: both kinds, with a loading problem

- **Known:** `gmItSwitch` has a switch for every Pokémon and Assist Trophy. Our runner turns them all on (`item_switch` in `brawl_adapter.py`). Switching on only the two teams' picks is a small change, and is the fallback below.
- **Found (December 22, 2026, read in `sora_melee` revision 2 and in memory snapshots):** what comes out is decided at the opening, from what is loaded: up to five Pokémon taken in turn (`itManager` +0x10C8, next at +0x1160) and one Assist Trophy character (+0x10BC). Five random Pokémon used 0.45 MB of their 1 MB, so four picks fit. Assist Trophy characters have 0.4 MB, enough for one.
- **Method, Pokémon:** the game's draw of what to load next gives one of the four picks that is missing. At the opening, "next" is set to a loaded one of the opener's team.
- **Method, Assist Trophies:** one per team is loaded ahead. The second goes in the 1.4 MB heap for online play, which is empty in a battle. At the opening "next" becomes the opener's team's. One that isn't loaded yet comes out of the same spot as soon as it is.
- **Numbers:** Infantry & Tanks is 171 (the tank), not 168: the game's own table of switches says so.
- **Where:** `brawl_codes.py`, "summons". Our routines moved to 0x80002340, after Project M's code handler, which starts at 0x80001800. In Project M, team-only items would have overwritten it.
- **Project M** uses the same module, and its code list changes nothing at our places. It only rebalances some of the characters, so it has Brawl's list.

**First battle, December 22, 2026: passed in Brawl.** Hidden, 6 minutes, 21,867 frames, four level 9 CPUs on two teams, very high item frequency, two Pokémon and two Assist Trophies per team, with a team-only item set too. It ended on time with no freeze, and the adapter's checks found nothing wrong.

| | Team 0's openings | Team 1's openings | Wrong team's | Empty |
|---|---|---|---|---|
| Pokémon | 12 (Munchlax 8, Metagross 4) | 16 (Groudon 8, Goldeen 8) | 0 | 0 |
| Assist Trophies | 3 (Devil 2, Infantry & Tanks 1) | 7 (Knuckle Joe 5, Waluigi 2) | 0 | 0 |

Still untested in Brawl:

- 20 Assist Trophy openings (10 so far), and every character once (8 of 57 so far).
- An Assist Trophy opened before its team's character has loaded, and a ball or trophy opened by nobody. Neither happened; both are only in the unit tests.
- That a knockout by a Pokémon or Assist Trophy counts as an item knockout for the opener. Two item knockouts were credited to a fighter, but what caused them wasn't checked.
- Damage to partners. Item hits by a fighter on its own partner were recorded with Team Attack on, but not which character or ball made them.
- Opening by Nana, a control battle without the feature, and a windowed look at normal speed.

**Project M: not proven, not registered.** Its one battle (4 minutes, same picks) ended on time, but no fighter took any damage and nothing was opened: one Poké Ball was picked up. No Project M match had finished on this PC before, so whether the idle fighters come from our code is unknown. Play it once without `summons` and `item_owners` to find out. Also, 4 bytes of the space we use (0x80002340-0x80003000) weren't zero before we wrote there; find what they are first.
### Smash 4 (3DS): should be workable

- **Known:** no decompilation, but the game's own `static.crs` names its functions, and `sm4sh3ds_codes.py` already adds routines to it.
- **Method:** find the Poké Ball's and Assist Trophy's opening functions by name and hook the choice.
- **To find out:** everything about loading. The 3DS has little memory, so expect it to choose ahead as Brawl does. Also whether the code area has room.

### Smash 4 (Wii U): works, the full rule

- **Found (December 22, 2026, read in the executable):** the game picks a character about once a second, loads it ahead (one assist, three Pokémon) and stores it in the next trophy or ball when that appears. Opening it only hands the stored character over with its last holder.
- **Method (`sm4sh_codes.py`, second block):** both teams' picks are loaded with the battle's items and kept, so none has to load when it is needed. The game's pick ahead becomes one of the two teams' (0x026A4650, 0x026A4790, 0x026A47BC). At the opening (0x02DA035C) it becomes a random one of the last holder's team's, or of a team drawn at random. Just after (0x02DA03AC) it is noted for the trace. Without `summons` the patch is the same text as before.
- **Catalog:** 40 Pokémon and 39 Assist Trophies from the game's own item table (0x103BAD5C). It has internal names; the English ones were matched by hand, and Phosphora (`eleka`) and Dillon (`jiro`) by elimination. The patch names characters directly, so it should not matter what the save has unlocked, but that is not tested.
- The runner refuses a match with teams' own Pokémon and the Master Ball on.

**First battle, December 22, 2026: passed.** Hidden, full speed, 17,067 frames, four level 9 CPUs on two teams, Team Attack on, very high item frequency, two Pokémon and two Assist Trophies per team. No freeze, a normal end by stocks, and the adapter's checks found nothing wrong. The test script kept damage high, moved balls and trophies onto fighters, and took the last stocks to end it.

| | Team 0's openings | Team 1's openings | Wrong team's | Empty |
|---|---|---|---|---|
| Pokémon | 13 (Lugia 8, Staryu 5) | 14 (Moltres 9, Giratina 5) | 0 | 0 |
| Assist Trophies | 5 (Knuckle Joe 4, Shadow 1) | 3 (Ghirahim 2, Sheriff 1) | 0 | 0 |

- In all 35, the opener was also the last fighter to pick up a ball or trophy of that kind.
- **Knockouts:** 27 falls had one of these characters, or a part of one, as the last hit. The game credited the opener every time, partners' falls included. The trace counts such hits as item hits.
- **Partner damage:** with Team Attack on, Knuckle Joe, Giratina, Lugia and Staryu hurt the opener's partner.
- An earlier launch never got to a battle: its first start waited 120 seconds in vain and the second was still in the menus when its turn ran out. The cause was not found. In the passing launch the picks loaded within about 4 seconds.

**Together with team-only items, December 23, 2026: passed.** Hidden 2v2, 13,646 frames, a normal end by stocks, no problems from the adapter's checks. Team 0 owned Fire Flower and Beam Sword, team 1 Ray Gun and Home-Run Bat.

- 11 Pokémon and 6 Assist Trophies opened, all from the opener's own team's.
- 15 owned items picked up, none by the other team. The fighters' hands, read directly, never held the other team's item. An earlier battle's readings said otherwise, but they came from an unreliable field.
- It ran on 611d09c. Main has since changed `sm4sh_adapter.py`, `sm4sh_setup.py` and one line of `sm4sh_codes.py`; no battle has run on that version.
- The patch and the runner know up to eight fighters (tested without the game). A 3v3 or 4v4 battle has not run: the runner can't start one yet, which branch `eight-player` works on. Until then no season puts more than two a side in a game (`TOGETHER` in `teamSize.ts` is empty).

Still untested in Smash 4 (Wii U):

- 20 Assist Trophy openings (14 so far in these two battles), and every character once (8 of 79 so far).
- A battle without our code for comparison.
- A ball or trophy opened by nobody (only in the unit tests).
- 1 v 1, and a windowed look at normal speed.

### Ultimate: most tools, most characters

- **Known:** public names exist for every Pokémon and Assist Trophy (`ITEM_KIND_…` in skyline-smash), and our plugin already hooks picking up, using and touching items.
- **How the game does it (read from its code, December 22, 2026):** it chooses the character before the ball exists. A short queue for each group (Pokémon, Assist Trophies) is filled and loaded in the background, a new ball takes the first loaded one, and opening the ball creates exactly that. Memory holds two loaded Assist Trophies and four Pokémon.
- **Method (`plugin/src/summons.rs`, sent with `summon` lines):** the queue holds one pick for each team, both loaded, and keeps them when a ball takes one. The opener's team decides at the opening. A ball or trophy only appears while both teams' picks are loaded and could come out, and no other ball or character of that group is out. So each group has at most one out at a time, and they appear less often than in the ordinary game.
- **Limits:** no block by stage was found in the code that chooses. Some characters are refused while another special effect, a Smash Ball or a Final Smash is going on (Andross, Devil, Palkia, Moon and about 20 more). Balls wait for that to pass; after 15 seconds of a pick being refused, or when the battle has it switched off, a random spare takes its place until that team's next draw.
- **Result (December 22, 2026, hidden, Battlefield, Team Attack on, four fighters):** two battles, 11 openings, all one of the opener's team's own, no spare needed, no freeze.

  | Battle | Poké Balls, team 0 / 1 | Assist Trophies, team 0 / 1 | End |
  |---|---|---|---|
  | Plugin of 9ce3546, about 2 minutes | 0 / 4 | 2 / 1 | Cut off by its time limit, so no checks |
  | Plugin with the marker change (bf2216d), 90 seconds, Poké Balls only | 4 / 0 | not on | Normal, on time; the adapter's checks found nothing |

  Seen: Staryu, Metagross, Palkia, Snorlax, Moltres, Abra; Andross, Waluigi, Bomberman. Snorlax knocked out an opponent and Moltres a partner, both recorded as item knockouts by the opener. They do hurt a partner with Team Attack on. The game's own draw tables hold exactly the 55 Pokémon and 59 Assist Trophies in the list, and Battlefield switches none of them off.
- **Not tested yet:** a full battle with both kinds that ends normally; a ball nobody opened by hand; a pick held back and replaced by a spare; a battle that also has team-only items; 20 openings of each kind; every character once; other stages; what comes out without the setting; knockouts by an Assist Trophy; 1 v 1 or more than four fighters; a windowed look at normal speed. With the very high frequency, each kind came out about every 25 to 45 seconds.

## If a game won't do it

In order:

1. **Full rule:** what comes out belongs to the opener's team.
2. **Shared:** only the two teams' picks can come out, but either team may get any of them. In Brawl this needs only the switches we already set.
3. **Off:** the game keeps Poké Balls and Assist Trophies as ordinary team items, as now.

A game stays on 3 until its trial passes. Going live with 2 is Ryan's choice, and the guide must say so.

## Site, admin and API

**Database.** Add `kind` to `items`: `item`, `pokemon` or `assist`. Ownership, swap votes, waivers, history and admin moves then work through `item_ownerships` as they are. Every place that lists or deals items has to ask for the right kind; that is the main risk here.

**Season setup.** Deal each kind separately, and add Poké Balls and Assist Trophies to the season's `alwaysItems`. The runner job gets a `summons` list: kind, the game's number, and home or away. Settings lock with the match as items do.

**Admin:**

- switches for Pokémon and for Assist Trophies, for the season
- how many each team gets, up to what the game has
- leave some out before the deal
- deal again, before the season's first match locks
- move one to another team or to waivers, or swap two; matches already locked keep what they had
- set one match's by hand, as with items

Seasons already running keep today's rules. The switches apply to new seasons, or to one that hasn't locked a match.

**What fans see:** the team's page, the match page, swap votes, the show's pregame and a pop-up such as "Snorlax for" and the team's name. The How to Play guide (`apps/web/components/guide.tsx`) changes in the same step.

**Results.** The trace records every opening: frame, fighter, team and what came out. A mismatch with the locked picks fails the settings check, as a wrong item owner does. A knockout by a Pokémon or Assist Trophy counts as an item knockout for the fighter who opened it; each game's trial checks that.

## Results in battle (December 22, 2026)

All were hidden 2 v 2 battles at full speed with only Poké Balls at very high frequency. "Wrong" is a Pokémon that wasn't the opener's team's.

| Game | Openings | Wrong | Seen | Notes |
|---|---|---|---|---|
| Melee, without our code | 42 | | 19 of 29 | Both teams got a random mix, as expected |
| Melee | 271 | 0 | 20 of 29 | No freeze. 28 of 28 knockouts by Pokémon went to the opener. The second battle (110 of the openings) was cut off by its time limit, so only its replay was read |
| Smash 64, without our code | 15 | | 9 of 13 | |
| Smash 64 | 21 | 0 | 9 of 13 | No problems from the checks |
| Remix | 27 | 0 | 10 of 13 | An unlisted egg came out: see below |
| Remix, with the egg fix | 11 | 0 | Chansey 7, Clefairy 4 | 2 minutes, only these two. No egg, no problems from the checks |

- **Partner damage:** with Team Attack on, Pokémon hurt the opener's partner in Melee, and 10 of the 28 knockouts were partners.
- **Eggs in Remix:** Chansey, and Clefairy when it copies Chansey, lay eggs while the egg switch is on, and Remix leaves it on. This could already fail a Remix match with Poké Balls before this feature. `NO_EGGS` in `n64_codes.py` stops it.
- **Still to test:** the Pokémon not seen yet (9 in Melee, 4 in Smash 64, 3 in Remix), a Melee replay played back in step, who gets the knockout in Smash 64 and Remix, a ball nobody owns, 1 v 1, and a look at normal speed in a window.

## Shared format (every game and the site use this)

- **Lists:** `apps/api/src/seed/summons/<game id>.ts`, one per game, registered in `index.ts` once the game's code works. Each row is the game's own number, `pokemon` or `assist`, slug and name.
- **Runner job:** `job.summons` is a list of `{kind, internal_id, slug, name, owner}`, owner `home`, `away` or null. Null ones are the unowned, used only when a team's own can't appear.
- **Adapter settings** (`summons` in `service.py`): `settings['summons'] = {'pokemon': {'0': [numbers], '1': [numbers]}, 'assist': ...}` and `settings['summons_spare'] = {'pokemon': [numbers], ...}`. Neither key is there in a season without the feature, and the adapter must then behave exactly as before.
- **Trace:** the end record's `summons` list has `[frame, fighter's index or null, 'pokemon' or 'assist', number]` for everything that came out. `match_trace.wrong_summons(end, settings)` turns wrong ones into problems. Melee has no trace; `verify-replay.ts` does the same from the replay.

## Steps

The simplest game goes first to prove the rule from the database to the screen. Brawl is second because it is the first with Assist Trophies and with loading ahead.

| # | Step | Includes | Done when |
|---|---|---|---|
| S.1 | Melee trial | The code, the opening in the trace, a test script | The test below passes, and a replay plays back in step |
| S.2 | Brawl trial | Pokémon by team, then Assist Trophies by team | The test passes for both kinds, or we know which fallback applies |
| S.3 | Site, admin and API | Everything in the section above, for Melee and Brawl | A test season deals, swaps, claims, re-deals and locks correctly; both games play one full match from the site; the old item tests still pass |
| S.4 | Smash 64 and Remix | One hook for both games | The test passes in each |
| S.5 | Smash 4 (3DS) | Catalog, both kinds | The test passes |
| S.6 | Smash 4 (Wii U) | Catalog, both kinds | The test passes |
| S.7 | Ultimate | Catalog, both kinds, stage and pairing limits | The test passes, and each blocked character is listed with its stages |
| S.8 | Final look | One windowed battle at normal speed in each game, the guide, `game-parity.md` | Ryan has seen each game, and every cell has evidence |

S.4, S.5 and S.7 don't depend on each other. They can go in parallel, one branch each, with test battles in turn.

### The test for each game

Hidden, at full speed, with only Poké Balls (and Assist Trophies) on at the highest frequency, and different picks for each team:

1. At least 20 openings of each kind, with at least 5 by each team. **Every one is from the opener's team.**
2. The same battle without our code shows others coming out, which proves the code makes the difference.
3. Every Pokémon and Assist Trophy in the game's catalog comes out at least once across the test battles, without a freeze. The script forces them, so this isn't left to luck.
4. A knockout by one is credited to its opener.
5. Whether it hits its opener's partner with Team Attack on is written down.
6. The battle ends normally and the settings check finds nothing wrong.

## Risks

- **Freezes from a character that isn't loaded.** Most likely in Brawl, both Smash 4s and Ultimate. Test 3 is there for this.
- **Uneven luck.** A legendary against Goldeen is a real gap, and equal odds make rare ones common. Admins can leave some out, and fans can swap.
- **Whole-screen characters.** Nintendog covers the screen, Nightmare darkens it, Devil moves the stage's edges and Palkia flips the view. They could spoil the stream or our camera-based graphics.
- **More items at once.** Two more kinds in every match may leave fewer of the teams' own items.
- **CPUs may not use trophies well.** Each trial counts how often they do.

## Decisions (Ryan, December 22, 2026)

1. **Odds:** each of a team's picks is equally likely.
2. **Whole-screen characters** stay in. An admin can leave any out.
3. **A pick that can't appear on a stage (Ultimate):** a random unowned one comes out instead.
4. **Smash 64** is included, since it shares Remix's hook.

## Sources

- [doldecomp/melee](https://github.com/doldecomp/melee): `src/melee/it/it_279C.c`, `forward.h`
- [ssb-decomp-re](https://github.com/VetriTheRetri/ssb-decomp-re): `src/it/itcommon/itmball.c`, `itmain.c`, `itmanager.c`
- [smashremix](https://github.com/JSsixtyfour/smashremix): `src/Item.asm`
- [BrawlHeaders](https://github.com/Sammi-Husky/BrawlHeaders): `it_manager.h`, `it_create.h`, `gm_global_mode_melee.h`; [doldecomp/brawl](https://github.com/doldecomp/brawl): `sora_melee` symbols
- [skyline-smash](https://github.com/ultimate-research/skyline-smash): `src/lua_const.rs`
- SmashWiki: [Poké Ball](https://www.ssbwiki.com/Poke_Ball), [Assist Trophy](https://www.ssbwiki.com/Assist_Trophy), [Master Ball](https://www.ssbwiki.com/Master_Ball)

## Trophies that leave items (December 23, 2026)

Nothing off a match's item list appears (Ryan). Four of Ultimate's Assist Trophies leave items: Chef Kawasaki (Food; seen in a battle), Shovel Knight (Food, Maxim Tomato, Heart Container), Rodin (one of six weapons) and Rathalos (Smart Bomb, Bob-omb). One comes out only when everything it can leave is on the match's list; a team without another gets one of nobody's for that match. The table is `BRINGS` in `apps/api/src/seed/summons/index.ts` and `ultimate_catalog.py`. From SmashWiki's trophy table, read in full; no Pokémon of Ultimate was found to leave an item. In a match where no team owns trophies, the runner deals the allowed ones to the two sides, half each. The other games haven't been looked through (docs/game-parity.md).
