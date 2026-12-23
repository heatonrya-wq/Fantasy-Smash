"""Super Smash Bros. (N64) in BizHawk. ssb64/match.lua sets the battle up without menus and reports what happens.

The game credits knockouts and damage itself: each player's record holds the knockouts they scored on every other
player, the damage they took from every other player, and their self-destructs. Those counters decide who gets
the credit, instead of guessing from the last hit.
"""

import json
import os
import secrets
import shutil
import struct
import threading
import time
from pathlib import Path

import match_trace as trace
import n64_codes
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
import remix_catalog
from games import REMIX, ROOT, SSB64, sha256

BIZHAWK = ROOT / '.runner-local' / 'bizhawk' / 'app'
SCRIPT = Path(__file__).with_name('ssb64') / 'match.lua'
BIZHAWK_VERSION = '2.11.1'
BIZHAWK_SHA256 = 'f8cdb93551a544f680bf3876d9d8d72643859e7a44a23b04e1a25b92e48f80cd'
RULE_STOCK, RULE_TIME = 2, 1  # both together is a stock match with a clock
NO_CLOCK = 100  # minutes
ZONES = {0: 'bottom', 1: 'side', 2: 'star', 3: 'screen'}  # the game's knocked-out states
FREQUENCY = {'off': 0, 'very_low': 1, 'low': 2, 'medium': 3, 'high': 4, 'very_high': 5}
FPS = 60
WATCHED_SIZE = (1440, 1080)  # what the N64 core draws at when Ryan watches; 4:3 like the game
HIDDEN_SIZE = (320, 240)  # the game's own size, cheapest for hidden runs
N64_SETTINGS = 'BizHawk.Emulation.Cores.Nintendo.N64.N64'


def configure(config, fast, watched, fullscreen, bare=False):
    """Sets BizHawk's own settings file for one match. BizHawk keeps what the last run used, so every run states its
    speed and size: a hidden balance run must never leave the next watched match running fast or small."""
    # A fresh BizHawk (an installed app's first match) has no settings file yet; BizHawk fills in its defaults.
    data = json.loads(config.read_text(encoding='utf-8-sig')) if config.is_file() else {}
    # Without the version it was written from, BizHawk stops at a "Mismatched version in config file" dialog and never boots.
    data['LastWrittenFrom'], data['LastWrittenFromDetailed'] = BIZHAWK_VERSION, f'Version {BIZHAWK_VERSION}'
    data['ClockThrottle'] = not fast
    data['Unthrottled'] = False
    data['FirstBoot'] = data['DisplayMessages'] = False  # its welcome line and other notes would be drawn over the game
    data['StartFullscreen'] = bool(watched and fullscreen)
    # bare: the game sits inside the scoreboard and on the stream, so no menu, status bar, title bar or border is seen.
    data['DispChromeMenuWindowed'] = data['DispChromeStatusBarWindowed'] = data['DispChromeCaptionWindowed'] = not bare
    data['DispChromeFrameWindowed'] = 0 if bare else 2
    width, height = WATCHED_SIZE if watched else HIDDEN_SIZE
    core = data.setdefault('CoreSettings', {}).setdefault(N64_SETTINGS, {'$type': 'BizHawk.Emulation.Cores.Nintendo.N64.N64Settings, BizHawk.Emulation.Cores'})
    core['VideoSizeX'], core['VideoSizeY'] = width, height
    config.write_text(json.dumps(data, indent=2), encoding='utf8')
START_SECONDS = 240  # BizHawk alone has taken 105 to open on a busy PC
STALL_SECONDS = 60  # no word from the game while a battle is on


