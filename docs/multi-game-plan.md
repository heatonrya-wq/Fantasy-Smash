# Every Smash game, locally

Status: plan, December 20, 2026. Not started. Each numbered step needs Ryan's approval before it begins and his validation before the next one.

Goal of this phase: each Smash game plays automated CPU doubles on this PC through the same framework as Melee, from the desktop app's Quick match and balance tools. League seasons, the website and streaming for the new games come after this phase (implementation plan 4.5 and 4.6).

Order: Smash 64, Brawl, Smash 4 for Wii U, Smash 4 for 3DS, Ultimate.

## How Melee works today

Each new game copies this shape.

| Part | Melee today | File |
| --- | --- | --- |
| Adapter | `launch`, `setup_match`, `follow`, `wait_for_end`, `extract_stats`, `verify`, `close`. Nothing outside it may assume Melee | `tools/runner/adapter.py`, `melee_adapter.py` |
| Image check | SHA-256 of Ryan's NTSC 1.02 ISO, pinned | `melee_adapter.py` |
| Emulator | Pinned Slippi Dolphin, its own copy per worker, hidden or in a window, at any speed | `match.py`, `background.py` |
| Match setup | No menus. Codes write fighters, CPU levels, teams, handicaps, stage, stocks and items into memory, and skip to the match | `match_codes.py` |
| Live state | The replay is read as it is written: stocks, damage, knockouts and who caused them | `live-stats.ts`, `apps/api/src/parser/slp.ts` |
| Recording | The `.slp` replay. It is the proof of the result and the source of the stats | |
| Stats and checks | Normalized stat lines from the replay, and a check that the replay used every requested setting | `extract-stats.ts`, `verify-replay.ts` |
| Catalog | Fighters, stages, items and moves with the game's internal IDs, per `game_id` | `apps/api/src/seed/catalog.ts` |
| Local tools | Quick match, balance games, results | `tools/desktop`, `tools/control` |

The site already stores everything per `game_id`, and the scoring rules use only stat keys. So most of the new work is on the PC.

## The shared approach for the other games

The other games have no `.slp` replays, so each adapter records its own:

1. **Set the match up without menus, where possible.** Use the emulator's cheat or patch format to write the match settings into memory and jump to the match, as Melee does. If a game can't be set up that way, drive its menus with controller input as a fallback. Menu driving is slower and breaks more easily.
2. **Read memory while the game plays.** A small tracker for each game reads stocks, damage, the last hit on each fighter and the match state several times a second. It turns them into the same live lines Melee's `live-stats.ts` prints. Then the scoreboard, pop-ups and highlights work without changes.
3. **Write a match trace.** The tracker saves a compressed trace file with the requested settings, the settings actually read from memory, timed state samples, every knockout with its cause, and the result. The trace replaces the `.slp` as the recording that is uploaded, checked and turned into stats. Video stays optional and comes from OBS.
4. **Normalize stats.** Every game outputs the same stat lines: knockouts, falls, self-destructs, damage dealt and taken, win and stocks left. Game-specific stats go in an extras field. A stat a game can't measure is left out, never guessed.

Every game also gets the same rules as Melee:

- A pinned emulator build and pinned image hashes.
- Background launch through `background.py`, so it never takes focus.
- The one-emulator lock.
- A hidden mode for balance games where the emulator allows it.
- No game files, keys or firmware in Git or the installer.

## What Ryan provides

Put the files in a folder outside the project, such as `D:\Smash dumps`, and give me the paths. Don't paste them into chat. Each file stays where it is. The app records only its path and hash, as it does for the Melee ISO.

| Game | Files | Notes |
| --- | --- | --- |
| Smash 64 | The ROM (`.z64`, `.n64` or `.v64`) | US version preferred. Say which region it is |
| Brawl | The disc image (`.iso`, `.wbfs` or `.rvz`) | US version. Say whether it's version 1.01 or 1.02 if you know |
| Smash 4 Wii U | The decrypted dump (folder with `code`, `content`, `meta`, or a `.wua`), plus the latest update and DLC from the same console | Cemu needs the update for the final balance patch (1.1.7) and the DLC for those fighters |
| Smash 4 3DS | A decrypted `.3ds`/`.cci`, or `.cia`, plus the update and DLC | 1.1.7 update for the same reason |
| Ultimate | The game (`.xci` or `.nsp`), the latest update and DLC, plus `prod.keys` and firmware from your own Switch | Keys and firmware are the legal gray area noted in design spec section 15. They stay on this PC only, outside the project folder |

