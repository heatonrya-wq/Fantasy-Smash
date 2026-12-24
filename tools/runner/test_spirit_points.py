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
        self.assertLess(np.mean([abs(row['exact'] - true) for row, true in extra]), 0.98 * np.mean([abs(row['start'] - true) for row, true in extra]))  # 0.77 to 0.95 over 16 draws

    def test_what_a_thing_is_worth_against_none(self):
        true, rng = self.true.copy(), np.random.default_rng(5)
        for kind in spirit_runs.CONTROLS:
            true[spirit_stats.GROUP[kind]] = 6 + rng.normal(0, 3, len(spirit_stats.PARTS[kind]))  # a Pokémon is worth 0.6 stocks, give or take 0.3
        margin = self.x @ true / spirit_points.A_STOCK + rng.normal(0, 3.6, len(self.x))
        found = spirit_points.against_none(spirit_points.Balance(self.x, margin, None, self.often), self.often)
        for kind in spirit_runs.CONTROLS:
            near = [abs(found[kind, n][0] - true[spirit_points.COLUMN[kind, n]] / 10) < 1.96 * found[kind, n][1] for n in spirit_stats.PARTS[kind]]
            self.assertGreater(np.mean(near), 0.85, kind)
        for number in spirit_stats.MAIN:
            value, error = found['trait', number]
            self.assertLess(abs(value - true @ spirit_points.main_columns(self.often)[number] / 10), 4 * error)

    def test_two_main_traits_with_the_same_effect_can_come_apart(self):
        """Careful Survivor and Crafty Survivor have the same effect and nearly the same attack and defense, and here one is much better."""
        worse, better = 1460, 402
        self.assertEqual(spirit_stats.effect_of(worse), spirit_stats.effect_of(better))
        true, grab = self.true.copy(), spirit_points.TYPE[3]
        true[spirit_points.OWN[better]], true[spirit_points.OWN[worse]], true[grab] = 8, -8, 5
        x = np.concatenate([self.x] * 3)  # about 75 fighters with each
        margin = x @ true / spirit_points.A_STOCK + np.random.default_rng(8).normal(0, 2.6, len(x))
        before, found = self.points(0), spirit_points.Balance(x, margin, None, self.often)
        after = spirit_points.points(x, margin, self.often, found=found)
        self.assertLess(abs(before[better]['exact'] - before[worse]['exact']), 1)
        self.assertGreater(after[better]['exact'] - after[worse]['exact'], 6)
        self.assertGreater(found.values[spirit_points.PLACE[grab]], np.mean([found.values[spirit_points.PLACE[c]] for c in spirit_points.TYPE.values()]))
        self.assertLess(after[better]['error'], before[better]['error'])
        self.assertLess(self.points(300)[better]['known'], 0.4)  # about 10 fighters with it: hardly measured, however well attack and defense are

    def test_a_main_trait_moves_only_by_what_it_is_worth_itself(self):
        """Ryan, December 23, 2026: one that keeps losing must fall in price. Others getting worse must not lift it."""
        found = spirit_points.Balance(self.x[:300], self.margin[:300], None, self.often)
        before, after = self.points(0), spirit_points.points(self.x[:300], self.margin[:300], self.often, found=found)
        for number, columns in spirit_points.main_columns(self.often).items():
            moved = float(columns[spirit_points.KEEP] @ (found.values - found.guess))
            self.assertAlmostEqual(after[number]['exact'] - before[number]['exact'], moved, places=6)

    def test_only_a_trait_that_is_clearly_beyond_0_turns(self):
        row = self.points(700)['A CPU level below 5']
        self.assertEqual((row['points'], row['mark']), (0, 'helps'))
        found = self.points(700)
        self.assertTrue(all((row['points'] < 0) <= row['turned'] for row in found.values()))
        self.assertFalse(any(row['turned'] for row in found.values() if row['kind'] == 'payment'))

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

    def test_what_partners_did_makes_it_closer(self):
        """Made-up fighters whose own numbers differ as their worth does, with luck of their own."""
        rng, few = np.random.default_rng(5), 100
        fine = []
        for match in self.games[:few]:
            own = np.array([spirit_points.alone(match, f) for f in match['fighters']])
            fine.append((np.concatenate([spirit_points.TEAM_OF @ own[t:t + 3] for t in (0, 3)]), np.concatenate([spirit_points.TEAM_OF @ (own[t:t + 3] @ self.true / 10 + rng.normal(0, 1.5, 3)) for t in (0, 3)])))
        self.assertTrue(np.allclose(sum(spirit_points.alone(match, f) * (1 if f['team'] == 0 else -1) for f in match['fighters'])[spirit_points.EFFECT], self.x[few - 1][spirit_points.EFFECT]))
        misses = []
        for given in (None, fine, [None] * few):
            found = spirit_points.Balance(self.x[:few], self.margin[:few], None, self.often, given)
            misses.append(float(np.mean((self.x[few:][:, spirit_points.KEEP] @ (found.values - self.true[spirit_points.KEEP])) ** 2)) ** 0.5)
        self.assertLess(misses[1], 0.9 * misses[0])
        self.assertEqual(misses[0], misses[2])

    def test_a_trait_about_an_item_is_worth_the_average_match(self):
        eats, food = 'Stats ↑ ↑ after Eating', 12
        self.assertAlmostEqual(spirit_points.SOMETIMES[eats], 2 / len(spirit_runs.POOL))
        match = next(m for m in self.games if any(f['spirit'] and eats in spirit_stats.effects_of(f['spirit']) for f in m['fighters']))
        f = next(f for f in match['fighters'] if f['spirit'] and eats in spirit_stats.effects_of(f['spirit']))
        column = spirit_stats.COLUMN['effect', eats]
        for owner, there in ((f['team'], 1), (1 - f['team'], 0)):
            given = {**match, 'item_owners': {str(food): owner}}
            self.assertEqual((abs(spirit_points.row(given)[column]), spirit_points.alone(given, f)[column]), (there, there))
        found = self.points(0)
        self.assertAlmostEqual(found[378]['exact'], spirit_points.today()[0][378] * spirit_points.SOMETIMES[eats])
        self.assertLess(abs(np.mean([bool(spirit_runs.NEEDS['Shooting Items ↑'] & {int(i) for i, t in m['item_owners'].items() if t == 0}) for m in self.games]) - spirit_points.SOMETIMES['Shooting Items ↑']), 0.05)

    def test_what_a_fighter_did(self):
        match = {'stocks': 4, 'fighters': [{'team': t} for t in (0, 0, 0, 1, 1, 1)]}
        hurt = np.zeros((6, 6))
        hurt[0, 3], hurt[1, 3], hurt[2, 1], hurt[1, 1] = 75, 25, 40, 60  # the first two on the fourth, the third on its partner, the second on itself
        lines = [{'stocks_lost': n, 'stocks_remaining': 4 - n} for n in (0, 1, 0, 4, 0, 0)]
        got = spirit_points.did(match, {'hurt': hurt.tolist(), 'lines': lines, 'frames': 1000, 'events': [{'victim': 3, 'frame': n} for n in (100, 200, 300, 500)] + [{'victim': 1, 'frame': 50}]}) - spirit_points.ALIVE
        self.assertEqual(got.round(2).tolist(), [3, 0, -1, -8, 0, 0])  # the fourth lost its last stock halfway: 4 stocks and half of ALIVE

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