def request_lines(settings, out, fast, extra=(), limit_frames=None, pokes=(), item_bit=int, song_address=None, costumes=()):
    """The request match.lua reads. pokes are (address, value) game settings written at setup. item_bit gives an item
    kind's bit in the item switch word, or None for an item switched on elsewhere (a poke). costumes: each fighter's."""
    items = 0
    for item in settings.get('items') or []:
        bit = item_bit(int(item))
        if bit is not None:
            items |= 1 << bit
    minutes = settings.get('minutes', NO_CLOCK)
    lines = [f"stage {settings['stage']}", f"stocks {settings['stocks']}", f'rules {RULE_STOCK + (RULE_TIME if minutes < NO_CLOCK else 0)}', f'minutes {minutes}',
             f"team_attack {int(settings.get('team_attack', True))}", f'items {items}', f"seed {settings.get('seed') or secrets.randbits(32) or 1}",  # without its own seed, the same settings replay the same match
             f"rate {FREQUENCY[settings.get('item_frequency', 'off')] if settings.get('items') else 0}", f'fast {int(fast)}']
    if limit_frames:
        lines.append(f'limit_frames {limit_frames}')
    if song_address:
        lines.append(f'song_address {song_address}')
    lines += [f'poke {address} {value}' for address, value in pokes]
    memory, changes = n64_codes.match_codes(settings)
    handicaps, rows = n64_codes.handicap_changes(settings['fighters'])
    lines += [f'memory {address} {word}' for address, word in memory.items()]
    lines += [f'change {address} {old[0]} {old[1]} {new[0]} {new[1]}' for address, old, new in [*changes, *rows, *extra]]
    seen = []
    for i, f in enumerate(settings['fighters']):
        twins = seen.count((f['character'], f['team']))  # the same fighter twice on a team: the game darkens the second
        seen.append((f['character'], f['team']))
        lines.append(f"fighter {f['character']} {f['level']} {f['team']} {handicaps[i]} {costumes[i] if i < len(costumes) else 0} {twins}")
    return '\n'.join(lines + [f'out {out}']) + '\n'


def to_sample(row, before):
    """One trace sample from the game's counters. before is the previous row, or None."""
    fighters = []
    for victim, now in enumerate(row['p']):
        stock, percent, kos, taken, sds = max(now[0], -1), now[1], now[2:6], now[6:10], now[10]  # -2 marks a fighter taking a teammate's stock
        hit_by = ko_by = None
        gave = False
        if before:
            old = before['p'][victim]
            credited = sds > old[10] or any(other[2 + victim] > before['p'][a][2 + victim] for a, other in enumerate(row['p']))
            gave = stock < max(old[0], -1) and not credited  # in team battles a fighter who is out takes a life from a teammate
            gains = [taken[a] - old[6 + a] for a in range(4)]
            if max(gains) > 0:
                hit_by = gains.index(max(gains))
            if sds > old[10]:
                ko_by = -1
            else:
                for attacker, other in enumerate(row['p']):
                    if other[2 + victim] > before['p'][attacker][2 + victim]:
                        ko_by = attacker
        item, down, state, side = now[11:15] if len(now) > 11 else (0, 0, -1, 0)
        fighters.append({'stocks': stock + 1, 'percent': max(0, percent), 'hitBy': hit_by,
                         **({'item': bool(item), 'down': bool(down)} if hit_by is not None and len(now) > 11 else {}),
                         **({'zone': ZONES[state]} if state in ZONES and stock < max(before['p'][victim][0] if before else stock, -1) else {}),
                         **({'edge': 'left' if side < 0 else 'right'} if side and state == 1 else {}), **({'koBy': ko_by} if ko_by is not None else {}),
                         **({'gaveStock': True} if gave else {})})
    return fighters


