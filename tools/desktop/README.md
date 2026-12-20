# Fantasy Smash Local for Windows x64

Run FantasySmashSetup.exe as the Windows user who will play. The installer uses the current account's local Programs directory. Opening at sign-in is optional and off on a fresh install. Change it in the app header. Launching the app starts no games.

Choose or drop your own unmodified Melee NTSC 1.02 ISO. Keep the file in place. The app records its path locally and verifies the image against the runner's pinned hash. The game file and personal settings are excluded from the installer.

Choose two fighters per side, levels, items, home advantage, stocks and stage. Play match opens a game window. Save video needs 5 GB free and records through a private OBS copy. Replays and recordings have separate folder buttons. Balance runs hidden games until the local time shown. Enter a 24-hour time such as 08:00. A manual game pauses balance games, which resume afterwards. Stop games explicitly before quitting or uninstalling, as the workers can outlive the window.

This edition operates locally only. No browser, website credentials, hosted matches, remote PC management, wagering, shared broadcast or online failover. The emulator lock applies within the Windows session. No automatic updater or scheduled overnight startup.

## Build and check

Use a fresh staging directory for each release. Run PowerShell 7 with the project Node dependencies, Python 3.10 x64 including Tk, the project's Windows runner environment (melee 0.47.3, NumPy, pywin32), .NET Framework 4.x compiler, and Inno Setup 6.4.3. Pass the checkout containing the original Slippi mainline beta 21 and OBS 33.0.3 zip archives as Assets. The build checks both archive hashes and copies only selected dependencies and local code. Never build from a used app installation.

    pwsh -File tools/desktop/build.ps1 -Assets . -Compiler C:\path\to\ISCC.exe
    .runner-venv\Scripts\python.exe tools/desktop/test_local.py
    .runner-venv\Scripts\python.exe tools/runner/test_runner.py MatchTests ShaderTests BatchTests

The installer is unsigned. Keep generated binaries outside Git. Run FantasySmash.exe --check for a hidden window construction and runtime check. The optional smoke_local.py takes a disposable unpacked app path and an ISO path. It starts one hidden match via background.py and checks the resulting replay. Run checks in background per AGENTS.md.

## Validation on December 20, 2026

Four local control tests and 23 offline runner tests passed. The unpacked runtime completed a hidden one-stock match, extracted four stat lines and verified the requested settings. The first smoke harness incorrectly ran inside a spawned worker. Adding a main guard fixed that test. Interactive drag and drop, visible game layout, OBS capture and a second physical Windows PC remain unverified.

A temporary per-user silent install, installed FantasySmash.exe --check and silent uninstall all exited 0. No autorun was registered and the file scan found no ISO, replay, connection file, stream key or history. Uninstall left the runtime-created startup.log. The installer is 329,928,516 bytes, SHA-256 E30209FCD232068D0571CDB276C1B58625A90AA105C0E3FB7C1B00184712830A. The local release is in .runner-local/releases/local-0.1.0/.
