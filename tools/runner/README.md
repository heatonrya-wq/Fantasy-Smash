# Melee runner

Plays automated CPU doubles on Melee NTSC 1.02 through Slippi Dolphin. Every emulator starts on a hidden Windows desktop at low priority, so it cannot open a window or take keyboard or mouse focus. It closes if the runner stops. Run one emulator at a time, because Slippi uses fixed controller pipe names on Windows.

## Smash 64 trace checks

Run `py -3 tools/runner/audit_ssb64.py --timeline MATCH_FOLDER` from the repository root on a finished Smash 64 match. Pass multiple folders to check a batch. Each folder must contain the original `ssb64.raw.jsonl` and `Game.trace.jsonl`. A failed check returns a nonzero exit code.

The checker compares requested settings with BizHawk's memory readback, then compares each trace sample with the game's stocks, percentages and cumulative KO and self-destruct counters. It also requires the results scene. For video review, align the first battle sample with the recording and check each listed loss against the HUD. Ports are numbered 1 to 4. Each row shows the frame, victim, credited player or SD, and stocks after that frame. Simultaneous losses share the same final stock counts.

On December 20, 2026, the first nine finished G.1 batch matches (folders 0 through 8) passed with 51 stock losses. Seven tests passed with `py -3 -m unittest discover -s tools/runner -p test_audit_ssb64.py`. Video agreement, actual item spawns and the rest of the unattended batch still require separate verification.

## Files