class Ssb64Adapter(GameAdapter):
    game_id = 'ssb64'
    game = SSB64
    costume_table = 0xA7030  # dFTParamCostumeIDs in the ROM, 8 bytes a fighter: four free-for-all colors, then red, blue and green
    checked_items = range(0, 20)  # item kinds that may only appear when listed: containers 0 to 3, then the switchable items

    def pokes(self, settings):
        """Game settings outside the battle state, as (address, value). The original game needs none."""
        return ()

    def changes(self, settings):
        """This game's own changes to its code, as n64_codes writes them. The original game needs none."""
        return ()

    @staticmethod
    def item_bit(kind):
        """An item kind's bit in the item switch word: the same number in the original game."""
        return kind

    @staticmethod
    def bit_kind(bit):
        return bit

    song_address = None  # where the game keeps the song it picked, for a game with a choice of songs

    def played_song(self, recording, settings):
        song = (trace.end_record(recording) or {}).get('song')
        return None if song is None or not settings.get('song') else str(song)

    def costumes(self, fighters):
        """Each fighter's costume in their team's color, from the game's own table."""
        with self.image.open('rb') as rom:
            rom.seek(self.costume_table)
            table = rom.read(8 * (max((f['character'] for f in fighters), default=0) + 1))
        return [table[8 * f['character'] + 4 + f['team']] for f in fighters]

    def expected_mask_items(self, requested):
        """The item switch bits the game should report for a request. What actually spawns is checked separately."""
        return requested['items']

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
            raise GameFailed(f'Smash 64 needs the verified BizHawk {BIZHAWK_VERSION} build')
        return {'runtimeBuild': f'BizHawk {BIZHAWK_VERSION} {BIZHAWK_SHA256[:16]}', 'gameImageSha256': self.game.check_image(self.image)}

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
        request.write_text(request_lines(settings, raw, self.fast, extra=self.changes(settings), pokes=self.pokes(settings), item_bit=self.item_bit,
                                          song_address=self.song_address, costumes=self.costumes(settings['fighters'])), encoding='utf8')
        app = self._copy()
        configure(app / 'config.ini', self.fast, self.window, self.fullscreen, bare=self.frame is not None)
        os.environ['FS64_REQUEST'] = str(request)
        self.process = BackgroundProcess([app / 'EmuHawk.exe', f'--lua={SCRIPT}', self.image], window=self.window, folder=app)
        if self.frame:  # out of sight while it boots; placed when the battle starts (see match.py for the cues)
            self.frame.hold(self.process.pid)
        self.settings, self.folder, self.raw = settings, folder, raw
        self.states, self.done, self.error = [], False, None
        deadline, near, shown = time.monotonic() + START_SECONDS, False, False
        while time.monotonic() < deadline:
            if self.frame and not near and raw.exists():  # the script runs, so the game is on its boot screens
                near = True
                self.frame.near()
            rows = [json.loads(line) for line in raw.read_text(encoding='utf8').splitlines(True) if line.endswith('\n')] if raw.exists() else []
            if self.frame and rows and not shown:  # in the picture while it loads, so the countdown is seen
                shown = True
                self.frame.show()
            first = next((row for row in rows if row['kind'] == 'read'), None)
            if first:
                self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', self.game_id, settings, self._read(first), FPS, measures=('item', 'zone', 'spike'))
                self.thread = threading.Thread(target=self._follow, daemon=True)
                self.thread.start()
                return
            if self.process.poll() is not None:
                break
            time.sleep(0.05)
        self.close()
        raise GameFailed('Smash 64 did not start the battle')

    @classmethod
    def _read(cls, first):
        return {'stage': first['stage'], 'stocks': first['stocks'],
                'items': sorted(cls.bit_kind(bit) for bit in range(32) if first['items'] & (1 << bit)),
                'item_frequency': next(name for name, rate in FREQUENCY.items() if rate == first['rate']),
                'team_attack': bool(first['team_attack']),
                'fighters': [{'character': f['kind'], 'level': f['level'], 'team': f['team'],
                              **{k: f[k] for k in ('handicap', 'costume') if k in f}} for f in first['fighters']],
                **{k: first[k] for k in ('minutes', 'changes') if k in first},
                'pokes': [list(p) for p in first.get('pokes', [])]}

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
                        self._tell(self.trace.end(max(last, row['frame']), row.get('reason', 'stocks'), observedItems=row.get('observedItems', []),
                                                  pickups=row.get('pickups', []), summons=row.get('summons', []),
                                                  **({'song': row['song']} if 'song' in row else {})))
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
        wrong = trace.mismatches(start, dict(requested, items=self.expected_mask_items(requested)),
                                 ('stage', 'stocks', 'items', 'item_frequency', 'team_attack'))
        for (address, value), got in zip(self.pokes(settings), start['read'].get('pokes', [])):
            if got != [address, value]:
                wrong.append(f'setting 0x{address:08X}: asked {value}, got {got[1] if got[0] == address else got}')
        read = start['read']
        if read.get('minutes', settings.get('minutes', NO_CLOCK)) != settings.get('minutes', NO_CLOCK):
            wrong.append(f"minutes: asked {settings.get('minutes', NO_CLOCK)}, got {read['minutes']}")
        handicaps, rows = n64_codes.handicap_changes(settings['fighters'])
        for i, (asked, got) in enumerate(zip(handicaps, read.get('fighters', []))):
            if got.get('handicap', asked) != asked:
                wrong.append(f"fighter {i + 1} handicap: asked {asked}, got {got['handicap']}")
        changes = len(rows) + len(n64_codes.match_codes(settings)[1]) + len(self.changes(settings))
        if read.get('changes', changes) != changes:
            wrong.append(f"changes to the game: asked {changes}, got {read['changes']}")
        end = trace.end_record(recording) or {}
        wrong += trace.wrong_pickups(end, settings) + trace.wrong_summons(end, settings)
        listed = set(requested['items'])
        for seen in end.get('observedItems', []):
            if seen['item'] in self.checked_items and seen['item'] not in listed:
                wrong.append(f"item {seen['item']} appeared at frame {seen['frame']} but was not on the list")
        return wrong

    def close(self):
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process = self.process, None
            process.kill_all()
            process.wait()


