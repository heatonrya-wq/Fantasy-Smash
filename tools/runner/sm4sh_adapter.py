"""Super Smash Bros. for Wii U (USA, base game v16) in Cemu 2.6. Python reads and writes the console's memory from outside
(cemu_memory.py) and presses buttons through a virtual controller (cemu_pad.py). A Cemu patch (sm4sh_codes.py) gives teams
their own items and notes who took which.

No decompilation or symbol map exists for Smash 4, so the layouts here were found live (docs/multi-game-plan.md, G.3).
Match setup is in sm4sh_setup.py. During the battle, each fighter has an entry on the heap. The four are a fixed distance
apart, found by the code pointer at +0x14 that most carry (Little Mac's has another value): +0x04 its player, +0xB0 its
damage, +0xBC its falls, +0xC0 its stocks left, +0xC4 the stocks it took from each player and +0x834 the damage it took
from each player (its own column stays 0). The game's own counters decide who gets the credit, as in Brawl.

An entry also leads to the fighter object of each form (+0xDAC), whose modules (object +0x0C) say the rest: +0x14 posture
(position at +0x10), +0x1C status (kind at +0x84), +0x50 damage. The damage module's +0x0C is the last hit: the attacker's
object ID at +0x2C (an item's own when an item did it) and the launch angle at +0x64. Its +0xD4 is a multiplier on the
knockback taken that the game never uses itself, only setting it to 1 when a fighter comes back; the runner keeps the
handicap there.
"""

import struct
import threading
import time
import xml.etree.ElementTree as ElementTree
from collections import deque
from pathlib import Path

import numpy as np

import cemu_pad
import match_trace as trace
import sm4sh_catalog as catalog
import sm4sh_codes
import sm4sh_music
import sm4sh_setup
import sm4sh_songs
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from cemu_memory import CemuMemory
from games import ROOT, sha256
from ultimate_setup import knockback_taken

CEMU = ROOT / '.runner-local' / 'cemu-2.6' / 'app'
CEMU_SHA256 = 'd35da74021799ebffa762b6c29ba0de5d9c1914c9539610b994bfd6499cf3c0d'
FPS = 60
PLAYERS = 4  # the most in a normal battle
BOOT_SECONDS = 180
START_SECONDS = 120
LOAD_SECONDS = 75
ENDING_SECONDS = 4  # the final blast and "GAME!" or "TIME!", before the results screen
STARTS = 3  # setup goes through the game's menus, so a failed start closes the game and tries again
STALL_SECONDS = 60
FIGHT_FRAMES = 0x1042F53C  # frames since GO; it stops at the time limit
VSYNC, FAST_HZ = 0x1583600, 240  # in Cemu.exe: the screen's rate when a pack sets one. The menus need 60
SAMPLE_SECONDS = 1 / 30
PLAYING = 0x10E1115C  # the name of the sound bank with the music the game plays, like snd_bgm_D01_MR_MainTheme.nus3bank
ENTRY_MARK, ENTRY_MARK_AT = 0x02D3D0F0, 0x14
ENTRY_SIZE, ENTRY_STRIDE = 0x860, 0x15C0
DAMAGE, FALLS, STOCKS, TAKEN, RECEIVED = 0xB0, 0xBC, 0xC0, 0xC4, 0x834

