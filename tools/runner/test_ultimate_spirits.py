import unittest

import match_trace
import ultimate_spirits as spirits
from adapter import GameFailed


def first(role, effect=None, **more):
    return next(i for i, s in spirits.SPIRITS.items() if s['role'] == role and effect in (None, s['effect'])
                and all(s[key] == value for key, value in more.items()))


class Catalog(unittest.TestCase):
    def test_every_spirit_has_what_a_battle_needs(self):
        self.assertEqual(len(spirits.SPIRITS), 1291)
        for spirit in spirits.SPIRITS.values():
            self.assertIn(spirit['effect'], spirits.EFFECTS)
            if spirit['role'] == 'primary':
                self.assertLessEqual(spirit['attack'][0], spirit['attack'][1])
                self.assertIn(spirit['type'], (0, 1, 2, 3))
            else:
                self.assertIn(spirit['cost'], (1, 2, 3))

    def test_stats_grow_from_the_lowest_to_the_highest(self):
        spirit = first('primary')
        low, high = spirits.stats(spirit, 0), spirits.stats(spirit, 99)
        self.assertEqual((*low, *high), tuple(spirits.SPIRITS[spirit][stat][end] for end in (0, 1) for stat in ('attack', 'defense')))
        self.assertTrue(low[0] <= spirits.stats(spirit, 50)[0] <= high[0])


class Xp(unittest.TestCase):
    def test_every_level_takes_more_and_the_last_takes_the_total(self):
        needed = [spirits.xp_needed(590, level) for level in range(1, 100)]
        self.assertEqual((needed[0], needed[-1]), (0, spirits.SPIRITS[590]['xp']))
        steps = [b - a for a, b in zip(needed, needed[1:])]
        self.assertLess(steps[0], steps[49])
        self.assertLess(steps[49], steps[-1])


class SiteCopy(unittest.TestCase):
    def test_the_website_has_the_same_spirits(self):
        import site_spirits
        self.assertEqual(site_spirits.TARGET.read_text(encoding='utf8'), site_spirits.text(), 'run tools/runner/site_spirits.py')


class Offered(unittest.TestCase):
    def test_no_two_do_the_same_and_none_is_missing(self):
        # What only differs in strength counts as the same, such as ↑ and ↑ ↑.
        double = {'Great Autoheal': 'Autoheal', 'Chance of Double Final Smash': 'Double Final Smash', 'Item Throw': 'Thrown Items',
                  'Battering Items Power': 'Battering Items', 'Shooting Items Power': 'Shooting Items', 'Move Speed': 'Speed'}
        every, offered = {}, []
        for number, spirit in spirits.SPIRITS.items():
            effect = ' '.join(spirits.EFFECTS[spirit['effect']]['name'].replace('↑', ' ').split()) if spirits.works(number) else None
            effect = double.get(effect, effect)
            if spirit['role'] == 'support' and effect is None:
                self.assertNotIn(number, spirits.OFFERED)
                continue
            key = (spirit['role'], effect, spirit['type'] if spirit['role'] == 'primary' else None)
            every.setdefault(key, []).append(number)
            offered += [key] if number in spirits.OFFERED else []
        import spirit_runs
        gone = {n for held in map(spirit_runs.SETS.get, spirit_runs.BUNDLES) for n in held} | set(spirit_runs.MERGED)  # in another trait since December 23, 2026
        self.assertEqual(len(gone), 26)
        self.assertFalse(gone & spirits.OFFERED)
        self.assertEqual(sorted(offered, key=str), sorted((key for key, numbers in every.items() if not gone & set(numbers)), key=str))
        self.assertEqual(len(offered), 241)
        traits = {spirits.SPIRITS[number]['trait'].lower() for number in spirits.OFFERED}
        self.assertEqual(len(traits), 241)  # the names people see
        self.assertFalse(traits & {spirit['name'].lower() for spirit in spirits.SPIRITS.values()})
        total = lambda number: spirits.SPIRITS[number]['attack'][1] + spirits.SPIRITS[number]['defense'][1]  # noqa: E731
        for key, numbers in every.items():
            if key[0] == 'primary':
                self.assertIn(max(numbers, key=total), spirits.OFFERED)
            elif len({spirits.SPIRITS[number]['effect'] for number in numbers}) > 1:
                name = lambda number: spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['name']  # noqa: E731
                names = {name(number) for number in numbers}
                kept, = (name(number) for number in numbers if number in spirits.OFFERED)
                self.assertTrue(all(kept.count('↑') > other.count('↑') or kept in ('Great Autoheal', 'Double Final Smash') for other in names if other != kept), names)


