"""Super Smash Bros. for Nintendo 3DS (USA, Rev 11) in Azahar 2127.1.1. Python reads and writes the game's memory and
presses its buttons and touch screen through Azahar's scripting port (azahar.py); the game file is never changed.

No decompilation exists for Smash 4, so the layouts here were found live, with the function names the game's own static.crs
gives (docs/multi-game-plan.md, G.4). Small routines go into the running game's memory for each match (sm4sh3ds_codes.py).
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
import sm4sh3ds_codes as codes
import sm4sh3ds_setup as setup_
import sm4sh3ds_songs
import sm4sh_music
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from games import sha256
from sm4sh_adapter import see_out, shared_stocks, to_sample
from ultimate_setup import knockback_taken

FPS = 60
PLAYERS = 4
BOOT_SECONDS = 150
START_SECONDS = 60
LOAD_SECONDS = 60
STARTS = 3  # setup goes through the game's menus, so a failed start closes the game and tries again
PLAYING = 0x083B4934  # the music ID the game plays, 0x100 after the path of the sound bank it has open
STALL_SECONDS = 60
SAMPLE_SECONDS = 1 / 30
TEAM, FIGHTERS = 0x1C, 0xD68  # in an entry: its team; how many fighters it has, then their addresses from 8 bytes on
ITEM_OBJECT = 4  # the top four bits of an item's battle object ID
HIT_FRAMES = 30  # a launch this recent belongs to the damage just counted
ZONES = {0: ('top', None), 1: ('bottom', None), 2: ('side', 'left'), 3: ('side', 'right')}
POSTURE, DEPTH = 0x73A8, 0x1C  # in a fighter: -> where it is, and how far into or out of the picture
FAR = 20  # a fighter that far behind the stage is flying off as a star
LINGERS = 60  # frames: a plain KO counts at once, a star or screen KO after about 130 or 143
KIND, DAMAGE, FALLS, STOCKS, TAKEN, RECEIVED = 0x14, 0xD0, 0xDC, 0xE0, 0xE4, 0x848


class Sm4sh3dsAdapter(GameAdapter):
    game_id = 'smash4-3ds'

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, **_):
        import games
        self.game = games.get(self.game_id)
        self.image, self.worker, self.window, self.fullscreen, self.frame = Path(image), worker, window, fullscreen, frame
        self.fast = speed == 0 and not window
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
        azahar.configure(self.window, self.fullscreen, scale=1 if self.fast else 3, fast=self.fast)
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
                closed = self.process.poll() == 0  # someone closed the window: leave it closed. A crash ends with another code
                self.close()
                if isinstance(error, TimeoutError):
                    error = GameFailed(str(error))
                if closed or attempt == STARTS - 1 or not isinstance(error, GameFailed):
                    raise error
                print(f'Starting Smash 4 for 3DS again: {error}', flush=True)
        self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', self.game_id, settings, read, FPS, measures=('item', 'zone', 'spike'))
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
        setup.dress(settings)
        slots = setup.blocks()
        costumes = setup_.costumes(settings['fighters'])
        if settings.get('song'):
            self._set_song(settings)
        self.rpc.press('START', seconds=0.15, gap=2.5)
        if self.frame:  # a stream needs a moment to get hold of the game, so before it leaves the menus
            self.frame.near()
        setup.choose_stage(settings['stage'])
        if self.frame:  # in the picture while it loads, so the countdown is seen
            self.frame.show()
        if settings.get('minutes'):
            until = time.monotonic() + LOAD_SECONDS
            while not setup.entries() and time.monotonic() < until:
                setup.check()
                setup.exact_time(settings['minutes'])
                time.sleep(0.02)
        self.objects = setup.wait(LOAD_SECONDS, 'the battle', lambda: self._objects(settings['stocks']), every=0.5)
        self.entries = setup.entries()  # their fighters come a moment later, and what each player was given is settled by then
        setup.wait(LOAD_SECONDS, 'the fighters', lambda: all(self.rpc.u32(entry + FIGHTERS + 8) for entry in self.entries), every=0.05)
        self._add_to_battle(setup, settings)
        read = setup.read_battle()
        on = int.from_bytes(bytes.fromhex(read.pop('item_kinds')), 'little')
        read['items'] = sorted({item for kind, item in setup.switch_kinds().items() if on >> kind & 1}) if read['items_on'] else []
        read['item_owners'] = self.owned
        wrong = setup_.wrong_items(read, settings)
        if abs(read['minutes'] - (settings.get('minutes') or 0)) > 0.01:
            wrong.append(f"minutes: asked {settings.get('minutes') or 0}, got {read['minutes']}")
        if wrong:
            raise GameFailed('Smash 4 for 3DS started with the wrong settings: ' + '; '.join(wrong))
        kinds = [struct.unpack('<i', self.rpc.read(self.objects[k] + KIND, 4))[0] for k in range(PLAYERS)]
        worn = [self.rpc.u8(setup_.PLAYERS + setup_.PLAYER_STRIDE * k + setup_.PLAYER_COSTUME) for k in range(PLAYERS)]
        read['fighters'] = [{'character': kind, 'level': s['level'], 'team': self.rpc.u32(entry + TEAM), 'costume': costume,
                             'costume_asked': asked, 'knockback_taken': round(self.rpc.f32(entry + setup_.KNOCKBACK), 5)}
                            for kind, s, entry, costume, asked in zip(kinds, slots, self.entries, worn, costumes)]
        read['song'] = self._song(settings['stage'])
        return read

    def _add_to_battle(self, setup, settings):
        """What the game's rules can't say, once the battle is loaded and nobody can move yet: whose items are whose, handicaps
        and the exact time. The list-keeping routines go in for every match."""
        kind_of = {item: kind for kind, item in catalog.OBJECT_KINDS.items()}
        owners = {kind_of[int(item)]: team for item, team in (settings.get('item_owners') or {}).items() if int(item) in kind_of}
        try:
            codes.install(self.rpc, owners)
        except ValueError as error:
            raise GameFailed(f'Smash 4 for 3DS: {error}')
        self.owned = len(owners)
        self.owners = owners
        self.ratios, self.put_back = knockback_taken(settings['fighters']), []
        for entry, ratio in zip(self.entries, self.ratios):
            self.rpc.write(entry + setup_.KNOCKBACK, struct.pack('<f', ratio))
        if settings.get('minutes'):
            setup.wait(LOAD_SECONDS, 'the clock', setup.clock_is_set, every=0.05)
        self.setup = setup
        self.first_frame = self.rpc.u32(setup_.FRAMES)

    def _keep_handicaps(self, frame, rows):
        """The game puts some fighters' handicap back to none during a battle (seen in the show of December 22, 2026; what does it
        is not known yet). Set it again, and keep when it happened: [frame, player, what it had become]."""
        for player, (entry, ratio, row) in enumerate(zip(self.entries, self.ratios, rows)):
            now = self.rpc.f32(entry + setup_.KNOCKBACK)
            if row[0] > 0 and abs(now - ratio) > 0.001:
                self.rpc.write(entry + setup_.KNOCKBACK, struct.pack('<f', ratio))
                self.put_back.append([frame, player, round(now, 5)])

    def depth(self, player):
        try:
            return self.rpc.f32(self.rpc.u32(self.rpc.u32(self.entries[player] + FIGHTERS + 8) + POSTURE) + DEPTH)
        except OSError:
            return 0

    def fighter_ids(self):
        """{battle object ID: player} of everyone's fighters."""
        found = {}
        for player, entry in enumerate(self.entries):
            count, at = struct.unpack('<2I', self.rpc.read(entry + FIGHTERS, 8))
            for fighter in struct.unpack(f'<{count}I', self.rpc.read(entry + FIGHTERS + 8, 4 * count)) if 0 < count < 5 else ():
                if fighter:
                    found[self.rpc.u32(fighter + 4)] = player
        return found

    def _set_song(self, settings):
        low, high = setup_.HEAP
        sm4sh_music.set_song(self.rpc.read, self.rpc.write, [(low, setup_.scan(self.rpc, low, high))],
                             sm4sh3ds_songs, settings['stage'], settings['song'], sm4sh_music.N3DS)

    def _song(self, stage):
        """The stage's song the game is playing. None when it is not one of them."""
        song = struct.unpack('<i', self.rpc.read(PLAYING, 4))[0]
        return song if song in {s[0] for s in sm4sh3ds_songs.SONGS[stage][1]} else None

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
        before, last, quiet = None, 0, time.monotonic()
        teams, minutes = [f['team'] for f in self.settings['fighters']], self.settings.get('minutes') or 0
        lists = {name: (at, slots) for name, at, slots in (('took', codes.TOOK, codes.TOOK_SLOTS), ('launch', codes.LAUNCH, codes.LAUNCH_SLOTS),
                                                           ('gone', codes.GONE, codes.GONE_SLOTS))}
        seen, pickups, launched, gone = dict.fromkeys(lists, 0), [], [None] * PLAYERS, [None] * PLAYERS
        depth, heard = [0] * PLAYERS, time.monotonic()
        try:
            while True:
                if not self._alive():
                    raise GameFailed('Smash 4 for 3DS closed before the battle ended')
                try:
                    rows = self.counters()
                    now = self.rpc.u32(setup_.FRAMES)
                    ids, fresh = self.fighter_ids(), {}
                    for name, (at, slots) in lists.items():
                        fresh[name], seen[name] = codes.entries(self.rpc, at, slots, seen[name])
                    left = self.setup.time_left() if minutes else None
                    self._keep_handicaps((now - self.first_frame) % 2 ** 32, rows)
                except (TimeoutError, OSError):
                    if time.monotonic() - heard > STALL_SECONDS:
                        raise GameFailed('Smash 4 for 3DS stopped responding')
                    time.sleep(0.2)
                    continue
                heard = time.monotonic()
                frame = (now - self.first_frame) % 2 ** 32
                for at, who, kind, _ in fresh['took']:
                    if who in ids and kind in catalog.OBJECT_KINDS:
                        pickups.append([(at - self.first_frame) % 2 ** 32, ids[who], catalog.OBJECT_KINDS[kind]])
                for at, who, by, up in fresh['launch']:
                    if who in ids:
                        launched[ids[who]] = (at, by >> 28 == ITEM_OBJECT, struct.unpack('<f', struct.pack('<I', up))[0] < 0)
                for at, who, side, _ in fresh['gone']:
                    if who in ids:
                        gone[ids[who]], depth[ids[who]] = (side, at), 0
                for player, out in enumerate(gone):
                    if out and out[0] == 0:  # over the top: a star or screen KO goes on for two seconds before it counts
                        depth[player] = min(depth[player], self.depth(player))
                if rows != before:
                    last, quiet = frame, time.monotonic()
                    between, gave = shared_stocks(rows, before, teams)
                    if gave:
                        self._tell(self.trace.sample(frame, self._details(to_sample(between, before), now, launched, gone, depth)))
                        before = between
                    self._tell(self.trace.sample(frame, self._details(to_sample(rows, before, None, gave), now, launched, gone, depth)))
                    before = rows
                elif time.monotonic() - quiet > STALL_SECONDS * 10:
                    raise GameFailed('Smash 4 for 3DS stopped changing')
                if len({team for team, row in zip(teams, rows) if row[0] > 0}) <= 1:
                    end = self.trace.end(last, 'stocks', **self._at_end(pickups, rows))
                    see_out(self.frame, lambda: self.process.poll() is None)
                    self._tell(end)
                    return
                if left == 0:  # on level stocks the game would go on to sudden death: the league decides by damage
                    end = self.trace.end(last, 'time', **self._at_end(pickups, rows))
                    see_out(self.frame, lambda: self.process.poll() is None)
                    self._tell(end)
                    return
                time.sleep(SAMPLE_SECONDS)
        except Exception as error:  # noqa: BLE001 - reported by wait_for_end
            self.error = error if isinstance(error, GameFailed) else GameFailed(f'{type(error).__name__}: {error}')
        finally:
            with self.changed:
                self.done = True
                self.changed.notify_all()

    @staticmethod
    def _details(sample, now, launched, gone, depth):
        """Adds how each hit launched and how each knockout happened to a sample."""
        for player, fighter in enumerate(sample):
            hit = launched[player]
            if fighter['hitBy'] is not None and hit and (now - hit[0]) % 2 ** 32 <= HIT_FRAMES:
                fighter.update(item=hit[1], down=hit[2])
            if 'koBy' in fighter and gone[player] is not None:
                fighter['zone'], fighter['edge'] = ZONES.get(gone[player][0], (None, None))
                if gone[player][0] == 0 and (now - gone[player][1]) % 2 ** 32 > LINGERS:
                    fighter['zone'] = 'star' if depth[player] < -FAR else 'screen'
                gone[player] = None
        return sample

    def _at_end(self, pickups, rows):
        try:  # only those still in: nobody puts the handicap of one who is out back
            return {'pickups': pickups, 'handicapsPutBack': self.put_back, 'itemLocks': codes.installed(self.rpc, self.owners),
                    'knockbackTaken': [round(self.rpc.f32(entry + setup_.KNOCKBACK), 5) if row[0] > 0 else None for entry, row in zip(self.entries, rows)]}
        except (TimeoutError, OSError):
            return {'pickups': pickups}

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
        wrong = trace.mismatches(start, dict(settings, team_attack=bool(settings.get('team_attack', True))), ('stage', 'stocks', 'team_attack'))
        if abs(read.get('minutes', 0) - (settings.get('minutes') or 0)) > 0.01:
            wrong.append(f"minutes: asked {settings.get('minutes') or 0}, got {read.get('minutes')}")
        end = trace.end_record(recording) or {}
        for i, (ratio, fighter) in enumerate(zip(knockback_taken(settings['fighters']), read.get('fighters', []))):
            for got in (fighter.get('knockback_taken', 1), end.get('knockbackTaken', [ratio] * PLAYERS)[i]):
                if got is not None and abs(got - ratio) > 0.001:
                    wrong.append(f"fighter {i + 1} knockback taken: asked {ratio:.3f}, got {got}")
                    break
        lineup = [(f['character'], f['team']) for f in settings['fighters']]
        for i, fighter in enumerate(read.get('fighters', [])):  # two alike on one team can't dress alike
            if fighter.get('costume') != fighter.get('costume_asked') and lineup.count(lineup[i]) == 1:
                wrong.append(f"fighter {i + 1} costume: asked {fighter.get('costume_asked')}, got {fighter.get('costume')}")
        if settings.get('item_owners'):
            if read.get('item_owners') != len(settings['item_owners']):
                wrong.append(f"team-only items: asked {len(settings['item_owners'])}, got {read.get('item_owners')}")
            if not end.get('itemLocks'):
                wrong.append('team-only items were not in force at the end')
            wrong += trace.wrong_pickups(end, settings)
        if read.get('rule') != setup_.RULE_STOCK:
            wrong.append(f"rule: asked stock, got {read.get('rule')}")
        if read.get('teams') != 1:
            wrong.append('not a team battle')
        wrong += setup_.wrong_items(read, settings)
        if settings.get('items') and set(read.get('items', settings['items'])) != set(settings['items']):
            wrong.append(f"items in the battle: asked {sorted(settings['items'])}, got {read['items']}")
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