FORMS, FORM_COUNT, FORM = 0xDAC, 0xDA0, 0x14D5
MODULES, POSTURE, STATUS, DAMAGE_MODULE = 0x0C, 0x14, 0x1C, 0x50
KNOCKBACK, LAST_HIT, HIT_BY, HIT_ANGLE = 0xD4, 0x0C, 0x2C, 0x64
OBJECTS, ITEM_POOL, ITEM_SIZE, ITEMS_IN_PLAY = 0x102C06B0, 0x88, 0x3B68, 64
OBJECT_KIND_ITEM = 4  # the top four bits of an object ID
STAGES, KNOCKOUT_ZONE = 0x102C0AA0, 0xE8  # the stage manager; in its stage (+4): the knockout lines left, right, top, bottom
DOWN_ANGLES = range(200, 341)
LOOK_TRIES = 3
GONE_FRAMES = 12  # an item used on touch is gone this soon after the touch
SHOTS, SHOT_SIZE, SHOT_OWNER = 0x40, 0x1E00, 0x60  # the shots' array in the objects manager, and a shot's fighter's object ID
BALL_BREAK, BALL_GONE_FRAMES = 2.5, 40  # a Smash Ball's damage rises by 2 on its own; one hit harder than that and gone this soon was broken
SAME_FRAMES = 90  # a touched item that is then worn is one pickup
PATH_SAMPLES = 15  # half a second of where a fighter was, to tell how they went out


def configure(watched, fullscreen):
    """Cemu's own settings for one match, and the controller the runner presses."""
    portable = CEMU / 'portable'
    settings = portable / 'settings.xml'
    portable.mkdir(exist_ok=True)  # a fresh copy: Cemu keeps everything here when the folder exists
    if settings.is_file():
        tree = ElementTree.parse(settings)
        root = tree.getroot()
    else:
        root = ElementTree.Element('content')
        tree = ElementTree.ElementTree(root)

    def put(path, value):
        node = root
        for name in path.split('/'):
            child = node.find(name)
            if child is None:
                child = ElementTree.SubElement(node, name)
            node = child
        node.text = value
    put('check_update', 'false')
    put('fullscreen', 'true' if watched and fullscreen else 'false')
    put('open_pad', 'false')
    for notice in ('ControllerProfiles', 'ControllerBattery', 'ShaderCompiling', 'FriendService'):  # they would be on the stream
        put(f'Graphic/Notification/{notice}', 'false')
    put('Audio/api', '3')  # Cubeb: the only one whose default speakers can be named in the settings. No name means no sound at all
    put('Audio/TVDevice', 'default' if watched else '')
    put('Audio/TVVolume', '50' if watched else '0')
    tree.write(settings, encoding='utf-8', xml_declaration=True)
    profiles = portable / 'controllerProfiles'
    profiles.mkdir(parents=True, exist_ok=True)
    (profiles / 'controller0.xml').write_text(cemu_pad.profile(0, 'Wii U GamePad'), encoding='utf8')


def zone_of(path, bounds):
    """How a fighter went out, as (zone, edge), from the last places they were seen in and the stage's knockout lines."""
    left, right, top, bottom = bounds
    for x, y, z in reversed(path):
        if x <= left:
            return 'side', 'left'
        if x >= right:
            return 'side', 'right'
        if y <= bottom:
            return 'bottom', None
        if z < -50:
            return 'star', None
        if z > 50:
            return 'screen', None
        if y >= top:
            return 'top', None
    x, y, _ = path[-1]  # caught just short of the line: the nearest one
    return min((x - left, ('side', 'left')), (right - x, ('side', 'right')), (y - bottom, ('bottom', None)), (top - y, ('top', None)),
               key=lambda pair: pair[0])[1]


def see_out(frame, alive, seconds=ENDING_SECONDS):
    """Keep the game in the picture through its last knockout and "GAME!", then take it away. The last stock is gone the
    moment the blast starts. Without a frame nobody is watching."""
    if frame:
        end = time.monotonic() + seconds
        while time.monotonic() < end and alive():
            time.sleep(0.05)
        frame.over()


def shared_stocks(rows, before, teams):
    """A fighter who is out takes a stock from a teammate who has one to spare, often between two looks. Returns the rows as
    they were just before that, with only the falls counted, and who gave a stock, or (None, []) when none was taken."""
    if not before:
        return None, []
    fallen = [was[0] - (now[2] - was[2]) for now, was in zip(rows, before)]
    takers = {team for team, now, left in zip(teams, rows, fallen) if now[0] > left}
    gave = [i for i, (now, left) in enumerate(zip(rows, fallen)) if now[0] < left and teams[i] in takers]
    return ([[left, *now[1:]] for now, left in zip(rows, fallen)], gave) if gave else (None, [])


