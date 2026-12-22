"""Smash 4 for Wii U: catalog, menu scripts and the trace from the game's counters, without Cemu."""

import unittest

import games
import sm4sh_catalog as catalog
import sm4sh_setup
from sm4sh_adapter import to_sample


class Catalog(unittest.TestCase):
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


if __name__ == '__main__':
    unittest.main()
