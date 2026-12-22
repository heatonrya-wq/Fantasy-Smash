"""Smash 4 for 3DS match setup: from boot to a running battle, through the game's own menus and its own settings in memory,
without patching anything. Everything goes through Azahar's scripting port (azahar.py).

No decompilation exists for this game; the addresses below were found live in Azahar 2127.1.1 on the USA Rev 11 dump on
December 21 and 22, 2026 (docs/multi-game-plan.md, G.4), the second day with the names in the game's own static.crs. CSS and RULES are in the game's static data, the same on every boot.

How a match is set up:
- Boot: A is pressed every few seconds until the character select holds its default players: Player 1 a person, Player 2
  a CPU, 3 and 4 empty.
- Players: a tap on an empty name plate on the touch screen adds a CPU and puts its token in the hand; a tap on the next
  plate drops the token on Random, and for the last one the hand is pushed up onto Random and A drops it. With every
  token down the game is ready to fight. The 3DS needs a person among the players for that, so Player 1 stays one until
  the blocks are written.
- Fighters, CPU levels, teams and rules are then written where the game keeps them (CSS, RULES); it takes them from there
  when Start is pressed, so the name plates may still show their old picks. Player 1 is written as a CPU too.
- Stage: the stage select's cursor is steered by its own position to the stage's tile, until the stage under it (found by
  hovering known tiles) is the one asked for, then A.
- Everything is read back from the battle itself: its stage (STAGE), rules (RULES) and each fighter's stats object.
"""

import math
import struct
import time

import numpy as np

import sm4sh3ds_catalog as catalog
from adapter import GameFailed

CSS, CSS_STRIDE = 0xCA9F08, 0x68  # per player: +5 CPU level, +6 fighter (UI ID), +9 team, +10 type, +11 the fighter it plays
CSS_CPU, CSS_NONE, CSS_PLAYER = 0, 1, 2  # +10
RULES = 0xCAA620  # +4 team battle, +7 rule (1 stock), +0xC stocks, +0x13 Team Attack, +0x14 the stock match's minutes, +0x24 how often items appear, +0x28 item switch (12 bytes)
TEAMS, RULE, STOCKS, TEAM_ATTACK, MINUTES, ITEMS_ON, ITEM_BITS = 0x04, 0x07, 0x0C, 0x13, 0x14, 0x24, 0x28
MENU_ITEMS = 0xCA75C8  # the saved rules' item frequency, then the switch at +4: the battle takes its items from here
COSTUME = 12  # in a player's CSS block
MELEE = 0xC95CD0  # what the battle was started with: +0x0A Team Attack (0x80), +0x44 teams, +0x4C time in frames, +0x50 stocks, +0x58 item frequency, +0x5C items by kind
PLAYERS, PLAYER_STRIDE, PLAYER_COSTUME = 0xC96C70, 0x3B4, 8  # and each player
FIGHTER_MANAGER = 0xC6B554  # -> +0x24 the four fighters' entries, which are the stats objects
KNOCKBACK = 0x5AC  # in an entry: what the knockback the fighter takes is multiplied by
CLOCK, LEFT, GONE_BY = 0xC2EB08, 0x258, 0x25C  # -> the rule's clock: frames left and frames gone by
ITEM_NAMES = 0xC6B5D4  # -> +0x14 the item switch's table: +8 how many, +0xC the rows, each 0x3C with its item kind at +0x34
FREQUENCIES = {'off': 0, 'very_low': 1, 'low': 1, 'medium': 2, 'on': 2, 'high': 3, 'very_high': 3}
STAGE = 0xCAA63C  # the battle's stage ID, set when it loads
RULE_STOCK = 1
PLATES = [(40, 47), (120, 47), (200, 47), (280, 47)]  # the name plates on the touch screen
HEAP = (0x08000000, 0x08600000)  # the game's heap, where the fighters' stats objects live
LINEAR = (0x30000000, 0x32800000)  # the linear heap, where the menus keep their cursors
CHUNK, OBJECT_SIZE = 0x5544, 0x1518  # a heap block's marker and the size of a fighter's stats object
PRESS, GAP = 0.1, 0.35
FRAMES = 0xC6C084  # counts the game's frames, so setup keeps its timing when the game runs faster than normal


def scan(rpc, low, high, step=0x8000):
    """The bytes between low and high, read over the scripting port, as a numpy array."""
    return np.frombuffer(b''.join(rpc.read(at, min(step, high - at)) for at in range(low, high, step)), np.uint8)


