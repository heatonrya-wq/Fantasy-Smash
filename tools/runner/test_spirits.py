"""The spirit test planner, its run loop and its report. No emulator."""
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

import numpy as np

import batch
import spirit_runs
import spirit_stats
import ultimate_catalog as catalog
import ultimate_spirits as spirits


class Stub:
    """Stands in for the game. broken: match numbers (by launch) that fail; wrong: launches whose settings didn't take."""

    def __init__(self, broken=(), wrong=()):
        self.launches, self.broken, self.wrong = 0, broken, wrong

    def setup_match(self, settings, folder):
        self.launches += 1
        if self.launches in self.broken:
            raise batch.GameFailed('no battle')
        (folder / 'trace').write_text('x')

    def wait_for_end(self):
        return 'recording'

    def verify(self, recording, settings):
        return ['spirit'] if self.launches in self.wrong else []

    def extract_stats(self, recording):
        return {'winnerTeam': 1, 'endReason': 'time', 'durationFrames': 60,
                'lines': [{'teamId': t, 'stocks_remaining': t + 1} for t in (0, 0, 0, 1, 1, 1)]}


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

    def test_a_plan_only_grows(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            first = spirit_runs.write_plan(folder, 5, 1)['matches']
            self.assertEqual(spirit_runs.write_plan(folder, 8, 99)['matches'][:5], first)
            with self.assertRaises(ValueError):
                spirit_runs.write_plan(folder, 3, 1)


class RunTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.folder = Path(self.temporary.name)
        spirit_runs.write_plan(self.folder, 4, 1)

    def tearDown(self):
        self.temporary.cleanup()

    def test_stops_and_carries_on(self):
        go = iter([True, True, False])
        spirit_runs.run(self.folder, Stub(), lambda: next(go))
        self.assertEqual(sorted(spirit_runs.results(self.folder)), [0, 1])
        with (self.folder / 'results.jsonl').open('a') as log:
            log.write('{"id": 2, "win')  # the PC went off while writing
        again = Stub()
        spirit_runs.run(self.folder, again, lambda: True)
        self.assertEqual((again.launches, sorted(spirit_runs.results(self.folder))), (2, [0, 1, 2, 3]))
        self.assertEqual(spirit_runs.results(self.folder)[0]['stocksLeft'], [3, 6])

    def test_wrong_settings_are_never_counted(self):
        stub = Stub(broken=(1,), wrong=(2, 4, 5, 6))
        spirit_runs.run(self.folder, stub, lambda: True)
        self.assertEqual([r['id'] for _, r in spirit_runs.played(self.folder)], [0, 2, 3])
        self.assertIn('Wrong settings', spirit_runs.results(self.folder)[1]['problem'])

    def test_gives_up_when_nothing_works(self):
        spirit_runs.write_plan(self.folder, 9, 1)
        with self.assertRaises(batch.GameFailed):
            spirit_runs.run(self.folder, Stub(broken=range(1, 99)), lambda: True)
        self.assertEqual(len(spirit_runs.results(self.folder)), spirit_runs.MAX_FAILURES)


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
        games = [g['match'] for g in spirit_runs.make_plan(1200, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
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
