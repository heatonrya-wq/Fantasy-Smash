# Fantasy Smash Local for Windows x64

Run FantasySmashSetup.exe as the Windows user who will play. The installer uses the current account's local Programs directory. Opening at sign-in is optional and off on a fresh install. Change it in the app header. Launching the app starts no games.

Choose or drop your own unmodified Melee NTSC 1.02 ISO. Keep the file in place. The app records its path locally and verifies the image against the runner's pinned hash. The game file and personal settings are excluded from the installer.

Choose two fighters per side, levels, items, home advantage, stocks and stage. Play match opens a game window. Save video needs 5 GB free and records through a private OBS copy. Replays and recordings have separate folder buttons. Balance runs hidden games until the local time shown. Enter a 24-hour time such as 08:00. A manual game pauses balance games, which resume afterwards. Stop games explicitly before quitting or uninstalling, as the workers can outlive the window.

### Trait tests

One switch for the Ultimate matches that measure spirits, day and night. How it behaves and where it keeps its files: [docs/spirit-testing.md](../../docs/spirit-testing.md), "The switch". The program is `tools/control/spirit_tests.py`.

### Game selection and balance runs

In the source build, select a game and verify its file before starting balance games. Results, recent matches and the balance folder follow the selection. The nightly schedule remembers the game selected when enabled. To switch the scheduled game, disable the existing schedule and enable it again with the new game selected. Existing schedules default to Melee.

Melee keeps its existing experiments and reports. For trace-based games the worker pairs three-stock matches on the same stage, swapping team sides in the second match. It saves the plan, build and verified results under `.runner-local/nightly/<game>/<date>`. Interrupted matches are replayed on resume. Each fighter or CPU level counts once per appearance, and stage results show the red team's win rate. These are descriptive counts. A checked item mask confirms settings only, not that an item appeared.

## League matches in 0.3.0

On the website go to Admin → Match PC. Name each computer separately, generate its code and paste into League matches → Pair PC in the desktop app. A code is a private credential. The PC saves it encrypted for the current Windows account. Set priorities in Admin. Lower numbers win, with ties resolved by PC name.

Opening the app never enables league matches. On each participating PC choose a display or hidden mode and click Enable league matches. The panel shows Active or Standby. Only the active session runs scheduled sets and their broadcast. An active set finishes before handing over for a priority change. When a PC stops renewing its session the server can transfer the queue after 60 seconds. Previously accepted games stay recorded. Standby does not start an emulator. The standalone quick match and local balance tools work independently. Stop after match ends a set cleanly. Stop now can interrupt a game. Fully closing the app stops the league session. Closing the league panel alone leaves it running.

Show on starts on the last screen chosen, or on the second screen (the TV) when there is one, else the main screen, like the old browser page. Choosing Hidden or Off screen is remembered too. Hidden plays without the scoreboard and pop-ups. The same panel has team practice and test season rehearsals with Next segment. Rehearsals require a second explicit checkbox to stream. Practice needs a free public scoreboard. For TV and overlays the app uses Windows Edge in app mode. Hidden matches have no picture. Off screen requires streaming or recording. For broadcasts save the same event link and channel key on each participating PC. Private OBS captures the game, scoreboard, overlays, music folder and highlights. Keys are never included in the installer. Music folder opens the three generated tracks. Replace them with your own files if desired. See the [command center reference](../control/README.md) for media and recording details.

The emulator lock applies within the Windows session. No automatic updater.

Recent matches lists up to 100 local games. Results has sortable fighter, item, level, level pair, level lead, home boost, settings, stage, partner and fighter-by-stage tables. The Nightly schedule button controls a separate Windows task for midnight to 8 AM. It requires a verified image, runs while signed in, and can wake a sleeping computer. Opening at sign-in is a separate setting and remains off by default.

## Build and check

