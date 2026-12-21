# Every Smash game, locally

Status: December 20, 2026. G.0 complete. G.1 is awaiting a visible match and recording review. Each numbered step needs Ryan's approval before it begins and his validation before the next one.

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

## Public decomp and reverse-engineering projects come first

Before probing a game's memory by hand, use the public decompilation or reverse-engineering work for it, then check its offsets live against our copy (Ryan, December 20, 2026). Known sources:

- Smash 64: the N64 decomp (battle state, player structs, scenes).
- Brawl: BrawlHeaders by Sammi-Husky (gm_global_mode_melee.h for gmMeleeInitData and gmPlayerInitData, gm_set_rule.h for gmSetRule, gm_lib.h for the GameRule, gmCharacterKind and srStageKind enums).
- Melee: the Melee decomp and community RAM maps already used by the runner.

For Smash 4 and Ultimate, search for equivalent projects at the start of G.3 to G.5.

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
| ~~G.0~~ | ~~Shared framework~~ | Game choice in the desktop app for Quick match and recent matches. An adapter list by `game_id`. The trace file format with its reader, stats normalizer and settings checker. The image check and drop zone per game. Melee unchanged. Moved to G.1 on December 20, 2026: the memory-reading helper, because its shape depends on BizHawk's scripting, and game choice for balance games and results, which need a playable second game | All existing runner, control and desktop tests pass. A fake game adapter plays a scripted trace through Quick match, the live scoreboard lines, stats and checks. The Melee hidden smoke match still passes. Done December 20, 2026 |
| G.1 | Smash 64 | Emulator choice after a short trial (candidates: BizHawk with its Mupen64Plus core and Lua memory and input access, or Mupen64Plus directly). Pinned build. The shared memory-reading helper, and game choice for balance games and results (moved from G.0). Match setup by memory writes, with the menu fallback if needed. Tracker, trace, stats, checks. Catalog: 12 fighters, 9 stages, items, CPU levels 1 to 9 | A visible and a hidden 2v2 CPU match each finish with the requested fighters, levels, stage, stocks and items confirmed from memory. Live lines match a recorded video's stocks and knockouts. 20 hidden balance games run unattended with no stuck matches |
| G.1b | Smash Remix | A separate game (`smash-remix`), never sharing records with Smash 64. Remix 2.0.1 patched from the US ROM with the release's own xdelta patch, pinned by hash. Same BizHawk build and `match.lua` once each address is confirmed for Remix. Catalog from Remix's source, confirmed in memory: fighters, stages and items. CPU behavior and balance checked separately from the original game. The bonus pool stays Ryan's decision | Same as G.1, on the Remix ROM, with new Remix fighters in the test matches |
| G.2 | Brawl | Dolphin (mainline, not Slippi), pinned. Match setup by memory writes from outside (no Gecko codes needed). Tracker, trace, stats, checks. Catalog: 39 fighters, counting Pokémon Trainer's three Pokémon, Sheik and Zero Suit Samus separately, plus stages and items | Same as G.1, except the 20 unattended hidden balance games, which Ryan dropped for Brawl on December 21, 2026 |
| G.3 | Smash 4 for Wii U | Cemu, pinned. Match setup through Cemu's patch format or memory writes, with the menu fallback. Tracker reads Cemu's memory from outside. Update and DLC installed in the private Cemu copy. Catalog: 58 fighters | Same as G.1. A hidden mode may not be possible; if not, balance games use a window kept off screen and this is recorded |
| G.4 | Smash 4 for 3DS | Azahar (the maintained Citra successor), pinned, after checking its scripting port for memory access. Cheat format for setup. Tracker, trace, stats, checks. Shares the Wii U catalog where fighters match, with 3DS-only stages | Same as G.1 |
| G.5 | Ultimate | Switch emulator choice after a trial (current maintained forks, checked at the time). Setup through cheats or a Skyline plugin if the emulator supports it, else menus. Tracker through memory, or the plugin. Keys and firmware only from Ryan's console. Catalog: 89 fighters. Measures what this PC (GTX 1660 Ti, 16 GB) can run | A visible 2v2 CPU match at full speed with confirmed settings and matching live lines. Balance speed measured and recorded. If full speed can't be reached, that is reported before going further |
| G.6 | Packaging | Each game's emulator in the installer with its pinned hash, as OBS and Dolphin are now. Game files, keys and firmware are never included | Installer install, check and uninstall pass. A hidden smoke match per game on the installed copy |

Each step ends with a validation record in `docs/project-status.md` and crossed out here and in the implementation plan, following AGENTS.md.

## Decisions for later steps

