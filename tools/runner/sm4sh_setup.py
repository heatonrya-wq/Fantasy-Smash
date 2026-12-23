"""Smash 4 (Wii U) match setup: from boot to a running battle, through the game's own menus, without patching anything.

No decompilation exists for this game; the addresses below were found live in Cemu 2.6 on the USA image (v16) on
December 21, 2026 (docs/multi-game-plan.md, G.3). They are all in the game's static data, the same on every boot.

How a match is set up:
- Boot: A is pressed every few seconds until the character select's player blocks hold their ports.
- Fighters, CPU levels and teams: the character select keeps one block per player (CSS_SLOTS). The runner makes all
  four players CPUs with the virtual pad (clicking each name plate), then writes each block's fighter, level and team.
  The game copies the blocks into the battle when the stage select starts, so the plates may still show their old picks.
- Rules: the Rules screen is driven with the pad from a known state (Default), as a player would: Stock, the stock
  count, the Item Switch (All Off, then each listed item, then the frequency) and Team Attack under More Rules.
- Stage: the stage select's cursor is steered until the stage under it (STAGE_HOVER) is the one asked for, then A.
- Everything is read back where the battle itself takes it from: the battle's player slots (SLOTS) and its rules
  (BATTLE). A difference fails the match before anyone plays it.
"""

import ctypes
import struct
import time

import numpy as np

import sm4sh_catalog as catalog
from adapter import GameFailed

CSS_SLOTS, CSS_STRIDE = 0x104323F0, 0x80  # per player: +1 CPU level, +2 fighter (UI ID), +4 costume, +5 team, +6 type, +7 the fighter it plays, +8 costume, +9 port
CSS_CPU, CSS_PLAYER = 0, 2  # +6: 0 a CPU, 1 nobody, 2 a player
TEAM_MODE = 0x10432830  # 1 while the character select is on Team Battle
SLOTS, SLOT_STRIDE = 0x10419C04, 0x3A0  # the battle's players: UI ID, kind, type (1 CPU, 2 none), port; +0x06 costume; +0x0F team; +0x10 "Lv. N"
CPU, NO_PLAYER = 1, 2
STAGE_HOVER = 0x10E140DC  # the stage under the stage select's cursor
BATTLE = 0x10E91024  # the battle's rules: +0x08 rule (1 stock), +0x30 teams, +0x3C time limit in frames, +0x40 stocks, +0x4C item switch (192 bits)
RULE_STOCK = 1
ITEM_BITS = 0x4C
HAND_RANGE = (0x11000000, 0x14000000)
HAND_CORNER = (15.0, 5.0)  # where the character select's hand stops when pushed up and left (1920x1080 screen units)
SCALE = 1.5  # screen units per 1280x720 screenshot pixel, the units of the catalog's tile tables
PLATES = [(170, 652), (472, 652), (775, 652), (1078, 652)]
TEAM_BUTTON = (290, 52)
RULES_BUTTON = (630, 52)
FREQUENCY_TABS = {'off': 0, 'very_low': 1, 'low': 1, 'medium': 2, 'high': 3, 'very_high': 3}  # None, Low, Med, High
DEFAULT_STOCKS = 3  # what the Rules screen's Default gives a stock battle
PRESS, GAP = 0.1, 0.45
ITEMS_ON = 0x10E158C8  # how many of the Item Switch's 71 cells (70 items and containers) are on, while that menu is open
BATTLE_CLOCK = 0x1042164C  # frames since the battle began, 60 a second; 0 until then

ntdll = ctypes.WinDLL('ntdll')


class Pause:
    """Stops Cemu for a moment so a scan of several regions sees one instant of the game."""

    def __init__(self, memory):
        self.handle = memory.handle

    def __enter__(self):
        ntdll.NtSuspendProcess(ctypes.c_void_p(self.handle))

    def __exit__(self, *_):
        ntdll.NtResumeProcess(ctypes.c_void_p(self.handle))


def scan(memory, low, high):
    """{start: bytes} of every committed range between low and high."""
    found = {}
    for start, end in memory.committed(low, high):
        parts = [memory.read(at, min(1 << 24, end - at)) for at in range(start, end, 1 << 24)]
        found[start] = np.frombuffer(b''.join(parts), dtype=np.uint8)
    return found


def item_cell(item):
    """(row, column) of an item on the Item Switch grid. Row 0 starts with All Off."""
    index = catalog.ITEM_CELLS[item]
    return index // 10, index % 10


def costume_of(fighter):
    """The costume in the fighter's team color: red for team 0, blue for team 1."""
    return catalog.TEAM_COSTUMES[fighter['character']][1 if fighter['team'] else 0]


def frequency_tab(settings):
    return FREQUENCY_TABS[settings.get('item_frequency') or 'off'] if settings.get('items') else 0


