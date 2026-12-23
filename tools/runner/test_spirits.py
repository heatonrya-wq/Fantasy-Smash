"""The spirit test planner, its run loop and its report. No emulator."""
import copy
import json
import re
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

import numpy as np

import spirit_data
import spirit_runs
import spirit_stats
import ultimate_catalog as catalog
import ultimate_groups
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
                    self.assertLessEqual({f['spirit']['id'], *f['spirit']['supports']}, spirits.OFFERED)
                    supports = [spirits.SPIRITS[s] for s in f['spirit']['supports']]
                    self.assertLessEqual(len(supports), 3)
                    self.assertLessEqual(sum(s['cost'] for s in supports), spirits.SPIRITS[f['spirit']['id']]['slots'])
                    carried += spirit_stats.effects_of(f['spirit'])
                    for e in spirit_stats.effects_of(f['spirit']):
                        self.assertIn(catalog.FIGHTERS[f['character']], spirit_runs.FITS.get(e, [catalog.FIGHTERS[f['character']]]))
            self.assertEqual(len(carried), len(set(carried)), 'an effect on both teams would cancel out')

    def test_items_are_dealt_as_in_a_season(self):
        source = (Path(__file__).resolve().parents[2] / 'apps/api/src/seed/summons/ultimate.ts').read_text(encoding='utf8')
        rows = re.findall(r"\[(\d+), '(pokemon|assist)', '[^']*', (\"[^\"]*\")\]", source)
        site = {int(n): (kind, json.loads(name)) for n, kind, name in rows}
        self.assertEqual({n: (s['kind'], s['name']) for n, s in spirit_runs.SUMMON_NAMES.items()}, site)
        for m in self.matches:
            for team in (0, 1):
                own = {int(i) for i, owner in m['item_owners'].items() if owner == team}
                self.assertEqual((len(own), own & {0, 6, 7, 104}), (2, set()))
                for f in m['fighters']:
                    for e in spirit_stats.effects_of(f['spirit']) if f['spirit'] and f['team'] == team else []:
                        self.assertTrue(own & spirit_runs.NEEDS.get(e, own), f'{e} without its item')
            self.assertEqual(len(m['items']), 7)
            for kind, teams in m['summons'].items():
                self.assertNotEqual(teams['0'], teams['1'])

    def test_a_percent_that_starts_again_is_not_healing(self):
        percents = [(4, 0), (4, 90), (4, 80), (3, 80), (3, 80), (3, 10), (3, 30), (2, 10), (2, 5)]  # healed 10 and 5
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'x.jsonl'
            path.write_text('\n'.join(json.dumps({'kind': 'sample', 'fighters': [{'stocks': s, 'percent': p, 'hitBy': 0}]}) for s, p in percents))
            read = spirit_data.from_trace(path)
        self.assertEqual((read['healed'], read['hurt']), ([15.0], [[110.0]]))

    def test_the_independence_check(self):
        self.assertEqual(spirit_stats.check_independence(self.matches), [])
        def spoil(change):
            matches = copy.deepcopy(self.matches)
            for m in matches:
                for f in m['fighters']:
                    change(m, f)
            return ' '.join(spirit_stats.check_independence(matches))
        self.assertIn('CPU level and starting percent', spoil(lambda m, f: f.update(level=9 if f['start_percent'] else 5)))
        self.assertIn('CPU level and any main spirit', spoil(lambda m, f: f.update(level=5 if f['spirit'] else 9)))
        self.assertIn('CPU level and side', spoil(lambda m, f: f.update(level=9 - 4 * f['team'])))
        with mock.patch.object(spirit_runs, 'NEEDING', 1):  # every team with an effect that needs an item: none can be told from the item itself
            self.assertIn('hardly be told', ' '.join(spirit_stats.check_independence([g['match'] for g in spirit_runs.make_plan(1500, 3)['matches']])))

    def test_a_run_can_stop_anywhere_and_still_be_even(self):
        for part in (200, 400):
            seen = Counter(e for m in self.matches[:part] for f in m['fighters'] if f['spirit'] for e in spirit_stats.effects_of(f['spirit']))
            self.assertEqual(set(seen), set(spirit_stats.EFFECTS))
            low = min(n for e, n in seen.items() if e not in spirit_runs.FITS and e not in spirit_runs.NEEDS)  # few fighters, or one a team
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
        prices = spirit_stats.Prices(*spirit_stats.fit_margin(x, margin))
        self.assertGreater(prices.beta[1], 0)
        self.assertLess(prices.beta[2], 0)
        best, low, high = prices.per(spirit_stats.effect_weights('Giant'), 'CPU level')
        self.assertTrue(0 < low < 4 < high, (best, low, high))  # the right answer is 4
        _, low, high = prices.per(spirit_stats.effect_weights('Perfect-Shield Reflect'), 'CPU level')
        self.assertTrue(low < 0 < high)

    def test_kinds_of_fighters(self):
        for low, high, place in ultimate_groups.AXES.values():
            self.assertEqual(set(place), set(catalog.FIGHTERS))
            self.assertGreaterEqual(min(list(place.values()).count(end) for end in (-1, 1)), 20)
        at = lambda axis, name: ultimate_groups.AXES[axis][2][next(f for f, n in catalog.FIGHTERS.items() if n == name)]
        self.assertEqual((at('weight', 'Bowser'), at('weight', 'Jigglypuff'), at('ground speed', 'Sonic')), (1, -1, 1))

    def test_a_group_difference_shows_up_only_when_it_is_there(self):
        games = [g['match'] for g in spirit_runs.make_plan(1500, 5)['matches']]
        x, z = np.array([spirit_stats.row(m) for m in games]), np.array([spirit_stats.kinds_row(m)[0] for m in games])
        beta = np.zeros(len(spirit_stats.COLUMN))
        beta[1] = 0.25
        ends = sum(spirit_stats.kinds_row(m)[1] for m in games).min(0)
        pair = max((i for i, (_, axis) in enumerate(spirit_stats.KINDS) if axis == 'weight'), key=lambda i: ends[i])
        none = spirit_stats.play(games, beta, np.random.default_rng(1), rough=0)
        self.assertIn('None so far', '\n'.join(spirit_stats.kinds_text(games, x, none)))
        big = spirit_stats.play(games, beta, np.random.default_rng(1), rough=0, extra=z[:, pair] * 2)  # 16 CPU levels, heavy over light
        text = '\n'.join(spirit_stats.kinds_text(games, x, big))
        self.assertIn('levels more to heavy than to light', text)
        self.assertEqual(text.count('levels more to'), 1)
        self.assertIn('Not enough matches', '\n'.join(spirit_stats.kinds_text(games[:100], x[:100], big[:100])))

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
        self.assertIn('EFFECTS at trait level 50', text)
        self.assertIn('KINDS OF FIGHTERS', text)
        self.assertTrue(all(e in text for e in spirit_stats.EFFECTS))

    def test_the_report_says_nothing_from_a_few_matches(self):
        games = [g['match'] for g in spirit_runs.make_plan(30, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        text = spirit_stats.report(rows)
        self.assertEqual(text, '30 matches played. The first report comes at 300')


if __name__ == '__main__':
    unittest.main()