Use a fresh staging directory for each release. Run PowerShell 7 with the project Node dependencies, Python 3.10 x64 including Tk, the project's Windows runner environment (melee 0.47.3, NumPy, pywin32), .NET Framework 4.x compiler, and Inno Setup 6.4.3. Pass the checkout containing the original Slippi mainline beta 21 and OBS 33.0.3 zip archives as Assets. The build checks both archive hashes and copies only selected dependencies and local code. Never build from a used app installation.

    pwsh -File tools/desktop/build.ps1 -Assets . -Compiler C:\path\to\ISCC.exe
    .runner-venv\Scripts\python.exe tools/desktop/test_local.py
    .runner-venv\Scripts\python.exe tools/runner/test_runner.py MatchTests ShaderTests BatchTests

The installer is unsigned. Keep generated binaries outside Git. Run FantasySmash.exe --check for a hidden window construction and runtime check. The optional smoke_local.py takes a disposable unpacked app path and an ISO path. It starts one hidden match via background.py and checks the resulting replay. Run checks in background per AGENTS.md.

## Version 0.1.0 validation on December 20, 2026

Four local control tests and 23 offline runner tests passed. The unpacked runtime completed a hidden one-stock match, extracted four stat lines and verified the requested settings. The first smoke harness incorrectly ran inside a spawned worker. Adding a main guard fixed that test. Interactive drag and drop, visible game layout, OBS capture and a second physical Windows PC remain unverified.

A temporary per-user silent install, installed FantasySmash.exe --check and silent uninstall all exited 0. No autorun was registered and the file scan found no ISO, replay, connection file, stream key or history. Uninstall left the runtime-created startup.log. The installer is 329,928,516 bytes, SHA-256 E30209FCD232068D0571CDB276C1B58625A90AA105C0E3FB7C1B00184712830A. The local release is in .runner-local/releases/local-0.1.0/.


## Version 0.2.0 on December 20, 2026

Two native crashes were recorded after ISO drops in 0.1.0. Replaced raw Win32 window procedure interception with TkDND through tkinterdnd2 0.4.3. The installer includes that dependency. test_drop.py takes the installed app folder and a local ISO, invokes the Windows TkDND enter and drop bindings in a hidden window and checks both invalid and valid paths with a temporary settings file. test_library.py takes an app folder and checks the native library and Windows task query without changing settings.

The installer is in .runner-local/releases/local-0.2.0/FantasySmashSetup.exe. Its SHA-256 is B27A0C1B33AC42D17CD50FC7520AD8D00EDA2285425E342BD4E1D228289632DD.

The local upgrade was verified at version 0.2.0. Four desktop unit tests passed. The hidden installed TkDND test accepted the full verified ISO path and rejected an invalid path. Recent matches and all ten balance categories loaded from migrated local data. Both shortcut paths resolve to the installed EXE. The prior midnight task is disabled and the desktop task was verified enabled for midnight. No overnight run was started. Explorer drag gestures, visible match layout, video capture and a second machine remain unverified. The old browser launcher has been retired. Its previously running server was idle and remained running after an execution policy blocked the shutdown request.

## Version 0.3.0 on December 20, 2026

The native League matches panel calls the control functions directly without a browser or listening server. Session owns the running league worker through a Windows job. Its heartbeat runs separately from game setup, recording and replay upload. The desktop stops an isolated worker if lease renewals fail, before the 60-second site timeout. It releases when yielding, and requires a new manual activation after app exit.

Run test_matchnight.py with the runner environment for election and stop behavior. check_worker.py takes a disposable copy of the app and an ISO path. It refuses an existing pairing or league state, pairs with an isolated loopback mock, starts a hidden idle worker, checks the session header, then verifies shutdown and release. It plays no match. Never run it against a user installation.

The 29 command center, four desktop and three session tests passed. The packaged window check included the league panel. The disposable worker passed with the verified ISO and a local mock site. No external YouTube broadcast, real scheduled match or physical second-PC handoff was attempted. Full screen placement, stream capture and a real two-PC drill remain unverified.

The unsigned Windows installer is .runner-local/releases/local-0.3.0/FantasySmashSetup.exe (429,471,665 bytes). SHA-256 3C36BC92D528B62B9804551B778CDC6F1984333A39B252EF7138C25BD0997614. No game image, pairing, saved stream credentials, history or replay was present in the payload.
The 0.3.0 upgrade was installed locally. The installed window check exited 0, the ISO verified, league mode was off and the live site accepted the existing Windows-protected pairing for a read-only check. A separate disposable copy completed a hidden local match and verified its replay.