def to_sample(rows, before, details=None, gave=()):
    """One trace sample from the game's counters. A row is stocks, damage, falls, stocks taken from each player and the
    damage taken from each player. before is the previous rows, or None. details says for each fighter whether an item
    did the last hit, whether it sent them down, and how they went out. gave lists who handed a stock to a teammate."""
    fighters = []
    for victim, now in enumerate(rows):
        stocks, percent = now[0], now[1]
        hit_by = ko_by = None
        if before:
            gains = [now[7 + a] - before[victim][7 + a] for a in range(PLAYERS)]
            if max(gains) > 0.001:
                hit_by = gains.index(max(gains))
            if now[2] > before[victim][2]:  # fell: whoever's count of stocks taken from this player rose gets the KO
                ko_by = -1
                for attacker in range(len(rows)):
                    if attacker != victim and rows[attacker][3 + victim] > before[attacker][3 + victim]:
                        ko_by = attacker
        sample = {'stocks': max(stocks, 0), 'percent': max(0.0, percent), 'hitBy': hit_by, **({'koBy': ko_by} if ko_by is not None else {})}
        seen = details[victim] if details else None
        if seen and hit_by is not None:
            sample.update(item=seen['item'], down=seen['down'])
        if seen and ko_by is not None:
            sample.update(zone=seen['zone'][0], edge=seen['zone'][1])
        if victim in gave:
            sample['gaveStock'] = True
        fighters.append(sample)
    return fighters


