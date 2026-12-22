"""Smash 4 for Wii U: catalog, menu scripts and the trace from the game's counters, without Cemu."""

import re
import unittest
from types import SimpleNamespace

import games
import sm4sh_catalog as catalog
import sm4sh_codes
import sm4sh_setup
from sm4sh_adapter import Sm4shAdapter, to_sample, zone_of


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

    def test_zones(self):
        bounds = (-250, 250, 192, -138)  # Battlefield's
        for path, zone in (([(-200, 0, 0), (-251, 9, 0)], ('side', 'left')), ([(260, 150, 0)], ('side', 'right')), ([(3, -140, 0)], ('bottom', None)),
                           ([(3, 193, 0)], ('top', None)), ([(3, 190, -400)], ('star', None)), ([(3, 100, 90)], ('screen', None)),
                           ([(3, 0, 0), (240, 20, 0)], ('side', 'right')), ([(3, 0, 0), (9, 185, 0)], ('top', None))):
            self.assertEqual(zone_of(path, bounds), zone)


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
        adapter.things, adapter.in_play, adapter.had = {}, {}, set()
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


if __name__ == '__main__':
    unittest.main()