## Version 0.3.1 on December 20, 2026

The League matches window used to open Show on at Hidden every time, so practice matches played with no scoreboard or pop-ups. It now opens on the last choice, else the second screen, else the main screen, and labels the main screen. build.ps1 now loads the zip library so it runs in Windows PowerShell 5.1.

Four session tests (one new) and four local tests passed. The build's packaged window check passed. The unsigned installer is .runner-local/releases/local-0.3.1/FantasySmashSetup.exe (429,471,881 bytes), SHA-256 0EDCAC8961060E91A3373672EE92BFF2AE10A01670D6202609F3F38D8598B5BB. The build refused state files as before. The installed app was patched in place rather than upgraded. A visible practice match on a TV was not run.

## Version 0.4.0 (December 21, 2026): every game

The installer now includes BizHawk 2.11.1, unpacked from `.runner-local/bizhawk/download/BizHawk-2.11.1-win-x64.zip` and checked against SHA-256 DD7CBD5E205B09C5BCE6AFABC4F8AA525ACC0BBEB9753B198A8DB3FE6A5E5717, and the Smash 64 and Smash Remix runner files (`ssb64_adapter.py`, `remix_catalog.py`, `ssb64/match.lua`). The installed app lists Melee, Smash 64 and Smash Remix, and each player points it at their own game files. The build refuses N64 and disc images (.z64, .n64, .v64, .iso, .rvz, .gcm). Once 0.4.0 is installed and checked, the desktop icon moves back to the installed app.

The installer also includes Dolphin 2609b for Brawl, unpacked with 7-Zip from `.runner-local/dolphin-2609b/download/dolphin-2609b-x64.7z` (SHA-256 926EB7594D885B4FBA8FD9807058D90618EFAB4B3D75D1EF297022BA14925133). Its Dolphin.exe is the build the Brawl adapter pins. It runs portable (`portable.txt`), so its settings stay in the app folder, and the adapter creates them on a fresh install. Building needs 7-Zip in Program Files. The Brawl disc image is never included.

Project M runs in that same Dolphin from the Brawl disc image. Its release files are not included: unpack `projectm_homebrew3.6-mf.zip` once with `tools/runner/projectm_files.py`, and the app lists the game.

## Version 0.4.1 (December 21, 2026)