class Settings(unittest.TestCase):
    def fighter(self, supports=(), level=40, **more):
        return {'character': 0, 'team': 0, 'spirit': {'id': first('primary'), 'level': level, 'supports': list(supports)}, **more}

    def test_refuses_what_the_game_cannot_give(self):
        jump, flower = first('support', 'jump_plus'), first('support', 'bringing_fireflower')
        check = lambda fighter, **more: spirits.check({'fighters': [fighter], **more})  # noqa: E731
        check(self.fighter([jump]))
        for number in (204, 140, 28, 112, 94, 65):  # negative traits (apps/api/src/domain/traitPoints.json): a primary's weakness in an extra place
            check(self.fighter([number]))
            self.assertEqual(spirits.held(self.fighter([number]))[4], spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['kind'])
        check(self.fighter([flower]), items=[27])
        check(self.fighter([flower]), items=[], season_items=[27])
        with self.assertRaises(GameFailed):
            check(self.fighter([flower]), items=[27], season_items=[])
        for bad in (self.fighter([jump] * 6), self.fighter([first('primary')]), self.fighter(level=100), self.fighter([flower]),
                    self.fighter(start_percent=-1)):
            with self.assertRaises(GameFailed):
                check(bad)

    def test_a_fighter_can_begin_with_fewer_stocks(self):
        for stocks, fine in ((1, True), (3, True), (0, False), (4, False)):
            wrong = spirits.problems({'stocks': 3, 'fighters': [{'character': 0, 'team': 0, 'stocks': stocks}]})
            self.assertEqual(not wrong, fine, stocks)

    def test_the_growth_curve_is_the_games_own(self):
        self.assertEqual((len(spirits.GROWTH), spirits.GROWTH[0], spirits.GROWTH[-1]), (99, 0, 1))
        self.assertLess(spirits.GROWTH[49], 0.3)

    def test_supports_that_bring_an_item_come_first(self):
        named = {spirits.EFFECTS[spirit['effect']]['name']: number for number, spirit in spirits.SPIRITS.items() if number in spirits.OFFERED and spirit['role'] == 'support'}
        kind = lambda name: spirits.EFFECTS[spirits.SPIRITS[named[name]]['effect']]['kind']
        plain, items = ['Jump ↑', 'Weapon Resist ↑', 'Great Autoheal'], ['Beam Sword Equipped', 'Ray Gun Equipped', 'Bunny Hood Equipped', 'Drill Equipped']
        self.assertEqual(spirits.held(self.fighter([named[name] for name in [*plain, *items[:2]]]))[4:], [kind(name) for name in [*items[:2], *plain]])
        wrong = lambda names: [w for w in spirits.problems({'fighters': [self.fighter([named[name] for name in names])], 'items': [29, 33, 50, 97]}) if 'can bring' in w]
        self.assertEqual((wrong(items[:3]), len(wrong(items))), ([], 1))

    def test_as_many_supports_as_the_fighter_has_places(self):
        by_effect = {spirit['effect']: number for number, spirit in spirits.SPIRITS.items() if spirit.get('trait') and spirit['role'] == 'support' and spirits.EFFECTS[spirit['effect']]['needs'] is None}
        full = list(by_effect.values())[:spirits.MAX_SUPPORTS]
        self.assertEqual(len(full), 58)
        held = spirits.held(self.fighter(full))
        self.assertEqual(held[4:], [spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['kind'] for number in full])
        row = [0, *held[:3], 0, [kind for kind in held[3:] if kind]]
        self.assertIsNone(spirits.mismatch(self.fighter(full), row))
        self.assertIsNotNone(spirits.mismatch(self.fighter(full), [*row[:5], row[5][:-1]]))  # the last one missing
        wrong = lambda supports: spirits.problems({'fighters': [self.fighter(supports)], 'items': []})
        self.assertEqual(wrong(full), [])
        self.assertTrue(any('up to 58' in w for w in wrong([*full, full[0]])))
        self.assertEqual((wrong([full[0]] * 5), len(wrong([full[0]] * 6))), ([], 1))  # the game counts five of the same

    def test_weaknesses_of_our_own(self):
        """They are supports without a place in the game: the plugin gives them, with every number from the table."""
        jump, glass, sleepy = first('support', 'jump_plus'), 10101, 10106
        self.assertFalse(set(spirits.WEAKNESSES) & set(spirits.SPIRITS))
        self.assertEqual({spirits.ALL_EFFECTS[spirits.ALL_TRAITS[n]['effect']]['kind'] for n in spirits.WEAKNESSES}, set(spirits.WEAKNESSES))
        for number, weakness in spirits.WEAKNESSES.items():
            self.assertTrue(weakness.get('rates') or weakness.get('does'), number)
            self.assertTrue(all(0 < factor < 10 for factor in weakness.get('rates', {}).values()), number)
            spirits.check({'fighters': [self.fighter([number])]})
        fighter = self.fighter([jump, glass, sleepy])
        self.assertEqual(spirits.held(fighter), spirits.held(self.fighter([jump])))
        self.assertEqual((spirits.gifts(fighter), spirits.wrong_beginning(fighter, 0)), ([], None))
        sent = []
        spirits.send(type('Link', (), {'send': lambda self, *words: sent.append(words)})(), 3, fighter, 77)
        self.assertEqual(sent[1:], [('rate', 3, 'defense', 0.77), ('weak', 3, 'sleep', 77, 900, 1800, 150)])
        self.assertIsNone(spirits.weak_mismatch(fighter, [2, 1, ['sleep']]))
        self.assertIsNone(spirits.weak_mismatch(self.fighter([jump]), None))
        for row in (None, [2, 0, ['sleep']], [2, 1, []]):  # None: a plugin from before them
            self.assertTrue(spirits.weak_mismatch(fighter, row))
        self.assertTrue(spirits.weak_mismatch(self.fighter([jump]), [2, 1, []]), 'left from the match before')
        self.assertTrue(spirits.problems({'fighters': [self.fighter([glass, glass])]}))

    def test_a_battle_has_its_own_numbers_for_the_types(self):
        fighter = lambda kind: {'spirit': {'id': first('primary', type=kind), 'level': 50, 'supports': []}}  # noqa: E731
        self.assertEqual([spirits.held(fighter(kind))[2] for kind in (0, 1, 2, 3)], [0, 1, 3, 2])
        match = {'fighters': [fighter(1), {'spirit': None}, fighter(2)]}
        read = lambda *kinds: {'fighters': [{'spirits': [i, 0, 0, kind, 0, []]} for i, kind in enumerate(kinds)]}  # noqa: E731
        self.assertEqual([spirits.types_turned(match, r) for r in (read(1, 0, 2), read(1, 0, 3), None)], [True, False, False])

    def test_what_the_game_holds_is_compared(self):
        fighter = self.fighter([first('support', 'jump_plus')])
        attack, defense, kind, *effects = spirits.held(fighter)
        row = [0, attack, defense, kind, 0, [e for e in effects if e]]
        self.assertIsNone(spirits.mismatch(fighter, row))
        self.assertTrue(spirits.mismatch(fighter, [0, attack + 1, *row[2:]]))
        self.assertTrue(spirits.mismatch(fighter, [*row[:4], 1, row[5]]))  # an amiibo plays differently
        self.assertTrue(spirits.mismatch(fighter, None))
        self.assertTrue(spirits.mismatch({}, row))
        self.assertIsNone(spirits.mismatch({}, [0, 0, 0, 0, 0, []]))


class StartPercent(unittest.TestCase):
    def test_it_is_not_damage_taken(self):
        tracker = match_trace.Tracker({'fighters': [{'character': 0, 'team': 0, 'start_percent': 30}, {'character': 1, 'team': 1}]})
        other = {'stocks': 2, 'percent': 0.0}
        for frame, (stocks, percent) in enumerate([(2, 30.0), (2, 42.0), (1, 0.0), (1, 30.0), (1, 35.0)]):
            tracker.add(frame, [{'stocks': stocks, 'percent': percent, 'hitBy': 1}, other])
        self.assertEqual((tracker.lines[0]['damage_taken'], tracker.lines[1]['damage_dealt']), (17, 17))


if __name__ == '__main__':
    unittest.main()
