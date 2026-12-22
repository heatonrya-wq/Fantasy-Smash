"""Smash 4 for 3DS match setup: from boot to a running battle, through the game's own menus and its own settings in memory,
without patching anything. Everything goes through Azahar's scripting port (azahar.py).

No decompilation exists for this game; the addresses below were found live in Azahar 2127.1.1 on the USA Rev 11 dump on
December 21, 2026 (docs/multi-game-plan.md, G.4). CSS and RULES are in the game's static data, the same on every boot.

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

import struct
import time

import numpy as np

import sm4sh3ds_catalog as catalog
from adapter import GameFailed

CSS, CSS_STRIDE = 0xCA9F08, 0x68  # per player: +5 CPU level, +6 fighter (UI ID), +9 team, +10 type, +11 the fighter it plays
CSS_CPU, CSS_NONE, CSS_PLAYER = 0, 1, 2  # +10
RULES = 0xCAA620  # +4 team battle, +7 rule (1 stock), +0xC stocks, +0x24 items (3 on, 0 off), +0x28 item switch (12 bytes)
TEAMS, RULE, STOCKS, ITEMS_ON, ITEM_BITS = 0x04, 0x07, 0x0C, 0x24, 0x28
STAGE = 0xCAA63C  # the battle's stage ID, set when it loads
RULE_STOCK, ITEMS_SWITCHED_ON = 1, 3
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


def wrong_items(read, settings):
    """What a battle's items have that wasn't asked for, in words. Empty when they match."""
    items = set(settings.get('items') or [])
    on, containers = catalog.items_on(bytes.fromhex(read['item_switch']))
    names = lambda ids: ', '.join(sorted(catalog.ITEMS[i][0] for i in ids))
    wrong = []
    if read['items_on'] != (ITEMS_SWITCHED_ON if items else 0):
        wrong.append(f"items switched {'on' if read['items_on'] else 'off'}")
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

    def set_rules(self, settings):
        items = settings.get('items') or []
        self.r.write(RULES + TEAMS, b'\1')
        self.r.write(RULES + RULE, bytes([RULE_STOCK]))
        self.r.write(RULES + STOCKS, struct.pack('<I', settings['stocks']))
        self.r.write(RULES + ITEMS_ON, bytes([ITEMS_SWITCHED_ON if items else 0]))
        self.r.write(RULES + ITEM_BITS, catalog.switch(items))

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

    def goto(self, x, y, tolerance=4, seconds=12):
        until = time.monotonic() + seconds
        push = lambda v, far: 0 if not far else (v if abs(v) > 0.35 else 0.35 * (1 if v > 0 else -1))
        while time.monotonic() < until:
            self.check()
            cx, cy = struct.unpack('<2f', self.r.read(self.cursor, 8))
            dx, dy = x - cx, y - cy
            if abs(dx) < tolerance and abs(dy) < tolerance:
                self.r.release()
                self.pause(0.15)
                return
            self.r.hold(stick=(push(max(-1, min(1, dx / 60)), abs(dx) >= tolerance), push(max(-1, min(1, -dy / 60)), abs(dy) >= tolerance)))
            self.pause(1 / 60)
            if max(abs(dx), abs(dy)) < 25:  # close: one frame's push at a time, or a fast game runs past it
                self.r.release()
                self.pause(4 / 60)
        self.r.release()
        raise GameFailed('The stage select cursor did not get there')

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

    def read_battle(self):
        rules = self.r.read(RULES, 0x34)
        return {'rule': rules[RULE], 'teams': rules[TEAMS], 'stocks': struct.unpack_from('<I', rules, STOCKS)[0],
                'items_on': rules[ITEMS_ON], 'item_switch': rules[ITEM_BITS:ITEM_BITS + 12].hex(), 'stage': self.r.u8(STAGE)}
