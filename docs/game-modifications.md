# Everything we change in each game

Written December 22, 2026 from the code on main at `3eca62d`, not only from the other documents. Where the two disagree the code wins, and the difference is listed [near the end](#where-the-code-and-other-documents-disagree). Changes that are only on other branches are in [Not in use yet](#not-in-use-yet).

**No disc or ROM image is ever changed.** Everything below happens in the running game's memory, in the emulator's settings and patches, or in a save file.

How to read it:

- Each game has a numbered list of what **changes the game** (M1, N1, B1...), then a short list of what we **only read**.
- "Always" means every match. Otherwise the season or match setting it depends on is named.
- "Proven" quotes a battle recorded in our documents. "No proof found" means no document says it was seen working. It doesn't mean it fails.
- Files are in `tools/runner/` unless a folder is given. `match_codes.py:283` means line 283 at that commit.
- Smash Remix and Project M are other people's mods. This lists what we do on top of them, not what the mods do.

## All changes at a glance

"Always", or the setting it depends on. A dash means we don't change it in that game.

| Change | Melee | Smash 64 | Remix | Brawl | Project M | Smash 4 Wii U | Smash 4 3DS | Ultimate |
|---|---|---|---|---|---|---|---|---|
| **Setting up the match** | | | | | | | | |
| Fighters and CPU levels put in for us | always | always | always | always | always | always | always | always |
| Each fighter in its team's color | always | always | always | always | always | always | always | always, but Miis keep their own |
| Handicap, home boost and chemistry as knockback | by handicap | by handicap | by handicap | by handicap | by handicap | by handicap | by handicap | by handicap |
| Stage, stocks, clock and Team Attack | always | always | always | always | always | always | always | always |
| Only listed items, no containers | always | always | always | always | always | always | always | always |
| Item frequency steps the game really has | 5 | 5 | 5 | 3 | 3 | 3 | 3 | 3 |
| Song | voted song | – | voted song | always | always | voted song | voted song | always |
| One against one: empty places | 2 fighters | 2 fighters | 2 fighters | 2 fighters | 2 fighters | 2 fighters | – | – |
| A new random number each match | league matches | always | always | – | – | – | – | – |
| **During the match** | | | | | | | | |
| An item can only be taken by its team | items with owners | items with owners | items with owners | items with owners | same code, unproven | items with owners | items with owners | items with owners |
| CPUs don't go after the other team's items | with owners | with owners | with owners | with owners | same code, unproven | – | with owners | with owners, unproven |
| Poké Balls bring out the team's own Pokémon | team Pokémon | team Pokémon | team Pokémon | team Pokémon | same code, on hold | team Pokémon | – | team Pokémon |
| Assist Trophies bring out the team's own | no such item | no such item | no such item | team assists | same code, on hold | team assists | – | team assists |
| Fighters who change form stay themselves | Zelda, Sheik | – | – | Zelda, Sheik, both Samuses | the same four | – | – | Pokémon Trainer, Pyra, Mythra |
| Eggs or Master Ball taken out | – | – | eggs, unless listed | – | – | Master Ball, with team Pokémon | – | Master Ball, with team Pokémon |
| Sudden death is never played | see [unknowns](#what-could-not-be-worked-out) | always | always | always | always | always | always | see [unknowns](#what-could-not-be-worked-out) |
| Markers and names over fighters | brighter | team color | team color | – | – | – | – | hidden |
| **Around the match** | | | | | | | | |
| Menus | a dummy match, then replaced | skipped | skipped | skipped | skipped | pressed by a virtual pad | pressed through the emulator | pressed by our plugin |
| After the last knockout | 8 s of victory screen if watched | closed | closed | closed | closed | 4 s of "GAME!" if watched | 4 s of "GAME!" if watched | closed at the results |
| Runs faster than normal | hidden runs | hidden runs | hidden runs | hidden runs | hidden runs | hidden runs | hidden runs | hidden runs |
| Save file | – | a copy for each worker | a copy for each worker | created on a new install | its own | the runner's own | the runner's own | rules rewritten for each match |

## The same in every game

**The knockback behind handicaps, home boost and chemistry.** All three end up as one number per fighter, from 1 to 9, with 5 as neutral. It can be a fraction: the home boost is 0.1875 of a step. Every game uses Melee's own table of knockback dealt and taken (`match_codes.py:28`), and a fraction moves between two steps by an even percentage (`match_codes.py:163`). The games' own handicap settings are not used, because they don't do the same thing. In Ultimate, for example, it only gives starting damage.

- Melee, Smash 64 and Remix store "dealt" and "taken" separately, so both are exact.
- In Brawl, Project M, both Smash 4s and Ultimate we only change what a fighter **takes**: its own "taken" times the **average** of its opponents' "dealt" (`ultimate_setup.py:186`). If two opponents have different handicaps, both hit that fighter equally hard.

**Items.** Containers (crates, barrels, capsules, eggs, party balls) are switched off everywhere and can't be chosen. Brawl, Project M, both Smash 4s and Ultimate only have low, medium and high, so "very low" plays as low and "very high" as high.

**Running it.** `background.py` starts each emulator. A match nobody watches runs on a hidden Windows desktop at lower priority (`background.py:30`). League, Quick and balance matches take turns, one emulator at a time (`background.py:22`). For a show, `tools/control/screen.py:179` keeps the window off screen through the menus, then places it without its border or menu bar. Smash 4 and Ultimate are launched 45 to 130 seconds early and wait in their menus (`tools/control/league.py:37`). None of this changes play.

## Melee

Slippi Dolphin with the NTSC 1.02 disc. The changes are Gecko codes: small patches the emulator puts in memory at boot. They are written into a new settings folder for each match (`match_codes.py:319`, called at `match.py:170`), so nothing carries over.

### Changes the game

- **M1. The match is filled in by us. Always.** The menus start a dummy match (two pads, Fox, Battlefield), and the code overwrites it with our fighters, CPU levels, teams, stage, stocks, clock, Team Attack, items and item frequency. *How:* code at `8016E744`, where the game sets a match up (`match_codes.py:172`, `:292`; menus `match.py:197`). *Proven:* every replay is compared with what was asked (`verify-replay.ts`).
- **M2. The right fighters are loaded. Always.** The game loads files while the menus are open, so a swapped fighter would hang the loading screen. *How:* codes at `80266BB4` and `8025BBBC` load ours and the stage (`match_codes.py:214`).
- **M3. Handicap as knockback. By handicap.** Each fighter's knockback dealt and taken is written into the match settings (`match_codes.py:186`, `:193`). The menus we skip normally do this. Melee's own handicap number is also set, to the whole step below, and only affects escape times. *Proven:* launch speeds changed by the intended ratio, even at 0.1875 of a step ([balance-testing.md](balance-testing.md)).
- **M4. Team costumes. Always.** Each fighter wears its red or blue costume from the game's own Team Battle table (`match_codes.py:65`, `:80`). The replay check compares them.
- **M5. Bright team colors for CPUs. Always.** The game washes out a CPU's damage display and gives it a faded "CP" marker. We give CPUs the full red or blue, and the bright P1 to P4 marker a person would get. *How:* three changed instructions, `8016089C`, `801608B8` and `802FC9FC` (`match_codes.py:60`).
- **M6. Team-only items. When items have owners.** A fighter can't pick up, catch or touch-use the other team's item, and a CPU doesn't go after it. An enemy item can still be knocked away and can still hurt anyone. *How:* codes at the six places where the game asks "can I have this item?" (five calls to `8026B1A4`, one to `8026BC68`) answer no for the wrong team (`match_codes.py:33`, `:229`). *Proven:* replays are checked for use by the wrong team.
- **M7. Team Pokémon. When teams have Pokémon.** A Poké Ball releases one of its opener's team's Pokémon, each equally likely. This replaces the game's own pick completely, the separate 1 in 251 roll for Mew and Celebi included. A ball nobody ever held draws a team at random. Ditto can't be chosen, because the game never releases it. *How:* code at `8027ACD0`, inside the function that opens a ball (`match_codes.py:49`, `:248`). *Proven:* 271 openings, 0 wrong, and all 28 knockouts by Pokémon went to the opener.
- **M8. Voted song. When fans voted one in.** Only 11 stages have two songs to choose from. *How:* code at `801C24F8` (`match_codes.py:86`, `:270`). Without a vote the game chooses between the two.
- **M9. Zelda and Sheik can't transform. Always.** Their down special does their neutral special instead, so CPUs use the neutral special more than they normally would. *How:* four entries of the move tables, such as `803C171C` (`match_codes.py:53`, `:303`). *Proven:* 14 transformations in a match with it off and 0 with it on, then none in 75 league and batch games.
- **M10. Empty places. With two fighters.** Places 3 and 4 are marked as nobody (`match_codes.py:62`, `:195`). *Proven:* one hidden battle.
- **M11. Random number. In every league match.** The seed is written to `804D5F90` (`match_codes.py:288`, `service.py:75`). A match can also wait a set number of frames on the character select, so none repeats (`match.py:211`).
- **M12. Nothing is drawn. Hidden runs only.** The drawing step is skipped during the match, which about doubles the speed. *How:* code at `801A5044` (`match_codes.py:309`). **It does change play slightly:** hit sparks use random numbers when drawn, so the same seed plays out differently from a watched match.
- **M13. Slippi's own codes. Always.** Slippi's emulator comes with its own set switched on, and we leave it on. It is made for tournament play, so our Melee isn't quite the original. From its code list (`Sys/GameSettings/GALE01r2.ini` in the emulator's folder):
  - Universal Controller Fix 0.84 (dash back, shield drop and similar).
  - Neutral starting positions, a freeze-glitch fix, less input lag, and all characters and stages unlocked.
  - No trophy or special messages, and no particles or reflections on Fountain of Dreams.
  - "Random Stage Music", next to the function where M8 picks a song.
  - The code that records replays, which we need.
  - libmelee, the library that drives the menus, adds one code of its own that reads the menus.
- **M14. Emulator settings. Always.** No pop-ups, on-screen text or FPS counter; sound only when watched; speed as asked; no graphics when hidden (`match.py:77`, `:141`). Shader files are kept between matches so the first seconds don't stutter (`match.py:97`). Each worker uses a copy of Slippi with its controller pipes renamed, so several can run at once (`match.py:45`).

The victory screen stays for 8 seconds when watched (`match.py:258`), then the emulator is closed.

### Only reads

Everything else comes from Slippi's replay file: stats, knockouts, item use, Pokémon and transformations (`verify-replay.ts`, `extract-stats.ts`, `live-stats.ts`).

## Smash 64

BizHawk 2.11.1 with the US ROM. A script inside the emulator (`ssb64/match.lua`) writes to memory. No menu is ever shown.

### Changes the game

- **N1. Straight into the battle. Always.** At the first screen change after boot, the script fills in the battle settings and switches the game to the VS battle: fighters, CPU levels, teams, stage, stocks, clock, Team Attack, items and frequency. *How:* writes to `0x800A4D08` (settings), `0x800A4ADF` (stage) and `0x800A4AD0` (screen) (`ssb64/match.lua:152`, `:249`). *Proven:* 20 of 20 unattended games, with settings read back.
- **N2. A stock match with a clock. When the match has a time limit.** Stock and time rules are switched on together (`ssb64_adapter.py:69`). *Proven:* a 3-minute battle ended on time.
- **N3. A new random number. Always.** Smash 64 boots with the same random number every time, so the same settings would replay the same match. We write a new one (`ssb64/match.lua:153`, `ssb64_adapter.py:70`).
- **N4. Team costumes and colors. Always.** Costumes come from the ROM's own table, and the marker over a fighter takes its team's color (`ssb64_adapter.py:147`, `ssb64/match.lua:175`). If a team has the same fighter twice, the second is darkened, as the game itself does (`ssb64_adapter.py:83`).
- **N5. Handicap as knockback. For fighters not at 5.** Rows 10 to 13 of the game's table are for the one-player mode. A VS battle doesn't use them, so each fighter gets one with its own numbers. *How:* changes in the table at `0x8012C830` (`n64_codes.py:22`, `:179`). *Proven:* 9 against 1 ended 6–0.
- **N6. Team-only items. When items have owners.** By hand, by touch, and for the CPUs' choice of item. A thrown item still hits everyone. *How:* our own code in unused memory at `0x807FF000`, reached from `0x801459D0`, `0x801363F0` and `0x800E5678` (`n64_codes.py:99`). *Proven:* 19 of 19 pickups by the owners, then 60 of 60 with every item on.
- **N7. Team Pokémon. When teams have Pokémon.** The ball releases one of its thrower's team's. This skips the game's own draw, with its Mew unlock and 1 in 151 chance. *How:* the two places that read "force this Pokémon", `0x8017CA64` and `0x8017CCD8` (`n64_codes.py:130`). *Proven:* 21 openings, 0 wrong.
- **N8. No sudden death. Always.** The script stops when the game switches to it, and the league decides a tie on damage (`ssb64/match.lua:267`). Nothing counts after time is up.
- **N9. No results screen. Always.** The emulator closes when the results would start (`ssb64/match.lua:274`).
- **N10. Empty places. With two fighters.** (`ssb64/match.lua:181`.) No proof found for Smash 64. Remix has played one.
- **N11. Emulator settings. Always.** 1440×1080 and normal speed when watched, 320×240 and unlimited speed when hidden, no on-screen messages (`ssb64_adapter.py:38`, `ssb64/match.lua:239`). Each worker has its own copy of BizHawk, so saves never mix (`ssb64_adapter.py:173`).

Each stage has one song, so there is nothing to choose.

### Only reads

Stocks, damage, knockouts per opponent, self-destructs, held items, the Starman timer, what a hit came from, how a fighter left the stage, which items appeared and which Pokémon came out. A match fails its check if an item that wasn't listed appears.

## Smash Remix

Remix 2.0.1, a mod of Smash 64 with more fighters, stages and items. **N1 to N11 all apply**, with Remix's own costume table (`ssb64_adapter.py:390`). *Proven here:* 23 of 23 pickups by the owners, then 45 of 45; 9 against 1 ended 6–0; 38 Poké Balls opened in two battles, 0 wrong; one battle of one against one.

### Changes the game, on top of Smash 64's

- **R1. All of Remix's gameplay settings are written every match. Always.** They go to Remix's own defaults, so a setting left over in its menus or save can't reach a league match. *How:* memory writes from the list at `ssb64_adapter.py:344`. In play:
  - **On:** Improved AI (so CPUs don't play as they do in Smash 64) and Neutral Spawns.
  - **Off or normal:** stage hazards, and every mechanic Remix can change, such as hitstun, hitlag, DI, air dodging, tripping, rage, perfect shields and parries.
- **R2. Containers are off. Always.** This is the one gameplay setting where we leave Remix's defaults: with any item on, Remix also switches crates, barrels, capsules and eggs on (`ssb64_adapter.py:334`, `:373`).
- **R3. Remix's extra items. When listed.** Twelve use spare bits of the item switch. The Stopwatch has a switch of its own that is **on** in Remix's ROM, so we write it off unless it is listed (`ssb64_adapter.py:335`, `:394`, `:419`). It got into a test match before this was found.
- **R4. Chansey and Clefairy lay no eggs. Unless eggs are listed.** Remix keeps the egg switch on even with containers off, so Chansey would lay eggs nobody asked for. *How:* one test changed at `0x8018124C` (`n64_codes.py:170`, `ssb64_adapter.py:414`).
- **R5. Voted song. When fans voted one in.** The song goes in every slot of its stage, so each of Remix's own picks lands on it (`ssb64_adapter.py:399`). Without a vote Remix picks from the stage's songs. Its "Random Music" option is off, so a stage only plays its own.

### Only reads

As Smash 64, plus the song that played.

## Brawl

Dolphin 2609b with the US disc, revision 2. The runner writes to Dolphin's memory from outside.

### Changes the game

- **B1. Straight to VS mode. Always.** The names of the title screen and VS mode are swapped for a moment, so the game boots into VS mode, and then put back. The Wii Remote safety screen is moved on, and the character and stage selects are ended for us (`brawl_adapter.py:209`, `:218`, `:570`, `:593`).
- **B2. The match is filled in by us. Always.** Fighters, CPU levels, teams, stage, stocks, clock, Team Attack, items and frequency. They are written repeatedly until the battle loads and for 3 seconds of the countdown (`brawl_adapter.py:233`, `:290`, `:597`, `:618`). Fighters and stages that a new save hasn't unlocked load fine. *Proven:* settings are read back in every battle.
- **B3. Team costumes. Always.** From the character select's own table at `0x80455458` (`brawl_adapter.py:273`).
- **B4. Handicap as knockback taken. By handicap.** *How:* each player's damage reaction multiplier, `+0x38` (`brawl_adapter.py:261`). *Proven:* 9 against 1 ended 6–0.
- **B5. Song. Always.** The voted song, or one drawn by the game's own odds. Without this every match played one of Battlefield's songs, because the game draws before we set the stage (`brawl_adapter.py:93`, `:247`).
- **B6. Zelda, Sheik, Samus and Zero Suit Samus stay themselves. Always.** The game still runs its form change, but is asked for the form the fighter already has. **Side effect: Zero Suit Samus's Final Smash plays its animation without the suit's attack.** Ryan watched it and chose this. Giga Bowser and Wario-Man still work. *How:* five places in the fighters' code, just before their calls to `0x80816AF0` (`brawl_adapter.py:63`, `:363`). *Proven:* a hidden 3-stock battle with all four, no form changes.
- **B7. Team-only items. When items have owners.** By hand, by touch, and for the CPUs' choice of item. *How:* our own code in free memory at `0x80002340`, reached from three places in the fight module (`brawl_codes.py:53`, `brawl_adapter.py:346`). *Proven:* 7 of 7, 15 of 15 and 71 of 71 pickups by the owners.
- **B8. Team Pokémon and Assist Trophies. When teams have them.** The ball or trophy brings out its opener's team's own. The game loads one Assist Trophy character ahead. We need two, one for each team, so the second goes in memory that Brawl keeps for online play. An Assist Trophy can wait up to 3 seconds for its character, and then another is drawn. *How:* `brawl_codes.py:63`, `:70`, `:79`, `:281`. *Proven:* 38 openings, 0 wrong.
- **B9. All Pokémon and assists on. When those items are on and teams have none of their own.** (`brawl_adapter.py:101`.)
- **B10. No sudden death. Always.** When both teams go to 300% after time runs out, the runner ends the match and the league decides on damage (`brawl_adapter.py:682`). The results screen isn't shown either.
- **B11. Empty places. With two fighters.** Copied from a place the game itself leaves empty (`brawl_adapter.py:265`). *Proven:* one battle, with 13 openings.
- **B12. A save file. On a new install only.** The game asks to create one, and we press A (`brawl_adapter.py:226`, `:576`).
- **B13. Emulator settings. Always.** Three times the Wii's resolution with sound when watched; no picture or sound when hidden, and unlimited speed for fast runs (`brawl_adapter.py:116`).

### Only reads

Damage, stocks, knockouts per opponent, self-destructs, held items, how a fighter left, the song. More pieces of our code only write down which items were used or attached and what balls released (`brawl_codes.py:56`, `:76`).

## Project M

Project M 3.6 on the same Dolphin and the unmodified Brawl disc, with its own save. **B1 to B13 all run here too**, with the same code. Little of it is proven: in the battles run so far no fighter took any damage. The likely cause is our own start-up patch, and its fix is in [Not in use yet](#not-in-use-yet). Project M seasons are on hold. *Seen in one match:* fighters, levels, teams, stage, stocks and items read back as asked.

### Changes the game, on top of Brawl's

- **P1. Started without its launcher. Always.** Project M's code list is loaded before the game's first instruction. *How:* a Riivolution patch that puts Dolphin's own code runner at `0x80001800` and Project M's list at `0x80570000`, with a jump at `0x80200984` and the four small changes the release asks for (`projectm_files.py:43`, `:66`, `:78`).
- **P2. One memory area made smaller. Always.** Project M moves memory from one area to another, but too late for this way of starting, so we set the first area ourselves (`0x804218EC`, `projectm_files.py:53`). This is the patch thought to be incomplete.
- **P3. No alternate stages. Always.** Project M loads an alternate stage if a button is held on the stage select. We skip that screen, so it read leftover memory and picked one at random. The test is switched off in our copy of the list (`projectm_files.py:48`, `:56`). No proof found.
- **P4. A developer's code left out. Always.** It is for sending codes over a USB cable (`projectm_files.py:46`).
- **P5. The SD card can't be written to. Always.** So no match changes the next one (`projectm_files.py:107`).

### Only reads

As Brawl.

## Smash 4 for Wii U

Cemu 2.6 with the base game (no update or DLC). The runner presses the menus with a virtual controller, writes some choices to memory, and gives Cemu a small patch before each launch.

### Changes the game

- **W1. Menus pressed for us. Always.** Title, CPU plates, Team Battle, the whole Rules screen (stocks, clock, Team Attack, items one by one, frequency) and the stage (`sm4sh_setup.py:145`, `:223`, `:252`, `:293`, `:380`). A failed start is tried up to three times (`sm4sh_adapter.py:217`). *Proven:* the battle's rules and items are read back.
- **W2. Fighters, levels, teams and costumes written to the character select. Always.** At `0x104323F0` (`sm4sh_setup.py:234`). Smash 4 has no team costumes of its own, so we chose each fighter's reddest and bluest one (`sm4sh_catalog.py:58`).
- **W3. Handicap as knockback taken. By handicap.** The game puts the number back to 1 each time a fighter returns, so the runner checks it about 30 times a second and writes it again. *How:* `+0xD4` of the damage module (`sm4sh_adapter.py:356`). *Proven:* 9 against 1 won with 3 stocks to 0.
- **W4. Team-only items. When items have owners.** Hands and bodies don't touch the other team's items, and taking one is refused. Mines, bumpers and peels still work on everyone. *How:* patches at `0x02986A14` and `0x029D079C` (`sm4sh_codes.py:40`, `:359`). *Proven:* 8 of 8 pickups by the owners, with 3,632 reaches refused. **CPUs aren't told to leave those items alone**, unlike in the other games, so they may walk up to one and grab at nothing.
- **W5. A team's Smash Ball ignores the other team's hits. Only if the Smash Ball has an owner**, which it doesn't in standard seasons. *How:* `0x029AD6CC` and `0x029AD8B0` (`sm4sh_codes.py:41`).
- **W6. Team Pokémon and Assist Trophies. When teams have them.** All the teams' picks are loaded at the start and kept, and the opener's team decides. The Master Ball isn't allowed with team Pokémon. *How:* patches at `0x026A4650`, `0x026A4790`, `0x026A47BC`, `0x02DA035C` and `0x02DC192C` (`sm4sh_codes.py:68`, `:198`; `sm4sh_adapter.py:212`). *Proven:* 35 openings, then 17 and 16 more together with team items, 0 wrong.
- **W7. Voted song. When fans voted one in.** Every other song of the stage gets odds of zero (`sm4sh_music.py:47`). Without a vote the game draws.
- **W8. No sudden death and no results. Always.** The match ends for us at the last stock or on time. If watched, the picture stays 4 seconds for "GAME!" (`sm4sh_adapter.py:47`, `:484`).
- **W9. Empty places. With two fighters.** (`sm4sh_setup.py:223`.) No proof found.
- **W10. Faster than normal. Hidden fast runs only.** Cemu ties the game to the screen's rate, so we write 240 instead of 60 in Cemu's own memory once the battle starts (`sm4sh_adapter.py:51`, `:237`). It reached about 105 to 110 frames a second.
- **W11. Emulator settings. Always.** No notices over the game, no second screen, sound only when watched (`sm4sh_adapter.py:73`).

**The game itself keeps some items off some stages**, such as the Bumper on Delfino Plaza. We allow that and record it (`sm4sh_setup.py:88`).

### Only reads

Damage, falls, stocks, knockouts, last hit and angle, positions, the clock, the song. The patch also notes every item taken or worn (`0x029D0B0C`, `0x029D38BC`) and what each ball released. It is installed in every match, even with no team items.

## Smash 4 for 3DS

Azahar 2127.1.1 with the base game. The runner reads, writes and presses buttons through the emulator's own scripting port.

### Changes the game

- **D1. Menus pressed for us. Always.** Title, CPU plates and the stage (`sm4sh3ds_setup.py:151`, `:167`, `:293`).
- **D2. Fighters, levels and teams written to the character select. Always.** At `0xCA9F08`. Player 1 is turned from a person into a CPU (`sm4sh3ds_setup.py:184`).
- **D3. Team costumes. Always.** Our choice of reddest and bluest, written last because the game resets them (`sm4sh3ds_setup.py:194`, `sm4sh3ds_catalog.py:26`).
- **D4. Rules and items written directly. Always.** Stocks, clock, Team Attack, frequency and item switch, at `0xCAA620` and `0xCA75C8` (`sm4sh3ds_setup.py:200`). *Proven:* they are read back, and a battle with the wrong items or time is stopped.
- **D5. Part minutes on the clock. When the time isn't whole minutes.** The rules only take whole ones, so the exact time goes in while the battle loads (`sm4sh3ds_setup.py:319`). *Proven:* a 1:30 battle ended on time.
- **D6. Handicap as knockback taken. By handicap.** The game sometimes resets it during a battle, and the cause isn't known. The runner puts it back and records when (`sm4sh3ds_adapter.py:179`, `:187`). *Proven:* 9 against 1 ended 6–0.
- **D7. Team-only items. When items have owners.** By hand, by standing on them, by touch, and for the CPUs' choice. *How:* our own code in unused memory at `0xB61140`, reached from six places (`sm4sh3ds_codes.py:30`, `:302`). *Proven:* 21 of 21 and 32 of 32 pickups by the owners.
- **D8. Voted song. When fans voted one in.** As W7 (`sm4sh3ds_adapter.py:212`).
- **D9. No sudden death and no results. Always.** As W8 (`sm4sh3ds_adapter.py:295`).
- **D10. Emulator settings. Always.** Top screen only at three times the resolution, unlimited speed for hidden fast runs, its own save folder (`azahar.py:29`, `:41`).

Team Pokémon and Assist Trophies are not in use here yet. This game only starts with four fighters.

### Only reads

Damage, stocks, falls, the clock, the song. Four more pieces of our code write down pickups, launches and how a fighter left. They go in for every match.

## Ultimate

Eden with version 13.0.5. Our own plugin runs inside the game (`ultimate/plugin/src/`), loaded by Skyline, a mod loader. The runner talks to it through two files. It does nothing on any other game version (`lib.rs:815`).

### Changes the game

- **U1. The save file's rules are rewritten before every launch. Always.** Stocks, clock, Team Attack, frequency and item list go into the ruleset that was used last. The same write sets no spirits and the game's own handicap off. The Final Smash Meter (byte +0x1F, `rule_charge_final` in the game's code) is on only when a match asks for it (`final_smash_meter`, trait matches since December 23, 2026), and is then also read back from the running battle (`ultimate_rules.py:27`, `:58`, `:69`). The first original is kept as `system_data.before-league.bin`. *Proven:* compared again once the battle is on. When the trait tests play several matches in one launch, the plugin changes these rules in the running game before the next match (`t+530559c`, the battle's own copy at `t+530a974`; `t+` counts from the start of the game's code, which moves every launch). *Not proven yet:* a whole second match played that way.
- **U2. Menus pressed by the plugin. Always.** It picks a random stage and random fighters, which U3 and U4 replace (`lib.rs:439`, `ultimate_setup.py:273`).
- **U3. Fighters, costumes and CPU levels forced. Always.** *How:* the fighter record is changed as the game fills it and again as the match copies it, `0x1a0d540` and `0x17989e8` (`lib.rs:501`). Pyra and Mythra need the exact keys the game uses for their shared place (`ultimate_setup.py:69`). Each fighter goes on a place whose color is its team's (`ultimate_setup.py:215`). Costumes are our choice of red and blue (`ultimate_costumes.py:9`). *Proven:* fighters and stocks are read back in every battle, and each card's CPU level before it. The trait tests also read how strong the battle's CPU is, at `+0x79` of a player's block: 0, 15, 21, 31, 42, 48, 60, 75 and 100 for levels 1 to 9. A wrong one doesn't count.
- **U4. Stage swapped as it loads. Always.** Three places: `0x25f7c80`, `0x25fca94` and `0x178a9c0` (`lib.rs:552`). The stage that loaded must match.
- **U5. Mii fighters. When one plays.** Ten Miis were made by hand in the runner's save. The plugin copies the right one into the match, or the loading screen never ends (`ultimate_setup.py:86`, `lib.rs:526`). They keep their own costume on either team. *Proven:* three battles covered all ten.
- **U6. Song. Always.** The voted song, or one drawn by the game's odds. Otherwise the random stage's song from U2 would play (`tell` in `ultimate_setup.py`, `music.rs:26`). When the menus' random stage is the very stage asked for, the game skips the step in which we set the song and plays its own choice: 1 battle in 77 (December 23, 2026). The runner sees it on the character select and goes back for another draw (`same_stage`), about 12 seconds.
- **U7. Handicap as knockback taken. By handicap.** Set every frame through the game's own multiplier (`lib.rs:748`). A fighter that is paid to be launched further (`launched`, docs/manager-mode.md, Payments) has it in the same number; no battle has shown that yet. *Proven:* at 9 against 1 the weak side was knocked out at 1% to 23%, while a strong fighter was still in at 110%.
- **U8. Pokémon Trainer, Pyra and Mythra can't swap. Always.** Their **down special is stopped on its first frame**, so in effect they have none (`lib.rs:740`).
- **U9. The Trainer's Pokémon stays after a knockout. Always.** The game would send the next one, and we send the same one again (`0x34cec44`, `lib.rs:591`). *Proven:* all three lost stocks and came back as themselves.
- **U10. Team-only items. When items have owners.** By hand, use, wearing and touch, and for the CPUs' choice. *How:* seven places from `0x4708b0` to `0x2df014` (`parity.rs:22`, `:130`). *Proven:* 52 of 52 pickups by the owners. The CPU part hasn't been seen working. Not covered: an item pocketed by Villager or Isabelle, or swallowed by Kirby or King Dedede. *What characters and Sandbag drop needs no change:* Sandbag (Food 75%, anything 25%), Chef Kawasaki (Food), Rodin (Drill, Ray Gun, Super Scope, Steel Diver, Beam Sword, Ore Club), Shovel Knight (Food, Maxim Tomato, Heart Container) and Rathalos (Smart Bomb, Bob-omb) draw through `0x15bcde0`, which skips every item the match has off (`0x160c340` copies the item switch). With none of them on, nothing drops. A drop that belongs to a team can only be taken by that team. Read from the code and the game's files on December 23, 2026, not yet seen in a battle.
  - **Timer and Lightning keep to teams by themselves.** Both draw one of three outcomes. When Timer slows the others (`0x666770`) or Lightning shrinks or grows them (`0x67c380`), the taker's teammates are skipped, whatever Team Attack says. Either can also hit the taker instead. Timer's third outcome calls a function that seems to slow everyone, teammates too (`0x67d580`, not read through). Read from the code, not yet seen in a battle.
  - **The check for items off the list** (`ultimate_setup.unlisted`): every kind that appears is compared with the match's list, with traits' items and what Peach, Daisy, Diddy Kong and an empty Banana Gun make allowed. Missing until December 23, 2026.
- **U11. Team Pokémon and Assist Trophies. When teams have them.** The opener's team decides. **Balls and trophies should appear less often than normal**: a new one only comes when both teams' picks are loaded and none of that kind is out. A pick the game won't let out for 15 seconds is replaced by one neither team has. The Master Ball is off when teams have Pokémon. *How:* six places (`summons.rs:27`, `:336`; `ultimate_rules.py:61`). *Proven:* 11 openings, 0 wrong. A battle with team items, Pokémon and Assist Trophies all together is still to come.
- **U12. No markers or names over fighters or Assist Trophies. Always.** Three places: `0x62a960`, `0x62ac30` and `0x15b9df0` (`parity.rs:37`, `:211`). No proof found: a look at it was still in line when this was written.
- **U13. Emulator settings. Always.** Airplane mode on (Eden crashes with plugins otherwise), docked at 1080p, no speed limit for hidden fast runs, never paused in the background (`ultimate_eden.py:78`). A crash in the first seconds is started again, up to three tries (`ultimate_adapter.py:76`).
- **U14. Spirits, starting percent and fewer stocks. When a match asks for them.** *How:* the plugin writes each fighter's spirits and stocks into the game's own player blocks as the battle loads (`0x14d91a0`, `0x14e58f0`, `0x156f9c0`), and adds the starting percent at each new stock (`spirits.rs`). An item a spirit gives can only be picked up by that fighter's team (`parity.rs`). *Proven:* in three 3v3 battles all six CPUs held what was asked, damage followed the level, and starting percent came back after every lost stock. One fighter began with 2 stocks of 3. The fourth and fifth support go straight into the fighter's own places for effects (`0x25d15c8`), because the block has room for three. *Proven:* in two 3v3 battles on December 23, 2026, the fourth healed and the fifth gave its starting damage. "Personal" effects (jump, speed and weight, weaknesses, single kinds of attacks) are skipped by the game in those places, so a hook at `0x6f3214` (`on_strengths`) gives each to the game's own function for them (`0x77cc90`). *Proven:* with mod 0f9731e6979b on December 23, 2026, the numbers read from the fighters were exactly the game's own, and none were left in a second match of the same launch. The rest is in [ultimate-spirits.md](ultimate-spirits.md).
- **U15. Player 2's fighter when a launch plays more than one match. Trait tests only.** The game brings player 2 back from its own record, and after a Mii, Pyra or Mythra that place never takes another fighter. So the runner gives the place to a teammate (`ultimate_setup.py`, `ports_for`). Since the runner fills the players' records itself (U17) a place takes any fighter again.
- **U16. The victory screen keeps its own stage. Always.** The game loads stage 310 for it in the battle's scene, and our stage choice used to replace that too. On Coliseum the game then crashed 0.8 seconds after the result, because that stage reads a list only a battle fills (`0x284d490`). *How:* `set_stage` in `lib.rs` leaves 310 alone. *Proven* with a command that does the same: on Coliseum, 4 of 4 fights with our stage there crashed, one of them without any traits, and the same fights without it got through (December 23, 2026). To find such a spot again: with a file `sd:/fantasy/throws`, the plugin logs where the game throws an error (`throws.rs`). Normal matches never have it.
- **U17. The players' records are filled before the fighter screen opens. Trait tests only for now.** *How:* the game keeps two records of each player (`RECORDS` in `ultimate_setup.py`), and the screen fills its cards from them. The runner writes a random CPU with its team and level there on the stage screen, and the mod then picks the asked fighters on that visit. It also frees a place that a Mii, Pyra or Mythra held. For another match in the same launch the rules are written to the menus' copy and the battle's (`ultimate_rules.change`). *Seen* on December 23, 2026: six fights in one launch, all with their own fighters, teams and rules, the next battle 24 to 26 seconds after the last victory screen. The first start of a launch still opens the fighter screen twice, because turning team battle on deals the teams in turns. The records can be found again by looking for eight entries that start with the numbers 1 to 8, 0x1C8 or 0x240 bytes apart. The plugin's `wait <frames>` command answers after that many frames, so menu pauses follow the game and not the clock.
- **U18. The starting percent is given on the frame the battle begins.** Before December 23, 2026 it was given while a fighter loaded, and the entrance put it back to 0 for some: 25 of 53 fighters in the first 17 trait matches had none on their first stock. Later stocks were right. *How:* `start_percent` in `spirits.rs`. The runner reads every percent and the song just after (`_check_beginning`). If one differs, a trait test ends and doesn't count; every other match plays on, and the admin sees it on the Runner page. League matches with a starting percent have the fault until the next app build. The percent shows one frame after the start, so the runner reads it then. *Seen* in one trait match so far, on every stock of the one fighter that was dealt a percent.
- **U19. Negative traits of our own. Only for a fighter that has one; all still off on the site.** *How:* the runner sends each number from its table (`tools/runner/ultimate_weaknesses.json`), and the plugin changes that fighter's strengths, damage, jumps, items, size or computer player (`weak.rs`). Method and list: [negative-traits.md](negative-traits.md). *Proven:* 29 of them on December 23, 2026, with nothing left over in the next match. The rest wait for another battle. The traits from 10601 (not proven yet) also hold moves back with the game's own mark for it (`0x4e4c90`), turn a fighter as it attacks, choose the target of opposing computers, heal whoever hits it, fill a meter, and hand what comes out of its balls to an opponent ([negative-traits.md](negative-traits.md)).
- **U20. Computer players never choose a move they can't do. Always, for whatever is held back.** Ryan, December 23, 2026. Blocked moves (U19, shields for Hothead, and No Double Jump's jump while in the air) and the swaps of U8 are left out before the computer picks, so it picks among the rest. People's fighters are not touched. *How* (`mind.rs`), in the game's own computer: `0x2f12a0` is asked about every move before it is weighed, and `0x2ef000` turns a script's wish into the move that starts, where 0 is the game's own "none". `0x34b310` works out what the computer believes about each fighter; its bits for can't hold the ledge, air dodge, attack, use specials, jump and shield (0x58, bits 4 and 10 to 14) are set, and its moving and coming back go by them. `0x358c20` says whether an up special is left. Last, `0x2da180` is one computer's whole frame: presses its moving code makes without choosing a move are taken back before the controls read them (buttons at `[ai+8]+0xc`, stick at `+0x10`). *Proof:* `docs/negative-traits.md`, "Computers that know".

This game only starts with four fighters. The plugin also has a few commands for testing, such as `redirect` and `minone` (`lib.rs:282`, `:317`). The runner never sends them.

### Only reads

Fighters, stocks, damage, knockouts, who hit whom (`0x67a7b0`), how a fighter left, which items appeared and were taken, the song file, and which screen is showing.

## Not in use yet

| Branch | What it changes | State |
|---|---|---|
| `no-markers` (`08cefde`) | No "CP" markers over fighters in Melee (`802FCAA4`), Smash 64 and Remix (`0x80111A3C`), Brawl and Project M (`0x800E519C`), Smash 4 Wii U (`0x02703AFC`) and 3DS (`0x4E9CF8`). In both Smash 4s, none over Assist Trophies either. Replaces the bright marker in M5 | Its document says checked in Melee, Smash 64, Remix, Brawl and 3DS, not in Wii U or Ultimate. Ultimate's part is already on main (U12) |
| `summons-3ds-release` (`5427a04`) and `summons-sm4sh3ds` (`7fcf531`) | Team Pokémon and Assist Trophies on 3DS, at `0x7AD438` and `0x73E904`. The second branch also starts loading a pick when its ball is picked up (`0x65DDF8`). If the game refuses to load the team's pick, **the one already in the ball comes out** | One short battle passed. Waits for one more. Both also hide the 3DS markers |
| `summons-brawl` (`407ef89`) | Project M's start-up fix: a second memory area (`0x8042190C`) grows by what P2 takes from the first | Not proven in a battle |
| `eight-player` (`8093af0`) | Nothing in play. The Wii U runner can tell who opened a ball in places 5 to 8, and the scoreboard fits four fighters a side | Reading and website only |

## Tried and removed

- **Melee handicaps that did nothing.** Before December 18 the runner set only the handicap number, which affects escape times. All 15 sets of the first test season ran without handicaps (fixed in `e42ae84`).
- **Brawl's form lock, two earlier versions.** Skipping the change froze Zero Suit Samus after her Final Smash. Letting her change and then changing her back left her without animations (`f63f916`, `aee5185`, `6376b57`).
- **Ultimate: a first try at stopping CPUs from chasing items** hooked the list of stage hazards by mistake (`331a042`). U10 uses another place.
- **Bigger boosts.** The home boost was a quarter step before it became 0.1875. Full chemistry was a full step plus a CPU level, and is now a quarter step with no level.
- **Melee's FPS counter** is gone (`0f858c6`).

## Where the code and other documents disagree

- [game-parity.md](game-parity.md) says Ultimate has markers in team colors. The plugin on main hides them (U12).
- game-parity.md says "Red costumes" and "Blue costumes" on the scoreboard is untrue in all seven games. The table on the same page says fighters wear team costumes, and the code does that. Ultimate's Miis are the exception.
- game-parity.md says Brawl shows Battlefield's song on another stage. Fixed since (B5).
- [multi-game-plan.md](multi-game-plan.md) (G.1) says Smash 64 stock battles have no time limit. They do now (N2).
- multi-game-plan.md (G.1b) leaves Remix's eggs to a check after the match. R4 now stops Chansey and Clefairy from laying them.
- multi-game-plan.md (G.7) says Project M is not merged. It is on main.
- The note at the top of `sm4sh3ds_setup.py` can read as if nothing is patched on 3DS. That is true of the setup, but the battle gets our code (D7).

**Eggs differ between games.** In Remix, Chansey lays none unless eggs are listed. In Melee she still does, and the replay check allows it (`verify-replay.ts`).

## What could not be worked out

- **Sudden death in Melee.** The other games stop before it. Melee's runner allows time for one (`match.py:228`). Whether it is played on screen after a tie, and whether its 300% could reach the damage that decides the tie, needs a tied match to check.
- **Sudden death in Ultimate, on screen.** The count no longer reaches it: it ends on the frame where the game's own "go" turns off, which is when time runs out or the last knockout happens (`_follow` in `ultimate_adapter.py`). In all nine recordings kept by December 23, 2026 it turned off once, 112 to 116 frames before the result. Hits in those last two seconds were counted before and no longer are. On level stocks the match ends there, by time, and the lower damage wins. Tested with made-up frames; a real tie is still to be played.
- **What Slippi's codes do in our matches.** M13 comes from the names in Slippi's list. Nobody has recorded whether the neutral starting positions or "Random Stage Music" change our 2 v 2 matches. Slippi's codes for online play are also switched on, and what they do offline wasn't checked.
- **A team-owned Smash Ball outside the Wii U game.** Only that game has a rule for who may break it. I found none in Brawl, 3DS or Ultimate. It only matters if a season gives the Smash Ball to a team.
- **Why the 3DS game drops handicaps** during a battle (D6).
- **Some bytes of Ultimate's ruleset** (`ultimate_rules.py:27`) were copied from one set up by hand. What each byte means isn't written down. One is settled by a recording: stage hazards are on (docs/stage-pages.md).
- **Whether Wii U CPUs waste time on items they can't take** (W4). The 3,632 refused reaches suggest it, but it hasn't been measured.
