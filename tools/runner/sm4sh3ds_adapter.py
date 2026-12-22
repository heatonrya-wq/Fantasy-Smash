"""Super Smash Bros. for Nintendo 3DS (USA, Rev 11) in Azahar 2127.1.1. Python reads and writes the game's memory and
presses its buttons and touch screen through Azahar's scripting port (azahar.py); nothing is patched into the game.

No decompilation or symbol map exists for Smash 4, so the layouts here were found live (docs/multi-game-plan.md, G.4).
Match setup is in sm4sh3ds_setup.py. During the battle, each fighter has a stats object on the heap
(sm4sh3ds_setup.fighter_objects): +0x08 its player, +0x14 its fighter kind, +0xD0 its damage, +0xDC its falls, +0xE0 its
stocks left, +0xE4 the stocks it took from each player and +0x848 the damage it took from each player (its own column
stays 0). This is the Wii U entry's layout from the damage on, with the received damage 0xC bytes nearer, so the trace
comes from the same counters and the game's own counters decide who gets the credit (sm4sh_adapter.to_sample).
"""

import struct
import threading
import time
from pathlib import Path

import azahar
import match_trace as trace
import sm4sh3ds_catalog as catalog
import sm4sh3ds_setup as setup_
import sm4sh3ds_songs
import sm4sh_music
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from games import sha256
from sm4sh_adapter import to_sample

FPS = 60
PLAYERS = 4
BOOT_SECONDS = 150
START_SECONDS = 60
LOAD_SECONDS = 60
STARTS = 3  # setup goes through the game's menus, so a failed start closes the game and tries again
STALL_SECONDS = 60
SAMPLE_SECONDS = 1 / 30
KIND, DAMAGE, FALLS, STOCKS, TAKEN, RECEIVED = 0x14, 0xD0, 0xDC, 0xE0, 0xE4, 0x848