# Smash Remix 2.0.1 settings (Toggles.asm), found in RAM on the pinned ROM by their titles; each value is the record's
# word at +4. Every match writes all of them, so a change in Remix's menus or the save never reaches a league match.
# Values are Remix's default (Community) profile, except Item Containers: nothing off the item list may appear (Ryan).
REMIX_ITEM_CONTAINERS = 0x804628DC  # 0 on with any item, 1 off, 2 no explode, 3 all explode
REMIX_EXTENDED_ITEMS = 0x8044571C  # Item.EXTENDED_ENABLED_BITMASK, in-match word for Remix items past the first 12. Taken
# from the lui/lw pair in extend_vs_item_spawning_.nonzero_check_ (jal at ROM 0xE969C). The ROM default 1 turns the Stopwatch on.

# Remix's Yoshi stages (Item.asm, item_containers_spawn_toggle): with containers off, other stages keep the egg bit (3) on
REMIX_YOSHI_STAGES = frozenset({0x05, 0x0C, 0x60, 0x73, 0x77, 0x8E, 0xC1})
REMIX_ROM_TO_RAM = 0x7D800000  # where Remix's own tables sit in memory, less where they sit in the ROM
REMIX_MAIN_SONGS = 0x8045B790  # Stages.default_music_track_table: a halfword a stage, song + 1, or 0 for the stage file's own
REMIX_OTHER_SONGS = 0x80458730  # Stages.alternate_music_table: occasional, rare and rare 2 as halfwords, then an unused one
REMIX_SONG = 0x8048984C  # BGM.current_track: the song the stage's pick (alternate_music_) ended on
REMIX_SETTINGS = (
    (0x80462AE8, 0),  # Random Music: off, so a stage only ever plays its own songs
    (0x80462B20, 0),  # Salty Runback Preserves Song: off
    (0x804625D8, 1),  # Improved AI: on
    (0x80461FF4, 1),  # Neutral Spawns: on
    (0x80466F10, 0),  # Hazard Mode: normal
    (0x80466F44, 0),  # Whispy Mode: normal
    (0x80466F78, 0),  # Saffron Pokemon Rate: normal
    (0x804623F8, 0),  # Hitstun
    (0x80462428, 0),  # Hitlag
    (0x80462458, 0),  # DI
    (0x804624BC, 0),  # Japanese Stun/Sleep
    (0x804624F8, 0),  # Momentum Slide
    (0x80462530, 0),  # Shield Stun
    (0x80462564, 0),  # Z-Cancel
    (0x80462598, 0),  # Punish Failed Z-Cancel
    (0x8046260C, 0),  # Tripping
    (0x80462640, 0),  # Rage
    (0x80462670, 0),  # Footstool Jumping
    (0x804626AC, 0),  # Air Dodging
    (0x804626E0, 0),  # Jab Locking
    (0x80462714, 0),  # Edge C-Jumping
    (0x8046274C, 0),  # Perfect Shielding
    (0x80462788, 0),  # Parrying
    (0x804627C0, 0),  # Spot Dodging
    (0x804627F8, 0),  # Fast Fall Aerials
    (0x80462834, 0),  # Ledge Trumping
    (0x8046286C, 0),  # Wall Teching
    (0x804628A4, 0),  # Charge Smashes
    (REMIX_ITEM_CONTAINERS, 1),  # Item Containers: off
    (0x80462914, 0),  # Game Speed: normal
    (0x80462984, 0),  # BlastZone Warp
    (0x804629C4, 0),  # Single Button Mode
    (0x80462A00, 0),  # All Items R Drop (Aerial)
    (0x80462A44, 0),  # Move Staling
    (0x80462A7C, 0),  # Stopwatch Item
    (0x8046702C, 0),  # Camera Mode: normal
)
REMIX_FIRST_ITEM, REMIX_STOPWATCH = 0x2D, 0x39  # Cloaking Device to Mr. Saturn use switch bits 20 to 31; the Stopwatch the second word