class Sm4shAdapter(GameAdapter):
    game_id = 'smash4'

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, **_):
        import games
        self.game = games.get(self.game_id)
        self.speed = speed
        self.image, self.worker, self.window, self.fullscreen, self.frame = Path(image), worker, window, fullscreen, frame
        self.process = self.thread = self.trace = self.memory = self.pads = self.codes = None
        self.states, self.changed, self.done, self.error = [], threading.Condition(), False, None

    def launch(self):
        exe = CEMU / 'Cemu.exe'
        for path in (exe, self.image):
            if not path.is_file():
                raise FileNotFoundError(path)
        if sha256(exe) != CEMU_SHA256:
            raise GameFailed('Smash 4 needs the verified Cemu 2.6 build')
        return {'runtimeBuild': f'Cemu 2.6 {CEMU_SHA256[:16]}', 'gameImageSha256': self.game.check_image(self.image)}

    def setup_match(self, settings, folder):
        self.close()
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        if not 2 <= len(settings['fighters']) <= PLAYERS:
            raise GameFailed('Smash 4 matches need two to four fighters')
        unknown = set(settings.get('items') or []) - set(catalog.ITEMS)
        if unknown:
            raise GameFailed(f'Not Smash 4 items: {sorted(unknown)}')
        missing = [f['character'] for f in settings['fighters'] if f['character'] not in catalog.TILES]
        if missing:
            raise GameFailed(f'Not on this Smash 4 character select: {missing}')
        if settings['stage'] not in catalog.STAGES:
            raise GameFailed(f"Not a Smash 4 stage: {settings['stage']}")
        if (settings.get('summons') or {}).get('pokemon') and sm4sh_codes.MASTER_BALL + 1 in (settings.get('items') or []):
            raise GameFailed("The Master Ball must be off when teams have their own Pokémon")
        configure(self.window, self.fullscreen)
        self.settings, self.folder = settings, folder
        self.states, self.done, self.error = [], False, None
        for attempt in range(STARTS):
            sm4sh_codes.install(CEMU, settings, 0 if self.speed else FPS)  # each time: another run may have written its own
            self.pads = cemu_pad.PadServer()
            self.process = BackgroundProcess([CEMU / 'Cemu.exe', '-g', self.image], window=self.window, folder=CEMU)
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
                print(f'Starting Smash 4 again: {error}', flush=True)
        self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', self.game_id, settings, read, FPS, measures=('item', 'spike', 'zone'))
        self.lines, self.things, self.in_play, self.had = self.bounds(), {}, {}, set()
        self.last_taken, self.looked, self.balls = {}, 0, {}
        self.seen = [None] * len(self.entries)
        if not self.speed:
            self.memory.write_program(VSYNC, struct.pack('<i', FAST_HZ))
        self.thread = threading.Thread(target=self._follow, daemon=True)
        self.thread.start()

    def _alive(self):
        return self.process is not None and self.process.poll() is None

    def _start(self, settings):
        deadline = time.monotonic() + START_SECONDS
        while True:
            if not self._alive():
                raise GameFailed('Cemu closed before the game started')
            try:
                memory = CemuMemory(self.process.pid)
                if memory.find():
                    self.memory = memory
                    break
                memory.close()
            except OSError:
                pass
            if time.monotonic() > deadline:
                raise GameFailed('Cemu did not start the game')
            time.sleep(0.5)
        setup = sm4sh_setup.Setup(self.memory, self.pads, self._alive)
        setup.boot(BOOT_SECONDS)
        setup.find_hand()
        setup.choose(settings)
        setup.set_rules(settings)
        setup.find_hand()  # the hand comes back somewhere else after the Rules screen
        setup.choose(settings)  # written again: the Rules screen redraws the character select
        if settings.get('song'):
            self._set_song(settings)
        setup.start_stage_select(settings)
        slots = setup.battle_slots()[:len(settings['fighters'])]
        if self.frame:  # a stream needs a moment to get hold of the game, so before it leaves the menus
            self.frame.near()
        setup.choose_stage(settings['stage'])
        if self.frame:  # in the picture while it loads, so the countdown is seen
            self.frame.show()
        self.entries = setup.wait(START_SECONDS, 'the battle', lambda: self._entries(settings['stocks'], len(settings['fighters'])), every=0.5)
        # The loading screen sometimes never ends, mostly while something else is using the disk the game is on.
        setup.wait(LOAD_SECONDS, 'the fight: it stayed on the loading screen', lambda: self.memory.u32(sm4sh_setup.BATTLE_CLOCK))
        read = setup.read_battle()
        wrong = sm4sh_setup.wrong_items(read, settings)
        if wrong:
            raise GameFailed('Smash 4 started with the wrong items: ' + '; '.join(wrong))
        self.codes = sm4sh_codes.Codes(self.memory)
        if not self.codes.find():
            raise GameFailed("Cemu did not put in the runner's changes to Smash 4")
        owners = sm4sh_codes.owners_read(*self.codes.read_back())
        wrong = sm4sh_codes.wrong_owners(owners, settings)
        if wrong:  # another pack in this copy of Cemu, for one
            packs = sorted(p.name for p in (CEMU / 'portable' / 'graphicPacks').iterdir() if p.name != sm4sh_codes.PACK)
            raise GameFailed('Smash 4 started with the wrong item owners: ' + '; '.join(wrong)
                             + (f". Other packs in Cemu's graphicPacks folder: {', '.join(packs)}" if packs else ''))
        wrong = self.codes.wrong_summons(settings)
        if wrong:
            raise GameFailed('Smash 4 started with the wrong Pokémon or Assist Trophies: ' + '; '.join(wrong))
        self.knockback = knockback_taken(settings['fighters'])
        self.keep_handicaps()
        time.sleep(0.2)
        knockback = self.keep_handicaps()
        read.update({'items_left_out': sm4sh_setup.left_out(read, settings), 'stage': self.memory.u32(sm4sh_setup.STAGE_HOVER),
                     'fighters': [{'character': s['character'], 'level': s['level'], 'team': s['team'], 'costume': s['costume'],
                                   'knockback_taken': round(k, 4)} for s, k in zip(slots, knockback)],
                     'item_owners': owners})
        read['song'] = self._song(settings['stage'])
        return read

    def _set_song(self, settings):
        sm4sh_music.set_song(self.memory.read, self.memory.write, sm4sh_setup.scan(self.memory, 0x10000000, 0x30000000).items(),
                             sm4sh_songs, settings['stage'], settings['song'], sm4sh_music.WIIU)

    def _song(self, stage):
        """The stage's song the game is playing, from the name of the sound bank it loaded. None when it is not one of them."""
        bank = self.memory.read(PLAYING, 0x40).split(b'\0')[0].decode('ascii', 'replace').removeprefix('snd_bgm_').removesuffix('.nus3bank')
        return next((song for song, _, _ in sm4sh_songs.SONGS[stage][1] if sm4sh_songs.BANKS[song] == bank), None)

    def _entries(self, stocks, count):
        """The fighters' entries in player order, once the battle has them all with full stocks. Most fighters'
        entries carry ENTRY_MARK, but Little Mac's has another marker, so any marked one gives the place of them all."""
        with sm4sh_setup.Pause(self.memory):
            regions = sm4sh_setup.scan(self.memory, 0x10000000, 0x50000000)
        marked = []
        for start, data in regions.items():
            words = data[: len(data) // 4 * 4].view('>u4')
            marked += [start + 4 * int(i) - ENTRY_MARK_AT for i in np.nonzero(words == ENTRY_MARK)[0]]
        for entry in marked:
            player = self.memory.s32(entry + 4)
            if not 0 <= player < count:
                continue
            entries = [entry + ENTRY_STRIDE * (k - player) for k in range(count)]
            try:
                if all(self.memory.s32(e + 4) == k and self.memory.s32(e + STOCKS) == stocks for k, e in enumerate(entries)):
                    return entries
            except OSError:
                continue
        return None

    def counters(self):
        rows = []
        for entry in self.entries:
            raw = self.memory.read(entry, ENTRY_SIZE)
            stocks, = struct.unpack_from('>i', raw, STOCKS)
            damage, = struct.unpack_from('>f', raw, DAMAGE)
            falls, = struct.unpack_from('>i', raw, FALLS)
            taken = struct.unpack_from('>4i', raw, TAKEN)
            received = struct.unpack_from('>4f', raw, RECEIVED)
            rows.append([stocks, round(damage, 2), falls, *taken, *(round(x, 2) for x in received)])
        return rows

    def modules(self, slot):
        """The module accessor of every form this fighter has, the one in play first."""
        entry = self.entries[slot]
        count, form = self.memory.s32(entry + FORM_COUNT), self.memory.u8(entry + FORM)
        order = sorted(range(max(1, min(count, 4))), key=lambda i: i != form)
        objects = [self.memory.u32(entry + FORMS + 4 * i) for i in order]
        return [self.memory.u32(o + MODULES) for o in objects if o]

    def keep_handicaps(self):
        """Puts each fighter's knockback multiplier back where the game has reset it. Returns what was there."""
        found = []
        for slot, ratio in enumerate(self.knockback):
            want = struct.pack('>f', ratio)
            for i, modules in enumerate(self.modules(slot)):
                at = self.memory.u32(modules + DAMAGE_MODULE) + KNOCKBACK
                now = self.memory.read(at, 4)
                if i == 0:
                    found.append(struct.unpack('>f', now)[0])
                if now != want:
                    self.memory.write(at, want)
        return found

    def pickups(self, frame):
        """(fighter, item ID) of the items taken since the last call: those noted by the game's own "have this item" and
        "attach this item", and those that work on touch, which are gone the moment a fighter's body is on them."""
        found = []
        for slot, kind, thing in self.codes.taken():
            found.append((slot, kind + 1))
            self.had.add(thing)
        now = self.remember_things()
        for thing in set(self.in_play) - set(now) - self.had:
            kind, touch = self.in_play[thing], self.codes.touched(thing)
            if kind in sm4sh_codes.USED_ON_TOUCH and kind != sm4sh_codes.SMASH_BALL and touch and touch[1] >= self.looked - GONE_FRAMES:
                found.append((touch[0], kind + 1))
        for thing in {t for t, kind in now.items() if kind == sm4sh_codes.SMASH_BALL}:
            self.watch_ball(thing, frame)
        for thing in set(self.balls) - set(now):
            _, slot, hit = self.balls.pop(thing)
            if slot is not None and frame - hit <= BALL_GONE_FRAMES:
                found.append((slot, sm4sh_codes.SMASH_BALL + 1))
        self.in_play, self.looked, new = now, frame, []
        for taken in found:
            if taken[1] in catalog.ITEMS and not (taken[1] - 1 in sm4sh_codes.USED_ON_TOUCH
                                                  and frame - self.last_taken.get(taken, -SAME_FRAMES) < SAME_FRAMES):
                self.last_taken[taken] = frame
                new.append(taken)
        return new

    def watch_ball(self, thing, frame):
        """Notes who hit this Smash Ball last, as (its damage, fighter, frame): the one who breaks it gets it."""
        try:
            pool = self.memory.u32(self.memory.u32(OBJECTS) + ITEM_POOL)
            modules = self.memory.u32(pool + (thing >> 16 & 0xFFF) * ITEM_SIZE + MODULES)
            hit = self.memory.u32(self.memory.u32(modules + DAMAGE_MODULE) + LAST_HIT)
            damage, by = self.memory.f32(hit), self.memory.u32(hit + HIT_BY)
            was, slot, when = self.balls.get(thing, (0.0, None, 0))
            if damage - was > BALL_BREAK:
                slot, when = self.fighter_of(by), frame
            self.balls[thing] = damage, slot, when
        except OSError:  # its modules come a moment after the ball
            pass

    def fighter_of(self, thing):
        """The fighter an attack came from, by the attacker's object ID: the fighter or the fighter's shot. None for others."""
        if thing >> 28 == 1:
            shot = self.memory.u32(self.memory.u32(OBJECTS) + SHOTS) + (thing >> 16 & 0xFFF) * SHOT_SIZE
            thing = self.memory.u32(shot + SHOT_OWNER) if self.memory.u32(shot) == thing else 0xFFFFFFFF
        return thing >> 16 if thing >> 16 < PLAYERS else None

    def remember_things(self):
        """Every item in play, as {object ID: in-battle kind}. All are remembered: a bomb is gone from the game's list by the
        time its hit is seen."""
        now = {}
        pool = self.memory.u32(self.memory.u32(OBJECTS) + ITEM_POOL)
        for i in range(ITEMS_IN_PLAY):
            thing, kind = struct.unpack('>2I', self.memory.read(pool + i * ITEM_SIZE, 8))
            if thing >> 28 == OBJECT_KIND_ITEM:
                self.things[thing] = now[thing] = kind
        return now

    def look(self):
        """Where each fighter is and what hit them last. A fighter who can't be read, as happens for a moment when they
        fall, is as they were a look ago: how they went out comes from where they were last seen."""
        self.remember_things()
        for slot in range(len(self.seen)):
            for _ in range(LOOK_TRIES):
                try:
                    self.seen[slot] = self.look_at(slot)
                    break
                except (OSError, IndexError):
                    time.sleep(0.002)
        return self.seen

    def look_at(self, slot):
        modules = self.modules(slot)[0]
        place = struct.unpack('>3f', self.memory.read(self.memory.u32(modules + POSTURE) + 0x10, 12))
        hit = self.memory.u32(self.memory.u32(modules + DAMAGE_MODULE) + LAST_HIT)
        by, angle = self.memory.u32(hit + HIT_BY), self.memory.s32(hit + HIT_ANGLE)
        return {'place': place, 'item': sm4sh_codes.is_item(self.things.get(by)), 'down': angle in DOWN_ANGLES}

    def bounds(self):
        return struct.unpack('>4f', self.memory.read(self.memory.u32(self.memory.u32(STAGES) + 4) + KNOCKOUT_ZONE, 16))

    def _follow(self):
        before, last, quiet = None, 0, time.monotonic()
        teams, limit = [f['team'] for f in self.settings['fighters']], (self.settings.get('minutes') or 0) * 60 * FPS
        paths, pickups, resets = [deque(maxlen=PATH_SAMPLES) for _ in self.entries], [], 0
        summons = []
        try:
            while True:
                if not self._alive():
                    raise GameFailed('Smash 4 closed before the battle ended')
                rows = self.counters()
                frame = self.memory.u32(FIGHT_FRAMES)
                alive = {team for team, row in zip(teams, rows) if row[0] > 0}
                try:
                    resets += sum(abs(was - ratio) > 0.001 for was, ratio in zip(self.keep_handicaps(), self.knockback))
                except (OSError, IndexError):  # caught a fighter in the middle of a change
                    pass
                details = self.look()
                for slot, seen in enumerate(details):
                    if seen:
                        paths[slot].append(seen['place'])
                        seen['zone'] = zone_of(paths[slot], self.lines)
                pickups += [[frame, slot, item] for slot, item in self.pickups(frame)]
                summons += [list(opened[:4]) for opened in self.codes.opened() if opened[4]]
                if rows != before:
                    last, quiet = frame, time.monotonic()
                    between, gave = shared_stocks(rows, before, teams)
                    if gave:
                        self._tell(self.trace.sample(frame, to_sample(between, before, details)))
                        before = between
                    self._tell(self.trace.sample(frame, to_sample(rows, before, details, gave)))
                    before = rows
                elif time.monotonic() - quiet > STALL_SECONDS * 10:
                    raise GameFailed('Smash 4 stopped changing')
                reason = 'stocks' if len(alive) <= 1 else 'time' if limit and frame >= limit else None
                if reason:
                    end = self.trace.end(last, reason, pickups=pickups, knockbackResets=resets,
                                         **({'summons': summons} if self.settings.get('summons') else {}))  # written first: the result is safe
                    see_out(self.frame, self._alive)
                    self._tell(end)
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

    def played_song(self, recording, settings):
        song = trace.read(recording)[0]['read'].get('song')
        return str(song) if song and settings.get('song') else None

    def verify(self, recording, settings):
        start, _ = trace.read(recording)
        read = start['read']
        wrong = trace.mismatches(start, settings, ('stage', 'stocks'))
        if read.get('rule') != sm4sh_setup.RULE_STOCK:
            wrong.append(f"rule: asked stock, got {read.get('rule')}")
        if read.get('teams') != 1:
            wrong.append('not a team battle')
        for i, (ratio, fighter) in enumerate(zip(knockback_taken(settings['fighters']), read.get('fighters', []))):
            if abs(fighter.get('knockback_taken', 1) - ratio) > 0.001:
                wrong.append(f"fighter {i + 1} knockback taken: asked {ratio:.3f}, got {fighter['knockback_taken']}")
        if (read.get('minutes') or 0) != (settings.get('minutes') or 0):
            wrong.append(f"minutes: asked {settings.get('minutes') or 0}, got {read.get('minutes') or 0}")
        for i, (asked, fighter) in enumerate(zip(settings['fighters'], read.get('fighters', []))):
            if 'costume' in fighter and fighter['costume'] != sm4sh_setup.costume_of(asked):
                wrong.append(f"fighter {i + 1} costume: asked {sm4sh_setup.costume_of(asked)}, got {fighter['costume']}")
        if 'item_owners' in read:
            wrong += sm4sh_codes.wrong_owners(read['item_owners'], settings)
        end = trace.end_record(recording)
        wrong += trace.wrong_pickups(end, settings) + trace.wrong_summons(end, settings)
        wrong += sm4sh_setup.wrong_items(read, settings)
        return wrong

    def close(self):
        if self.memory is not None:
            self.memory.close()
            self.memory = None
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process = self.process, None
            process.kill_all()
            process.wait()
        if self.pads is not None:
            self.pads.close()
            self.pads = None