## Steps

| # | Step | Includes | Done when |
| --- | --- | --- | --- |
| G.0 | Shared framework | Game choice in the desktop app (Quick match, balance, results). An adapter list by `game_id`. The trace file format with its reader, stats normalizer and settings checker. A shared memory-reading helper for emulators. The image check and drop zone per game. Melee unchanged | All existing runner, control and desktop tests pass. A fake game adapter plays a scripted trace through Quick match, the live scoreboard lines, stats and checks. The Melee hidden smoke match still passes |
| G.1 | Smash 64 | Emulator choice after a short trial (candidates: BizHawk with its Mupen64Plus core and Lua memory and input access, or Mupen64Plus directly). Pinned build. Match setup by memory writes, with the menu fallback if needed. Tracker, trace, stats, checks. Catalog: 12 fighters, 9 stages, items, CPU levels 1 to 9 | A visible and a hidden 2v2 CPU match each finish with the requested fighters, levels, stage, stocks and items confirmed from memory. Live lines match a recorded video's stocks and knockouts. 20 hidden balance games run unattended with no stuck matches |
| G.2 | Brawl | Dolphin (mainline, not Slippi), pinned. Gecko codes for match setup, reusing the Melee approach. Tracker, trace, stats, checks. Catalog: 39 fighters, counting Pokémon Trainer's three Pokémon, Sheik and Zero Suit Samus separately, plus stages and items | Same as G.1 |
| G.3 | Smash 4 for Wii U | Cemu, pinned. Match setup through Cemu's patch format or memory writes, with the menu fallback. Tracker reads Cemu's memory from outside. Update and DLC installed in the private Cemu copy. Catalog: 58 fighters | Same as G.1. A hidden mode may not be possible; if not, balance games use a window kept off screen and this is recorded |
| G.4 | Smash 4 for 3DS | Azahar (the maintained Citra successor), pinned, after checking its scripting port for memory access. Cheat format for setup. Tracker, trace, stats, checks. Shares the Wii U catalog where fighters match, with 3DS-only stages | Same as G.1 |
| G.5 | Ultimate | Switch emulator choice after a trial (current maintained forks, checked at the time). Setup through cheats or a Skyline plugin if the emulator supports it, else menus. Tracker through memory, or the plugin. Keys and firmware only from Ryan's console. Catalog: 89 fighters. Measures what this PC (GTX 1660 Ti, 16 GB) can run | A visible 2v2 CPU match at full speed with confirmed settings and matching live lines. Balance speed measured and recorded. If full speed can't be reached, that is reported before going further |
| G.6 | Packaging | Each game's emulator in the installer with its pinned hash, as OBS and Dolphin are now. Game files, keys and firmware are never included | Installer install, check and uninstall pass. A hidden smoke match per game on the installed copy |

Each step ends with a validation record in `docs/project-status.md` and crossed out here and in the implementation plan, following AGENTS.md.

## Decisions for later steps

These don't block G.0. Each will be asked at the start of its step.

- **Home advantage.** Melee uses a fraction of a handicap step. Smash 64 has no handicap, Brawl's handicap is starting damage, and Smash 4 and Ultimate have neither. Each game needs its own home boost, measured by balance games, or none.
- **Smash 4 as one game or two.** The Wii U and 3DS versions share fighters and balance but not stages. They could be separate games or one game with two runtimes.
- **Items.** Each game's item list and which items count as owned or banned, decided by balance games as for Melee.
- **Balance speed.** Melee balance games run faster than real time and hidden. The newer emulators may only manage real time, which limits how many games a night can test.

## Risks

- **Match setup without menus** depends on finding each game's memory layout. Smash 64 and Brawl have well-documented community research. Smash 4 and Ultimate have less, so the menu fallback may be needed there.
- **Emulator automation.** Cemu and the Switch emulators have no built-in scripting, so the tracker reads their memory from another process. Emulator updates can move things, which is why builds are pinned.
- **Performance.** Ultimate and Smash 4 are much heavier than Melee. Shader caches will be kept per emulator copy, as they are for Melee.
- **One emulator at a time** stays the rule. A second game doesn't add a second emulator to this PC.
