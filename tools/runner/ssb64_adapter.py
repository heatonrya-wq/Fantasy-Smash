"""Super Smash Bros. (N64) in BizHawk. ssb64/match.lua sets the battle up without menus and reports what happens.

The game credits knockouts and damage itself: each player's record holds the knockouts they scored on every other
player, the damage they took from every other player, and their self-destructs. Those counters decide who gets
the credit, instead of guessing from the last hit.
"""

import json
import os
import shutil
import threading
import time
from pathlib import Path

import match_trace as trace
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from games import ROOT, SSB64, sha256

BIZHAWK = ROOT / '.runner-local' / 'bizhawk' / 'app'
SCRIPT = Path(__file__).with_name('ssb64') / 'match.lua'
BIZHAWK_SHA256 = 'f8cdb93551a544f680bf3876d9d8d72643859e7a44a23b04e1a25b92e48f80cd'
RULE_STOCK = 2
FREQUENCY = {'off': 0, 'very_low': 1, 'low': 2, 'medium': 3, 'high': 4, 'very_high': 5}
FPS = 60
WATCHED_SIZE = (1440, 1080)  # what the N64 core draws at when Ryan watches; 4:3 like the game
HIDDEN_SIZE = (320, 240)  # the game's own size, cheapest for hidden runs
N64_SETTINGS = 'BizHawk.Emulation.Cores.Nintendo.N64.N64'


def configure(config, fast, watched, fullscreen):
    """Sets BizHawk's own settings file for one match. BizHawk keeps what the last run used, so every run states its
    speed and size: a hidden balance run must never leave the next watched match running fast or small."""
    data = json.loads(config.read_text(encoding='utf-8-sig'))
    data['ClockThrottle'] = not fast
    data['Unthrottled'] = False
    data['StartFullscreen'] = bool(watched and fullscreen)
    width, height = WATCHED_SIZE if watched else HIDDEN_SIZE
    core = data.setdefault('CoreSettings', {}).setdefault(N64_SETTINGS, {'$type': 'BizHawk.Emulation.Cores.Nintendo.N64.N64Settings, BizHawk.Emulation.Cores'})
    core['VideoSizeX'], core['VideoSizeY'] = width, height
    config.write_text(json.dumps(data, indent=2), encoding='utf8')
START_SECONDS = 120
STALL_SECONDS = 60  # no word from the game while a battle is on


def request_lines(settings, out, fast, limit_frames=None):
    """The request match.lua reads."""
    items = 0
    for item in settings.get('items') or []:
        items |= 1 << int(item)
    lines = [f"stage {settings['stage']}", f"stocks {settings['stocks']}", f'rules {RULE_STOCK}', f"minutes {settings.get('minutes', 100)}",
             f"team_attack {int(settings.get('team_attack', True))}", f'items {items}',
             f"rate {FREQUENCY[settings.get('item_frequency', 'off')] if items else 0}", f'fast {int(fast)}']
    if limit_frames:
        lines.append(f'limit_frames {limit_frames}')
    lines += [f"fighter {f['character']} {f['level']} {f['team']}" for f in settings['fighters']]
    return '\n'.join(lines + [f'out {out}']) + '\n'


def to_sample(row, before):
    """One trace sample from the game's counters. before is the previous row, or None."""
    fighters = []
    for victim, now in enumerate(row['p']):
        stock, percent, kos, taken, sds = now[0], now[1], now[2:6], now[6:10], now[10]
        hit_by = ko_by = None
        if before:
            old = before['p'][victim]
            gains = [taken[a] - old[6 + a] for a in range(4)]
            if max(gains) > 0:
                hit_by = gains.index(max(gains))
            if sds > old[10]:
                ko_by = -1
            else:
                for attacker, other in enumerate(row['p']):
                    if other[2 + victim] > before['p'][attacker][2 + victim]:
                        ko_by = attacker
        fighters.append({'stocks': stock + 1, 'percent': max(0, percent), 'hitBy': hit_by, **({'koBy': ko_by} if ko_by is not None else {})})
    return fighters


