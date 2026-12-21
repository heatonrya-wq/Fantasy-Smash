"""Ultimate's side of the runner without the emulator: the plugin's frame lines turned into samples, the fighter
hashes the plugin forces, how fighters are seated by team color, and the check of what the game read back."""
import unittest

import ultimate_setup as setup
import ultimate_trace as trace
from adapter import GameFailed


def row(entry, stocks=3, damage=0.0, dead=0, sds=0, beat=0, team=0, kind=1):
    return [entry, kind, 0, stocks, damage, dead, sds, beat, 1, team]


def rows(*players):
    return {p[0]: p for p in players}


QUIET = rows(row(0), row(1), row(2, team=1), row(3, team=1))


class Samples(unittest.TestCase):
    def test_first_sample(self):
        fighters = trace.to_sample(QUIET, None, 4)
        self.assertEqual([f['stocks'] for f in fighters], [3, 3, 3, 3])
        self.assertTrue(all('koBy' not in f for f in fighters))

    def test_ko_goes_to_whoever_scored(self):
        after = rows(row(0, 2, dead=1), row(1), row(2, beat=1, team=1), row(3, team=1))
        fighters = trace.to_sample(after, QUIET, 4)
        self.assertEqual(fighters[0]['koBy'], 2)
        self.assertEqual(fighters[0]['stocks'], 2)

    def test_trainer_death_without_a_death_count(self):
        after = rows(row(0), row(1, 2), row(2, team=1), row(3, beat=1, team=1))
        self.assertEqual(trace.to_sample(after, QUIET, 4)[1]['koBy'], 3)

    def test_self_destruct_is_nobodys(self):
        after = rows(row(0), row(1, 2, dead=1, sds=1), row(2, team=1), row(3, team=1))
        self.assertEqual(trace.to_sample(after, QUIET, 4)[1]['koBy'], -1)

    def test_order_maps_entries_to_fighters(self):
        # fighter 1 plays from entry 2 and fighter 2 from entry 0; entry 0 KOs entry 1 (fighter 3)
        after = rows(row(0, beat=1), row(1, 2, dead=1), row(2, team=1), row(3, team=1))
        fighters = trace.to_sample(after, QUIET, 4, [2, 0, 1, 3])
        self.assertEqual(fighters[2]['koBy'], 1)
        self.assertNotIn('koBy', fighters[0])

    def test_missing_entry_keeps_the_last_reading(self):
        after = rows(row(0, damage=40.0), row(1), row(2, team=1))
        before = rows(row(0), row(1), row(2, team=1), row(3, 1, 55.0, team=1))
        self.assertEqual(trace.to_sample(after, before, 4)[3], {'stocks': 1, 'percent': 55.0, 'hitBy': None})


class Seating(unittest.TestCase):
    SETTINGS = {'fighters': [{'character': 1, 'team': 0}, {'character': 2, 'team': 0},
                             {'character': 3, 'team': 1}, {'character': 4, 'team': 1}]}

    def test_default_colors(self):
        self.assertEqual(setup.ports_for(self.SETTINGS, [0, 0, 1, 1]), [0, 1, 2, 3])

    def test_alternating_colors(self):
        self.assertEqual(setup.ports_for(self.SETTINGS, [0, 1, 0, 1]), [0, 2, 1, 3])

    def test_three_on_one_card_colors_fail(self):
        with self.assertRaises(GameFailed):
            setup.ports_for(self.SETTINGS, [0, 0, 0, 1])


class Hashes(unittest.TestCase):
    def test_known_hashes(self):
        self.assertEqual(setup.hash40('ui_chara_snake'), 0xe91c36763)
        self.assertEqual(setup.hash40('ui_chara_pitb'), 0xdf1f263d6)
        self.assertEqual(setup.hash40('ui_chara_random'), 0xfd5f7fa78)

    def test_every_fighter_has_a_hash(self):
        import ultimate_catalog as catalog
        for kind in catalog.FIGHTERS:
            if kind in catalog.MII_BUILDS:
                continue
            self.assertIn(kind, setup.UI_CHARA, catalog.FIGHTERS[kind])


class Refusals(unittest.TestCase):
    def test_miis_are_refused_before_the_game_starts(self):
        for kind in (0x48, 1001):
            settings = {'fighters': [{'character': kind, 'team': 0, 'level': 9}] + Seating.SETTINGS['fighters'][1:]}
            with self.assertRaises(GameFailed):
                setup.start(None, settings, alive=lambda: True, seconds=1)


class SharedEntry(unittest.TestCase):
    def test_pyra_and_mythra_use_the_keys_the_game_writes(self):
        self.assertEqual(setup.chara_hash(0x5A), 0xC10073143829F67E)
        self.assertEqual(setup.chara_hash(0x5B), 0xC1007414C6FC852A)
        self.assertEqual(setup.chara_hash(0x24) & ~setup.KEY_MASK, setup.hash40('ui_chara_pzenigame'))


class ReadBack(unittest.TestCase):
    SETTINGS = Seating.SETTINGS

    def test_match(self):
        read = {'fighters': [{'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters']]}
        self.assertEqual(setup.mismatches({'read': read}, self.SETTINGS), [])

    def test_wrong_stocks(self):
        read = {'stocks': 3, 'fighters': [{'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters']]}
        self.assertEqual(len(setup.mismatches({'read': read}, {**self.SETTINGS, 'stocks': 4})), 1)

    def test_wrong_fighter_and_team(self):
        read = {'fighters': [{'character': 9, 'cpu': True, 'team': 1}] + [
            {'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters'][1:]]}
        wrong = setup.mismatches({'read': read}, self.SETTINGS)
        self.assertEqual(len(wrong), 2)


if __name__ == '__main__':
    unittest.main()