| File | Purpose |
| --- | --- |
| `adapter.py` | The game interface: `launch`, `setup_match`, `wait_for_end`, `extract_stats`, `verify`, `close` |
| `stage_songs.py`, `*_songs.py` | Each stage's own songs from the games' data, and the pick of a voted or drawn one. An adapter's `played_song` reports the song the game played. See docs/music-votes.md |
| `turn.py` | One heavy job at a time across every agent (a development battle, a build or a full test set), with room for one light job beside it (`--light`). Short jobs go first. Waits in line, runs the command and closes everything it started |
| `melee_adapter.py` | Melee behind that interface. Pins the disc image by SHA-256 |
| `service.py` | The runner: claims sets from the API, plays them, checks and uploads each replay |
| `match.py` | Plays one match from a JSON description and saves the replay |
| `match_codes.py` | Turns a description into Gecko codes |
| `run_set.py` | Plays a best-of-N set and resumes after crashes |
| `background.py` | Hidden, low-priority launching |
| `verify-replay.ts` | Compares a replay with the description it came from |
| `extract-stats.ts` | Prints a replay's normalized result, using the API's parser |
| `raw_stats.py`, `compare_stats.py` | Independent stats from raw replay bytes, and a comparison with the API's parser |
| `batch.py` | Simulation batches for balance testing: plan, run (resumable), report, and home/level effects in season games |
| `transform_soak.py` | Plays many Zelda and Sheik matches and checks for transformations |
| `brawl_adapter.py` | Brawl (RSBE01 rev 2) in Dolphin 2609b: boots straight to a configured VS battle, locks Zelda/Sheik and Samus/Zero Suit Samus forms, traces stocks, damage and KO credit from memory. See docs/multi-game-plan.md, G.2 |
| `brawl_codes.py`, `brawl_items.py` | Brawl's team-only items: the small patch written into the running game, and the item kind behind each item switch |
| `n64_codes.py`, `ssb64/match.lua` | Smash 64 and Remix: team-only items, a team's own Pokémon and handicaps as changes to the running game, and the BizHawk script that sets up and follows a battle |
| `brawl_faces.py` | Makes the website's Brawl fighter pictures, from the disc's damage-display portraits, and the three Project M draws itself |
| `stock_icon_faces.py` | Makes the website's Smash 64 fighter pictures and 10 of Remix's, from SmashWiki's copies of the stock icons (docs/fighter-icon-sources.md) |
| `mii_costume_faces.py` | Makes the website's Cuphead and Doom Slayer pictures, from Ultimate's costume menu |
| `export_brawl_catalog.py` | Writes the website's Brawl catalog (`apps/api/src/seed/brawlCatalog.ts`) from `games.py` |
| `projectm_adapter.py`, `projectm_files.py` | Project M 3.6+mf on the Brawl disc in Dolphin 2609b, started without its launcher and otherwise played by the Brawl adapter. Unpack the release once with `projectm_files.py PATH_TO_ZIP`. See docs/multi-game-plan.md, G.7 |
| `export_projectm_catalog.py`, `test_projectm.py` | Project M's website catalog, and its tests that need no emulator |
| `dolphin_memory.py` | Reads and writes a running Dolphin's emulated memory from outside |
| `sm4sh_adapter.py` | Smash 4 for Wii U (USA, base game v16) in Cemu 2.6: setup through the game's menus and memory, traces stocks, damage and KO credit from memory. See docs/multi-game-plan.md, G.3 |
| `sm4sh_setup.py` | Smash 4's match setup: boot to the character select, four CPU blocks written, rules and items by pad, stage by the stage select's cursor, read-back of the battle's players and rules |
| `sm4sh_codes.py` | Smash 4 (Wii U)'s own code changes, as a Cemu graphic pack written before each match: team-only items, teams' own Pokémon and Assist Trophies, and a note of every item taken or opened |
| `sm4sh_catalog.py`, `export_sm4sh_catalog.py` | Smash 4's fighter kinds, stage and item IDs, menu layouts, the 39-fighter league pool, and the website copy |
| `sm4sh_faces.py` | Makes the website's Smash 4 fighter pictures, from the game image's damage-display portraits |
| `cemu_memory.py`, `cemu_pad.py` | Reads and writes a running Cemu's Wii U memory from outside; a DSU virtual controller Cemu reads without window focus |
| `test_sm4sh.py` | Smash 4 tests that need no emulator |
| `sm4sh3ds_adapter.py` | Smash 4 for 3DS (USA Rev 11, decrypted .3ds) in Azahar 2127.1.1: setup through the menus, touch screen and memory, traces stocks, damage and KO credit from each fighter's stats object. See docs/multi-game-plan.md, G.4 |
| `sm4sh3ds_setup.py` | Smash 4 for 3DS match setup: boot to the character select, CPUs by touch, blocks and rules written, stage by the stage select's cursor, read-back of the battle's rules and items |
| `sm4sh3ds_catalog.py`, `export_sm4sh3ds_catalog.py` | Smash 4 for 3DS's fighters (the Wii U kinds), stage IDs and tiles, item switch bits, the league's 39 and the website copy |
| `azahar.py` | Azahar's settings for the runner's copy and its RPC port: memory, buttons, Circle Pad, touch screen and screenshots without window focus |
| `test_sm4sh3ds.py` | Smash 4 for 3DS tests that need no emulator |
| `ultimate_adapter.py` | Ultimate 13.0.5 in Eden nightly 8aeb5cdd3d with our Skyline plugin (`ultimate/plugin`). See docs/multi-game-plan.md, G.5 |
| `ultimate_setup.py` | Ultimate's match setup: four CPU cards at character select, team battle, forced fighters, read-back check |
| `ultimate_link.py`, `ultimate_trace.py`, `ultimate_eden.py` | The plugin's file link (`sdmc/fantasy/cmd.txt` in, `out.jsonl` out), its frame lines as trace samples, and the Eden copy's install and settings |
| `ultimate_rules.py` | Writes each match's stocks, time, item list and item frequency into the runner's Ultimate save before Eden starts |
| `ultimate_costumes.py` | The red and the blue costume of every Ultimate fighter. Mii builds keep their own |
| `ultimate_faces.py` | Makes the website's Ultimate fighter pictures from the player's own Ultimate files, no emulator needed |
| `ultimate_pictures.py` | Makes the website's large pictures of Ultimate's fighters, items, Pokémon and Assist Trophies from the same files (docs/ultimate-pictures.md) |
| `mii_shot_pictures.py` | Cuts the ten costumed Miis out of Nintendo's screenshots for it |
| `ultimate/plugin/src/parity.rs` | The plugin's team-only items, pickup reports, how each knockout happened and downward hits |
| `ultimate_pc.py` | Gets another PC ready: copies the player's own keys, firmware and save from an Eden there, and moves the ten league Miis in one file |
| `ultimate/plugin/build.sh` | Builds the plugin in Docker (cargo-skyline); first-time setup is in its header |
| `ultimate_catalog.py`, `export_ultimate_catalog.py` | Ultimate's league catalog and the website copy of it |
| `test_ultimate.py`, `test_ultimate_catalog.py` | Ultimate tests that need no emulator |
| `test_runner.py` | Tests that need no emulator |
| `singles_check.py` | One short battle in a window, per game: one against one, or `--a-side 3` or `4`. The proof a game needs before a season can offer it. `--hidden` only when Ryan asks |
| `smoke.py`, `inspect-replay.ts` | The original free-for-all diagnostic |
| `matches/` | Example descriptions |