Installed over 0.4.0 on the match PC (the 0.4.0 install had waited for the overnight balance run, stopped at Ryan's request). 0.4.0's first Remix match failed because a fresh BizHawk has no `config.ini`; the adapter now creates it. League matches play Melee, Smash 64 and Smash Remix, switching emulators per match. Checks on the installed copy: `desktop.py --check` passed, the game list is Melee, Smash 64 and Smash Remix, and a visible Remix Quick match (Marth and Mewtwo against Peach and Lucas on Battlefield, Beam Sword and Poison Mushroom) finished with no setting or item problems. The desktop icon opens the installed app again. Installer: `.runner-local/releases/local-0.4.1/FantasySmashSetup.exe`.

## Version 0.4.3 (December 21, 2026)

0.4.2 left the BizHawk window bare inside the scoreboard and offered practice teams from every open season. On a fresh install, though, its first Smash 64 or Remix match never started: the settings file the adapter wrote had no `LastWrittenFrom`, so BizHawk stopped at a "Mismatched version in config file" dialog. The adapter now stamps BizHawk's version (2.11.1) in that file. 0.4.3 also includes Brawl's Dolphin 2609b and `ultimate_catalog.py`, which `games.py` imports. Checks on the installed copy: `desktop.py --check` passed, and the game list is Melee, Smash 64, Smash Remix and Brawl. A Remix practice set through League matches against staging (Cyclone Club vs Ghost Lights, Smash Remix Season 1, shown on Ryan's stream screen) played all three games with no setting or item mismatches. Cyclone Club won 2–1, staging recorded the set as complete, and the League run exited on its own. Installer: `.runner-local/releases/local-0.4.3/FantasySmashSetup.exe`.

## Version 0.4.4 (December 21, 2026): Ultimate

The installer includes Eden nightly 8aeb5cdd3d for Ultimate, unpacked from `.runner-local/eden-8aeb5cdd3d/download/Eden-Windows-8aeb5cdd3d-amd64-clang-pgo.zip` (SHA-256 326E02C6D44E4558E5B3D7A310C27FE4EBE1B01DBFEC14E1A0ADBC7363723198), Skyline, our plugin (build it first with `tools/runner/ultimate/plugin/build.sh`), the Ultimate runner files and Eden's settings (`tools/runner/ultimate/qt-config.ini`). Eden's `user` folder ships empty. The build refuses Switch games, keys, firmware, saves and Mii files.

On a new PC, choose Ultimate and its game file. The update and DLC are found when the game is in a `base` folder beside `update` and `dlc`. The app then says what is missing and asks for the folder of an Eden there that already plays your Ultimate. It copies the keys, the firmware and the Ultimate save, and leaves that folder as it is. If the save doesn't have the league Miis, run `ultimate_pc.py save-miis <file>.miis.zip` on the first PC and drop the file in the app's window.

The staged app built and passed its window and file check. A copy of it, with a fresh Eden filled by `ultimate_pc.py bring` and the Miis from a `save-miis` file, played a whole Ultimate match with no mismatches. The unsigned installer, built December 21, 2026, is `.runner-local/releases/local-0.4.4/FantasySmashSetup.exe` (582,879,329 bytes), SHA-256 22A98A01E3D35E71B2DE56A234F468D3AA1BC23CC660F1827839D7086429D6BA. The build's refusal checks found no game, key, firmware, save or Mii file. Pass Inno Setup 6.4.3's `ISCC.exe` as `-Compiler`. Running the installer, uninstalling, and the app's new folder and Mii prompts are unverified.

## Version 0.4.5 (December 21, 2026): Smash 4 for Wii U

Adds Cemu 2.6, unpacked from `.runner-local/cemu-2.6/download/cemu-2.6-windows-x64.zip` (SHA-256 A6BCC2BC42A362D10213819948F3152FAE7D47F70067F25939B51D3DDCFB0896), and the Smash 4 runner files, along with everything in 0.4.4. The build also refuses Wii U images (.wua, .wud, .wux).

The installer is `.runner-local/releases/local-0.4.5/FantasySmashSetup.exe` (606,431,539 bytes), SHA-256 33A790C562445090148FD2A0F0AE7736100F8E3CF7EC3F4A8726D4F2EE2469B6. Installed over 0.4.3 on the match PC: `desktop.py --check` passed, all six games are listed and the saved state stayed. No Smash 4 match has been played on the installed copy yet, nor a recorded one. Ryan stopped further testing.

Inno Setup 6.4.3 is a portable copy from the maintainers' GitHub release (`innosetup-6.4.3.exe`, signed by Pyrsys B.V., SHA-256 F3C42116542C4CC57263C5BA6C4FEABFC49FE771F2F98A79D2F7628B8762723B). `build.ps1` finds it through `innoSetup` in `.runner-local/control/folders.json`. On the match PC, `.runner-local/releases`, `season-2`, `season-soak`, `batches`, `outage` and the recordings in Videos\Fantasy Smash are links to folders on another drive, because the system drive was nearly full (Ryan, December 21, 2026). Builds are staged in `builds` from the same file, and not during a match.

## Version 0.5.0 (December 22, 2026): voted songs, team Pokémon and YouTube lives

Built from main 381a173 with the Ultimate plugin already in the root (SHA-256 120e70360f79e28610fbddb355d249e1a0c767d7a78f3c01d4e0f036e0b880c3), not rebuilt, so the app has exactly the plugin that passed its battle.

The installer is `.runner-local/releases/local-0.5.0/FantasySmashSetup.exe` (652,560,120 bytes), SHA-256 990C84E3E94249EF94ACDEA85BD016AD3A197A47D6D4412B2B2D3FB2A130A9D6. Checked in the staged app: `FantasySmash.exe --check` passes, the packed plugin is the one above, `youtube.py`, `lives.py` and `league.py` are the same as main's, and League matches has the **Connect YouTube** button. Unverified: installing it, signing in to YouTube, and a match in any game played from this build. The Ultimate smoke test was stopped before its battle, because all tests were on hold.

## Version 0.6.0 (December 23, 2026): traits, payments and 3 against 3 in Ultimate

What is new for Ryan:

- **Traits work in Ultimate matches**, up to 1 main and 58 extra ones for a fighter. The main traits that did nothing before, such as heavier or faster, now count.
- **Paying for traits works**: a lower level, a starting percent (it comes back after every KO), being launched further, and fewer stocks.
- **Attack beats grab, grab beats shield, shield beats attack**, as in the real game. It was partly the wrong way round.
- **3 against 3 in Ultimate.**
- **An item that isn't on the list is reported**, and so is a wrong starting percent or song. The match plays on.
- **Trait tests** have a switch in the app: on or off, in a window or hidden, with a report and a live page.
- **A practice match in a game without its file says so**, and a practice match that failed no longer blocks a rehearsal.

Built from main 60e7e8e plus the version number, in the worktree of `app-060`, with the Ultimate mod already in the root (SHA-256 0f9731e6979b64e43f073429281940bd6cbb7ef32beed8d2a64d80b196e84229), not rebuilt. The mod and the runner files belong together: an older one of either doesn't fit the other.

The switch for the trait tests is shared by every copy of the app, and only one copy plays them at a time; if the installed app starts a stopped run again, it plays with this version's code.

The installer is `.runner-local/releases/local-0.6.0/FantasySmashSetup.exe` (652,661,343 bytes), SHA-256 2543B35B892578E808F0743F14AA4868A2641BF06656EDEB76735298BFC01833. Checked in the staged app: the app's own window check passes, the 83 packed source files equal the commit, and the mod is the one above.

One Ultimate match, 3 against 3 for 2 minutes in a window, was played from a copy of the packed app through the runner's league steps (claim, play, check, send), with a stand-in for the website. The game reported Weight ↑ as weight x1.1, ground speed x0.8 and jump x0.9 of a plain Mario, and Water Weakness as x1.2 water damage and nothing else. The payments held: 30% and 60% as it began, launched x1.4 and x1.6, one stock fewer, level 6. So did 12 extra traits on one fighter, the team items, Pokémon and Assist Trophies, and the song. The runner found nothing wrong.

Unverified: installing it, a match from the real website with this mod, the percent after a lost stock in this build, the switch for the trait tests from the packed app, and every other game.

## Which app to open (December 20, 2026)

The match PC's desktop has one icon, **Fantasy Smash**. It runs this source app (`tools/desktop/desktop.py` with `.runner-venv`), which has Melee, Smash 64 and Smash Remix. The installed Fantasy Smash Local 0.3.1 is Melee only. Its two desktop icons were moved to the Recycle Bin, and its Start menu entry is kept until G.6 rebuilds the installer with every game.

## Building the installer

Everything comes from main, in the project root: only the root has `node_modules` and the emulator downloads. Put this computer's `ISCC.exe` and a folder with room for the stage in `.runner-local/control/folders.json` (`innoSetup` and `builds`; example: tools/runner/folders.example.json). Close no running app, and install nothing without Ryan.

1. Check that the root is on main with nothing uncommitted, and note the commit.
2. Raise `AppVersion` in `setup.iss` on a branch and merge it.
3. `python tools/desktop/test_build_list.py`: every file the app's code imports is on the lists in `build.ps1`. Add a new runner, control or desktop file to its list there.
4. Heavy turn, about 5 minutes: `sh tools/runner/ultimate/plugin/build.sh`, in the root. Skip it when the root already has the plugin that passed its battle: a rebuild can give a different file. It needs Docker. Check that `target/aarch64-skyline-switch/release/libfantasy_smash.nro` is new.
5. Heavy turn, about 10 minutes: `powershell -ExecutionPolicy Bypass -File tools/desktop/build.ps1 -Assets "<project root>"`. It makes a new stage folder in `builds` and prints the installer's path. With `-Stage`, name a new, empty folder: files already in one are kept. It runs `desktop.py --check` and refuses game files, keys and saved state.
6. Copy `FantasySmashSetup.exe` to `.runner-local/releases/local-<version>/`, and record its size and SHA-256 here.
7. Tell Ryan it is ready. After it is installed, play one practice match of each game from it.
