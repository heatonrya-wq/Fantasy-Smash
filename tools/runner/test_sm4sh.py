"""Smash 4 for Wii U: catalog, menu scripts and the trace from the game's counters, without Cemu."""

import re
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from xml.etree import ElementTree

import games
import match_trace
import sm4sh_adapter
import sm4sh_catalog as catalog
import sm4sh_codes
import sm4sh_setup
from sm4sh_adapter import Sm4shAdapter, see_out, shared_stocks, to_sample, zone_of


class Settings(unittest.TestCase):
    def test_a_watched_match_has_sound_and_a_hidden_one_does_not(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(sm4sh_adapter, 'CEMU', Path(folder)):
            for watched, device, volume in ((True, 'default', '50'), (False, None, '0')):
                sm4sh_adapter.configure(watched, False)
                audio = ElementTree.parse(Path(folder) / 'portable' / 'settings.xml').getroot().find('Audio')
                self.assertEqual((audio.find('TVDevice').text, audio.find('TVVolume').text), (device, volume))


class Catalog(unittest.TestCase):
    def test_team_costumes(self):
        self.assertEqual(set(catalog.TEAM_COSTUMES), set(catalog.FIGHTERS))
        self.assertTrue(all(0 <= red < 8 and 0 <= blue < 8 and red != blue for red, blue in catalog.TEAM_COSTUMES.values()))

    def test_tables_agree(self):
        self.assertEqual(len(catalog.FIGHTERS), 51)
        self.assertEqual(sorted(catalog.UI_ID.values()), list(range(51)))
        self.assertEqual(len(catalog.TILES), 40)  # this save's character select
        self.assertFalse(set(catalog.TILES) & (catalog.LOCKED | catalog.MIIS))
        self.assertEqual(len(catalog.POOL), 39)
        self.assertEqual(len(catalog.STAGES), 40)
        self.assertEqual(sorted(tile for _, _, tile in catalog.STAGES.values()), list(range(40)))
        self.assertEqual(len(catalog.STAGE_TILES), 40)
        self.assertEqual(len(catalog.ITEMS), 70)
        self.assertNotIn(7, catalog.ITEM_CELLS.values())  # the Container cell
        self.assertEqual(sorted(catalog.ITEM_CELLS.values()), [c for c in range(1, 72) if c != 7])
        self.assertEqual(len({slug for _, slug, _ in catalog.ITEMS.values()}), 70)

    def test_registered(self):
        game = games.get('smash4')
        self.assertEqual(game.fighter_ids, list(catalog.POOL))
        self.assertEqual(game.characters[33], 'Charizard')
        self.assertEqual(game.items[102], 'Smash Ball')
        self.assertEqual(game.stages[24], 'Garden of Hope')


class Pads:
    def __init__(self):
        self.pressed = []

    def press(self, slot, button, **_):
        self.pressed.append(button)


class Items(unittest.TestCase):
    def script(self, items, frequency='low', missed=(), before=range(1, 72)):
        pads, model = Pads(), self
        press, presses = pads.press, []

        def flaky(slot, *buttons, **options):  # the menu misses these A presses, counted from 0
            presses.extend(b for b in buttons if b == 'A')
            if 'A' not in buttons or len(presses) - 1 not in missed:
                press(slot, *buttons, **options)
        pads.press = flaky

        class Menu:
            def u32(self, address):
                assert address == sm4sh_setup.ITEMS_ON
                return len(model.walk(pads.pressed, before)[0])
        setup = sm4sh_setup.Setup(Menu(), pads, lambda: True)
        sm4sh_setup.GAP = 0
        setup.set_items({'items': items, 'item_frequency': frequency})
        return pads.pressed

    def test_items_left_from_the_match_before_are_cleared(self):
        for before in (set(), {5}, set(range(1, 72)) - {5}):
            on, *_ = self.walk(self.script([102, 48], before=before), before)
            self.assertEqual(on, {catalog.ITEM_CELLS[i] for i in (102, 48)})

    def test_missed_presses_are_repeated(self):
        on, tab, _ = self.walk(self.script([102, 48, 112], missed={0, 2, 3}))
        self.assertEqual(on, {catalog.ITEM_CELLS[i] for i in (102, 48, 112)})
        self.assertEqual(tab, 1)

    def walk(self, pressed, before=range(1, 72)):
        """Plays the presses on a model of the grid: rows of ten cells plus the scroll bar, which LEFT and RIGHT wrap."""
        row, col, tab, on, at_tabs, every = 0, 2, 3, set(before), True, set(range(1, 72))
        for button in pressed:
            if at_tabs:
                if button == 'LEFT':
                    tab = max(0, tab - 1)
                elif button == 'RIGHT':
                    tab = min(3, tab + 1)
                elif button == 'DOWN':
                    at_tabs, row, col = False, 0, 2
            elif button == 'UP':
                if row == 0:
                    at_tabs = True
                else:
                    row -= 1
            elif button == 'DOWN':
                row += 1
            elif button in ('LEFT', 'RIGHT'):
                col = (col + (1 if button == 'RIGHT' else -1)) % 11
            elif button == 'A':
                cell = row * 10 + col
                on = (set() if on == every else every) if cell == 0 else on ^ {cell}
        return on, tab, at_tabs

    def test_items_and_frequency(self):
        on, tab, at_tabs = self.walk(self.script([102, 48, 112, 9], 'high'))
        self.assertEqual(on, {catalog.ITEM_CELLS[i] for i in (102, 48, 112, 9)})
        self.assertEqual((tab, at_tabs), (3, True))

    def test_nearest_frequency(self):
        tabs = [sm4sh_setup.frequency_tab({'items': [102], 'item_frequency': f}) for f in ('off', 'very_low', 'low', 'medium', 'high', 'very_high')]
        self.assertEqual(tabs, [0, 1, 1, 2, 3, 3])

    def test_no_items(self):
        on, tab, _ = self.walk(self.script([], 'medium'))
        self.assertEqual((on, tab), (set(), 0))

    def test_item_switch_read_back(self):
        # Two live battles: one as asked, and one with everything but the asked items on.
        good = '3fc0000000000090dff08000fffbbfdfff7fffffffffffdb'
        def check(switch, items, tab=1):
            return sm4sh_setup.wrong_items({'item_switch': switch, 'item_frequency': tab}, {'items': items, 'item_frequency': 'low'})
        self.assertEqual(check(good, [102, 48, 112]), [])
        self.assertEqual(check(good, [102, 48, 112], 0), ['item frequency: asked 1, got 0'])
        self.assertEqual(check(good, [102, 48]), ['items on but not asked for: Special Flag'])
        self.assertEqual(check(good, [102, 48, 112, 1]), [])  # the game keeps some items off some stages
        self.assertEqual(sm4sh_setup.left_out({'item_switch': good}, {'items': [102, 48, 112, 1]}), [1])
        inverted = '7ff2dabf644d6d95dfec6363fffbbfdfff7fffffffffffdb'
        wrong = check(inverted, [102])
        self.assertIn('items asked for but off: Smash Ball', wrong)
        self.assertIn('containers are on', wrong)
        self.assertEqual(set(catalog.SWITCH_BITS), set(catalog.ITEMS))
        self.assertEqual(len(set(catalog.SWITCH_BITS.values())), len(catalog.ITEMS))


class Sample(unittest.TestCase):
    def rows(self, stocks, damage, falls, taken, received):
        return [[s, d, f, *t, *x] for s, d, f, t, x in zip(stocks, damage, falls, taken, received)]

    def test_hit_and_knockout_credit(self):
        zero4 = [[0] * 4] * 4
        before = self.rows([2] * 4, [0.0] * 4, [0] * 4, zero4, [[0.0] * 4] * 4)
        hit = self.rows([2] * 4, [0.0, 0.0, 12.0, 0.0], [0] * 4, zero4, [[0] * 4, [0] * 4, [12.0, 0, 0, 0], [0] * 4])
        sample = to_sample(hit, before)
        self.assertEqual(sample[2]['hitBy'], 0)
        ko = self.rows([2, 2, 1, 2], [0.0] * 4, [0, 0, 1, 0], [[0, 0, 1, 0], [0] * 4, [0] * 4, [0] * 4], [[0] * 4, [0] * 4, [12.0, 0, 0, 0], [0] * 4])
        self.assertEqual(to_sample(ko, hit)[2]['koBy'], 0)
        sd = self.rows([2, 1, 1, 2], [0.0] * 4, [0, 1, 1, 0], [[0, 0, 1, 0], [0] * 4, [0] * 4, [0] * 4], [[0] * 4, [0] * 4, [12.0, 0, 0, 0], [0] * 4])
        self.assertEqual(to_sample(sd, ko)[1]['koBy'], -1)

    def test_knockout_zone_and_last_hit(self):
        zero4 = [[0] * 4] * 4
        before = self.rows([2] * 4, [0.0] * 4, [0] * 4, zero4, [[0.0] * 4] * 4)
        look = [{'item': True, 'down': True, 'zone': ('side', 'left')}] * 4
        hit = self.rows([2] * 4, [0.0, 0.0, 12.0, 0.0], [0] * 4, zero4, [[0] * 4, [0] * 4, [12.0, 0, 0, 0], [0] * 4])
        sample = to_sample(hit, before, look)
        self.assertEqual((sample[2]['item'], sample[2]['down']), (True, True))
        self.assertNotIn('zone', sample[2])
        self.assertNotIn('item', sample[1])
        ko = self.rows([2, 2, 1, 2], [0.0] * 4, [0, 0, 1, 0], [[0, 0, 1, 0], [0] * 4, [0] * 4, [0] * 4], [[0] * 4, [0] * 4, [12.0, 0, 0, 0], [0] * 4])
        sample = to_sample(ko, hit, look)
        self.assertEqual((sample[2]['zone'], sample[2]['edge']), ('side', 'left'))

    def test_stock_taken_from_a_teammate(self):
        """As in the 9 against 1 battle: fighter 2 fell with their last stock and took one of fighter 3's between two looks."""
        def row(stocks, damage, falls, taken=(0, 0, 0, 0), received=(0, 0, 0, 0)):
            return [stocks, damage, falls, *taken, *received]
        before = [row(2, 24.1, 1), row(3, 51.0, 0, (0, 0, 1, 1)), row(1, 43.7, 2), row(2, 145.2, 1)]
        now = [row(2, 24.1, 1), row(3, 51.0, 0, (0, 0, 2, 1)), row(1, 43.7, 3), row(1, 145.2, 1)]
        teams = [0, 0, 1, 1]
        between, gave = shared_stocks(now, before, teams)
        self.assertEqual(([r[0] for r in between], gave), ([2, 3, 0, 2], [3]))
        tracker = match_trace.Tracker({'fighters': [{'team': t, 'character': 3} for t in teams]})
        tracker.add(1, to_sample(before, None))
        tracker.add(2, to_sample(between, before))
        tracker.add(2, to_sample(now, between, None, gave))
        self.assertEqual([(e['victim'], e['killer'], e['teamKill']) for e in tracker.events], [(2, 1, False)])
        self.assertEqual([line['stocks'] for line in tracker.now()], [2, 3, 1, 1])
        self.assertEqual(shared_stocks(before, before, teams), (None, []))
        fell = [now[0], now[1], row(0, 43.7, 3), before[3]]
        self.assertEqual(shared_stocks(fell, before, teams), (None, []))

    def test_zones(self):
        bounds = (-250, 250, 192, -138)  # Battlefield's
        for path, zone in (([(-200, 0, 0), (-251, 9, 0)], ('side', 'left')), ([(260, 150, 0)], ('side', 'right')), ([(3, -140, 0)], ('bottom', None)),
                           ([(3, 193, 0)], ('top', None)), ([(3, 190, -400)], ('star', None)), ([(3, 100, 90)], ('screen', None)),
                           ([(3, 0, 0), (240, 20, 0)], ('side', 'right')), ([(3, 0, 0), (9, 185, 0)], ('top', None))):
            self.assertEqual(zone_of(path, bounds), zone)


class Ending(unittest.TestCase):
    def test_the_game_stays_in_the_picture_after_the_last_knockout(self):
        away = []
        frame, start = SimpleNamespace(over=lambda: away.append(time.monotonic())), time.monotonic()
        see_out(frame, lambda: True, 0.3)
        self.assertGreaterEqual(away[0] - start, 0.3)
        see_out(frame, lambda: False, 60)  # its window was closed: no waiting
        see_out(None, lambda: True, 60)  # nobody watching
        self.assertEqual(len(away), 2)
        self.assertLess(time.monotonic() - start, 5)


class Codes(unittest.TestCase):
    SETTINGS = {'fighters': [{'team': 0}, {'team': 1}, {'team': 1}, {'team': 0}], 'item_owners': {'48': 0, 95: 1}}

    def test_owners(self):
        table = sm4sh_codes.owners_table(self.SETTINGS)
        self.assertEqual((table[47], table[94]), (0, 1 | sm4sh_codes.ON_TOUCH))  # Beam Sword is team 0's, Screw Attack team 1's
        self.assertEqual(sm4sh_codes.owners_read(b'\0\1\1\0', table), {'teams': [0, 1, 1, 0], 'items': {'48': 0, '95': 1}})
        self.assertEqual(sum(1 for kind in range(sm4sh_codes.KINDS) if table[kind] != sm4sh_codes.ANYONE and sm4sh_codes.item_of(kind) not in (48, 95)), 0)
        self.assertEqual(set(sm4sh_codes.owners_table({'fighters': self.SETTINGS['fighters']})), {sm4sh_codes.ANYONE})

    def test_another_match_s_owners(self):
        """A battle with another match's owners in the game must not start."""
        def read(settings):
            return sm4sh_codes.owners_read(sm4sh_codes.teams_table(settings), sm4sh_codes.owners_table(settings))
        self.assertEqual(sm4sh_codes.wrong_owners(read(self.SETTINGS), self.SETTINGS), [])
        other = dict(self.SETTINGS, item_owners={'48': 1, '95': 1, '63': 0})
        self.assertEqual(sm4sh_codes.wrong_owners(read(other), self.SETTINGS),
                         ['team-only items: the game has other owners than asked for items 48, 63'])
        self.assertEqual(len(sm4sh_codes.wrong_owners(read(dict(self.SETTINGS, item_owners={})), self.SETTINGS)), 1)
        swapped = dict(self.SETTINGS, fighters=[{'team': 1}, {'team': 1}, {'team': 0}, {'team': 0}])
        self.assertEqual(len(sm4sh_codes.wrong_owners(read(swapped), self.SETTINGS)), 1)

    def test_items_and_fighters_own(self):
        self.assertTrue(sm4sh_codes.is_item(62))  # Bob-omb
        self.assertTrue(sm4sh_codes.is_item(226))  # a Pokemon
        self.assertFalse(sm4sh_codes.is_item(115))  # Link's own bomb

    def test_patch(self):
        text = sm4sh_codes.patch(self.SETTINGS)
        labels = set(re.findall(r'^(\w+):', text, re.M))
        used = set(re.findall(r'\bb(?:eq|ne|ge|lt|gt|le)? ([a-z]\w*)$', text, re.M))
        self.assertEqual(used - labels, set())
        self.assertEqual(sum(len(line.split(',')) for line in text.splitlines() if line.startswith('.int')) * 4, sm4sh_codes.BLOCK)
        self.assertIn('version = 7', sm4sh_codes.rules())

    def test_parts_belong_to_items(self):
        for part, whole in sm4sh_codes.PARTS.items():
            self.assertIn(whole + 1, catalog.ITEMS)
            self.assertNotIn(part + 1, catalog.ITEMS)

    def test_pickups(self):
        adapter = Sm4shAdapter('none')
        adapter.things, adapter.in_play, adapter.had, adapter.last_taken, adapter.looked, adapter.balls = {}, {}, set(), {}, 90, {}
        play = {1: 23, 2: 21, 3: 47, 4: 12}  # Super Star, Super Mushroom, Beam Sword, Maxim Tomato
        taken, touched = [], {1: (2, 100), 2: (0, 40), 3: (1, 100), 4: (3, 99)}
        adapter.remember_things = lambda: dict(play)
        adapter.codes = SimpleNamespace(taken=lambda: taken.copy(), touched=touched.get)
        self.assertEqual(adapter.pickups(98), [])
        taken.append((3, 12, 4))
        self.assertEqual(adapter.pickups(99), [(3, 13)])
        taken.clear()
        play.clear()  # the star was touched just now; the mushroom only ran out; the tomato was counted already
        self.assertEqual(adapter.pickups(102), [(2, 24)])
        taken.append((2, 23, 5))  # the star is worn a moment later: the same pickup
        self.assertEqual(adapter.pickups(110), [])
        self.assertEqual(adapter.pickups(300), [(2, 24)])
        taken[:] = [(1, 47, 3)]  # a dropped sword picked up again counts again
        self.assertEqual(adapter.pickups(310) + adapter.pickups(320), [(1, 48), (1, 48)])

    def test_one_against_one_has_two_teams_and_no_one_else(self):
        settings = {'fighters': [{'character': 3, 'team': 0}, {'character': 7, 'team': 1}], 'item_owners': {'37': 0, '48': 1}}
        table = sm4sh_codes.teams_table(settings)
        self.assertEqual(table, bytes([0, 1]) + b'\xff' * 6)
        read = sm4sh_codes.owners_read(table, sm4sh_codes.owners_table(settings))
        self.assertEqual(read['teams'], [0, 1])
        self.assertEqual(sm4sh_codes.wrong_owners(read, settings), [])
        self.assertTrue(sm4sh_codes.wrong_owners({**read, 'teams': [0, 1, 1]}, settings))

    def test_fighter_who_cannot_be_read(self):
        adapter = Sm4shAdapter('none')
        adapter.seen, adapter.remember_things = [None] * 4, dict
        adapter.look_at = lambda slot: {'place': (slot, 0, 0)}
        first = list(adapter.look())

        def broken(slot):
            if slot == 2:
                raise OSError
            return {'place': (slot, 9, 0)}
        adapter.look_at = broken
        self.assertEqual([seen['place'][1] for seen in adapter.look()], [9, 9, 0, 9])
        self.assertEqual(adapter.seen[2], first[2])

    def test_smash_ball_goes_to_who_breaks_it(self):
        adapter = Sm4shAdapter('none')
        adapter.things, adapter.in_play, adapter.had, adapter.last_taken, adapter.looked, adapter.balls = {}, {}, set(), {}, 0, {}
        adapter.codes = SimpleNamespace(taken=lambda: [], touched=lambda thing: None)
        pool, ball = 0x12000000, 0x40000003
        words = {sm4sh_adapter.OBJECTS: 0x14000000, 0x14000000 + sm4sh_adapter.ITEM_POOL: pool, pool + sm4sh_adapter.MODULES: 1 << 24,
                 (1 << 24) + sm4sh_adapter.DAMAGE_MODULE: 2 << 24, (2 << 24) + sm4sh_adapter.LAST_HIT: 3 << 24,
                 0x14000000 + sm4sh_adapter.SHOTS: 4 << 24, (4 << 24) + sm4sh_adapter.SHOT_SIZE: 0x10010002,
                 (4 << 24) + sm4sh_adapter.SHOT_SIZE + sm4sh_adapter.SHOT_OWNER: 0x30000}
        damage = [0.0]
        adapter.memory = SimpleNamespace(u32=lambda a: words.get(a, 0), f32=lambda a: damage[0])

        def play(frame, total, by, there=True):
            damage[0], words[(3 << 24) + sm4sh_adapter.HIT_BY] = total, by
            adapter.remember_things = lambda: {ball: sm4sh_codes.SMASH_BALL} if there else {}
            return adapter.pickups(frame)
        self.assertEqual(play(10, 10.0, 0x10000) + play(70, 12.0, 0x10000) + play(200, 14.0, 0x10000), [])
        self.assertEqual(play(300, 14.0, 0x10000, there=False), [])  # it flew away
        play(400, 0.0, 0)
        play(420, 30.0, 0x10010002)  # fighter 3's shot
        self.assertEqual(play(430, 30.0, 0x10010002, there=False), [(3, 102)])


class TinyPowerPc:
    """Runs the pack's own code, as text, on made-up memory. Knows only the instructions the pack uses."""

    BLOCK = 0x01800000

    def __init__(self, text, memory):
        self.lines, self.labels, words = [], {'block': self.BLOCK}, []
        for line in (line.split('#')[0].strip() for line in text.splitlines()):
            if line.startswith('.int'):
                words += [int(w, 16) for w in line[4:].split(',')]
            elif line.endswith(':'):
                self.labels.setdefault(line[:-1], len(self.lines))
            elif line and line[0] not in '.[0' and ' = ' not in line:
                self.lines.append(line)
        if 'summons' in self.labels:  # its words come after the first block's
            self.labels['summons'] = self.BLOCK + sm4sh_codes.BLOCK
        self.calls, self.random = [], lambda most: 0
        self.memory = {**memory, **{self.BLOCK + 4 * i: w for i, w in enumerate(words)}}

    def load(self, address, size=4):
        word = self.memory.get(address & ~3, 0)
        return word if size == 4 else word >> 24 - 8 * (address & 3) & 0xFF

    def value(self, text):
        if '@' in text:
            address = self.labels[text.split('@')[0]]
            return (address + 0x8000) >> 16 if text.endswith('@ha') else (address & 0xFFFF ^ 0x8000) - 0x8000
        return int(text, 0)

    def run(self, label, registers):
        """The address the code leaves for, or 'back' when it returned to its caller, and the registers then."""
        r = {i: 0 for i in range(32)} | {1: 0x20000000} | registers
        at, compared, back, link = self.labels[label], 0, {}, 0
        for _ in range(1000):
            name, _, rest = self.lines[at].partition(' ')
            a = [x.strip() for x in rest.split(',')]
            reg, at = [int(x[1:]) if x[:1] == 'r' and x[1:].isdigit() else None for x in a], at + 1
            if name in ('lwz', 'lbz', 'stw', 'stwu'):
                offset, base = a[1][:-1].split('(')
                address = r[int(base[1:])] + self.value(offset) & 0xFFFFFFFF
                if name in ('lwz', 'lbz'):
                    r[reg[0]] = self.load(address, 4 if name == 'lwz' else 1)
                else:
                    self.memory[address] = r[reg[0]]
                    if name == 'stwu':
                        r[int(base[1:])] = address
            elif name in ('li', 'lis'):
                r[reg[0]] = self.value(a[1]) << (16 if name == 'lis' else 0) & 0xFFFFFFFF
            elif name in ('addi', 'mulli', 'add', 'or'):
                b = r[reg[2]] if name in ('add', 'or') else self.value(a[2])
                r[reg[0]] = (r[reg[1]] * b if name == 'mulli' else r[reg[1]] | b if name == 'or' else r[reg[1]] + b) & 0xFFFFFFFF
            elif name == 'rlwinm':
                shift, first, last = map(int, a[2:])
                turned = (r[reg[1]] << shift | r[reg[1]] >> 32 - shift) & 0xFFFFFFFF
                r[reg[0]] = turned & sum(1 << 31 - bit for bit in range(first, last + 1))
            elif name in ('cmplwi', 'cmplw', 'cmpwi'):
                x, y = r[reg[0]], r[reg[1]] if name == 'cmplw' else self.value(a[1])
                compared = (x - (1 << 32) if name == 'cmpwi' and x >> 31 else x) - y
            elif name in ('beq', 'bne', 'blt', 'bge', 'b'):
                if {'beq': compared == 0, 'bne': compared != 0, 'blt': compared < 0, 'bge': compared >= 0, 'b': True}[name]:
                    if a[0] not in self.labels:
                        return int(a[0], 16), r
                    at = self.labels[a[0]]
            elif name == 'bl' and a[0] in self.labels:
                link, at = 0xCA110000 + at, self.labels[a[0]]
                back[link] = link - 0xCA110000
            elif name == 'bl':
                place, given = int(a[0], 16), (r[3], r[4], r[5], r[6])
                self.calls.append((place, *given))
                r.update({i: 0xBAD for i in (0, *range(4, 13))})  # what a call may change
                r[3] = {sm4sh_codes.OBJECT_OF_ID: 0x16000000 if 0x16000008 in self.memory else 0, sm4sh_codes.KEEP_LOADED: 1,
                        sm4sh_codes.RANDOM: self.random(given[0]) if place == sm4sh_codes.RANDOM else 0,
                        sm4sh_codes.LOAD_AHEAD: 1, sm4sh_codes.AFTER_ITEMS: 0}[place]
                link = 0xBAD
            elif name == 'blr':
                if link not in back:
                    return 'back', r
                at = back[link]
            elif name == 'mflr':
                r[reg[0]] = link
            elif name == 'mtlr':
                link = r[reg[0]]
            else:
                raise AssertionError(f'{name} is not known here')
        raise AssertionError('It never ends')


class PackRuns(unittest.TestCase):
    ITEM, POOL, MODULE, ACCESSOR = 0x40010002, 0x12000000, 0x13000000, 0x13001000

    def hit(self, kind, attacker, owners, shot=None):
        """Whether an item of this kind takes a hit from this attacker. `shot` is what the game says about a shot."""
        pool, event, info = self.POOL, 0x15000000, 0x15001000
        thing, other = pool + sm4sh_codes.ITEM_SIZE, pool + 2 * sm4sh_codes.ITEM_SIZE
        answers = set()
        for label, at, frame, place in (('hurt', 0x20, 0x58, sm4sh_codes.HURT), ('react', 0xC, 0x88, sm4sh_codes.REACT)):
            cpu = TinyPowerPc(sm4sh_codes.patch({'fighters': [{'team': t} for t in (0, 0, 1, 1)], 'item_owners': owners}), {
                sm4sh_codes.OBJECTS: 0x14000000, 0x14000000 + sm4sh_codes.ITEM_POOL: pool, thing: self.ITEM, thing + 4: kind,
                other: 0x40020008, other + 4: 47, self.MODULE + 4: self.ACCESSOR, self.ACCESSOR: self.ITEM,
                event + at: info, info + 0x18: attacker, **(shot or {})})
            left, r = cpu.run(label, {3: self.MODULE, 4: event})
            answers.add(left != 'back')
            if left == 'back':
                self.assertEqual(r[1], 0x20000000)
                self.assertEqual(cpu.load(cpu.BLOCK + sm4sh_codes.REFUSED_HITS), int(label == 'hurt'))
            else:
                self.assertEqual((left, r[1], r[3], r[4]), (place + 4, 0x20000000 - frame, self.MODULE, event))
        self.assertEqual(len(answers), 1)
        return answers.pop()

    def meets(self, kind, fighter, area, owners):
        """Whether this fighter's area of this kind may meet an item of this kind, whichever of the two comes first."""
        thing, one, other = self.POOL + sm4sh_codes.ITEM_SIZE, 0x15000000, 0x15001000
        answers = set()
        for item_at, fighter_at in ((one, other), (other, one)):
            cpu = TinyPowerPc(sm4sh_codes.patch({'fighters': [{'team': t} for t in (0, 0, 1, 1)], 'item_owners': owners}), {
                sm4sh_codes.OBJECTS: 0x14000000, 0x14000000 + sm4sh_codes.ITEM_POOL: self.POOL, thing: self.ITEM, thing + 4: kind,
                item_at + 8: self.ITEM, fighter_at + 8: fighter << 16, fighter_at + 0x18: area << 24})
            answers.add(cpu.run('contact', {4: one, 5: other})[0] != 'back')
        self.assertEqual(len(answers), 1)
        return answers.pop()

    def test_contacts(self):
        reach, run_into, body, trigger = sm4sh_codes.GRAB_REACH, sm4sh_codes.RUN_INTO, 0, 0x19
        sword, star = 47, 23
        for area, allowed in ((reach, False), (run_into, False), (body, True), (trigger, True)):
            self.assertEqual(self.meets(sword, 2, area, {'48': 0}), allowed)
            self.assertTrue(self.meets(sword, 1, area, {'48': 0}))
            self.assertTrue(self.meets(sword, 2, area, {}))
        self.assertFalse(self.meets(star, 1, body, {'24': 1}))  # used by touching it
        self.assertTrue(self.meets(star, 3, body, {'24': 1}))

    def test_owned_smash_ball(self):
        ball = sm4sh_codes.SMASH_BALL
        owners = {str(ball + 1): 0}
        self.assertEqual([self.hit(ball, i << 16, owners) for i in range(4)], [True, True, False, False])
        self.assertEqual([self.hit(ball, i << 16, {str(ball + 1): 1}) for i in range(4)], [False, False, True, True])
        self.assertTrue(all(self.hit(ball, i << 16, {}) for i in range(4)))
        self.assertFalse(self.hit(ball, 0x40020008, owners))  # hit by a Beam Sword that belongs to nobody
        self.assertTrue(self.hit(ball, 0x40020008, {**owners, '48': 0}))
        self.assertFalse(self.hit(ball, 0x40020008, {**owners, '48': 1}))
        for fighter in range(4):  # a shot: its fighter's index, or without one its fighter's object ID
            self.assertEqual(self.hit(ball, 0x10220000, owners, {0x16000008: fighter}), fighter < 2)
            self.assertEqual(self.hit(ball, 0x10220000, owners, {0x16000008: 0xFFFFFFFF, 0x16000060: fighter << 16}), fighter < 2)
        self.assertFalse(self.hit(ball, 0x10220000, owners, {}))  # a shot the game no longer has
        self.assertTrue(all(self.hit(ball - 1, i << 16, owners) for i in range(4)))


class Summons(unittest.TestCase):
    """Teams' own Pokémon and Assist Trophies."""
    SETTINGS = {'fighters': [{'team': t} for t in (0, 1, 1, 0)], 'summons': {'pokemon': {'0': [226, 243], '1': [260]}, 'assist': {'0': [155], '1': [208, 225]}}}
    THING = 0x12000000

    def cpu(self, memory=None, settings=None):
        return TinyPowerPc(sm4sh_codes.patch(settings or self.SETTINGS), memory or {})

    def opens(self, box, holder, roll, settings=None):
        cpu = self.cpu({self.THING: 0x40010002, self.THING + 4: box, self.THING + 0x3AB0: 250}, settings)
        cpu.random = roll
        kept = {i: 0x100 + i for i in (27, 28, 29, 31)}
        left, r = cpu.run('open', {30: self.THING, 26: holder, **kept})
        self.assertEqual((left, r[0], r[1], r[26], r[30]), (sm4sh_codes.OPEN + 4, 0x40010002, 0x20000000, holder, self.THING))
        self.assertEqual({i: r[i] for i in kept}, kept)
        return r[11]

    def test_nothing_changes_without_them(self):
        plain = {'fighters': self.SETTINGS['fighters']}
        self.assertEqual(sm4sh_codes.patch({**plain, 'summons': {}}), sm4sh_codes.patch(plain))
        self.assertNotIn('summons', sm4sh_codes.patch(plain))
        text = sm4sh_codes.patch(self.SETTINGS)
        self.assertEqual(set(sm4sh_codes.patch(plain).splitlines()) - set(text.splitlines()), set())
        self.assertLess(text.index('pin_end:'), text.index(' = b contact'))  # every jump comes after all the code

    def test_opened_by_a_team(self):
        for fighter, balls, trophies in ((0, [226, 243], [155]), (1, [260], [208, 225]), (2, [260], [208, 225]), (3, [226, 243], [155])):
            for box, picks in ((6, balls), (7, balls), (0, trophies)):
                self.assertEqual([self.opens(box, fighter << 16, lambda most: min(most, i)) for i in range(len(picks))], picks)
        self.assertEqual(self.opens(11, 0, lambda most: 0), 250)  # a crate

    def test_opened_by_nobody(self):
        for holder in (0x50000000, 0x40020003, 0x00050000):
            self.assertEqual({self.opens(6, holder, lambda most: min(most, roll)) for roll in (0, 1)}, {226, 260})

    def test_kinds_left_alone(self):
        only = {**self.SETTINGS, 'summons': {'pokemon': {'0': [226], '1': []}}}
        self.assertEqual(self.opens(0, 0, lambda most: 0, only), 250)
        self.assertEqual(self.opens(6, 1 << 16, lambda most: 0, only), 226)  # a team without any

    def test_loaded_ahead(self):
        for label, kind, picks in (('queue_assist', 0, [155, 208, 225]), ('queue_pokemon', 1, [226, 243, 260])):
            cpu, got = self.cpu(), []
            for i in range(3):
                cpu.random = lambda most: i
                left, r = cpu.run(label, {3: 0x111, 4: kind, 5: 6, 6: 250, 29: 0x222})
                self.assertEqual((left, r[29], r[1]), (sm4sh_codes.QUEUED, 0x222, 0x20000000))
                self.assertEqual(cpu.calls[-1][:4], (sm4sh_codes.LOAD_AHEAD, 0x111, kind, 6))
                got.append(cpu.calls[-1][4])
            self.assertEqual(got, picks)

    def test_kept_loaded(self):
        loader, records, groups, own = 0x13000000, 0x13100000, 0x13200000, 0x13300000
        cpu = self.cpu({0x102E62E4: loader, loader: loader + 16, loader + 20: records, 0x102C29A8: groups, groups + 0x38: 0x777, records + 208 * 0x28 + 0x10: own})
        self.assertEqual(cpu.run('pin', {})[0], sm4sh_codes.PIN + 4)
        self.assertEqual([(place, kind) for place, _, kind, *_ in cpu.calls[:-1]], [(sm4sh_codes.KEEP_LOADED, k) for k in (226, 243, 260, 155, 208, 225)])
        self.assertEqual(cpu.calls[-1][0], sm4sh_codes.AFTER_ITEMS)
        self.assertEqual([cpu.load(records + k * 0x28 + 0x10) for k in (226, 208, 250)], [0x777, own, 0])
        self.assertEqual(cpu.load(cpu.labels['summons'] + sm4sh_codes.KEPT), 6)

    def test_notes(self):
        cpu = self.cpu({self.THING + 4: 6, 0x2000005C: 243, sm4sh_codes.FRAMES: 900})
        for answer in (3, 1):
            left, r = cpu.run('opened', {3: answer, 26: 3 << 16, 30: self.THING})
            self.assertEqual((left, r[3], r[8]), (sm4sh_codes.OPENED + 4, answer, 6))
        block = cpu.labels['summons']
        codes = sm4sh_codes.Codes(SimpleNamespace(u32=cpu.load, read=lambda at, size: b''.join(cpu.load(at + i).to_bytes(4, 'big') for i in range(0, size, 4))))
        self.assertEqual(codes.opened(), [])
        codes.summons = block
        self.assertEqual(codes.opened(), [(900, 3, 'pokemon', 243, True), (900, 3, 'pokemon', 243, False)])
        self.assertEqual(codes.opened(), [])
        self.assertEqual(codes.wrong_summons(self.SETTINGS), ['the game loaded 0 of 6 Pokémon and Assist Trophies'])
        cpu.memory[block + sm4sh_codes.KEPT] = 6
        self.assertEqual(codes.wrong_summons(self.SETTINGS), [])
        self.assertEqual(len(codes.wrong_summons({**self.SETTINGS, 'summons': {'pokemon': {'0': [227]}}})), 1)
        self.assertEqual(len(codes.wrong_summons({})), 1)

    def test_four_a_side(self):
        eight = {**self.SETTINGS, 'fighters': [{'team': i // 4} for i in range(8)]}
        for fighter in range(8):
            picks = [226, 243] if fighter < 4 else [260]
            self.assertEqual([self.opens(6, fighter << 16, lambda most: min(most, i), eight) for i in range(len(picks))], picks)
        cpu = self.cpu({self.THING + 4: 0, 0x2000005C: 208, sm4sh_codes.FRAMES: 900}, eight)
        codes = sm4sh_codes.Codes(SimpleNamespace(u32=cpu.load, read=lambda at, size: b''.join(cpu.load(at + i).to_bytes(4, 'big') for i in range(0, size, 4))))
        codes.summons = cpu.labels['summons']
        for holder in (7 << 16, 8 << 16, 0x50000000):
            cpu.run('opened', {3: 3, 26: holder, 30: self.THING})
        self.assertEqual([opener for _, opener, *_ in codes.opened()], [7, None, None])

    def test_other_games_numbers(self):
        for wrong in ({'pokemon': {'0': [155]}}, {'assist': {'0': [226]}}, {'pokemon': {'2': [226]}}):
            self.assertRaises(ValueError, sm4sh_codes.patch, {**self.SETTINGS, 'summons': wrong})


if __name__ == '__main__':
    unittest.main()
