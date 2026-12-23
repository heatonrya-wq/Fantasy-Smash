"""The spirit test planner, its run loop and its report. No emulator."""
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

import numpy as np

import spirit_runs
import spirit_stats
import ultimate_catalog as catalog
import ultimate_spirits as spirits


class PlanTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.matches = [g['match'] for g in spirit_runs.make_plan(400, 3)['matches']]

    def test_every_match_is_legal(self):
        for m in self.matches:
            self.assertEqual(spirits.problems(m), [])
            self.assertEqual([f['team'] for f in m['fighters']], [0, 0, 0, 1, 1, 1])
            self.assertEqual(len({f['character'] for f in m['fighters']}), 6)
            carried = []
            for f in m['fighters']:
                if f['spirit']:
                    self.assertEqual(f['spirit']['level'], m['spirit_level'])
                    supports = [spirits.SPIRITS[s] for s in f['spirit']['supports']]
                    self.assertLessEqual(len(supports), 3)
                    self.assertLessEqual(sum(s['cost'] for s in supports), spirits.SPIRITS[f['spirit']['id']]['slots'])
                    carried += spirit_stats.effects_of(f['spirit'])
                    for e in spirit_stats.effects_of(f['spirit']):
                        self.assertIn(catalog.FIGHTERS[f['character']], spirit_runs.FITS.get(e, [catalog.FIGHTERS[f['character']]]))
            self.assertEqual(len(carried), len(set(carried)), 'an effect on both teams would cancel out')

    def test_a_run_can_stop_anywhere_and_still_be_even(self):
        for part in (200, 400):
            seen = Counter(e for m in self.matches[:part] for f in m['fighters'] if f['spirit'] for e in spirit_stats.effects_of(f['spirit']))
            self.assertEqual(set(seen), set(spirit_stats.EFFECTS))
            low = min(n for e, n in seen.items() if e != 'Aura Attack ↑')  # one fighter can use it
            self.assertLessEqual(max(seen.values()) - low, 3)
            fighters = Counter(f['character'] for m in self.matches[:part] for f in m['fighters'])
            self.assertLessEqual(max(fighters.values()) - min(fighters.values()), 1)


class RoundsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def test_there_is_always_a_next_match(self):
        seen = []
        for _ in range(5):
            folder, game = spirit_runs.next_match(self.root, 2)
            self.assertEqual(spirit_runs.next_match(self.root, 2), (folder, game), 'a match cut off is played again')
            seen.append((folder.name, game['id']))
            spirit_runs.keep(folder, {'id': game['id'], 'winner': 0})
        self.assertEqual(seen, [('round-1', 0), ('round-1', 1), ('round-2', 0), ('round-2', 1), ('round-3', 0)])
        self.assertEqual(len(spirit_runs.played(self.root)), 5)
        self.assertNotEqual(spirit_runs.planned(self.root / 'round-1'), spirit_runs.planned(self.root / 'round-2'))

    def test_a_torn_line_loses_only_that_match(self):
        folder, _ = spirit_runs.next_match(self.root, 3)
        spirit_runs.keep(folder, {'id': 0, 'winner': 1})
        with (folder / 'results.jsonl').open('a') as log:
            log.write('{"id": 1, "win')  # the PC went off while writing
        self.assertEqual(spirit_runs.next_match(self.root, 3)[1]['id'], 1)
        spirit_runs.keep(folder, {'id': 1, 'winner': None, 'problem': 'x'})
        self.assertEqual((sorted(spirit_runs.results(folder)), len(spirit_runs.played(self.root))), ([0, 1], 1))


class StatsTest(unittest.TestCase):
    def test_finds_the_right_answers(self):
        """In made-up matches: a level and a percent have the right sign and size, and a strong effect its right price."""
        rng = np.random.default_rng(5)
        games = [g['match'] for g in spirit_runs.make_plan(1500, 5)['matches']]
        beta = spirit_stats.truth(rng)
        strong, useless = spirit_stats.COLUMN['effect', 'Giant'], spirit_stats.COLUMN['effect', 'Perfect-Shield Reflect']
        beta[strong], beta[useless] = 1.0, 0
        margin = spirit_stats.play(games, beta, rng, rough=0)
        x = np.array([spirit_stats.row(m) for m in games])
        for values in (spirit_stats.fit_margin(x, margin), spirit_stats.fit(x, margin > 0)):
            prices = spirit_stats.Prices(*values)
            self.assertGreater(prices.beta[1], 0)
            self.assertLess(prices.beta[2], 0)
            best, low, high = prices.per(spirit_stats.effect_weights('Giant'), 'CPU level')
            self.assertTrue(0 < low < 4 < high, (best, low, high))  # the right answer is 4
            _, low, high = prices.per(spirit_stats.effect_weights('Perfect-Shield Reflect'), 'CPU level')
            self.assertTrue(low < 0 < high)

    def test_levels_follow_the_games_curve(self):
        curve = [((n - 1) / 98) ** 2 for n in range(1, 100)]
        with mock.patch.object(spirits, 'GROWTH', curve):
            self.assertEqual((spirit_stats.grown(50), spirit_stats.grown(99)), (0, 1))
            self.assertAlmostEqual(spirit_stats.grown(1), -1 / 3)
            number = spirit_stats.MAIN[0]
            attack = [spirit_stats.spirit_weights(number, n)[4] for n in (1, 50, 99)]
            self.assertLess(attack[1] - attack[0], (attack[2] - attack[1]) / 2)

    def test_a_clock_win_level_on_stocks_still_counts(self):
        self.assertEqual(spirit_stats.lead({'stocksLeft': [2, 2], 'winner': 1}), -0.5)

    def test_the_full_report(self):
        games = [g['match'] for g in spirit_runs.make_plan(3000, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        early = spirit_stats.report(rows[:1600])
        self.assertIn('HELPS', early)
        self.assertNotIn('EFFECTS at', early)
        text = spirit_stats.report(rows)
        self.assertIn('12.0 an hour', text)
        self.assertIn('EFFECTS at spirit level 50', text)
        self.assertTrue(all(e in text for e in spirit_stats.EFFECTS))

    def test_the_report_says_nothing_from_a_few_matches(self):
        games = [g['match'] for g in spirit_runs.make_plan(30, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        text = spirit_stats.report(rows)
        self.assertEqual(text, '30 matches played. The first report comes at 300')


if __name__ == '__main__':
    unittest.main()