See [design spec section 10](design-spec.md#10-multi-game-support) for the December 20 season decisions. The following implementation details remain open.

- **Home advantage and chemistry.** Test how to implement and tune both effects in each game. Melee uses fractional handicap steps.
- **Smash 4 platforms.** G.3 and G.4 cover two platforms for one game. Test balance and stats on both before enabling a season that uses both. Decide how to assign platforms and handle platform-specific stages.
- **Items.** Each game's item list and which items count as owned or banned, decided by balance games as for Melee.
- **Balance speed.** Melee balance games run faster than real time and hidden. The newer emulators may only manage real time, which limits how many games a night can test.

## Risks

- **Match setup without menus** depends on finding each game's memory layout. Smash 64 and Brawl have well-documented community research. Smash 4 and Ultimate have less, so the menu fallback may be needed there.
- **Emulator automation.** Cemu and the Switch emulators have no built-in scripting, so the tracker reads their memory from another process. Emulator updates can move things, which is why builds are pinned.
- **Performance.** Ultimate and Smash 4 are much heavier than Melee. Shader caches will be kept per emulator copy, as they are for Melee.
- **One emulator at a time** stays the rule. A second game doesn't add a second emulator to this PC.

## Game library on this PC

Set up December 20, 2026, at Ryan's request, for playing the games by hand. Everything is in `D:\Fantasy Smash Games`, outside the project and Git. Its `README.txt` has the how-to for each game. Ryan owns every game physically. The runner steps (G.1 to G.5) still pin their own builds; these copies are for playing.

| Game | File | Emulator (portable) | Ready? |
| --- | --- | --- | --- |
| Smash 64 | `games\smash64\Super Smash Bros. (USA).z64`, SHA-1 `e2929e10fccc0aa84e5776227e798abc07cedabf` | BizHawk 2.11.1 | Yes |
| Smash Remix | `games\smash-remix\Smash Remix 2.0.1.z64`, SHA-256 `7efec9e0983656bb0219a23c511cd1505a5f84d524e50ad4284dc1c7eb4d1403`, patched from the Smash 64 ROM above | BizHawk 2.11.1 | Yes |
| Brawl | `games\brawl\Super Smash Bros. Brawl (USA) (Rev 2).rvz`, RSBE01 revision 2 | Dolphin 2609b, game list set | Yes |
| Smash 4 3DS | `games\smash4-3ds\...(CTR-P-AXCE) (v2.2.0) (U).cia`, encrypted | Azahar 2127.1.1 | Needs `aes_keys.txt` from Ryan's 3DS, or a decrypted dump |
| Smash 4 Wii U | None provided yet | Cemu 2.6 | Waiting for the dump |
| Ultimate | `games\ultimate\base` (v0), `update` (13.0.5), `dlc` (99 files, all 12 DLC fighters) | Eden nightly `8aeb5cdd3d` (clang-pgo), keys and firmware 22.1.0 installed | Yes. Boots with the update, hidden, for 90 seconds without a crash |

Emulator downloads, all from the official sites or releases, with SHA-256:

- BizHawk 2.11.1 `BizHawk-2.11.1-win-x64.zip` `dd7cbd5e205b09c5bce6afabc4f8aa525acc0bbeb9753b198a8db3fe6a5e5717`
- Dolphin 2609b `dolphin-2609b-x64.7z` `926eb7594d885b4fba8fd9807058d90618efab4b3d75d1ef297022ba14925133`
- Cemu 2.6 `cemu-2.6-windows-x64.zip` `a6bcc2bc42a362d10213819948f3152fae7d47f70067f25939b51d3ddcfb0896`
- Azahar 2127.1.1 `azahar-windows-msvc-2127.1.1.zip` `8112649fa70d582d3df3659991b369b50278c37782cd2881d52cc462fbad22d1`
- Eden nightly `8aeb5cdd3d` (December 20, 2026) `Eden-Windows-8aeb5cdd3d-amd64-clang-pgo.zip` `326e02c6d44e4558e5b3d7a310c27fe4ebe1b01dbfec14e1a0adbc7363723198`, from `nightly.eden-emu.dev`. Used for Ultimate: stable 0.2.1 panics about 4 seconds after boot with update 13.0.5 (FS error 2-3005 in `nn::fs::ReadFile`). The base game alone runs on 0.2.1. Both NSPs match the SHA-256 hashes in their metadata, so the files are intact
- Eden 0.2.1 `Eden-Windows-v0.2.1-amd64-clang-pgo.zip` `6c1b53ce325170a026cc0f87098380027dc6170d94ba95f913aab7596fd097cb`, from `stable.eden-emu.dev` (Eden's GitHub is blocked by a DMCA notice)

**Tinfoil.** `D:\Fantasy Smash Games\tinfoil\start-tinfoil-server.bat` runs `serve.py`, a read-only HTTP server on port 8465 that gives Tinfoil on Ryan's Switch a JSON index of the Ultimate files (base, update, DLC in that order) and serves them with byte ranges, so installs resume. Tested on localhost: 101 files listed, NSP headers read, a full DLC download matched its size, paths outside the folder refused. Not yet tested from the Switch.

- Smash 4 for Wii U, added December 20, 2026: Ryan's `Super Smash Bros. for Wii U (USA, Asia) (En,Fr,Es) (Rev 10).7z` (10,723,037,462 bytes, SHA-256 993d6831f6e5345e615815704e64e6c5519127127dcb101c9775c3c62af4b446). It held one `.wua` (Cemu's single-file format, 12,010,265,710 bytes, SHA-256 89698503fd84177e7f2ca08c0f229ccf7591794ed571f13623b90a7c50d87b08), unpacked with 7-Zip 24.09 (installed in C:\Program Files\7-Zip) to `D:\Fantasy Smash Games\games\smash4-wiiu`. Defender found no threats in the archive or the unpacked file.

## G.0 validation, December 20, 2026

- `tools/runner/games.py` lists each game with its catalog and image check. Melee keeps its pinned NTSC 1.02 fingerprint. Other games record the fingerprint of the chosen file and report when it changes.
- `tools/runner/match_trace.py` turns memory samples into the same stat lines, events and live updates as `slp.ts`. A knockout more than 10 seconds after the last hit counts as a self-destruct, as in Melee. Stats a game can't measure are listed in `unmeasured`.
- `tools/runner/fake_adapter.py` is a test game that plays a scripted match into a trace.
- The desktop app has a game choice. Each game keeps its own file in `disc.json`, and the older Melee-only `path` is kept for `overnight.py`. Quick match starts any listed game through `play.py`. Balance games and league matches stay Melee only. Only Melee has a home boost until each game's step decides one.
- Tests: 7 new game tests, 37 runner, 30 command center, 6 desktop and 4 session tests passed. The window was built hidden and switched between Melee and the test game.
- A hidden one-stock Melee match built through `games.get('melee')` loaded, finished, and verified with no mismatches. The first two attempts failed because the test script lacked a main guard: Melee's helper process re-ran it, as recorded for the 0.1.0 smoke test.
- The Smash 64 ROM's SHA-1 is e2929e10fccc0aa84e5776227e798abc07cedabf, the version the ssb-decomp-re memory map describes. BizHawk 2.11.1 (SHA-256 dd7cbd5e205b09c5bce6afabc4f8aa525acc0bbeb9753b198a8db3fe6a5e5717) is unpacked in `.runner-local/bizhawk/app` for G.1.

**Switch keys and firmware.** Ryan decided on December 20, 2026 that the `prod.keys`, `title.keys` (22.1.0) and firmware 22.1.0 he downloaded are acceptable for his own copy of Ultimate, in place of dumping them from his Switch. They are installed only in the Eden copies on `D:`, never in the project, Git or the installer.

## G.1b Smash Remix progress, December 20, 2026 (step open)

Ryan approved the Remix setup plan on December 20, 2026. Remix is its own game, `smash-remix`, and never shares records with Smash 64.

- Source: `smashremix2.0.1.zip` (66,074,199 bytes, SHA-256 `30ae9e8557c5214d1f3c3df719f0329f8fd012f24839edd9e91c62f831c69e3a`) from the official GitHub release `JSsixtyfour/smashremix` 2.0.1 (March 8, 2026). Defender found nothing. Kept in `D:\Fantasy Smash Games\emulators\_downloads\smashremix-2.0.1`.
- Patch: the release's Windows script only checks the ROM's MD5 and runs its bundled `xdelta3 -d -s`. The script was read, then that command was run directly on Ryan's US ROM, which matched the expected MD5 `f7c52568a31aadf26e14dc2b6416b2ed` and stayed unchanged. The output (65,536,000 bytes) has MD5 `2b2d6b295106c54216b7fc7a2f14346e`, the value in the release's own `mupen64plus.ini`, and SHA-256 `7efec9e0...eb4d1403`, pinned in `tools/runner/games.py`. Remix's emulator notes ask for CountPerOp 1 (Counter Factor 1).
- Catalog: fighter IDs from Remix's `src/Character.asm` (2.0.1). The 12 originals keep 0 to 11. Master Hand, Metal Mario, the Polygons and Giant DK fill 0x0C to 0x1A, then 0x1B is Random and 0x1C None. New fighters follow from Falco (0x1D) to Lanky Kong (0x4C), with J and E variants in between. Stage IDs 0 to 8 are unchanged (Remix's `src/Stages.asm`), and Remix stages continue from 0x09. Only the fighters below are confirmed in memory so far. `smash-remix` stays not ready and hidden from the tools.
- Memory: Remix's `src/Global.asm` names the same screen byte (0x800A4AD0) and VS battle settings (0x800A4D08: stage +1, teams +2, stocks +7, team attack +9, status +0x11, item mask +0x0C, rate +0x1C, players from +0x20 every 0x74) that `ssb64/match.lua` uses. The unchanged script set up and tracked a Remix battle.
- Visible trial (BizHawk 2.11.1, a window at normal speed and 1440x1080, through `background.py` and the emulator lock): Dream Land, 1 stock, level 9 CPUs, Falco and Marth against Wolf and Bowser, Beam Sword, Ray Gun and Bob-omb at medium. Read back from memory: fighters 0x1D, 0x3A, 0x37 and 0x34, levels, teams, stage and stocks as requested. It ran at 59.2 fps (1,961 frames in 33.1 seconds). Falco and Marth won, Marth with both knockouts. The item list (0x80046700) reported Bob-omb and Ray Gun at frame 1561.
- Items rule (Ryan, December 20, 2026): nothing off a match's item list may appear, containers included. Remix switches containers (crates, barrels, capsules, eggs) on with any item unless its Item Containers setting is off (`src/Item.asm`, `item_containers_spawn_toggle`). The first trial's check reported items `[0, 1, 2, 3, 7, 11, 15]` against `[7, 11, 15]`.
- Remix settings: two short visible probes searched RAM for each settings record by its title (`Menu.entry`: value at +4, title at +0x28). Each of 35 gameplay settings was found once, chained in source order. `RemixAdapter` (`tools/runner/ssb64_adapter.py`) writes all of them every match, so nothing chosen in Remix's menus or kept in BizHawk's save reaches a league match. Values are Remix's default profile (Improved AI and Neutral Spawns on, the rest off or normal), except Item Containers off. `match.lua` takes these as `poke` lines and reads them back, and the check fails if one differs.
- Remix's own items: the first 12 (Cloaking Device to Mr. Saturn) use bits 20 to 31 of the item switch word the runner writes, so they stay off unless listed. The rest use a second word, `EXTENDED_ENABLED_BITMASK`, whose ROM default 1 turns the Stopwatch (kind 0x39) on. A pattern search first gave the wrong word, and the second trial caught an unlisted Stopwatch at frame 1867. The address 0x8044571C was then taken from the `lui`/`lw` pair in the code the ROM jumps to at 0xE969C (`extend_vs_item_spawning_.nonzero_check_`). It matches the source instruction for instruction, and the runner writes 0 there.
- After the fix, a visible rerun (Falco and Marth against Wolf and Bowser, Dream Land, 2 stocks, items high, 59.9 fps, 85 seconds) passed with no mismatches. All 35 settings read back as written, and only Ray Gun and Beam Sword appeared. One short match is limited evidence; the observed-items check keeps guarding every match.
- With containers off, Remix leaves the egg bit (3) on outside its Yoshi stages (0x05, 0x0C, 0x60, 0x73, 0x77, 0x8E, 0xC1). The check expects that bit in the read-back. No egg has spawned in testing.
- Every item kind that appears is now recorded, and the check fails on any unlisted container or switchable item (kinds 0 to 19, plus Remix's 0x2D to 0x39). The original Smash 64 trial (Fox and Captain Falcon against DK and Ness, Dream Land, 2 stocks, items high, 59.9 fps) had no mismatches and no containers. The runner's item mask already keeps them out there.
- Stage IDs confirmed against the game itself, December 20, 2026: the ROM's stage name table (the pointer table Remix's stage select reads, at ROM 0x2C583D0) gives the same name for all 145 catalog IDs. Omega versions show Remix's Ω glyph (byte 0x7F), written `~` in the source and `Ω` in the catalog.
- Remix's extra items are playable: kinds 0x2D to 0x38 map to item switch bits 20 to 31, and the Stopwatch (0x39) to the second word, written per match (`RemixAdapter.item_bit`). Every Remix stage gives them a non-zero rate (default 5). A visible run with all 13 at very high (Dream Land, 2 stocks, 59.9 fps) read back exactly the listed switches plus Remix's egg bit, had no mismatches, and spawned P-Wing, Mr. Saturn, Lightning, Stopwatch, Blue Shell, Cloaking Device and Dango.
- Taking a teammate's life: in team battles a fighter who is out takes a life from a teammate who has more than one. The game marks it as -2 for a moment and then gives the taker a stock back, and the teammate's stock drops with no knockout or self-destruct counted. The tracker used to count the -2 as an extra fall, the teammate's drop as a fall, and missed the taker's next real knockout. Now a drop that the game's own counters don't credit is a life handed over, and the taker's gain is followed. Replaying that run then matched the game's counters exactly. This can happen in the original game too: it needs a fighter out while their partner has lives to spare, which the earlier Smash 64 files never had.
- In the desktop app (Ryan, December 20, 2026): Smash Remix is listed for Quick match wherever BizHawk is installed, next to Smash 64. Quick match checks for other BizHawk windows before recording, OBS captures EmuHawk, and every match is checked by `audit_ssb64.py`. The audit now covers Remix's item switches and a life taken from a teammate, and passed on the earlier Remix and Smash 64 test folders.
- First Quick match through the command center's own path (`jobs.start_watch`, as the app's button does), visible, December 20, 2026: Sonic and Marina against Dedede and Banjo & Kazooie on Battlefield (0x31, a Remix stage), 2 stocks, Beam Sword and Super Mushroom at high. It finished with no check or audit problems. The stage read back as 0x31 and the switches as Beam Sword, Super Mushroom and Remix's egg bit. The Super Mushroom spawned, and Dedede and Banjo won. Kind 0x46 appeared at frame 21. It is outside the item kinds the check covers, and is probably a fighter's or stage's own object.
- Catalog: `tools/runner/remix_catalog.py` holds 145 battle stages (0x29 onward numbered in `add_stage` order), the 47 that Remix's Tournament profile marks legal, the 30-fighter main roster from the character select layout, Ryan's 39-fighter league pool (13 trios) and Remix's 13 extra items. The extra items stay unplayable until their bits are mapped.
- Trio sets (December 20, 2026): a club with three fighters sends its pairs in turn, AB, BC, CA, and a best-of-five playoff continues AB, BC (`gameLineup` in `apps/api/src/services/matches.ts`). Each game's ports, replay mapping, live stats and recorded result use that game's pair, so a fighter is credited only for games they play. A regular-season trio set plays all three games (the claim's `set.playAll`), and the command center keeps the broadcast on until the third game. Playoff sets stop once a side has won. Pairs (Melee) are unchanged. Unit tests: `apps/api/test/trio.test.ts` and `tools/control/test_control.py`. The full-season end-to-end tests need Postgres and were not run.
- Website catalog: `apps/api/src/seed/remixCatalog.ts` is generated by `tools/runner/export_remix_catalog.py`: the 39-fighter league pool, Remix's 47 tournament-legal stages and 29 listable items (never containers), under game `smash-remix`. Rerun it when `remix_catalog.py` changes.
- Unlisted kind 0x46 seen in the Quick match is Remix's Waddle Dee: Item.asm numbers added items in order from 0x2D, and after the 13 match items come 7 stage items, Psyduck, then character items Gem through Waddle Dee (0x46). It belongs to Dedede, who was in that match, so it is a fighter's own object, not a match item, and the item check is right to ignore it.
- Remix season (December 20, 2026): `npm run seed -- --game smash-remix` builds Smash Remix Season 1 on the same solver schedule as Melee, with the 39-fighter pool in 13 trio clubs (`setupSeason` now takes clubs of two or three). Simulated weeks 1 and 2 in a Node 22 container: 26 sets, all 78 games played (three per set), 312 stat lines, all 39 fighters played, and pairs rotated AB, BC, CA. The seed and mock runner now play one game per claim, because a trio's pair changes from game to game. The How to Play guide explains trio clubs.
- Installer 0.4.0 (G.6): `tools/desktop/build.ps1` adds BizHawk 2.11.1 from its zip, checked against SHA-256 DD7CBD5E…5717, plus `ssb64_adapter.py`, `remix_catalog.py` and `ssb64/match.lua`. It refuses N64 and disc images (.z64, .n64, .v64, .iso, .rvz, .gcm).
- Results to the site (December 21, 2026): the runner sends Smash 64 and Remix games as trace stats to `POST /runner/jobs/:id/games/:n/trace` (`completeGameFromTrace`, source `memory`), mapped through that game's lineup. Trace ports now count from 1, as the site's ports do, so live stats map too.
- First live trio set, December 21, 2026, visible in BizHawk through the runner service against a local API (Node 22 container) on a seeded Remix season: Bowser, Dr. Mario and Ganondorf against Mario, Wario and Falco. All three games were played with each game's pair in turn (home AB, BC, CA), no setting mismatches, and the set finished 2–1. The site recorded 12 stat lines from memory, completed the set and wrote match points for all six fighters. Live stats were refused during that run (trace ports counted from 0); fixed in the same change.
- League matches play every game (December 21, 2026): the command center's League matches mode plays Melee, Smash 64 and Smash Remix. Its claim lists the games this PC has a verified file for (`disc.json`), the site offers only those (`claim(..., games)`; PCs that send no list get Melee only), and each job says its `game`. When a match is in another game, the runner closes the current emulator, opens the right one (Dolphin or BizHawk) and points the OBS capture at it. League matches start with any verified game file, not only a Melee ISO.
- Plain Smash 64 on the site: its 12 fighters, 9 stages and 16 items are seeded (`ssb64Catalog.ts`, generated with Remix's). Melee's season shape (13 clubs, two items each) needs more fighters and items than Smash 64 has, so a Smash 64 season is the Remix season, as Ryan chose.
- Melee and Remix at once (Ryan, December 21, 2026): Remix Season 1 runs alongside Melee Season 2 from January 6, 2027, on the same solver schedule with every Remix match 90 minutes after its Melee slot (8:30, 9:00, 9:30 pm ET), so the one match PC plays them in turn. The site shows one season at a time with a switcher in the header when more than one is on (cookie `season`; Melee first by default). Staging's start script creates Remix Season 1.
- Still open: Ryan watches a recorded match and compares stocks and knockouts (postponed by Ryan). A hidden match and 20 unattended games (postponed). CPU balance of the six bonus fighters in the pool. Ryan chose 39 fighters in 13 trios (see season-options.md). The trial script used the main checkout's BizHawk copy; worker copies live in `.runner-local`, not in worktrees.

## G.1 progress, December 20, 2026 (step still open)

How Smash 64 runs, and what was learned. Addresses are for the US ROM (SHA-1 above), from the ssb-decomp-re source.

- Emulator: BizHawk 2.11.1 with its Mupen64Plus core, chosen after the trial. Its Lua scripting reads and writes memory through the "System Bus" domain using the game's own 0x80xxxxxx addresses. `client.invisibleemulation` no longer exists in 2.11, and BizHawk can't open the ROM from inside the zip, so the unzipped `.z64` is used. Each worker gets its own copy in `.runner-local/bizhawk/worker<n>`, so settings never mix.
- No menus: `tools/runner/ssb64/match.lua` waits for the first screen change after boot (the N64 logo, scene 27). It then writes the battle settings into the transfer battle state (0x800A4D08) and the stage into the scene data (0x800A4ADF), and sets the scene to VS battle (22). The battle loads in 8 to 14 seconds with no inputs.
- Two traps, both found by testing and explained from the source:
  - In team battles the game takes a fighter's team from the player field (+0x05), not the team field. Both must hold the team number, or the battle ends at the first knockout.
  - Stocks are stored as lives left after the current one, with -1 meaning out. Three stocks are written as 2.
- Tracking: each player's record already keeps the knockouts they scored on every other player, the damage they took from every other player, and their self-destructs. `Ssb64Adapter` turns changes in those into trace samples. The game's own credit decides who scored each knockout (`koBy` in the trace), instead of the last-hit guess. The live percent comes from the fighter struct (+0x2C).
- Items: bit N of the item switches is item kind N (4 Maxim Tomato to 19 Poké Ball; 0 to 3 are containers). The rate runs from 1 (very low) to 5 (very high); 0 turns items off. The timer only runs under timed rules, so stock battles have no time limit.
- Speed: a hidden battle runs at about 1.7 times real time on this PC. A 3-stock 2v2 took 142 seconds.
- Results so far: hidden 3-stock and 2-stock 2v2 CPU battles finished through the adapter. The fighters, levels, teams, stage and stocks read back from memory matched the request. Damage dealt matches damage taken, apart from stage damage with no attacker. Smash 64 is listed in the desktop app's game choice.
- 20 unattended hidden 2v2 CPU games, run one after another with random fighters, levels 1 to 9, stages and 1 to 3 stocks, half of them with items on: all 20 finished. Every stage was played. Each took 25 to 146 seconds. In each, the losing team lost every life, the winning team had lives left, and the settings read back from memory matched. No match got stuck. They ran through the adapter directly. All 135 stock losses matched the game's KO and self-destruct counters. Replaying those recordings through the balance reports covered all 12 fighters, 9 stages and 9 CPU levels.
- The balance worker also ran two hidden one-stock matches on Dream Land. The US item list at gGCCommonLinks[4] reported Ray Gun at frame 603, Poké Ball at 1209, Hammer at 1831 and Beam Sword at 3065 with those four enabled at very high frequency. The same matchup with items off had no switchable items. The raw end record contains the first sighting of each item kind. Local evidence is in .runner-local/ssb64-validation/20261220-190458 and 20261220-190700.
- The source desktop uses the selected game for manual and scheduled balance matches, recent history and reports. Quick Match targets EmuHawk for OBS video and sound. Verified the generated scene, guard settings and CSV export with replay data. Actual video capture still needs a visible match.
- G.1 remains open. Ryan starts a visible recorded match in the source command center. Compare stocks and KOs against stock-timeline.csv in that match's folder before requesting validation. The standard US ROM and Remix need separate compatibility checks. These tests only cover the standard US release.

## G.2 Brawl progress, December 20, 2026 (step open)

Ryan approved G.2 ("Start Brawl", then "continue"). Branch `brawl`. Code: `tools/runner/brawl_adapter.py`, `tools/runner/dolphin_memory.py`, tests in `tools/runner/test_brawl.py`. Everything is read and written in Dolphin's memory from outside; the disc image is never changed.

- **Build and disc.** Dolphin 2609b in `.runner-local/dolphin-2609b/app` (Dolphin.exe SHA-256 `7d686bbe...a2a2`). Disc RSBE01 revision 2, SHA-256 `f25c2ae4...2028`, pinned in `games.py`. Disc images over 1 GB are hashed once and cached by path, size and date in `.runner-local/fingerprints.json`.
- **Sources.** BrawlHeaders (Sammi-Husky) and its `RSBE01.lst` symbol map, checked live. The runner NAND has a Brawl save, so the save prompt no longer appears.
- **Setup without menus.** Swapping the names of the `sqTitle` and `sqVsMelee` sequences sends boot straight to VS character select. The adapter fills the character select's own player list (GameGlobal+0x10; without it the damage display overlapped), writes gmGlobalModeMelee and gmSetRule, then tells the VS sequence the stage select ended with a stage chosen (step 7, result 1). Forcing other exits stalled or froze the game. About 50 to 85 seconds from launch to battle, including the Wii Remote safety screen.
- **Tracking.** Each fighter's ftOwnerData (through g_ftManager at sora_melee .bss+0x2E68): damage +0x24, stocks +0x34, stocks taken from each slot +0x38, self-destructs +0x58, damage taken from each slot +0x850. The game's own counters decide KO and hit credit. Frames come from the counter at 0x805A084C (0x805A07BC resets mid-match). The battle ends when the scene leaves scMelee.
- **Catalog.** 39 fighters (gmCharacterKind; Charizard, Squirtle and Ivysaur as solo fighters, no Popo or Nana), 41 VS stages. Fighters and stages a fresh save hasn't unlocked load fine (Sonic, Snake, Jigglypuff tested). Items: 48 from BrawlHeaders' gmItSwitch (bit n counted from the first byte's top bit; the Smash Ball, bit 63, confirmed in a live match). Containers, CDs, trophies and stickers are left out and stay off. A Poké Ball or Assist Trophy switches on every Pokémon or Assist Trophy character.
- **Form lock.** A fighter's entry holds its forms (Zelda and Sheik, Samus and Zero Suit Samus) and changes them through ftManager's change call at 0x80816AF0. There are five such calls, in ft_zelda (module 104, .text +0x9AE8, +0x1AF44) and ft_samus (module 94, +0x9200, +0x9EEC, +0x179AC). Each asks for "the other form" (`rlwinm r5,r0,27,24,31`). During the countdown the adapter makes each ask for the current form instead (`mr r5,r0`), after checking the code is what it expects. The change still runs, so moves that wait for it finish, but the fighter comes back as herself. Samus's Final Smash plays in full and she stays Samus. Zero Suit Samus's Final Smash plays its animation and she comes back as Zero Suit Samus; Ryan watched both on December 21, 2026 and chose this behaviour. Rejected on the way: skipping the calls froze Zero Suit Samus at the end of her Final Smash, and changing her back from outside after a real change (entry +0x0B, +0x0D = 0, +0x0F = 3) left her without animations. Bowser and Wario keep their calls, since Giga Bowser and Wario-Man are their Final Smashes (Giga Bowser confirmed live). A form change by Zelda, Sheik, Samus or Zero Suit Samus is recorded in the trace and fails the settings check. Before the lock, a probe match showed Zero Suit Samus becoming Samus from a Smash Ball and back.
- **Matches.** Two visible 2-stock adapter matches finished with no mismatches: Sonic and Ivysaur against Snake and Jigglypuff on Smashville, and Zelda and Samus against Charizard and Squirtle on Battlefield. KO credit, team KOs and winners matched the screen.

Ryan's decisions, December 21, 2026: the Zelda down-B lock is confirmed by his own viewing and needs no separate test match, and the 20 unattended hidden balance games are not part of G.2. Wii Remote safety screen (December 21, 2026): no public skip code exists for RSBE01. Dolphin ships only version 1 of the Global Brawl Netplay Settings codes, and version 2's "boot directly to character select" is published only as a description. The scStrap scene keeps its phase at +0x28: 0 to 4 set up, 5 shows the screen and waits, 6 and 7 start the fade-out, 11 to 13 fade, then 14 to 20 end it. On a normal boot phase 5 lasts about 21 seconds. The adapter sets the phase from 5 to 6 as soon as it appears. Character select then arrived at 27.6 seconds from launch against 35.9 seconds without the skip, because the game still finishes its boot loading first. Rejected: ending the scene through the scene manager (+0x284/+0x288 = 2) and jumping the phase straight to 13 both stuck the boot.

Still open for G.2: a hidden match and a Quick match from the command center.

Brawl on the site and in the league (Ryan, December 21, 2026: "full integration with the API, site, and everything before moving to sm4sh"). Ryan's choices: Remix's rotation of pairs (AB, BC, CA) for now, with the weekly lineup vote from season-options.md built later; Brawl's matches on the Melee and Remix nights after Remix's, at 10:00, 10:30 and 11:00 pm ET from January 6, 2027; the Smash Ball in every match; all 41 stages as home stages.
- Catalog: `apps/api/src/seed/brawlCatalog.ts`, generated by `tools/runner/export_brawl_catalog.py` from `games.py`: the 39-fighter pool, 41 stages and 48 items under game `brawl` (runtime `dolphin`). Internal IDs are the character kind, the stage ID and the item's bit in the item switch, which is what the runner writes.
- Seasons: `npm run seed -- --game brawl` builds Brawl Season 1 in 13 trio teams. A season's `alwaysItems` (item slugs) are in every locked set with no owner and are never drawn for a team; Brawl's is `['smash-ball']`. Test: `apps/api/test/brawl.e2e.test.ts`.
- League matches: nothing Brawl-specific was needed in the command center or runner service. A PC with a verified Brawl file claims Brawl jobs, opens Dolphin, sends the trace's stats and points OBS at Dolphin.
- Site: the season switcher lists Melee, Remix, then Brawl. The How to Play guide covers Brawl's trios, the Smash Ball and fighters keeping their form. Staging seeds Brawl Season 1.
- Faces: the 14 Brawl fighters without a Melee or Remix face (Meta Knight, Pit, Zero Suit Samus, Olimar, Diddy Kong, Charizard, Squirtle, Ivysaur, King Dedede, Lucario, Ike, R.O.B., Toon Link, Snake) come from Brawl's damage-display portraits on the disc, made by `tools/runner/brawl_faces.py` as Remix's came from its stock icons. Fighters in more than one game share one face by name.
- Home fans' Smash Ball vote (Ryan, December 21, 2026): the home team's game-day window asks "Smash Balls in this home set?" (On or Off, type `smash_ball`, migration 022). With no votes they stay on; Off leaves the Smash Ball out of that set's items.
- First live Brawl trio set, December 21, 2026, visible in Dolphin through the runner service against a local API on a seeded Brawl Season 1 (King Dedede, Link and Olimar at home against Captain Falcon, Ivysaur and Wolf): pairs rotated AB, BC, CA, home won 2–1, 12 stat lines from memory, set points for all six, settings read back from memory with no mismatches (the two teams' four items and the Smash Ball, bit 63). It found and fixed a bug: the adapter overwrote its catalog with the memory reader after a set's first game.
- Still open: home advantage. Brawl, like Remix, has no handicap setting in use yet.

Ultimate on the site and in the league (Ryan, December 21, 2026: "set up ultimate the same way brawl and melee and 64 are set up"; trios and the Mii plan confirmed). Branch `ultimate-league`; the emulator adapter is on branch `ultimate`.
- Catalog: `tools/runner/ultimate_catalog.py` is the source (FIGHTERS, POOL, MII_BUILDS, STAGES, ITEMS, ALWAYS_ON); `tools/runner/export_ultimate_catalog.py` writes `apps/api/src/seed/ultimateCatalog.ts`, and `tools/runner/test_ultimate_catalog.py` fails if the two differ. 96 fighters: FIGHTER_KIND numbers from ultimate-research/skyline-smash `src/lua_const.rs` (one source, consistent with the release order; to be checked live by the adapter), and IDs 1001–1023 for the seven named Mii builds. `MII_BUILDS` gives each of the ten Miis its class kind, specials (neutral, side, up, down) and costume; the adapter sets those up and reports the build's league ID. Stages: all 115 VS stages, ID = place in the list (no public numeric stage ID list was found; the adapter picks by name). Items: 75 ITEM_KIND numbers from the item switch, no containers. Costume availability on the league save and the item switch membership are unverified.
- Seasons: `npm run seed -- --game ultimate --number 1 --start 2027-01-06` builds Ultimate Season 1: 32 trio teams in two conferences of four divisions of four, 384 matches (ring offsets 1–12), Smash Ball in every match with the home fans' vote, the eight division winners in the playoffs, fantasy sizes for 96 fighters. Admins can also start one in the app (Admin, New season, "Nothing: standard Ultimate settings"), or copy an Ultimate season or preset. Test: `apps/api/test/ultimate.e2e.test.ts`.
- Schedule: after Brawl, 11:30 pm to 1:30 am ET every night (docs/season-options.md, "Ultimate schedule"). Slot times from 24:00 mean after midnight, here and in the app's calendar.
- Still open: the adapter (branch `ultimate`), faces for the 96 fighters (none yet; the site shows its usual fallback), Pyra/Mythra and Pokémon Trainer swaps must be prevented by the adapter so each fighter stays itself.
