"""Play one match live in a window, for people to watch. The command center starts this.

It writes what is happening to watch.json. If balance games were paused for the match, it starts them again afterwards.
"""

import datetime
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'runner'))

import jobs
from adapter import GameFailed
from background import take_turn
import games
from screen import Cues
from stream import Stream

TURN_SECONDS = 60


def main():
    watch = json.loads(jobs.WATCH.read_text())
    sys.stdout = sys.stderr = (jobs.FOLDER / 'play.log').open('a', encoding='utf8', buffering=1)  # pythonw has no console

    def save(**changes):
        watch.update(changes)
        jobs.write_json(jobs.WATCH, watch)
    save(pid=os.getpid(), created=jobs.created(os.getpid()))
    video = cues = None
    game = games.get(watch.get('game', 'melee'))
    if watch.get('record'):
        fighters = [game.characters[f['character']] for f in watch['settings']['fighters']]
        video, shown = Stream(None, game=game.id), []

        def on_show(on):
            video.show_game(on)
            if on:
                shown.append(on)
            elif shown:
                video.cut()  # the match is over

        def near():
            video.attach()
            video.record(f'{" + ".join(fighters[:2])} vs {" + ".join(fighters[2:])}')
        cues = Cues(on_show, near, watch['fullscreen'], game.wide)
    image = watch.get('image') or os.environ.get('FS_LOCAL_DISC')
    image = Path(image) if image else next(ROOT.glob('*v1.02).iso'))
    adapter = game.adapter(image, worker=2, window=True, fullscreen=watch['fullscreen'], frame=cues)
    turn = None
    try:
        turn = take_turn(TURN_SECONDS)
        if turn is None:
            raise GameFailed('Another run is still using the emulator')
        if watch.get('image') or 'FS_LOCAL_DISC' in os.environ:
            adapter.launch()
        if video:
            # OBS matches by executable. Avoid recording someone else's emulator that has the same program name.
            shared = {'ssb64': ('EmuHawk.exe', 'BizHawk'), 'smash-remix': ('EmuHawk.exe', 'BizHawk'), 'brawl': ('Dolphin.exe', 'Dolphin'), 'project-m': ('Dolphin.exe', 'Dolphin'),
                      'smash4': ('Cemu.exe', 'Cemu'), 'smash4-3ds': ('azahar.exe', 'Azahar'), 'ultimate': ('eden.exe', 'Eden')}
            if game.id in shared:
                exe, emulator = shared[game.id]
                other = subprocess.run(['tasklist.exe', '/FI', f'IMAGENAME eq {exe}', '/NH'],
                                       capture_output=True, timeout=10, creationflags=jobs.NO_WINDOW)
                if other.returncode or exe.lower().encode() in other.stdout.lower():
                    raise GameFailed(f'Close other {emulator} windows before recording {game.name}.')
            video.start()
            if not video.ready():
                save(video=f'No video was saved: {video.error or "OBS didn’t start"}')
        folder = jobs.FOLDER / 'matches' / datetime.datetime.now().strftime('%Y-%m-%d-%H%M%S')
        folder.mkdir(parents=True)
        adapter.setup_match(watch['settings'], folder)
        save(state='playing', since=time.time())
        replay = adapter.wait_for_end()
        stats = adapter.extract_stats(replay)
        wrong = adapter.verify(replay, watch['settings'])
        if game.id in ('ssb64', 'smash-remix'):
            from audit_ssb64 import audit
            try:
                events = audit(folder)
            except (OSError, ValueError, KeyError, IndexError, TypeError) as error:
                wrong.append(f'{game.name} trace: {error}')
            else:
                with (folder / 'stock-timeline.csv').open('w', encoding='utf8') as file:
                    file.write('frame,victim,credited,P1,P2,P3,P4\n')
                    for event in events:
                        file.write(','.join(map(str, event)) + '\n')
        save(state='finished', since=time.time(), winner=stats['winnerTeam'], lines=stats['lines'], wrong=wrong, replay=str(replay))
        with (jobs.FOLDER / 'history.jsonl').open('a') as history:
            history.write(json.dumps({'game': game.id, **{key: watch[key] for key in ('settings', 'winner', 'lines', 'since')}}) + '\n')
    except GameFailed as error:
        closed = watch['state'] == 'playing' and str(error) == 'Dolphin exited'
        save(state='failed', since=time.time(), error='The game window was closed' if closed else str(error))
    except Exception as error:
        save(state='failed', since=time.time(), error=f'{type(error).__name__}: {error}')
        raise
    finally:
        adapter.close()
        if video:
            video.stop()
        if turn is not None:
            turn.Close()
        jobs.resume_balance(watch)


if __name__ == '__main__':
    main()
