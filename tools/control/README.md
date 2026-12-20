# Command center

The Windows desktop app is the default for existing desktop and taskbar shortcuts when installed. See [the desktop guide](../desktop/README.md) for its controls, validation and limits. The legacy browser files remain here for rollback. Retiring the launcher does not stop any active workers.

## League and broadcast controls

The native panel reuses the local runner, replay recovery, OBS and display code below. The [desktop guide](../desktop/README.md) describes manual activation and priority. The browser server is retired as a launcher. The historical implementation notes below describe its files.

- **League matches:** connect this PC to the live site once, with a code from Admin → Match PC. Then turn league matches on for match nights. Each match plays live at its scheduled time, at normal speed, and its result goes straight to the site. Choose a screen for the game and scoreboard, or "Nowhere" to play hidden. A practice match between two league teams uses their real settings and never counts. The PC can't go to sleep while this is on.
- **YouTube stream:** tick "Stream to YouTube" before turning on league matches or playing a practice match. Friends in a league watch on the site's live page. For each match night, make a new unlisted stream in YouTube Studio with auto-start, auto-stop and embedding on, then paste its link. With league matches on, the stream starts by itself 10 minutes before the first match and ends after the wrap-up. Choose "Off screen" to keep the game off every screen; its sound still plays here.
- **Quick match:** choose fighters, levels, items, stage, stocks and home team, then select **Start match**. The match opens in a window with sound, at normal speed. These are exhibition matches: they are not sent to the league.
- **Save a video:** select **Record match** on Quick match or **Save a video** on League matches, and each match becomes one video in the Videos folder under "Fantasy Smash", named after its date and fighters. League and practice videos look like the stream, with the scoreboard and pop-ups. Quick match videos show only the game, in a larger window. It works with or without YouTube, about 45 MB a minute. Hidden matches have no picture to save. "Stop now" keeps what was saved so far, named only by its date.
- **Balance games:** start and stop them, see progress, and turn the nightly schedule on or off.
- **Results:** what the balance games show about fighters, items, levels, stages and partners. Click a column heading to sort by it, and again to reverse.

## How it works

- `server.py` serves the page and its requests, `jobs.py` starts and stops programs, `play.py` plays one match, `index.html` is the whole page, and `common.py` holds what the launcher and server share.
- `league.py` plays the site's matches, `connection.py` keeps the site's code encrypted for this Windows account, and `screen.py` lays out the scoreboard page and the game window.
- **Hidden matches don't draw.** On a desktop nobody can see, Dolphin freezes in the menus as soon as it has to draw. So a match is either in a window on a real screen, or hidden with graphics off. Don't test the window on a hidden desktop.
- **If the connection or the PC fails:** a finished game is kept in `league/unsent.json` and sent later, never played again. A game cut off part-way is played again. After two minutes of silence the site puts the match back in the queue, and the PC takes it back when it returns.
- **What the stream can show:** `stream.py` runs a private copy of OBS and rewrites its whole setup at each start: the game window and its sound, matched on the program `Slippi_Dolphin_worker2.exe` alone, the site's `/live` and `/live/overlay` pages, and music from `.runner-local/control/music`. There is no desktop capture, microphone or desktop sound. `stream_guard.lua` runs inside OBS, checks this five times a second, and stops the stream if anything else appears. The game is only on while a game is played, so its menus are never seen. OBS's network remote control stays off; requests go through files.
- **The stream key** is encrypted for this Windows account in `stream.bin`. OBS needs it in a file of its own, which is deleted when OBS closes.
- **The stream never holds up a match.** If OBS or YouTube fails, the command center says so and the match goes on. It follows the show: the site says when the show is on, and which screen (`apps/api/src/services/show.ts`).
- **Music** plays on every screen except the games and fades out before a game appears. `make_music.py` wrote the three placeholder tracks there. To change the music, put other files (MP3, M4A, OGG, Opus, FLAC or WAV) in that folder and delete those three. With the folder empty, the show is quiet. Music files stay out of Git.
- **Knockout clips** (`highlights.py`): while streaming, OBS keeps the last 11 seconds in memory and saves them shortly after each knockout. From 15 seconds after the match, the best three play over the result, in the order they happened. Spikes, item knockouts, two at once, early knockouts and the one that wins a game count for more. Self-destructs and knocked-out partners are left out. The guard plays clips only from `.runner-local/control/stream/clips`, and they are deleted before the next match and when the stream ends. They are on the stream and in test-season shows, where Next segment ends them. A TV and the video of a single match don't show them.
- **Between games** the PC waits 35 seconds. With choosing characters, that makes about a minute.
- **OBS** is the portable 33.0.3 in `.runner-local/obs/app`, not installed in Windows. To get it again, unpack `OBS-Studio-33.0.3-Windows-x64.zip` from github.com/obsproject/obs-studio there, SHA-256 `18a68c325adbda6f6082d5281021a8d1e35a6432842800618e8690b71925c107`. All its built-in parts must stay; it doesn't start without them.
- **Saved videos** come from the same OBS setup, so they can't show anything else on this PC either. `play.py` uses the emulator copy that OBS looks for (worker 2). OBS starts before the match, and the match waits for it up to 40 seconds. A video needs 5 GB free.
- **Video size:** 1080p60 on the graphics card, or 720p60 on the processor when the NVIDIA driver is too old for OBS.
- **One emulator:** `play.py` and `tools/runner/nightly.py` both take the same Windows lock first (`take_turn` in `tools/runner/background.py`). Playing a match stops the balance games and starts them again afterwards. The balance game in progress is lost and played again.
- **Only this PC:** the server listens on 127.0.0.1, checks the address it was asked for, and requires a header that other websites cannot send.
- **Games outlive the page:** closing the browser or restarting the server does not stop a match or the balance games.
- Local files are in `.runner-local/control`: `watch.json` (the current match), `history.jsonl`, `matches/` (replays), `play.log` and `server.log`.

Tests: `.runner-venv\Scripts\python.exe tools/control/test_control.py`

## Test season rehearsal

In **League matches**, choose **Show on** and optionally **Save a video**. Under **Test season rehearsal**, click **Find test seasons**, choose an active test season, and click **Start rehearsal**. Choose **Off screen** with recording or streaming for a run that stays out of the way. **Nowhere** has no picture and cannot be used here.

- The PC advances the selected season through downtime automatically. On air, **Next segment** advances the opening, pregame, vote close, breaks, postgame or wrap-up. It cannot skip a game. The admin website’s simulated jump controls are blocked for this season while the PC owns the clock.
- The normal emulator runs at match speed. A finished replay updates the test season’s score and moves its clock by the length of the game. The results persist in that season. **Stop after this match** lets the current set finish. **Stop now** interrupts it. Select the season again to continue. A dropped PC session expires after two minutes.
- **Save a video** keeps a full show, from its opening through the wrap-up. For a local rehearsal, leave **Send this rehearsal to YouTube** unchecked. This separate box resets each start. If selected, it uses the configured YouTube destination, which should be set up for testing. Anyone with an unlisted link may watch. The site sends that video link only to the admin viewing the selected test season.
- A pending real match takes priority before the rehearsal or between matches. If the PC reports a real match waiting, turn on normal league matches to play it.

The site and PC need matching versions. The API applies migration 016. The normal runner queue, public scoreboard, public video and public score events exclude rehearsals. The TV and OBS use a temporary read-only ticket for the selected show. Keep browser-source URLs private.