def left_out(read, settings):
    """The asked items the game itself keeps off this stage, such as the Timer and Bumper on Mushroom Kingdom U."""
    return sorted(set(settings.get('items') or []) - catalog.items_on(read['item_switch'])[0])


def wrong_items(read, settings):
    """What a battle's items have that wasn't asked for, in words. Empty when they match. An asked item that is off is the
    game's own choice for the stage (left_out): setup has already counted the menu's items, so a wrongly picked one shows
    up here as an extra."""
    items = settings.get('items') or []
    on, containers = catalog.items_on(read['item_switch'])
    names = lambda ids: ', '.join(sorted(catalog.ITEMS[i][0] for i in ids))
    wrong = []
    if on - set(items):
        wrong.append(f'items on but not asked for: {names(on - set(items))}')
        if set(items) - on:
            wrong.append(f'items asked for but off: {names(set(items) - on)}')
    if containers:
        wrong.append('containers are on')
    if read['item_frequency'] != frequency_tab(settings):
        wrong.append(f"item frequency: asked {frequency_tab(settings)}, got {read['item_frequency']}")
    return wrong


class Setup:
    def __init__(self, memory, pads, alive):
        self.m, self.pads, self.alive = memory, pads, alive
        self.hand = None

    # small steps

    def check(self):
        if not self.alive():
            raise GameFailed('Cemu closed before the battle started')

    def key(self, button, times=1):
        for _ in range(times):
            self.check()
            self.pads.press(0, button, seconds=PRESS, gap=GAP)

    def wait(self, seconds, what, test, every=0.1):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            self.check()
            found = test()
            if found:
                return found
            time.sleep(every)
        raise GameFailed(f'Smash 4 did not reach {what}')

    # boot

    def at_character_select(self):
        """Player 1 has joined the character select. The blocks exist from boot, with nobody in them; the first A press
        on the character select puts Player 1 in."""
        return self.css_block(0)[6] == CSS_PLAYER

    def boot(self, seconds):
        """Through the title and menus to Smash's character select."""
        until = time.monotonic() + seconds
        while not self.at_character_select():
            if time.monotonic() > until:
                raise GameFailed('Smash 4 did not reach the character select')
            self.key('A')
            for _ in range(25):
                if self.at_character_select():
                    break
                self.check()
                time.sleep(0.1)
        time.sleep(2)  # let it finish drawing before the hand moves

    # the character select's hand

    def _pairs(self):
        x0, y0 = HAND_CORNER
        with Pause(self.m):
            regions = scan(self.m, *HAND_RANGE)
        found = {}
        for start, data in regions.items():
            floats = data[: len(data) // 4 * 4].view('>f4')
            at = np.nonzero(floats == y0)[0]
            at = at[at > 0]
            for i in at[floats[at - 1] == x0]:
                found[start + 4 * int(i) - 4] = x0
        return found

    def find_hand(self):
        for _ in range(3):
            self.pads.hold(0, stick=(-1.0, 1.0))
            time.sleep(1.6)
            self.pads.release(0)
            time.sleep(0.3)
            corner = self._pairs()
            self.pads.hold(0, stick=(1.0, 0.0))
            time.sleep(0.2)
            self.pads.release(0)
            time.sleep(0.3)
            moved = [a for a in corner if struct.unpack('>2f', self.m.read(a, 8)) [0] > HAND_CORNER[0] + 40]
            if len(moved) == 1:
                self.hand = moved[0]
                return
        raise GameFailed('Could not find the character select hand')

    def goto(self, x, y, tolerance=12, seconds=6):
        x, y = x * SCALE, y * SCALE
        until = time.monotonic() + seconds

        def push(v, far):
            if not far:
                return 0
            return v if abs(v) > 0.3 else 0.3 * (1 if v > 0 else -1)  # Cemu's dead zone is 0.15
        while time.monotonic() < until:
            self.check()
            cx, cy = struct.unpack('>2f', self.m.read(self.hand, 8))
            dx, dy = x - cx, y - cy
            if abs(dx) < tolerance and abs(dy) < tolerance:
                self.pads.release(0)
                time.sleep(0.15)
                return
            self.pads.hold(0, stick=(push(max(-1, min(1, dx / 250)), abs(dx) >= tolerance),
                                     push(max(-1, min(1, -dy / 250)), abs(dy) >= tolerance)))
            time.sleep(0.016)
        self.pads.release(0)
        raise GameFailed('The cursor did not get there')

    def click(self, point, wait=0.8):
        self.goto(*point)
        self.key('A')
        time.sleep(wait)

    # the character select

    def css_block(self, slot):
        return self.m.read(CSS_SLOTS + CSS_STRIDE * slot, 10)

    def make_cpus(self, count):
        """The first players CPUs: a click on a name plate turns Player 1 into a CPU and an empty plate into one. The others
        stay empty, as every plate but Player 1's is after boot."""
        for slot, plate in enumerate(PLATES[:count]):
            for _ in range(3):
                if self.css_block(slot)[6] == CSS_CPU:
                    break
                self.click(plate, 1.0)
            if self.css_block(slot)[6] != CSS_CPU:
                raise GameFailed(f'Player {slot + 1} did not become a CPU')

    def choose(self, settings):
        if self.m.u8(TEAM_MODE) != 1:
            self.click(TEAM_BUTTON, 1.2)
            self.wait(3, 'Team Battle', lambda: self.m.u8(TEAM_MODE) == 1)
        self.make_cpus(len(settings['fighters']))
        for slot, fighter in enumerate(settings['fighters']):
            base = CSS_SLOTS + CSS_STRIDE * slot
            ui = catalog.KIND_UI[fighter['character']]
            self.m.write(base + 1, bytes([fighter['level']]))
            self.m.write(base + 2, bytes([ui]))
            costume = bytes([costume_of(fighter)])
            self.m.write(base + 4, costume)
            self.m.write(base + 5, bytes([fighter['team']]))
            self.m.write(base + 8, costume)
            self.m.write(base + 7, bytes([ui]))

    # rules

    def set_rules(self, settings):
        """Drive the Rules screen from Default. A fresh boot opens it on its Rules row."""
        self.click(RULES_BUTTON, 1.5)
        self.key('UP')  # Default
        self.key('A')
        time.sleep(0.5)
        self.key('DOWN')  # Rules: Time
        self.key('RIGHT')  # Stock
        self.key('DOWN')
        stocks = settings['stocks']
        self.key('RIGHT' if stocks > DEFAULT_STOCKS else 'LEFT', abs(stocks - DEFAULT_STOCKS))
        self.key('DOWN', 5)  # Custom Fighters, Handicap, Damage Ratio, Stage Choice, Item Switch
        self.key('A')
        time.sleep(1)
        self.set_items(settings)
        self.key('B')
        time.sleep(1)
        self.key('RIGHT')  # More Rules
        self.key('A')
        time.sleep(1)
        self.key('RIGHT', settings.get('minutes') or 0)  # Stock Time Limit: none, then 1 minute, 2...
        self.key('DOWN')  # Team Attack: On, Off
        self.key('LEFT' if settings.get('team_attack', True) else 'RIGHT')
        self.key('B')
        time.sleep(1)
        self.key('B')
        time.sleep(2)

    def switch(self, on):
        """Press A until this many cells are on."""
        for _ in range(5):
            before = self.m.u32(ITEMS_ON)
            if before == on:
                return
            self.key('A')
            until = time.monotonic() + 0.6
            while self.m.u32(ITEMS_ON) == before and time.monotonic() < until:
                time.sleep(0.05)
        if self.m.u32(ITEMS_ON) != on:
            raise GameFailed(f'The item menu has {self.m.u32(ITEMS_ON)} items on, not {on}')

    def set_items(self, settings):
        """Everything off, then each listed item on, then the frequency. The game remembers the items of the match before,
        even after a restart, and Default leaves them alone. The first cell turns everything on unless everything is on
        already, and only then off. The grid's rows wrap: ten items, then the scroll bar."""
        items = sorted(set(settings.get('items') or []), key=item_cell)
        self.key('UP', 2)
        self.key('LEFT', 4)  # the None tab
        self.key('DOWN')  # lands under the None tab: row 0, column 2
        self.key('LEFT', 2)
        self.switch(0)  # All On, All Off
        row, col = 0, 0
        for count, item in enumerate(items, 1):
            want_row, want_col = item_cell(item)
            while row < want_row:  # down from the first column, which every row has
                self.key('LEFT', col)
                col = 0
                self.key('DOWN')
                row += 1
            if want_col >= col:
                self.key('RIGHT', want_col - col)
            else:
                self.key('LEFT', col - want_col)
            col = want_col
            self.switch(count)
        self.key('UP', row + 2)  # back to the tabs
        self.key('LEFT', 4)
        self.key('RIGHT', frequency_tab(settings))

    # stage select

    def battle_slots(self):
        found = []
        for slot in range(len(PLATES)):
            raw = self.m.read(SLOTS + SLOT_STRIDE * slot, 0x20)
            level = raw[0x10:0x1A].decode('utf-16-be', 'replace').replace('\0', '')
            found.append({'ui': raw[0], 'character': raw[1], 'type': raw[2], 'team': raw[0x0F], 'costume': raw[6],
                          'level': int(level[3:]) if level.startswith('Lv.') and level[3:].strip().isdigit() else None})
        return found

    def start_stage_select(self, settings):
        self.key('PLUS')
        want = [f['character'] for f in settings['fighters']]

        def ready():
            slots = self.battle_slots()
            return [s['character'] for s in slots if s['type'] == CPU] == want and all(s['type'] == NO_PLAYER for s in slots[len(want):])
        self.wait(10, 'the stage select', ready, every=0.25)
        time.sleep(2.5)

    def _floats(self):
        with Pause(self.m):
            return {start: data[: len(data) // 4 * 4].view('>f4') for start, data in scan(self.m, *HAND_RANGE).items()}

    def _nudge(self, stick):
        self.pads.hold(0, stick=stick)
        time.sleep(0.25)
        self.pads.release(0)
        time.sleep(0.3)

    def find_crosshair(self):
        """The stage select's cursor: the screen point (a pair of floats) that moves right, then up, then left with
        the stick."""
        for _ in range(3):
            a = self._floats()
            self._nudge((1.0, 0.0))
            b = self._floats()
            self._nudge((0.0, 1.0))
            c = self._floats()
            candidates = []
            for start, fa in a.items():
                fb, fc = b.get(start), c.get(start)
                if fb is None or fc is None or len(fb) != len(fa) or len(fc) != len(fa):
                    continue
                with np.errstate(invalid='ignore'):
                    x0, y0, x1, y1, x2, y2 = fa[:-1], fa[1:], fb[:-1], fb[1:], fc[:-1], fc[1:]
                    ok = ((x0 > 0) & (x0 < 1920) & (y0 > 0) & (y0 < 1080) & (x1 - x0 > 40) & (abs(y1 - y0) < 3)
                          & (y1 - y2 > 40) & (abs(x2 - x1) < 3))
                candidates += [start + 4 * int(i) for i in np.nonzero(ok)[0][:50]]
            before = {at: struct.unpack('>2f', self.m.read(at, 8)) for at in candidates}
            self._nudge((-1.0, 0.0))
            for at, (x, y) in before.items():
                nx, ny = struct.unpack('>2f', self.m.read(at, 8))
                if x - nx > 40 and abs(ny - y) < 3:
                    self.hand = at
                    return
        raise GameFailed('Could not find the stage select cursor')

    def choose_stage(self, stage):
        """Steer the stage select's cursor by the stage under it (STAGE_HOVER), a short stick pulse at a time. Off the
        grid (255: the buttons below it, the header above) it heads back to where it last was on a tile, using the
        cursor's own position, found by moving it."""
        self.find_crosshair()
        target = catalog.STAGE_TILES[catalog.STAGES[stage][2]]
        where = lambda: struct.unpack('>2f', self.m.read(self.hand, 8))
        last_on_grid = None
        # The highlighted stage stays lit when the cursor leaves the grid, and is left over from the last visit until the
        # cursor first crosses a tile. Random sits below and left of the grid, so the cursor first goes up and right
        # until the number changes.
        stale, until = self.m.u32(STAGE_HOVER), time.monotonic() + 3
        while self.m.u32(STAGE_HOVER) in (stale, 255) and time.monotonic() < until:
            self.pads.hold(0, stick=(0.6, 0.5))
            time.sleep(0.06)
            self.pads.release(0)
            time.sleep(0.1)
        until, settled = time.monotonic() + 45, 0
        while time.monotonic() < until:
            self.check()
            hovered = self.m.u32(STAGE_HOVER)
            if hovered == stage:
                settled += 1
                if settled >= 3:
                    self.key('A')
                    return
                time.sleep(0.1)
                continue
            settled = 0
            if hovered in catalog.STAGES:
                last_on_grid = where()
                here = catalog.STAGE_TILES[catalog.STAGES[hovered][2]]
                dx, dy = target[0] - here[0], here[1] - target[1]
            elif last_on_grid is None:
                dx, dy = 1.0, 0.8  # still below and left of the grid
            else:
                x, y = where()
                dx, dy = last_on_grid[0] - x, y - last_on_grid[1]
            size = max(abs(dx), abs(dy), 1e-6)
            self.pads.hold(0, stick=(0.7 * dx / size, 0.7 * dy / size))
            time.sleep(0.06)
            self.pads.release(0)
            time.sleep(0.12)
        raise GameFailed(f'Could not point at stage {stage}: the cursor is on {self.m.u32(STAGE_HOVER)}')

    # the battle

    def read_battle(self):
        rules = self.m.read(BATTLE, 0x80)
        return {'rule': struct.unpack_from('>I', rules, 0x08)[0], 'teams': struct.unpack_from('>I', rules, 0x30)[0],
                'minutes': struct.unpack_from('>I', rules, 0x3C)[0] / 3600, 'stocks': struct.unpack_from('>I', rules, 0x40)[0], 'item_switch': rules[ITEM_BITS:ITEM_BITS + 24].hex(),
                'item_frequency': rules[0x48]}  # 0 None, 1 Low, 2 Med, 3 High
