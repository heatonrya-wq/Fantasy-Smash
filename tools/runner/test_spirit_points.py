"""Tests of the points that balance themselves: made-up matches in which every worth is known."""
import json
import unittest

import numpy as np

import spirit_points
import spirit_runs
import spirit_stats


class PointsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = np.random.default_rng(3)
        cls.games = [g['match'] for g in spirit_runs.make_plan(700, 3)['matches']]
        cls.x = np.array([spirit_points.row(m) for m in cls.games])
        cls.true = np.zeros(spirit_points.SIZE)
        start = spirit_points.beginning(*spirit_points.today())[0]
        cls.true[spirit_points.EFFECT] = start[spirit_points.EFFECT] + rng.normal(0, 3, len(spirit_stats.EFFECTS))  # around what they begin with
        cls.true[spirit_stats.GROUP['fighter']] = rng.normal(0, 8, len(spirit_stats.FIGHTERS))
        cls.true[[1, 2, 7, 8, 9]] = [2, -3.4, -5.5, -8, 3]  # the last helps, though it is meant to cost
        cls.margin = cls.x @ cls.true / spirit_points.A_STOCK + rng.normal(0, 3.6, 700)
        cls.often = spirit_points.often_matters([(m, None) for m in cls.games[:200]])

    def points(self, count):
        return spirit_points.points(self.x[:count], self.margin[:count], self.often)

    def test_they_begin_at_the_prices_of_the_site(self):
        prices, pay = spirit_points.today()
        first = self.points(0)
        for key, row in first.items():
            self.assertAlmostEqual(row['exact'], row['start'], places=6, msg=key)
            self.assertAlmostEqual(row['known'], 0, places=6)
        self.assertEqual({name: first[name]['start'] for name in pay}, pay)
        mains = {key: row['points'] for key, row in first.items() if row['kind'] == 'main'}
        self.assertEqual(mains, {key: row['points'] for key, row in spirit_points.points(self.x[:0], self.margin[:0]).items() if row['kind'] == 'main'})  # whatever has been played
        self.assertEqual(min(mains.values()), 0)
        self.assertGreater(max(mains.values()), 10)
        self.assertEqual({row['kind'] for row in first.values()}, {'payment', 'negative', 'main', 'extra'})
        self.assertLessEqual({10001, 10002, 10003}, set(first))  # negative traits by the site's number: 28 is also a main trait

    def test_they_come_close_and_say_how_sure_they_are(self):
        found = self.points(700)
        for name, (_, column, sign) in spirit_points.PAYMENTS.items():
            self.assertLess(abs(found[name]['exact'] + sign * self.true[column]), 3 * found[name]['error'], name)
        self.assertLess(abs(found['Starting at 10%']['exact'] - 3.4), 0.7)  # began at 1
        for name in spirit_points.STEPS:
            self.assertLess(abs(found[name]['exact'] - 2), 3 * found[name]['error'], name)  # began at 5
        extra = [(row, self.true @ spirit_points.weights_of(key, self.often)) for key, row in found.items() if row['kind'] == 'extra']
        self.assertGreater(np.mean([abs(row['exact'] - true) < 1.96 * row['error'] for row, true in extra]), 0.85)
        self.assertLess(np.mean([abs(row['exact'] - true) for row, true in extra]), 0.9 * np.mean([abs(row['start'] - true) for row, true in extra]))

    def test_nothing_pays_for_an_advantage(self):
        row = self.points(700)['A CPU level below 5']
        self.assertEqual((row['points'], row['mark']), (0, 'helps'))
        self.assertTrue(all(row['points'] >= 0 for row in self.points(700).values()))

    def test_one_match_moves_little(self):
        before, moves = self.points(300), []
        for count in range(301, 331):
            now = self.points(count)
            moves.append(max(abs(now[key]['exact'] - before[key]['exact']) for key in now))
            before = now
        self.assertLess(np.median(moves), 0.6)
        self.assertLess(max(moves), 2)

    def test_the_balance_is_seen(self):
        best, low, high = spirit_points.balance(self.x, self.margin)
        self.assertTrue(low < 1 < high and 0.8 < best < 1.2, (best, low, high))
        self.assertIsNone(spirit_points.balance(self.x[:20], self.margin[:20]))

    def test_the_file_has_the_shape_of_the_sites(self):
        site = json.loads(spirit_points.FILE.read_text(encoding='utf8'))
        found = self.points(100)
        kept = json.loads(json.dumps(spirit_points.as_file(found, 100), allow_nan=False))
        self.assertLessEqual(set(site), set(kept))
        self.assertEqual(set(site['pay']), set(kept['pay']))
        self.assertEqual(kept['pay']['levels']['gives'], found['A CPU level, 9 to 5']['points'])
        self.assertEqual(kept['prices']['10001'], -found[10001]['points'])
        self.assertTrue(all(isinstance(price, int) for price in kept['prices'].values()))
        self.assertFalse(kept['final'])


if __name__ == '__main__':
    unittest.main()
