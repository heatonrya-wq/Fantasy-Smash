# Command center

A web page on Ryan's PC for running the emulator by hand. It is local on purpose, because it controls this PC. Friends use the deployed app.

- **Open it:** double-click "Fantasy Smash Command Center" on the desktop, or its taskbar icon. `launch.pyw` starts the server if it is down or its code has changed, then opens <http://127.0.0.1:3190>. `install.ps1` makes the desktop icon again.
- **League matches:** connect this PC to the live site once, with a code from Admin → Match PC. Then turn league matches on for match nights. Each match plays live at its scheduled time, at normal speed, and its result goes straight to the site. Choose a screen for the game and scoreboard, or "Nowhere" to play hidden. A practice match between two league teams uses their real settings and never counts. The PC can't go to sleep while this is on.
- **Play a match:** choose fighters, levels, items, stage, stocks and home team. The match opens in a window with sound, at normal speed. These are exhibition matches: they are not sent to the league.
- **Balance games:** start and stop them, see progress, and turn the nightly schedule on or off.
- **Results:** what the balance games show about fighters, items, levels, stages and partners. Click a column heading to sort by it, and again to reverse.

## How it works

- `server.py` serves the page and its requests, `jobs.py` starts and stops programs, `play.py` plays one match, `index.html` is the whole page, and `common.py` holds what the launcher and server share.
- `league.py` plays the site's matches, `connection.py` keeps the site's code encrypted for this Windows account, and `screen.py` lays out the scoreboard page and the game window.
- **Hidden matches don't draw.** On a desktop nobody can see, Dolphin freezes in the menus as soon as it has to draw. So a match is either in a window on a real screen, or hidden with graphics off. Don't test the window on a hidden desktop.
- **If the connection or the PC fails:** a finished game is kept in `league/unsent.json` and sent later, never played again. A game cut off part-way is played again. After two minutes of silence the site puts the match back in the queue, and the PC takes it back when it returns.
- **One emulator:** `play.py` and `tools/runner/nightly.py` both take the same Windows lock first (`take_turn` in `tools/runner/background.py`). Playing a match stops the balance games and starts them again afterwards. The balance game in progress is lost and played again.
- **Only this PC:** the server listens on 127.0.0.1, checks the address it was asked for, and requires a header that other websites cannot send.
- **Games outlive the page:** closing the browser or restarting the server does not stop a match or the balance games.
- Local files are in `.runner-local/control`: `watch.json` (the current match), `history.jsonl`, `matches/` (replays), `play.log` and `server.log`.

Tests: `.runner-venv\Scripts\python.exe tools/control/test_control.py`