def fighter_objects(rpc):
    """{player: address} of the fighters' stats objects. Each is a heap block of OBJECT_SIZE marked by CHUNK; the object
    starts 0xC bytes after the marker and holds its player at +8."""
    heap = scan(rpc, *HEAP)
    words = heap[: len(heap) // 4 * 4].view('<u4')
    found = {}
    for i in np.nonzero((words[:-1] == CHUNK) & (words[1:] == OBJECT_SIZE))[0]:
        address = HEAP[0] + 4 * int(i) + 0xC
        player = struct.unpack_from('<i', heap, address - HEAP[0] + 8)[0]
        if 0 <= player < 4:
            found[player] = address
    return found


def frequency(settings):
    """The game's number for how often items appear: 0 off, 1 low, 2 medium, 3 high."""
    return FREQUENCIES[settings.get('item_frequency') or 'medium'] if settings.get('items') else 0


def costumes(fighters):
    """Each fighter's costume in its team's color."""
    return [catalog.TEAM_COSTUMES[f['character']][f['team']] for f in fighters]


def wrong_items(read, settings):
    """What a battle's items have that wasn't asked for, in words. Empty when they match."""
    items = set(settings.get('items') or [])
    on, containers = catalog.items_on(bytes.fromhex(read['item_switch']))
    names = lambda ids: ', '.join(sorted(catalog.ITEMS[i][0] for i in ids))
    wrong = []
    if read['items_on'] != frequency(settings):
        wrong.append(f"item frequency: asked {frequency(settings)}, got {read['items_on']}")
    if items and on != items:
        if on - items:
            wrong.append(f'items on but not asked for: {names(on - items)}')
        if items - on:
            wrong.append(f'items asked for but off: {names(items - on)}')
    if items and containers:
        wrong.append('containers are on')
    return wrong


class Setup:
    def __init__(self, rpc, alive):
        self.r, self.alive = rpc, alive
        self.cursor = self.hover = None

    # small steps

    def check(self):
        if not self.alive():
            raise GameFailed('Azahar closed before the battle started')

    def pause(self, seconds):
        """Waits that long by the game's own frames, at whatever speed it runs."""
        start, frames, until = self.r.u32(FRAMES), seconds * 60, time.monotonic() + seconds * 4 + 1
        while (self.r.u32(FRAMES) - start) % 2 ** 32 < frames and time.monotonic() < until:
            time.sleep(0.002)

    def press(self, *buttons, seconds=PRESS, gap=GAP, **more):
        self.r.hold(*buttons, **more)
        self.pause(seconds)
        self.r.release()
        self.pause(gap)

    def key(self, button, times=1, gap=GAP):
        for _ in range(times):
            self.check()
            self.press(button, gap=gap)

    def wait(self, seconds, what, test, every=0.2):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            self.check()
            found = test()
            if found:
                return found
            time.sleep(every)
        raise GameFailed(f'Smash 4 for 3DS did not reach {what}')

    def block(self, slot):
        return self.r.read(CSS + CSS_STRIDE * slot, 12)

    def types(self):
        return [self.block(slot)[10] for slot in range(4)]

    # boot

    def at_character_select(self):
        """The character select's default players: Player 1 a person, Player 2 a CPU, the others empty. The game holds
        those from boot, so what tells is the fighter Player 1's Random would play (+11): 0xFF until the select opens."""
        return self.types() == [CSS_PLAYER, CSS_CPU, CSS_NONE, CSS_NONE] and self.block(0)[11] != 0xFF

    def boot(self, seconds):
        """Through the title, notices and menus to Smash's character select."""
        until = time.monotonic() + seconds
        while not self.at_character_select():
            if time.monotonic() > until:
                raise GameFailed('Smash 4 for 3DS did not reach the character select')
            self.key('A', gap=0.1)
            for _ in range(25):
                if self.at_character_select():
                    break
                self.check()
                self.pause(0.1)
        self.pause(2)  # let it finish drawing before anything is tapped

    # the character select

    def ready(self):
        """Two more CPUs, every token on Random. Afterwards everyone but Player 1 is a CPU on Random."""
        for slot in (2, 3):  # their tokens follow whatever the block holds, so Random first
            self.r.write(CSS + CSS_STRIDE * slot + 6, b'\0')
            self.r.write(CSS + CSS_STRIDE * slot + 11, b'\0')
        for slot in (2, 3):
            for _ in range(3):
                if self.block(slot)[10] == CSS_CPU:
                    break
                self.check()
                self.press(touch=PLATES[slot], seconds=0.12, gap=0.8)
            if self.block(slot)[10] != CSS_CPU:
                raise GameFailed(f'Player {slot + 1} did not become a CPU')
        # Player 4's token is in the hand, which sits on its plate below the Random tile.
        self.press(stick=(0.0, 1.0), seconds=0.25, gap=0.4)
        self.key('A', gap=0.8)

    def choose(self, settings):
        for slot, fighter in enumerate(settings['fighters']):
            base = CSS + CSS_STRIDE * slot
            ui = catalog.KIND_UI[fighter['character']]
            self.r.write(base + 5, bytes([fighter['level']]))
            self.r.write(base + 6, bytes([ui]))
            self.r.write(base + 9, bytes([fighter['team']]))
            self.r.write(base + 11, bytes([ui]))
            self.r.write(base + 10, bytes([CSS_CPU]))

    def dress(self, settings):
        """Each team's color. Last, since the character select puts a fighter it has just been given back in its first costume."""
        self.pause(0.5)
        for slot, costume in enumerate(costumes(settings['fighters'])):
            self.r.write(CSS + CSS_STRIDE * slot + COSTUME, bytes([costume]))

    def set_rules(self, settings):
        items = settings.get('items') or []
        self.r.write(RULES + TEAMS, b'\1')
        self.r.write(RULES + RULE, bytes([RULE_STOCK]))
        self.r.write(RULES + STOCKS, struct.pack('<I', settings['stocks']))
        self.r.write(RULES + TEAM_ATTACK, bytes([bool(settings.get('team_attack', True))]))
        self.r.write(RULES + MINUTES, bytes([min(99, math.ceil(settings.get('minutes') or 0))]))
        for at in (RULES + ITEMS_ON, MENU_ITEMS):
            self.r.write(at, bytes([frequency(settings)]))
        self.r.write(RULES + ITEM_BITS, catalog.switch(items))
        self.r.write(MENU_ITEMS + 4, catalog.menu_switch(items))

    def blocks(self):
        found = []
        for slot in range(4):
            raw = self.block(slot)
            found.append({'ui': raw[6], 'character': catalog.UI_ID.get(raw[11]), 'level': raw[5], 'team': raw[9], 'type': raw[10]})
        return found

    # stage select

    def _floats(self):
        data = scan(self.r, *LINEAR)
        return data[: len(data) // 4 * 4].view('<f4')

    def _nudge(self, stick, seconds=0.25):
        self.press(stick=stick, seconds=seconds)

    def find_cursor(self):
        """The stage select's cursor: the point (a pair of floats, the top screen's pixels, y down) that moves right with
        the stick, then up, then back left."""
        for _ in range(3):
            a = self._floats()
            self._nudge((1.0, 0.0))
            b = self._floats()
            self._nudge((0.0, 1.0))
            c = self._floats()
            with np.errstate(invalid='ignore', over='ignore'):
                x0, y0, x1, y1, x2, y2 = a[:-1], a[1:], b[:-1], b[1:], c[:-1], c[1:]
                ok = ((x0 > -20) & (x0 < 420) & (y0 > -20) & (y0 < 260) & (x1 - x0 > 20) & (abs(y1 - y0) < 2)
                      & (y1 - y2 > 10) & (abs(x2 - x1) < 2))
            candidates = [LINEAR[0] + 4 * int(i) for i in np.nonzero(ok)[0][:50]]
            before = {at: struct.unpack('<2f', self.r.read(at, 8)) for at in candidates}
            self._nudge((-1.0, 0.0))
            for at, (x, y) in before.items():
                nx, ny = struct.unpack('<2f', self.r.read(at, 8))
                if x - nx > 20 and abs(ny - y) < 2:
                    self.cursor = at
                    return
        raise GameFailed('Could not find the stage select cursor')

    def goto(self, x, y, within=(24, 16), seconds=20):  # a tile is 66 by 40
        near = lambda dx, dy: abs(dx) < within[0] and abs(dy) < within[1]
        until = time.monotonic() + seconds
        push = lambda v, far: 0 if not far else max(abs(v), min(1, 0.25 + 0.1 * frames)) * (1 if v > 0 else -1)
        frames, was = 1, None
        while time.monotonic() < until:
            self.check()
            cx, cy = struct.unpack('<2f', self.r.read(self.cursor, 8))
            dx, dy = x - cx, y - cy
            # A push of one frame can be too short or too light to move it: while the cursor stays put, push longer and harder.
            frames, was = (min(8, frames + 1) if was and max(abs(cx - was[0]), abs(cy - was[1])) < 0.5 else 1), (cx, cy)
            if near(dx, dy):
                self.r.release()
                self.pause(0.15)
                cx, cy = struct.unpack('<2f', self.r.read(self.cursor, 8))
                if near(x - cx, y - cy):  # still there once it has stopped
                    return
                continue
            self.r.hold(stick=(push(max(-1, min(1, dx / 60)), abs(dx) >= within[0] / 2), push(max(-1, min(1, -dy / 60)), abs(dy) >= within[1] / 2)))
            self.pause(frames / 60)
            if max(abs(dx), abs(dy)) < 25:  # close: one frame's push at a time, or a fast game runs past it
                self.r.release()
                self.pause(4 / 60)
        self.r.release()
        raise GameFailed(f'The stage select cursor did not get to {x}, {y}: it is at {cx:.0f}, {cy:.0f}')

    def find_hover(self):
        """The stage under the cursor: a 16-bit value that reads 1, 3 and 8 over the tiles of Battlefield, 3D Land and
        Jungle Japes."""
        candidates = None
        for stage in (1, 3, 8):
            self.goto(*catalog.STAGE_TILES[catalog.STAGES[stage][2]])
            self.pause(0.4)
            data = scan(self.r, *LINEAR)
            halves = data[: len(data) // 2 * 2].view('<u2')
            here = set((LINEAR[0] + 2 * np.nonzero(halves == stage)[0]).tolist())
            candidates = here if candidates is None else candidates & here
        for at in sorted(candidates or ()):
            self.hover = at
            return
        raise GameFailed('Could not find the stage under the stage select cursor')

    def choose_stage(self, stage):
        self.find_cursor()
        self.find_hover()
        self.goto(*catalog.STAGE_TILES[catalog.STAGES[stage][2]])
        self.wait(3, f'stage {stage} under the cursor', lambda: self.r.u16(self.hover) == stage, every=0.1)
        self.pause(0.3)
        self.key('A')

    # the battle

    def entries(self):
        """The four fighters' entries in player order, or None before the battle has them."""
        manager = self.r.u32(FIGHTER_MANAGER)
        if not HEAP[0] <= manager < HEAP[1]:
            return None
        found = struct.unpack('<4I', self.r.read(manager + 0x24, 16))
        return list(found) if all(HEAP[0] <= at < HEAP[1] for at in found) else None

    def switch_kinds(self):
        """{the kind the battle's list of items goes by: item}, from the game's own item switch."""
        table = self.r.u32(self.r.u32(ITEM_NAMES) + 0x14)
        count, rows = struct.unpack('<2I', self.r.read(table + 8, 8))
        raw = self.r.read(rows, 0x3C * count)
        kinds = [struct.unpack_from('<h', raw, 0x3C * k + 0x34)[0] for k in range(count)]
        return {kind: catalog.cell_bit(cell) for cell, kind in enumerate(kinds) if cell < len(catalog.CELLS) and catalog.CELLS[cell] and kind >= 0}

    def exact_time(self, minutes):
        """The rules only take whole minutes, so the exact time goes into the battle's settings while it loads. The clock takes
        its time from there once, when it is made. Azahar's scripting port can read the clock itself but not write to it."""
        whole, frames = math.ceil(minutes) * 3600, round(minutes * 3600)
        if whole != frames and self.r.u32(MELEE + 0x4C) == whole:
            self.r.write(MELEE + 0x4C, struct.pack('<I', frames))

    def clock_total(self):
        return sum(struct.unpack('<2I', self.r.read(self.r.u32(CLOCK) + LEFT, 8)))

    def clock_is_set(self):
        """The clock is made a moment after the fighters: it is ready once it adds up to the battle's time."""
        asked = self.r.u32(MELEE + 0x4C)
        return asked and self.r.u32(CLOCK) >= HEAP[0] and self.clock_total() == asked

    def time_left(self):
        return self.r.u32(self.r.u32(CLOCK) + LEFT)

    def read_battle(self):
        rules = self.r.read(RULES, 0x34)
        battle = self.r.read(MELEE, 0x74)
        limit = self.clock_total() if struct.unpack_from('<I', battle, 0x4C)[0] else 0
        return {'rule': rules[RULE], 'teams': battle[0x44], 'stocks': struct.unpack_from('<I', battle, 0x50)[0],
                'team_attack': bool(battle[0x0A] & 0x80), 'minutes': round(limit / 3600, 3),
                'items_on': battle[0x58], 'item_switch': rules[ITEM_BITS:ITEM_BITS + 12].hex(), 'item_kinds': battle[0x5C:0x74].hex(),
                'stage': self.r.u8(STAGE)}
