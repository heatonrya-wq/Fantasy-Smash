"""Melee on Slippi Dolphin, behind the runner's game interface."""

import hashlib
import json
import subprocess
from pathlib import Path

from melee.slippstream import EnetDisconnected

from adapter import GameAdapter, GameFailed
from match import Session
from match_codes import Match
from smoke import finalized_capture

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DISC_SHA256 = '0de05981a34156b9cedcef73c73d4244ac05cf6149ab3c9cfed917698819e464'  # NTSC 1.02


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as file:
        while chunk := file.read(1 << 22):
            digest.update(chunk)
    return digest.hexdigest()


def node_command(script):
    bundled = ROOT / 'runtime' / 'node.exe'
    if bundled.exists():
        return [str(bundled), str(HERE / Path(script).with_suffix('.cjs'))]
    return ['node', '--import', 'tsx', str(HERE / script)]


def node(script, *arguments):
    return subprocess.run([*node_command(script), *map(str, arguments)], cwd=ROOT, capture_output=True, text=True,
                          encoding='utf8', creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))


class MeleeAdapter(GameAdapter):
    game_id = 'melee'

    def __init__(self, dolphin, disc, port=51443, speed=1, graphics=True, worker=0, window=False, fullscreen=False, frame=None, live=False):
        """With live, the program that reads the scores starts with the emulator. It takes seconds to load, and the first knockout won't wait."""
        self.live = live
        self.dolphin, self.disc = Path(dolphin).resolve(), Path(disc).resolve()
        self.options = {'port': port + worker, 'worker': worker, 'speed': speed, 'graphics': graphics, 'window': window, 'fullscreen': fullscreen, 'frame': frame}
        self.session = self.follower = None

    def launch(self):
        for path in (self.dolphin, self.disc):
            if not path.is_file():
                raise FileNotFoundError(path)
        image = sha256(self.disc)
        if image != DISC_SHA256:
            raise ValueError('The disc image is not the pinned Melee NTSC 1.02 image')
        return {'runtimeBuild': f'{self.dolphin.name} {sha256(self.dolphin)[:16]}', 'gameImageSha256': image}

    def setup_match(self, settings, folder):
        match = Match.from_dict(settings)
        self.close()
        if self.live:
            self._start_follower(folder)
        self.session = Session(match, self.dolphin, self.disc, Path(folder), log=lambda message: None, **self.options)
        try:
            self.session.load()
        except EnetDisconnected as error:
            self.close()
            raise GameFailed('Lost the Slippi connection') from error
        except BaseException:
            self.close()
            raise

    def _start_follower(self, folder):
        # The program ends when its input closes, so it never outlives this one.
        self.follower = subprocess.Popen([*node_command('live-stats.ts'), str(folder)], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         stderr=subprocess.DEVNULL, text=True, encoding='utf8',
                                         creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'BELOW_NORMAL_PRIORITY_CLASS', 0))

    def follow(self, folder):
        if self.follower is None:
            self._start_follower(folder)
        with self.follower as process:
            for line in process.stdout:
                yield json.loads(line)

    def wait_for_end(self):
        try:
            return self.session.finish()
        except EnetDisconnected as error:
            raise GameFailed('Lost the Slippi connection') from error
        finally:
            self.close()

    def finished_recording(self, folder):
        return finalized_capture(Path(folder))

    def extract_stats(self, recording):
        result = node('extract-stats.ts', recording)
        if result.returncode:
            raise GameFailed(f'Could not read the replay: {result.stderr.strip()[-300:]}')
        return json.loads(result.stdout)

    def verify(self, recording, settings):
        match = Match.from_dict(settings)
        request = Path(recording).with_suffix('.request.json')
        request.write_text(json.dumps({**settings, 'fighters': [vars(fighter) for fighter in match.fighters], 'items': match.items, 'item_owners': match.item_owners, 'summons': match.summons}))
        result = node('verify-replay.ts', request, recording)
        if result.returncode == 0:
            return []
        found = [line[2:] for line in result.stderr.splitlines() if line.startswith('- ')]
        return found or [f'checker failed: {result.stderr.strip()[-300:]}']

    def played_song(self, recording, settings):
        return settings.get('song')  # written into the game's own song pick (match_codes.py), which has nothing else to choose

    def close(self):
        if self.follower is not None:
            follower, self.follower = self.follower, None
            follower.kill()
        if self.session is not None:
            session, self.session = self.session, None
            session.close()