class Ssb64Adapter(GameAdapter):
    game_id = 'ssb64'

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, **_):
        self.image, self.worker, self.fast, self.window, self.frame = Path(image), worker, speed == 0, window, frame
        self.fullscreen = fullscreen
        self.process = self.thread = self.trace = None
        self.states, self.changed, self.done, self.error = [], threading.Condition(), False, None

    def launch(self):
        exe = BIZHAWK / 'EmuHawk.exe'
        for path in (exe, self.image, SCRIPT):
            if not path.is_file():
                raise FileNotFoundError(path)
        if sha256(exe) != BIZHAWK_SHA256:
            raise GameFailed('Smash 64 needs the verified BizHawk 2.11.1 build')
        return {'runtimeBuild': f'BizHawk 2.11.1 {BIZHAWK_SHA256[:16]}', 'gameImageSha256': SSB64.check_image(self.image)}

    def _copy(self):
        """A private BizHawk per worker, so settings and saves never mix."""
        copy = ROOT / '.runner-local' / 'bizhawk' / f'worker{self.worker}'
        if not (copy / 'EmuHawk.exe').exists():
            shutil.copytree(BIZHAWK, copy, dirs_exist_ok=True)
        if sha256(copy / 'EmuHawk.exe') != BIZHAWK_SHA256:
            raise GameFailed('The Smash 64 worker has a different BizHawk build')
        return copy

    def setup_match(self, settings, folder):
        self.close()
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        raw, request = folder / 'ssb64.raw.jsonl', folder / 'ssb64.request.txt'
        raw.unlink(missing_ok=True)
        request.write_text(request_lines(settings, raw, self.fast), encoding='utf8')
        app = self._copy()
        configure(app / 'config.ini', self.fast, self.window, self.fullscreen)
        os.environ['FS64_REQUEST'] = str(request)
        self.process = BackgroundProcess([app / 'EmuHawk.exe', f'--lua={SCRIPT}', self.image], window=self.window, folder=app)
        if self.frame:  # out of sight while it boots; placed when the battle starts (see match.py for the cues)
            self.frame.hold(self.process.pid)
        self.settings, self.folder, self.raw = settings, folder, raw
        self.states, self.done, self.error = [], False, None
        deadline = time.monotonic() + START_SECONDS
        while time.monotonic() < deadline:
            if raw.exists() and raw.stat().st_size:
                if self.frame:
                    self.frame.near()
                    self.frame.show()
                first = json.loads(raw.read_text(encoding='utf8').splitlines()[0])
                self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', 'ssb64', settings, self._read(first), FPS, measures=())
                self.thread = threading.Thread(target=self._follow, daemon=True)
                self.thread.start()
                return
            if self.process.poll() is not None:
                break
            time.sleep(0.25)
        self.close()
        raise GameFailed('Smash 64 did not start the battle')

    @staticmethod
    def _read(first):
        return {'stage': first['stage'], 'stocks': first['stocks'],
                'items': [kind for kind in range(32) if first['items'] & (1 << kind)],
                'item_frequency': next(name for name, rate in FREQUENCY.items() if rate == first['rate']),
                'team_attack': bool(first['team_attack']),
                'fighters': [{'character': f['kind'], 'level': f['level'], 'team': f['team']} for f in first['fighters']]}

    def _follow(self):
        before, last, quiet = None, 0, time.monotonic()
        try:
            with self.raw.open(encoding='utf8') as file:
                while True:
                    line = file.readline()
                    if not line or not line.endswith('\n'):
                        if self.process.poll() is not None and not line:
                            raise GameFailed('Smash 64 closed before the battle ended')
                        if time.monotonic() - quiet > STALL_SECONDS:
                            raise GameFailed('Smash 64 stopped responding')
                        time.sleep(0.05)
                        continue
                    quiet = time.monotonic()
                    row = json.loads(line)
                    if row['kind'] == 'sample':
                        last = row['frame']
                        self._tell(self.trace.sample(last, to_sample(row, before)))
                        before = row
                    elif row['kind'] == 'end':
                        if self.frame:
                            self.frame.over()
                        self._tell(self.trace.end(max(last, row['frame']), 'stocks'))
                        return
        except Exception as error:  # noqa: BLE001 - reported by wait_for_end
            self.error = error if isinstance(error, GameFailed) else GameFailed(f'{type(error).__name__}: {error}')
        finally:
            with self.changed:
                self.done = True
                self.changed.notify_all()

    def _tell(self, state):
        with self.changed:
            self.states.append(state)
            self.changed.notify_all()

    def follow(self, folder):
        sent = 0
        while True:
            with self.changed:
                self.changed.wait_for(lambda: self.done or len(self.states) > sent)
                fresh, finished = self.states[sent:], self.done
            sent += len(fresh)
            yield from fresh
            if finished and sent == len(self.states):
                return

    def wait_for_end(self):
        try:
            self.thread.join()
            if self.error:
                raise self.error
            return self.folder / 'Game.trace.jsonl'
        finally:
            self.close()

    def finished_recording(self, folder):
        return trace.finished(folder)

    def extract_stats(self, recording):
        return trace.read(recording)[1]

    def verify(self, recording, settings):
        start, _ = trace.read(recording)
        requested = dict(settings, items=sorted(settings.get('items') or []),
                         item_frequency=settings.get('item_frequency', 'off') if settings.get('items') else 'off',
                         team_attack=settings.get('team_attack', True))
        return trace.mismatches(start, requested, ('stage', 'stocks', 'items', 'item_frequency', 'team_attack'))

    def close(self):
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process = self.process, None
            process.kill_all()
            process.wait()
