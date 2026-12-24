"""The spirit test planner, its run loop and its report. No emulator."""
import os
import copy
import json
import re
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')  # numpy takes every core otherwise, and trait matches can't start beside it
import numpy as np

import spirit_data
import spirit_runs
import spirit_stats
import ultimate_catalog as catalog
import ultimate_groups
import ultimate_songs
import ultimate_spirits as spirits


class TypeTest(unittest.TestCase):
    def test_a_match_from_before_the_types_were_put_right_counts_the_other_way(self):
        main = lambda kind: next(n for n in sorted(spirits.OFFERED) if spirits.SPIRITS[n]['role'] == 'primary' and spirits.SPIRITS[n]['type'] == kind)  # noqa: E731
        match = copy.deepcopy(spirit_runs.make_plan(1, 3)['matches'][0]['match'])
        for i, f in enumerate(match['fighters']):
            f['spirit'] = {'id': main(3 if i < 3 else 2), 'level': 50, 'supports': []}  # three grabs into three shields
        read = lambda grab, shield: {'read': {'fighters': [{'spirits': [i, 0, 0, grab if i < 3 else shield, 0, []]} for i in range(6)]}}  # noqa: E731
        self.assertEqual([spirit_stats.row(match, r)[6] for r in (None, read(2, 3), read(3, 2))], [9, 9, -9])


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
                    self.assertIn(f['spirit']['level'], range(1, 100))
                    self.assertIn(f['spirit']['id'], spirit_runs.offered())
                    self.assertLessEqual(set(f['spirit']['supports']), spirit_runs.offered() | set(spirit_runs.NEGATIVE) | {n for held in spirit_runs.SETS.values() for n in held})
                    self.assertLessEqual(len(spirit_runs.as_dealt(f['spirit']['supports'])), spirit_runs.EXTRAS)
                    carried += spirit_stats.effects_of(f['spirit'])
            self.assertEqual(len(carried), len(set(carried)), 'an effect on both teams would cancel out')

    def test_a_fighter_keeps_a_way_to_attack(self):
        held = [set(f['spirit']['supports']) for m in self.matches for f in m['fighters'] if f['spirit']]
        self.assertTrue(any(10602 in h for h in held))
        for h in held:
            self.assertLess(set().union(*(spirit_runs.NO_USE.get(n, set()) for n in h)), spirit_runs.ATTACKS)
        self.assertEqual({spirits.WEAKNESSES[n]['name'] for n in spirit_runs.NO_USE}, {'Nothing Special', 'One-Trick Pony', 'Gravity’s Favorite', 'Afraid of Flying', 'Commitment Issues', 'All or Nothing', 'Personal Space'})

    def test_a_trait_has_nothing_to_do_with_fighters_or_items(self):
        """Ryan, December 23, 2026: "traits should be completely independent from anything else"."""
        has = lambda m, i, effects: m['fighters'][i]['spirit'] and effects & set(spirit_stats.effects_of(m['fighters'][i]['spirit']))  # noqa: E731
        swords = {e for e, names in spirit_runs.FITS.items() if names is spirit_runs.SWORDS}
        got = [catalog.FIGHTERS[m['fighters'][i]['character']] in spirit_runs.SWORDS for m in self.matches for i in range(6) if has(m, i, swords)]
        share = len(set(spirit_runs.SWORDS)) / len(catalog.FIGHTERS)
        self.assertLess(abs(np.mean(got) - share), 4 * (share / len(got)) ** 0.5)
        shooting = [bool({int(i) for i, t in m['item_owners'].items() if t == m['fighters'][i6]['team']} & spirit_runs.SHOOTING) for m in self.matches for i6 in range(6) if has(m, i6, {'Shooting Items ↑'})]
        self.assertTrue(shooting and not all(shooting))
        both = [m for m in self.matches for f in m['fighters'] if f['spirit'] for n in f['spirit']['supports'] if str(spirit_runs.item_of(n)) in m['item_owners']]
        self.assertTrue(both)  # the item a trait gives may be one that a team owns

    def test_items_are_dealt_as_in_a_season(self):
        source = (Path(__file__).resolve().parents[2] / 'apps/api/src/seed/summons/ultimate.ts').read_text(encoding='utf8')
        rows = re.findall(r"\[(\d+), '(pokemon|assist)', '[^']*', (\"[^\"]*\")\]", source)
        site = {int(n): (kind, json.loads(name)) for n, kind, name in rows}
        self.assertEqual({n: (s['kind'], s['name']) for n, s in spirit_runs.SUMMON_NAMES.items()}, site)
        for m in self.matches:
            for team in (0, 1):
                own = {int(i) for i, owner in m['item_owners'].items() if owner == team}
                self.assertEqual((len(own), own & {0, 6, 7, 104}), (2 - (team in spirit_runs.controls(m)['item']), set()))
            self.assertEqual(len(m['items']), 6 - len(spirit_runs.controls(m)['item']))
            for kind, teams in m['summons'].items():
                self.assertNotEqual(teams['0'], teams['1'])

    def test_main_traits_whose_effect_was_missing_get_their_full_number_of_matches(self):
        old = {'build': {'plugin': '394b76b1e3105c4e'}}
        before = [spirit_runs.as_played(g['match'], old) for g in spirit_runs.make_plan(150, 3)['matches']]
        after = [g['match'] for g in spirit_runs.make_plan(500, 4, history=before)['matches']]
        worked = Counter(f['spirit']['id'] for m in before + after for f in m['fighters'] if f['spirit'] and f['spirit'].get('no_main_effect') != 'then')
        counts = [worked[n] for n in self.mains()]
        self.assertLessEqual(max(counts) - min(counts), 3, sorted(counts))
        self.assertEqual(spirit_stats.check_independence(before + after), [])

    def test_negative_traits_are_dealt_like_the_others(self):
        extras = lambda games: Counter(n for g in games for f in g['match']['fighters'] if f['spirit'] for n in spirit_runs.as_dealt(f['spirit']['supports']))  # noqa: E731
        for number in spirit_runs.NEGATIVE:
            self.assertLessEqual(set(map(spirit_stats.effect_of, spirit_stats.GAME_HAS[number])), set(spirit_stats.EFFECTS))
        games = spirit_runs.make_plan(500, 3)['matches']
        dealt = extras(games)
        others = [count for n, count in dealt.items() if n not in spirit_runs.NEGATIVE]
        for number in spirit_runs.NEGATIVE:  # in one deck with the good ones
            self.assertAlmostEqual(dealt[number], np.mean(others), delta=2)
        alone = [s for g in games for f in g['match']['fighters'] if f['spirit'] for s in [set(f['spirit']['supports'])] if s & set(spirit_runs.ONCE)]
        self.assertTrue(all(set(spirit_runs.ONCE) <= s for s in alone))  # fire, water and electricity always together
        self.assertEqual(spirit_stats.check_independence([g['match'] for g in games]), [])
        self.assertEqual([p for g in games for p in spirits.problems(g['match'])], [])

    def test_payments_are_dealt_from_now_on(self):
        """Being launched further and a stock fewer: evenly, whatever came before, and never as if old matches had been without."""
        old = [copy.deepcopy(m) for m in self.matches[:100]]
        for m in old:
            for f in m['fighters']:
                f.pop('launched'), f.pop('stocks', None)
        behind = copy.deepcopy(self.matches[:60])  # as rounds 8 to 10 left it: hardly a low level, few with a stock or two
        for m in behind:
            for f in m['fighters']:
                f['level'], f['launched'] = max(f['level'], 5), 0
                f.pop('stocks', None)
        for history in ([], old, self.matches, behind):
            matches = [g['match'] for g in spirit_runs.make_plan(100, 5, history=history)['matches']]
            for m in matches:
                self.assertEqual([sum(f['launched'] > 0 for f in m['fighters']), sum('stocks' in f for f in m['fighters'])], [3, 3])
                self.assertLessEqual(sum(f['level'] < 5 for f in m['fighters']), 3)
            fighters = [f for m in matches for f in m['fighters']]
            for got, values in ((Counter(f['launched'] for f in fighters), (20, 40, 60)), (Counter(f.get('stocks', 4) for f in fighters), (1, 2, 3))):
                self.assertTrue(all(abs(got[v] - 100) <= 3 for v in values), got)
            low = Counter(f['level'] for f in fighters)
            if history is behind:  # half of all until they have caught up
                self.assertTrue(all(abs(low[level] - 75) <= 1 for level in range(1, 5)), low)
            else:
                self.assertTrue(all(abs(low[level] - 67) <= 3 for level in spirit_runs.CPU_LEVELS), low)
            self.assertLess(abs(sum((f['level'] < 5) * (1 if f['team'] else -1) for f in fighters)), 60)

    def test_a_weakness_counts_by_who_could_attack_that_way(self):
        import ultimate_attacks
        number = {name: n for n, name in catalog.FIGHTERS.items()}
        match = copy.deepcopy(self.matches[0])
        match.update(item_owners={}, summons={'pokemon': {'0': [288], '1': [288]}, 'assist': {'0': [166], '1': [166]}})
        for f, name in zip(match['fighters'], ('Marth', 'Kirby', 'Bowser', 'Sonic', 'Marth', 'Lucina')):
            f.update(character=number[name], spirit=None)
        match['fighters'][0]['spirit'] = {'id': next(n for n in self.mains() if spirit_runs.effect_of(n) is None), 'level': 50, 'supports': [94]}
        worth = lambda: spirit_stats.row(match)[spirit_stats.COLUMN['effect', 'Water Weakness']]  # noqa: E731
        self.assertEqual(worth(), 0)  # nobody
        match['fighters'][1]['character'] = number['Squirtle']
        partner = worth()
        match['fighters'][1]['character'], match['fighters'][3]['character'] = number['Kirby'], number['Squirtle']
        self.assertGreater(worth(), partner)
        match['fighters'][3]['character'] = number['Sonic']
        match['summons']['pokemon'] = {'0': [299], '1': [288]}
        self.assertEqual(worth(), 0)  # its own Kyogre
        match['summons']['pokemon'] = {'0': [288], '1': [299]}
        self.assertGreater(worth(), 0)
        self.assertLess(ultimate_attacks.SHARES['water'].keys(), catalog.FIGHTERS.keys())

    def test_a_trait_of_our_own_mod_needs_only_its_number_and_name(self):
        """It has no spirit, so nothing here may look for one."""
        with mock.patch.dict(spirit_runs.NEGATIVE, {10101: 'Glass Jaw'}):
            games = [g['match'] for g in spirit_runs.make_plan(20, 1)['matches']]
            self.assertIn(10101, [n for m in games for f in m['fighters'] if f['spirit'] for n in f['spirit']['supports']])
            self.assertEqual((spirit_runs.effect_of(10101), spirit_stats.effect_of(10101), spirit_runs.item_of(10101), spirit_runs.extra_trait(10101)), ('Glass Jaw', 'Glass Jaw', None, 'Glass Jaw (10101)'))
            spirit_stats.row(games[0])

    def test_only_the_traits_that_are_on_are_dealt(self):
        everything, on = spirit_runs.all_traits(), spirit_runs.traits_on('nowhere')
        self.assertEqual({kind: sorted(numbers) for kind, numbers in json.loads(spirit_runs.ON_FILE.read_text(encoding='utf8')).items()}, {kind: sorted(numbers) for kind, numbers in on.items()})  # all of them exist. How many are on changes: traits that lose stocks are taken off
        self.assertIsNone(spirit_runs.too_few(on))
        self.assertIn('At least 20 main', spirit_runs.too_few({**on, 'main': on['main'][:19]}))
        self.assertIn('At least 60 extra', spirit_runs.too_few({**on, 'negative': []}))
        plan = [g['match'] for g in spirit_runs.make_plan(500, 7, history=self.matches[:130], on=on)['matches']]
        with_traits = [f['spirit'] for m in plan for f in m['fighters'] if f['spirit']]
        main, more = Counter(s['id'] for s in with_traits), Counter(n for s in with_traits for n in spirit_runs.as_dealt(s['supports']))
        self.assertEqual((set(main), set(more)), (set(on['main']), {*on['extra'], *on['negative']}))
        self.assertGreater(min(main.values()), 45)
        for kind, numbers in everything.items():
            self.assertFalse((set(numbers) - set(on[kind])) & ({*main} if kind == 'main' else {*more}))  # what is off is not dealt
        self.assertEqual(spirit_stats.check_independence(plan), [])
        few = {'main': on['main'][:21], 'extra': on['extra'][:20], 'negative': on['negative'][:44]}  # hardly more than has to stay on
        self.assertIsNone(spirit_runs.too_few(few))
        spirit_runs.make_plan(300, 7, on=few)

    def test_a_switch_begins_a_new_round(self):
        with tempfile.TemporaryDirectory() as root:
            first, game = spirit_runs.next_match(root, 20)
            spirit_runs.keep(first, {'id': game['id'], 'winner': 0})
            self.assertEqual(spirit_runs.next_match(root, 20)[0], first)
            on = spirit_runs.traits_on(root)
            gone = on['main'].pop(0)
            (Path(root) / 'traits-on.json').write_text(json.dumps(on))
            after, game = spirit_runs.next_match(root, 20)
            self.assertEqual((after.name, game['id'], len(spirit_runs.played(root)), spirit_runs.planned_with(after)), ('round-2', 0, 1, on))
            self.assertNotIn(gone, [f['spirit']['id'] for g in spirit_runs.planned(after) for f in g['match']['fighters'] if f['spirit']])
            self.assertEqual(spirit_runs.next_match(root, 20)[0], after)

    def test_a_round_can_end_early(self):
        """The next one is planned from what was played, and traits that can never work are not dealt again and again."""
        build = {'build': {'plugin': '394b76b1e3105c4e'}}
        with tempfile.TemporaryDirectory() as root:
            folder, game = spirit_runs.next_match(root, 200)
            for g in spirit_runs.planned(folder)[:60]:
                spirit_runs.keep(folder, {'id': g['id'], 'winner': 0, **build})
            self.assertEqual(spirit_runs.next_match(root, 200)[1]['id'], 60)
            spirit_runs.end_round(root, 'a new mod')
            after, game = spirit_runs.next_match(root, 200)
            self.assertEqual((after.name, game['id'], len(spirit_runs.played(root))), ('round-2', 0, 60))
            self.assertEqual(spirit_runs.next_match(root, 200)[0], after)
            on = spirit_runs.planned_with(after)['main']
            matches = [spirit_runs.as_played(*g) for g in spirit_runs.played(root)] + [g['match'] for g in spirit_runs.planned(after)]
        worked, dealt = Counter(), Counter()
        for m in matches:
            for f in m['fighters']:
                if f['spirit']:
                    dealt[f['spirit']['id']] += 1
                    worked[f['spirit']['id']] += f['spirit'].get('no_main_effect') != 'then'
        self.assertEqual(set(dealt) - set(on), set())
        never = [n for n in on if spirits.SPIRITS[n]['effect'] in spirit_runs.NEVER_WORKS]
        counts = [worked[n] for n in on]
        self.assertLessEqual(max(counts) - min(counts), 3)
        self.assertLessEqual(max((dealt[n] for n in never), default=0), max(counts))

    def test_a_trait_that_leaves_the_list_is_not_dealt_again_and_old_matches_still_count(self):
        gone = {n for n in self.mains() if n % 40 == 0}
        self.assertTrue(gone)
        before = [g['match'] for g in spirit_runs.make_plan(120, 3)['matches']]
        self.assertTrue(gone & {f['spirit']['id'] for m in before for f in m['fighters'] if f['spirit']})
        with mock.patch.object(spirits, 'OFFERED', spirits.OFFERED - gone):
            after = [g['match'] for g in spirit_runs.make_plan(300, 4, history=before)['matches']]
            mains = self.mains()
            self.assertEqual([len(spirit_stats.row(m)) for m in before], [len(spirit_stats.COLUMN)] * len(before))
        dealt = Counter(f['spirit']['id'] for m in after for f in m['fighters'] if f['spirit'])
        self.assertFalse(gone & set(dealt))
        self.assertEqual(set(dealt), set(mains))

    @staticmethod
    def mains():
        return [n for n in spirit_runs.offered() if spirits.SPIRITS[n]['role'] == 'primary']

    def test_a_percent_that_starts_again_is_not_healing(self):
        percents = [(4, 0), (4, 90), (4, 80), (3, 80), (3, 80), (3, 10), (3, 30), (2, 10), (2, 5)]  # healed 10 and 5
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'x.jsonl'
            path.write_text('\n'.join(json.dumps({'kind': 'sample', 'frame': n, 'fighters': [{'stocks': s, 'percent': p, 'hitBy': 0}]}) for n, (s, p) in enumerate(percents)))
            read = spirit_data.from_trace(path, [{'frame': 3, 'victim': 0}])
        self.assertEqual((read['healed'], read['hurt']), ([15.0], [[110.0]]))
        self.assertEqual(read['falls'], [[0, [90.0]]])  # the second stock went to a partner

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
        matches = copy.deepcopy(self.matches)
        deck = spirit_runs.Planner(1)
        one, two = [n for n in deck.extra if n in spirits.SPIRITS and not spirits.brings(n) and spirit_runs.effect_of(n) not in {*spirit_runs.NEEDS, *spirit_runs.FITS, *map(spirit_runs.effect_of, deck.main)}][:2]
        for f in (f for m in matches for f in m['fighters'] if f['spirit']):  # two traits that always come together
            own = f['spirit']['supports']
            f['spirit']['supports'] = [n for n in own if n != two] + [two] * (one in own)
        self.assertIn('hardly be told', ' '.join(spirit_stats.check_independence(matches)))

    def test_one_team_in_ten_has_each_control(self):
        for history in ([], self.matches[:130]):
            plan = [g['match'] for g in spirit_runs.make_plan(200, 5, history=history)['matches']]
            sides = {kind: [spirit_runs.controls(m)[kind] for m in plan] for kind in spirit_runs.CONTROLS}
            for kind, teams in sides.items():
                self.assertLessEqual(max(map(len, teams)), 1, kind)  # never both teams of a match
                for start in range(0, 200, 10):  # even wherever a round is stopped
                    self.assertEqual(sorted(t for one in teams[start:start + 10] for t in one), [0, 1], kind)
                self.assertGreater(len({tuple(map(bool, teams[start:start + 10])) for start in range(0, 200, 10)}), 5, kind)  # which match is drawn
            self.assertEqual(len({str(one) for one in sides.values()}), 3)  # each on its own

    def test_a_run_can_stop_anywhere_and_still_be_even(self):
        planner = spirit_runs.Planner(1)
        songs = lambda m: [song for song, _, _ in ultimate_songs.SONGS[m['stage']]]  # noqa: E731
        kinds = {'main': (lambda m: [f['spirit']['id'] for f in m['fighters'] if f['spirit']], set(planner.main), 1),
                 'extra': (lambda m: [n for f in m['fighters'] if f['spirit'] for n in spirit_runs.as_dealt(f['spirit']['supports'])], set(planner.extra), 1),
                 'number of extras': (lambda m: [len(spirit_runs.as_dealt(f['spirit']['supports'])) for f in m['fighters'] if f['spirit']], range(spirit_runs.EXTRAS + 1), 1),
                 'fighter': (lambda m: [f['character'] for f in m['fighters']], catalog.FIGHTERS, 1), 'stage': (lambda m: [m['stage']], dict(catalog.STAGES), 1),
                 'trait level': (lambda m: [f['spirit']['level'] for f in m['fighters'] if f['spirit']], range(1, 100), 1), 'cpu level': (lambda m: [f['level'] for f in m['fighters']], range(1, 10), 1), 'launched': (lambda m: [f['launched'] for f in m['fighters'] if f['launched']], spirit_runs.LAUNCHED, 1),
                 'stocks': (lambda m: [f['stocks'] for f in m['fighters'] if 'stocks' in f], (1, 2, 3), 1),
                 'percent': (lambda m: [f['start_percent'] for f in m['fighters'] if f['start_percent']], spirit_runs.PERCENTS, 1),
                 'item': (lambda m: map(int, m['item_owners']), set(spirit_runs.POOL), 1),
                 **{kind: (lambda m, kind=kind: [n for numbers in m['summons'][kind].values() for n in numbers if n not in catalog.BRINGS], [n for n in numbers if n not in catalog.BRINGS], 1) for kind, numbers in spirit_runs.SUMMONS.items()}}
        going_on = [g['match'] for g in spirit_runs.make_plan(200, 9, history=self.matches[:130])['matches']]  # another round, after matches already played
        for matches in (self.matches, self.matches[:130] + going_on):
            for name, (read, everything, most) in kinds.items():
                seen = Counter()
                for i, m in enumerate(matches):
                    seen.update(read(m))
                    counts = [seen[x] for x in everything]
                    self.assertLessEqual(max(counts) - min(counts), most + (name in ('main', 'extra', 'item', 'cpu level')), f'{name} after {i + 1}')  # one laggard may wait for its place
            for m in matches:
                self.assertIn(m['song'], songs(m))


class RoundsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def test_final_smashes_come_from_the_meter(self):
        for g in spirit_runs.make_plan(60, 4)['matches']:
            self.assertTrue(g['match']['final_smash_meter'])
            self.assertNotIn(104, {*g['match']['items'], *g['match']['season_items'], *map(int, g['match']['item_owners'])})

    def test_traits_about_final_smashes_begin_again_with_the_meter(self):
        encore, gambler, other = 1028, 247, next(n for n in sorted(spirits.OFFERED) if spirits.SPIRITS[n]['role'] == 'support' and n not in (1028, 1449))
        new = json.loads(json.dumps(spirit_runs.make_plan(1, 1)['matches'][0]['match']))
        for f in new['fighters']:
            f['spirit'] = None
        new['fighters'][0]['spirit'] = {'id': gambler, 'level': 50, 'supports': [encore, other]}
        old = {k: v for k, v in new.items() if k != 'final_smash_meter'}
        effects = lambda m: spirit_stats.effects_of(spirit_runs.as_played(m, {})['fighters'][0]['spirit'])  # noqa: E731
        self.assertEqual(effects(new), [spirit_stats.effect_of(n) for n in (gambler, encore, other)])
        self.assertEqual(effects(old), [spirit_stats.effect_of(other)])
        planner = spirit_runs.Planner(1, history=[spirit_runs.as_played(old, {})])
        self.assertEqual([planner.even['main'].seen[gambler], planner.even['extra'].seen[encore], planner.even['extra'].seen[other]], [0, 0, 1])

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
        x = np.array([spirit_stats.row(m) for m in games])
        useless = [e for e in spirit_stats.EFFECTS if e != 'Giant'][::7]
        found = nothing = 0
        for _ in range(8):  # a range misses the right answer one time in 20, so one draw proves nothing
            beta = spirit_stats.truth(rng)
            beta[spirit_stats.COLUMN['effect', 'Giant']] = 1.0
            for e in useless:
                beta[spirit_stats.COLUMN['effect', e]] = beta[spirit_stats.COLUMN['growth', e]] = 0
            prices = spirit_stats.Prices(*spirit_stats.fit_margin(x, spirit_stats.play(games, beta, rng, rough=0)))
            self.assertGreater(prices.beta[1], 0)
            self.assertLess(prices.beta[2], 0)
            _, low, high = prices.per(spirit_stats.effect_weights('Giant'), 'CPU level')
            found += 0 < low < 4 < high  # the right answer is 4
            ranges = [prices.per(spirit_stats.effect_weights(e), 'CPU level') for e in useless]
            nothing += sum(low < 0 < high for _, low, high in ranges)
        self.assertGreaterEqual(found, 6)
        self.assertGreater(nothing, 0.9 * 8 * len(useless))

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
        shown = [line for line in text.splitlines() if 'levels more to' in line]
        self.assertTrue(all(line.startswith(spirit_stats.KINDS[pair][0]) for line in shown), shown)  # a related kind may show the same effect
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

    def test_each_level_gets_a_price_of_its_own(self):
        """Here only the step from 9 to 8 costs anything."""
        games = [g['match'] for g in spirit_runs.make_plan(400, 6)['matches']]
        rng = np.random.default_rng(6)
        margin = np.array([sum((1 if f['team'] == 0 else -1) * (f['level'] == 9) for f in m['fighters']) for m in games]) + rng.normal(0, 0.8, 400)
        x = np.array([spirit_stats.row(m) for m in games])
        steps = [levels for _, _, _, levels in spirit_stats.level_steps([(m, None) for m in games], x, margin)]
        self.assertAlmostEqual(sum(best for best, _, _ in steps), 4, places=6)
        self.assertGreater(steps[0][1], 2.5)
        self.assertTrue(all(low < 0.6 and abs(best) < 0.6 for best, low, _ in steps[1:]), steps)

    def test_a_downside_gets_the_group_it_most_likely_belongs_in(self):
        draws = np.zeros((1000, 3))
        draws[:, 2] = np.linspace(-1.4, -0.6, 1000)  # 0.3 to 0.7 stocks
        self.assertEqual(spirit_stats.price_group(mock.Mock(draws=draws, stocks=0.5), np.array([0, 0, 1])), ('middling', 1.0))
        name, sure = spirit_stats.price_group(mock.Mock(draws=draws, stocks=0.5), np.array([0, 0, 0.85]))  # 0.255 to 0.6
        self.assertEqual((name, sure > 0.99), ('middling', True))
        self.assertLess(spirit_stats.price_group(mock.Mock(draws=draws, stocks=0.5), np.array([0, 0, 0.5]))[1], spirit_stats.SURE)  # 0.15 to 0.35

    def test_a_payment_that_changed_with_the_meter_is_seen(self):
        games = [g['match'] for g in spirit_runs.make_plan(400, 6)['matches']]
        for m in games[:200]:
            del m['final_smash_meter']
        margin = [sum((1 if f['team'] == 0 else -1) * -0.03 * f['start_percent'] * (2 if m.get('final_smash_meter') else 1) for f in m['fighters']) for m in games] + np.random.default_rng(6).normal(0, 1, 400)
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)]}) for m, d in zip(games, margin)]
        found = dict(spirit_stats.with_the_meter(rows))
        self.assertAlmostEqual(found['Starting at 10%'][0], 0.3, delta=0.12)
        self.assertGreater(found['Starting at 10%'][1], 0.1)
        self.assertLess(found['A CPU level'][1], 0.02)
        self.assertEqual(spirit_stats.with_the_meter(rows[:250]), [])

    def test_a_downside_costs_the_stocks_it_costs(self):
        games = [g['match'] for g in spirit_runs.make_plan(400, 6)['matches']]
        margin = np.array([sum((1 if f['team'] == 0 else -1) * (0.1 * f['level'] - 0.03 * f['start_percent']) for f in m['fighters']) for m in games]) + np.random.default_rng(6).normal(0, 1, 400)
        prices, unit = spirit_stats.few_prices(np.array([spirit_stats.row(m) for m in games]), margin), np.eye(len(spirit_stats.FEW))
        for column, true in ((2, 0.3), (1, -0.1)):  # 10% costs 0.3 stocks, a level more gives 0.1
            best, low, high = prices.costs(unit[column])
            self.assertAlmostEqual(best, true, delta=0.08)
            self.assertTrue(low < true < high)

    def test_the_full_report(self):
        games = [g['match'] for g in spirit_runs.make_plan(3000, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        early = spirit_stats.report(rows[:1000])
        self.assertIn('HELPS', early)
        self.assertNotIn('EFFECTS at', early)
        text = spirit_stats.report(rows)
        self.assertIn('12.0 an hour', text)
        self.assertIn('One price for a whole group', text)
        self.assertIn('EFFECTS at trait level 50', text)
        self.assertIn('KINDS OF FIGHTERS', text)
        self.assertTrue(all(e in text for e in spirit_stats.PRICED))

    def test_matches_with_types_the_wrong_way_round_count_as_they_were_played(self):
        """Half the matches as before the fix, half after. In both, the game has its own rule for the numbers it was sent."""
        rng = np.random.default_rng(3)
        games = [g['match'] for g in spirit_runs.make_plan(1000, 8)['matches']]
        own = lambda f: spirits.SPIRITS[f['spirit']['id']]['type'] if f['spirit'] else 0  # noqa: E731
        read = lambda types: {'read': {'fighters': [{'spirits': [i, 1, 1, t]} for i, t in enumerate(types)]}}  # noqa: E731
        results = [read([own(f) if n < 500 else spirits.BATTLE_TYPE[own(f)] for f in m['fighters']]) for n, m in enumerate(games)]
        x = np.array([spirit_stats.row(m, r) for m, r in zip(games, results)])
        plain = np.array([spirit_stats.row(m) for m in games])
        self.assertTrue((x[:500, 6] == -plain[:500, 6]).all() and (x[500:, 6] == plain[500:, 6]).all() and abs(plain[:, 6]).sum() > 500)
        self.assertTrue((np.delete(x, 6, 1) == np.delete(plain, 6, 1)).all())  # nothing else changes
        self.assertEqual([spirits.types_turned(m, r['read']) for m, r in zip(games, results)][::999], [True, False])
        beta = spirit_stats.truth(rng)
        beta[6] = 0.3
        fit = lambda x: spirit_stats.Prices(*spirit_stats.fit_margin(x, margin)).beta  # noqa: E731
        chance = 1 / (1 + np.exp(-(x @ beta)))
        right, blind = [], []
        for _ in range(8):
            margin = np.where(rng.random(len(x)) < chance, 3.0, -3.0)
            right.append(fit(x)[6])
            blind.append(fit(plain)[6])
        self.assertGreater(np.mean(right), 0.1)
        self.assertLess(abs(np.mean(blind)), np.mean(right) / 2)  # without it, the two halves cancel out

    def test_only_the_weaker_jump_is_priced_apart_from_the_ordinary_one(self):
        jumps = {spirits.SPIRITS[n]['effect']: spirit_stats.effect_of(n) for n in spirits.OFFERED if spirit_runs.effect_of(n) == 'Jump ↑'}
        self.assertEqual(jumps, {'jump_up': 'Jump ↑', 'personal_jump_up_small': 'Jump ↑ (main trait)'})
        self.assertEqual(sum(e.endswith(spirit_stats.APART) for e in spirit_stats.EFFECTS), 4)  # Jump, and a main trait's weakness to each of three elements
        self.assertEqual({spirit_stats.effect_of(n) for n in spirits.OFFERED if spirit_runs.effect_of(n) == 'Strong Throw'}, {'Strong Throw'})

    def test_a_main_effect_the_mod_left_out_is_not_priced(self):
        games = [g['match'] for g in spirit_runs.make_plan(400, 8)['matches']]
        old, new = {'build': {'plugin': '394b76b1e3105c4e'}}, {'build': {'plugin': 'abcdef0123456789'}}
        patch = mock.patch.object(spirit_runs, 'PERSONAL_WORKS', ('abcdef012345',))
        patch.start()
        self.addCleanup(patch.stop)
        personal = {n for n in spirits.OFFERED if (spirits.SPIRITS[n]['effect'] or '').startswith('personal_')}
        changed = 0
        for m in games:
            never = [f for f in m['fighters'] if f['spirit'] and spirits.SPIRITS[f['spirit']['id']]['effect'] in spirit_runs.NEVER_WORKS]
            self.assertEqual(spirit_runs.as_played(m, new) is m, not never)
            a, b = spirit_stats.row(m), spirit_stats.row(spirit_runs.as_played(m, old))
            skipped = [f for f in m['fighters'] if f['spirit'] and f['spirit']['id'] in personal]
            self.assertTrue((a[:len(spirit_stats.FIXED)] == b[:len(spirit_stats.FIXED)]).all())  # attack, defense and type did work
            lost = np.zeros(len(spirit_stats.COLUMN))
            for f in skipped:
                e = spirit_stats.effect_of(f['spirit']['id'])
                if ('effect', e) in spirit_stats.COLUMN:
                    side = 1 if f['team'] == 0 else -1
                    side *= spirit_stats.matters(m, f, e)  # a main trait can be weak to one kind of attack
                    lost[spirit_stats.COLUMN['effect', e]] += side
                    lost[spirit_stats.COLUMN['growth', e]] += side * spirit_stats.grown(f['spirit']['level'])
            self.assertTrue(np.allclose(a - b, lost))
            changed += bool(skipped)
        self.assertGreater(changed, 100)
        # A report still comes when some effects have no match at all.
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {**old, 'began': [0] * 6, 'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        self.assertIn('WHAT ONE FIGHTER GETS FROM', spirit_stats.report(rows))

    def test_the_report_says_nothing_from_a_few_matches(self):
        games = [g['match'] for g in spirit_runs.make_plan(30, 5)['matches']]
        margin = spirit_stats.play(games, spirit_stats.truth(np.random.default_rng(1)), np.random.default_rng(1))
        rows = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'seconds': 300}) for m, d in zip(games, margin)]
        text = spirit_stats.report(rows)
        self.assertEqual(text, '30 matches count toward prices. The first report comes at 300')


if __name__ == '__main__':
    unittest.main()