## Setup and use

Python 3.10, from the project root in PowerShell. Set `$slippi` and `$disc` to your local Slippi executable and Melee image.

```powershell
py -3.10 -m venv .runner-venv
& .runner-venv/Scripts/python.exe -m pip install -r tools/runner/requirements.txt
& .runner-venv/Scripts/python.exe tools/runner/test_runner.py
& .runner-venv/Scripts/python.exe tools/runner/match.py --dolphin $slippi --disc $disc --match tools/runner/matches/doubles-items.json --output .runner-local/replays
node --import tsx tools/runner/verify-replay.ts tools/runner/matches/doubles-items.json $replay
& .runner-venv/Scripts/python.exe tools/runner/run_set.py --emulator $slippi --image $disc --set tools/runner/matches/short-set.json --folder .runner-local/sets/example
```

`--setup-only` stops a match a few seconds after it loads, which is enough to verify its settings. To resume a set, run the same command again. `--speed 0 --no-graphics` runs as fast as the PC allows and needs the mainline Slippi build (`Slippi_Dolphin.exe`).

Only `melee_adapter.py` and the files it uses may know about Melee. `service.py`, `run_set.py` and `adapter.py` stay game-neutral, and a test checks their imports.

## Real season test

`apps/api/src/sim/realSeason.ts` plays the opening weeks of a season with the real runner. It runs the API on a controlled clock, so the schedule, levels, home stages, items, best-of-three sets and chemistry all follow the league's rules. `seasonReport.ts` in the same folder summarizes the results, even while the season is in progress. Give it a database of its own.

On Node 20, set `NODE_OPTIONS=--experimental-detect-module` for anything in `apps/api` that reads replays, including its tests. Node 22, which the Dockerfile uses, does not need it.

The service records a mismatch between a replay and its settings but still uploads the game. Decide before launch whether a mismatch should force a replay.

## How setup works

The menus only start a two-player game. Gecko codes do the rest:

- **Match Setup** (hook at `8016E744`) overwrites the game's match-setup block with the fighters, levels, teams, team attack, handicaps, stage, items, stocks, timer and optional RNG seed. CPU Sheik is set directly, so holding A is not needed.
- **Preload Fighters** (hooks at `80266BB4` and `8025BBBC`) queues the real fighters and stage while the menus are open. Without it, a fighter not picked in the menus hangs the match on load.
- **Block Transform** points Zelda and Sheik's down-B at their neutral-B, so they use that move more often than usual.

Item bit numbers in `match_codes.py` are the game's internal item IDs. Chansey, from a Poké Ball, lays eggs even when the egg item is off.

A match may give each team its own Pokémon and Assist Trophies: `"summons": {"pokemon": {"0": [186], "1": [161, 190]}}`, by team, in the game's own numbers (`POKEMON` in `match_codes.py` for Melee, `n64_codes.py` for Smash 64 and Remix). A Poké Ball then releases one of the opener's team's, each as likely as the others. Poké Balls must be among the items and belong to nobody. Without `summons`, the game draws as it always did. The check after a match fails it if another team's came out. See docs/pokemon-assists-plan.md for every game.

