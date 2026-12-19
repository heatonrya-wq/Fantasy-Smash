# Local Slippi diagnostic

`smoke.py` launches Slippi with a temporary profile, drives four controller pipes and starts four CPUs on Battlefield. It exercises the Slippi connection and character, CPU level and stage setup using a free-for-all. The full doubles rules, team selection, handicap, item switches and gameplay recovery are part of the remaining runner proof.

With Python 3.10 and the Windows build of Slippi Dolphin 3.7.0, run from the project root in PowerShell. Supply the full paths to your local Slippi executable and Melee image.

```powershell
py -3.10 -m venv .runner-venv
& .runner-venv/Scripts/python.exe -m pip install -r tools/runner/requirements.txt
& .runner-venv/Scripts/python.exe tools/runner/smoke.py --dolphin $slippiExe --disc $meleeImage --output .runner-local/replays
```

The probe uses local spectator port 51443 and starts a separate emulator process. Close any other runner instance using that port or the controller pipes before launching. The output directory contains a fresh subdirectory for each run. Pass `--speed` to test faster emulation with the same graphical build.

From the project root with the API dependencies installed, inspect a completed capture with `node --import tsx tools/runner/inspect-replay.ts $replayPath`. This requires an end record and runs the backend parser. The output reports the stage, teams flag, players, CPU levels and parsed stock events. Keep game files and generated replays local.