class Sm4sh3dsAdapter(GameAdapter):
    game_id = 'smash4-3ds'

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, **_):
        import games
        self.game = games.get(self.game_id)
        self.image, self.worker, self.window, self.fullscreen, self.frame = Path(image), worker, window, fullscreen, frame
        self.process = self.thread = self.trace = self.rpc = None
        self.states, self.changed, self.done, self.error = [], threading.Condition(), False, None

    def launch(self):
        exe = azahar.APP / 'azahar.exe'
        for path in (exe, self.image):
            if not path.is_file():
                raise FileNotFoundError(path)
        if sha256(exe) != azahar.AZAHAR_SHA256:
            raise GameFailed('Smash 4 for 3DS needs the verified Azahar 2127.1.1 build')
        return {'runtimeBuild': f'Azahar 2127.1.1 {azahar.AZAHAR_SHA256[:16]}', 'gameImageSha256': self.game.check_image(self.image)}

    def setup_match(self, settings, folder):
        self.close()
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        if len(settings['fighters']) != PLAYERS:
            raise GameFailed('Smash 4 for 3DS matches need four fighters')
        unknown = set(settings.get('items') or []) - set(catalog.ITEMS)
        if unknown:
            raise GameFailed(f'Not Smash 4 for 3DS items: {sorted(unknown)}')
        missing = [f['character'] for f in settings['fighters'] if f['character'] not in catalog.KIND_UI]
        if missing:
            raise GameFailed(f'Not Smash 4 for 3DS fighters: {missing}')
        if settings['stage'] not in catalog.STAGES:
            raise GameFailed(f"Not a Smash 4 for 3DS stage: {settings['stage']}")
        azahar.configure(self.window, self.fullscreen)
        self.settings, self.folder = settings, folder
        self.states, self.done, self.error = [], False, None
        for attempt in range(STARTS):
            self.rpc = azahar.Rpc()
            self.process = BackgroundProcess([azahar.APP / 'azahar.exe', *(['-f'] if self.window and self.fullscreen else []), self.image],
                                             window=self.window, folder=azahar.APP)
            if self.frame:  # out of sight while it boots; placed when the battle starts
                self.frame.hold(self.process.pid)
            try:
                read = self._start(settings)
                break
            except Exception as error:
                closed = not self._alive()  # someone closed the window: leave it closed
                self.close()
                if closed or attempt == STARTS - 1 or not isinstance(error, GameFailed):
                    raise
                print(f'Starting Smash 4 for 3DS again: {error}', flush=True)
        self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', self.game_id, settings, read, FPS, measures=())
        self.thread = threading.Thread(target=self._follow, daemon=True)
        self.thread.start()

    def _alive(self):
        return self.process is not None and self.process.poll() is None

    def _start(self, settings):
        deadline = time.monotonic() + START_SECONDS
        while self.window and not azahar.only_game_window(self.process.pid):
            if not self._alive():
                raise GameFailed('Azahar closed before the game started')
            if time.monotonic() > deadline:
                raise GameFailed('Azahar did not open the game window')
            time.sleep(0.2)
        while not self.rpc.ready():
            if not self._alive():
                raise GameFailed('Azahar closed before the game started')
            if time.monotonic() > deadline:
                raise GameFailed('Azahar did not open its scripting port')
            time.sleep(0.5)
        setup = setup_.Setup(self.rpc, self._alive)
        setup.boot(BOOT_SECONDS)
        setup.ready()
        setup.choose(settings)
        setup.set_rules(settings)
        slots = setup.blocks()
        if settings.get('song'):
            self._set_song(settings)
        self.rpc.press('START', seconds=0.15, gap=2.5)
        if self.frame:  # a stream needs a moment to get hold of the game, so before it leaves the menus
            self.frame.near()
        setup.choose_stage(settings['stage'])
        if self.frame:  # in the picture while it loads, so the countdown is seen
            self.frame.show()
        self.objects = setup.wait(LOAD_SECONDS, 'the battle', lambda: self._objects(settings['stocks']), every=0.5)
        read = setup.read_battle()
        wrong = setup_.wrong_items(read, settings)
        if wrong:
            raise GameFailed('Smash 4 for 3DS started with the wrong items: ' + '; '.join(wrong))
        kinds = [struct.unpack('<i', self.rpc.read(self.objects[k] + KIND, 4))[0] for k in range(PLAYERS)]
        read['fighters'] = [{'character': kind, 'level': s['level'], 'team': s['team']} for kind, s in zip(kinds, slots)]
        read['song'] = self._song(settings['stage'])
        return read

    def _set_song(self, settings):
        low, high = setup_.HEAP
        sm4sh_music.set_song(self.rpc.read, self.rpc.write, [(low, setup_.scan(self.rpc, low, high))],
                             sm4sh3ds_songs, settings['stage'], settings['song'], sm4sh_music.N3DS)

    def _song(self, stage):
        """The stage's song whose sound bank the game has open. None unless it is exactly one of them."""
        heap = setup_.scan(self.rpc, *setup_.HEAP).tobytes()
        songs = {song for song, _, _ in sm4sh3ds_songs.SONGS[stage][1] if b'/snd_bgm_' + sm4sh3ds_songs.BANKS[song].encode() + b'.nus3bank' in heap}
        return songs.pop() if len(songs) == 1 else None

    def played_song(self, recording, settings):
        song = trace.read(recording)[0]['read'].get('song')
        return str(song) if song and settings.get('song') else None

    def _objects(self, stocks):
        """The four fighters' stats objects in player order, once the battle has them all with full stocks."""
        found = setup_.fighter_objects(self.rpc)
        if sorted(found) != list(range(PLAYERS)):
            return None
        objects = [found[k] for k in range(PLAYERS)]
        if all(struct.unpack('<i', self.rpc.read(o + STOCKS, 4))[0] == stocks for o in objects):
            return objects
        return None

    def counters(self):
        rows = []
        for o in self.objects:
            raw = self.rpc.read(o + DAMAGE, RECEIVED + 16 - DAMAGE)
            damage, = struct.unpack_from('<f', raw, 0)
            falls, stocks = struct.unpack_from('<2i', raw, FALLS - DAMAGE)
            taken = struct.unpack_from('<4i', raw, TAKEN - DAMAGE)
            received = struct.unpack_from('<4f', raw, RECEIVED - DAMAGE)
            rows.append([stocks, round(damage, 2), falls, *taken, *(round(x, 2) for x in received)])
        return rows

    def _follow(self):
        before, last, quiet, start = None, 0, time.monotonic(), time.monotonic()
        teams = [f['team'] for f in self.settings['fighters']]
        try:
            while True:
                if not self._alive():
                    raise GameFailed('Smash 4 for 3DS closed before the battle ended')
                try:
                    rows = self.counters()
                except (TimeoutError, OSError):
                    time.sleep(0.2)
                    continue
                frame = int((time.monotonic() - start) * FPS)
                if rows != before:
                    last, quiet = frame, time.monotonic()
                    self._tell(self.trace.sample(frame, to_sample(rows, before)))
                    before = rows
                elif time.monotonic() - quiet > STALL_SECONDS * 10:
                    raise GameFailed('Smash 4 for 3DS stopped changing')
                if len({team for team, row in zip(teams, rows) if row[0] > 0}) <= 1:
                    if self.frame:
                        self.frame.over()
                    self._tell(self.trace.end(last, 'stocks'))
                    return
                time.sleep(SAMPLE_SECONDS)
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
        read = start['read']
        wrong = trace.mismatches(start, settings, ('stage', 'stocks'))
        if read.get('rule') != setup_.RULE_STOCK:
            wrong.append(f"rule: asked stock, got {read.get('rule')}")
        if read.get('teams') != 1:
            wrong.append('not a team battle')
        wrong += setup_.wrong_items(read, settings)
        return wrong

    def close(self):
        if self.rpc is not None:
            try:
                self.rpc.close()
            except OSError:
                pass
            self.rpc = None
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process = self.process, None
            process.kill_all()
            process.wait()