class RemixAdapter(Ssb64Adapter):
    """Smash Remix runs on the same engine, so the same script sets it up, with Remix's own settings written every match:
    BizHawk's save keeps whatever the last run or a person chose in Remix's menus."""
    game_id = 'smash-remix'
    game = REMIX
    costume_table = 0x2C9AAF0
    checked_items = tuple(range(0, 20)) + tuple(range(0x2D, 0x3A))  # plus Remix's own items, Cloaking Device to Stopwatch

    def pokes(self, settings):
        stopwatch = int(REMIX_STOPWATCH in (settings.get('items') or []))
        return REMIX_SETTINGS + ((REMIX_EXTENDED_ITEMS, stopwatch),) + self.song_pokes(settings)

    song_address = REMIX_SONG

    def song_pokes(self, settings):
        """The voted song in every slot of its stage, so each of Remix's picks (and a held C button) lands on it."""
        if not settings.get('song'):
            return ()
        stage, song = settings['stage'], int(settings['song'])
        if song not in dict(remix_catalog.STAGE_SONGS.get(stage, ())):
            raise ValueError(f'Stage {stage} has no song {song}')
        word = REMIX_MAIN_SONGS + stage // 2 * 4  # two stages share a word: keep the neighbour's half
        with self.image.open('rb') as rom:
            rom.seek(word - REMIX_ROM_TO_RAM)
            halves = list(struct.unpack('>2H', rom.read(4)))
        halves[stage % 2] = song + 1
        others = REMIX_OTHER_SONGS + stage * 8
        return ((word, halves[0] << 16 | halves[1]), (others, song << 16 | song), (others + 4, song << 16 | 0xFFFF))

    def changes(self, settings):
        # Remix keeps the egg switch on with containers off (see expected_mask_items), so Chansey would lay eggs nobody listed.
        return () if 3 in (settings.get('items') or []) else (n64_codes.NO_EGGS,)

    @staticmethod
    def item_bit(kind):
        if REMIX_FIRST_ITEM <= kind < REMIX_STOPWATCH:
            return 20 + kind - REMIX_FIRST_ITEM
        return None if kind == REMIX_STOPWATCH else kind

    @staticmethod
    def bit_kind(bit):
        return REMIX_FIRST_ITEM + bit - 20 if bit >= 20 else bit

    @classmethod
    def _read(cls, first):
        read = super()._read(first)
        if [REMIX_EXTENDED_ITEMS, 1] in read['pokes']:
            read['items'] = sorted(read['items'] + [REMIX_STOPWATCH])
        return read

    def expected_mask_items(self, requested):
        # Remix's own containers-off state keeps the egg bit on outside its Yoshi stages. No egg has been seen spawning
        # there; if one ever does, the observed-items check below fails the match.
        if requested['items'] and requested['stage'] not in REMIX_YOSHI_STAGES:
            return sorted(set(requested['items']) | {3})
        return requested['items']