Replays contain the seed, so do not publish one before its game has been shown. Keep game files, emulators and replays in the ignored local folders.

## One against one

A season without teams plays one fighter against one. The match has two entries in `fighters`, on teams 0 and 1, in ports 1 and 2; the other places stay empty.

- Melee: `match_codes.py` writes "nobody" into the empty places of the match setup block.
- Smash 64 and Remix: the adapter and `ssb64/match.lua` follow the number of fighters.
- Brawl and Project M: empty places are copied from the game's own fifth player record, which a battle never uses.
- Smash 4 Wii U: only as many name plates are clicked as there are fighters.
- Ultimate takes one to four a side. Three a side has passed; one and four haven't been played yet.
- Smash 4 3DS still needs four fighters.

Run `singles_check.py <folder> <game> <image>` through `turn.py` to prove a game. Then add it to `SINGLES_GAMES` in `apps/api/src/domain/singles.ts`. Melee, Smash 64, Remix and Brawl passed on December 22, 2026, hidden at full speed. Wii U hasn't passed yet, and Project M waits until its fighters take damage in a normal match.

## Ultimate Mii fighters

Each of the ten league Mii builds (`MII_BUILDS` in `ultimate_catalog.py`) is played by a Mii fighter saved in the runner's Ultimate save, found by its name and class. Setup reads the fighter's record from the save file (`save_data/mii/mii_<n>.bin`, 0x90 bytes at 0x110), and the plugin copies it into the forced fighter. A match with a build the save doesn't have stops before the game starts and names the missing fighter.

The runner's save has all ten (made December 21, 2026, Guest Miis, voice off). To make one again: Games & More, Mii Fighter, Create, then:

| Name | Class | Headgear | Outfit | Specials (N, S, U, D) |
|---|---|---|---|---|
| Knuckles | Brawler | Knuckles Hat | Knuckles Outfit | 1 1 1 1 |
| Bomberman | Brawler | Bomberman Mask | Bomberman Outfit | 1 3 2 2 |
| Shantae | Brawler | Shantae Wig | Shantae Outfit | 2 2 3 3 |
| Arthur | Swordfighter | Arthur's Helm | Arthur's Armor | 1 1 2 2 |
| Dante | Swordfighter | Dante Wig | Dante Outfit | 2 3 1 3 |
| Dragonborn | Swordfighter | Dragonborn Helm | Dragonborn Outfit | 3 2 3 1 |
| X | Gunner | X's Helmet | X's Armor | 1 1 3 3 |
| Sans | Gunner | Sans Mask | Sans Outfit | 2 2 2 2 |
| Cuphead | Gunner | Cuphead Hat | Cuphead Outfit | 3 3 1 1 |
| DoomSlayer | Gunner | Doom Slayer Helmet | Doom Slayer Armor | 1 2 3 2 |

The save is personal game data: it stays in the runner's Eden copy and is not part of the project or the installer. Another runner PC needs these ten made in its own save (or a copy of this save).

Another PC whose save doesn't have them can take the ten from this one. `save-miis` writes only those ten records, nothing else of the save, and `load-miis` keeps them beside that PC's Eden. The save itself is not changed. Keep the file out of Git, like every save file.

    python tools/runner/ultimate_pc.py status
    python tools/runner/ultimate_pc.py save-miis league.miis.zip
    python tools/runner/ultimate_pc.py load-miis league.miis.zip

## Watching replays

The Slippi Launcher (2.15.2) is installed on the runner PC and points at the Melee 1.02 disc image and the local replay folders. Pass a replay's path to it to play that game:

`"%LOCALAPPDATA%\Programs\Slippi Launcher\Slippi Launcher.exe" "<full path>.slp"`

- The launcher's stats page says doubles replays are "probably corrupted". It only supports 1v1 stats, and the replay still plays.
- Its settings are in `%APPDATA%\Slippi Launcher\Settings`. No account is needed for playback.
- The runner's emulators have their own controller pipes, so the replay player can stay open while games run. This applies to the mainline build only.
- The window opens on the visible desktop, so don't open it while Ryan is gaming.
