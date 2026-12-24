import http.client
import ipaddress
import json
import os
import re
import tempfile
import threading
import unittest
import unittest.mock
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from unittest import mock

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')  # numpy takes every core otherwise, and trait matches can't start beside it
import numpy as np
import spirit_tests as st
import spirit_points
import spirit_runs
import spirit_stats
import spirit_weeding
import trait_page


class LocalSource(urllib.request.HTTPHandler):
    def http_open(self, request):
        return self.do_open(lambda host, timeout: http.client.HTTPConnection(host, timeout=timeout, source_address=('127.0.0.1', 0)), request)


class TraitPageTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        patch = mock.patch.object(st, 'ROOT', self.root)
        patch.start()
        self.addCleanup(patch.stop)
        with mock.patch.object(spirit_runs, 'FEWER', (0,)):  # the lines below begin with 4 stocks each
            plan = spirit_runs.make_plan(3, 1)
        (self.root / 'round-1').mkdir()
        (self.root / 'round-1' / 'plan.json').write_text(json.dumps(plan))
        line = lambda i: {'damage_dealt': 100.0 + i, 'damage_taken': 50.0, 'kos': i, 'stocks_lost': 4 if i < 5 else 2, 'stocks_remaining': 0 if i < 5 else 2}  # noqa: E731
        self.result = {'id': 0, 'winner': 1, 'stocksLeft': [0, 2], 'reason': 'stocks', 'frames': 6000, 'seconds': 200, 'at': 1, 'lines': [line(i) for i in range(6)]}
        spirit_runs.keep(self.root / 'round-1', self.result)
        spirit_runs.keep(self.root / 'round-1', {'id': 1, 'winner': None, 'problem': 'crash'})
        st.jobs.write_json(st.switch_file(), {'on': True, 'image': 'game.nsp'})
        st.jobs.write_json(st.state_file(), {'doing': 'Playing', 'game': ['round-1', 2], 'since': 5, 'rate': 12.5})
        self.server = trait_page.serve(trait_page.Page(self.root), 0)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, path, body=None, **headers):
        request = urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}{path}', body, headers)
        with urllib.request.urlopen(request, timeout=10) as reply:
            return reply.read()

    def test_it_shows_the_run(self):
        data = json.loads(self.ask('/data'))
        self.assertEqual((data['count'], data['rate'], data['newest'][0]['left'], len(data['now']['fighters'])), (1, 12.5, [0, 2], 6))
        self.assertEqual(len(data['tables']), 14)
        for kind, table in data['tables'].items():
            self.assertTrue(table['rows'], kind)
            self.assertTrue(all(len(row) == len(table['columns']) for row in table['rows']), kind)
        fighters = {row[0]: row[1:] for row in data['tables']['Fighters']['rows']}
        last = fighters[data['newest'][0]['fighters'][5]['name']]
        self.assertEqual((last[2], last[3], last[5:12]), (1, 100, [2.0, 63.0, 105.0, 50.0, 5.0, 2.0, 1.0]))  # won, and first of six
        self.assertNotIn('tables', json.loads(self.ask('/data?1')))
        spirit_runs.keep(self.root / 'round-1', {**self.result, 'id': 2})
        self.assertEqual(json.loads(self.ask('/data?1'))['count'], 2)
        self.assertEqual(len(json.loads(self.ask('/match?round-1/2'))['fighters']), 6)
        self.assertNotIn('spirit', self.ask('/').decode().lower().replace('spirit train', '').replace('spirit-train', ''))  # that is a stage

    def test_other_devices_can_only_look(self):
        page = trait_page.Page(self.root)
        network = trait_page.Network(page, 0)
        with mock.patch.object(trait_page, 'home_address', lambda: ipaddress.ip_interface('127.0.0.2/8')):
            network.look()
        self.assertIsNone(network.server)  # off until it is turned on
        st.jobs.write_json(st.switch_file(), {**st.switch(), 'network': True})
        with mock.patch.object(trait_page, 'home_address', lambda: ipaddress.ip_interface('127.0.0.2/8')), mock.patch.object(trait_page.tests, 'turn_off') as off:
            network.look()
            self.assertEqual(page.network, f'http://127.0.0.2:{network.server.server_port}')
            self.server = network.server
            url = f'{page.network}/'
            ask = lambda path='', body=None, **headers: json.loads(urllib.request.urlopen(urllib.request.Request(url + path, body, headers), timeout=10).read())  # noqa: E731
            data = ask('data')
            self.assertEqual((data['mine'], data['count'], 'network' in data), (False, 1, False))
            self.assertEqual(len(ask('match?round-1/0')['fighters']), 6)
            for path, body, headers in (('switch', b'{"on":false}', {'X-Trait-Tests': '1'}), ('switch', b'{"on":false}', {'X-Trait-Tests': '1', 'Host': f'localhost:{network.server.server_port}'}),
                                        ('data', None, {'Host': 'example.com'}), ('data', None, {'Origin': 'http://example.com'})):
                with self.assertRaises(urllib.error.HTTPError) as refused:
                    ask(path, body, **headers)
                self.assertEqual(refused.exception.code, 403)
            off.assert_not_called()
        with mock.patch.object(trait_page, 'home_address', lambda: None):  # the wifi is gone, or no longer private
            network.look()
        self.assertEqual((page.network, network.server), (None, None))
        with self.assertRaises(urllib.error.URLError):
            urllib.request.urlopen(url, timeout=3)
        with mock.patch.object(trait_page, 'home_address', lambda: ipaddress.ip_interface('192.168.77.1/24')):
            network.look()  # an address this PC doesn't have yet
        self.assertEqual((page.network, network.server), (None, None))

    def test_a_device_from_another_network_is_refused(self):
        server = trait_page.serve(trait_page.Page(self.root), 0, ipaddress.ip_interface('127.0.0.2/32'))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with self.assertRaises(urllib.error.HTTPError):  # it comes from 127.0.0.1
            urllib.request.build_opener(LocalSource).open(f'http://127.0.0.2:{server.server_port}/data', timeout=5)

    def test_the_further_columns(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        event = lambda frame, victim, killer, percent, zone='left', **more: {'frame': frame, 'victim': victim, 'killer': killer, 'percent': percent, 'blastZone': zone, 'teamKill': False, 'sd': False, **more}  # noqa: E731
        result = {**self.result, 'frames': 6000, 'pickups': [[9, 5, 6]], 'events': [event(600, 0, 1, 40, 'top', teamKill=True), event(1200, 0, 5, 100), event(1800, 0, 5, 60)]}
        first, *_, last = trait_page.extras(match, result)
        self.assertEqual([first[k] for k in ('alive', 'out_at', 'outs', 'top', 'side', 'first_fall', 'first_ko')], [30, 200, 3, 1, 2, True, False])
        self.assertEqual([last[k] for k in ('alive', 'takes_at', 'takes', 'items', 'first_ko', 'healed')], [100, 160, 2, 1, True, 0])

    def test_every_tab_heading_and_word_has_a_tip(self):
        tables, tips = json.loads(self.ask('/data'))['tables'], trait_page.trait_tips
        self.assertEqual(set(tables), set(tips.TABS))
        for kind, table in tables.items():
            self.assertEqual(len(table['tips']), len(table['columns']), kind)
            for tip in table['tips']:
                self.assertTrue(10 < len(tip) <= 220 and '{' not in tip, tip)
        named = {r[0] for r in tables['Downsides']['rows']} - set(spirit_runs.NEGATIVE.values())  # the payments
        self.assertLessEqual(named | set(trait_page.WITHOUT) | {'Costs', 'Gives'}, set(tips.WORDS))

    def test_a_trait_says_everything_that_is_known(self):
        facts, about, spirits = trait_page.trait_tips.trait_facts, trait_page.ABOUT['Traits'], spirit_runs.spirits
        for n in spirit_runs.offered():  # its numbers, or that one isn't known, or nothing to add to the site's words
            effect = spirits.SPIRITS[n]['effect']
            self.assertTrue(effect in facts.FACTS or effect in facts.UNKNOWN or effect.startswith('bringing_') or effect in ('none', 'just_shield_reflect', 'one_more_final_must', 'bury_invalid', 'jump_plus'), effect)
        self.assertEqual({spirit_points.ON_SITE.get(n, n) for n in spirit_runs.NEGATIVE} - {*facts.NEGATIVE}, set())
        text = lambda name: ' '.join(about[name]['says'])  # noqa: E731
        self.assertIn('at level 50', text('Careful Survivor (1460)'))
        self.assertIn('Well Grounded: Electric attacks do 40% less damage to it.', text('Weatherproof (11002)'))
        self.assertIn('only when its team has food', text('Eats for Two (378)'))
        self.assertLess(max(len(' '.join(tip['says'])) for tip in about.values()), 520)  # it fits on a phone

    def test_the_tips_have_the_games_own_numbers(self):
        doc = (Path(__file__).resolve().parents[2] / 'docs' / 'ultimate-spirits.md').read_text(encoding='utf8').split('### What each further copy adds')[1].split('## Downsides')[0]
        table, facts, spirits = defaultdict(set), trait_page.trait_tips.trait_facts, spirit_runs.spirits
        for line in doc.splitlines():
            if line.startswith('| ') and len(cells := [c.strip() for c in line.split('|')]) > 4 and cells[3][:1] in '×0123456789' and cells[3] != '1':
                table[cells[1]].add((cells[3], 'defense' in cells[2], ',' in cells[2]))

        def shown(number, defense, also=False):  # the ways a tip can say it
            if number.endswith('%'):
                return {number[:-1]}
            times = float(number[1:])
            less = {f'{100 * abs(1 - 1 / times):.0f}'} if defense else set()
            return less if defense and not also else less | {f'{100 * abs(times - 1):.0f}', *({'twice'} if times == 2 else {'three times'} if times == 3 else {'half'} if times == 0.5 else ())}

        missing = []
        for key in {spirits.SPIRITS[n]['effect'] for n in spirit_runs.offered()}:
            name, text = spirits.EFFECTS[key]['name'], ' '.join(facts.FACTS.get(key, ()))
            if key.startswith('personal') or name not in table:
                continue
            own = set().union(*(shown(*cell) for cell in table[name]), re.findall(r'(\d+)%', facts.NUMBERS.get(key, {'text': ''})['text']))
            self.assertLessEqual(set(re.findall(r'(\d+)% ', text)) - {'0'}, own, name)  # nothing but the game's numbers
            missing += [(name, number) for number, defense, also in table[name] if number not in facts.LEFT_OUT.get(key, ()) and not any(f'{way}%' in text or way in text and not way.isdigit() for way in shown(number, defense, also))]
        self.assertEqual(missing, [])  # and none left out by mistake

    def test_no_name_of_the_game_stands_alone(self):
        names = {e['name'] for e in spirit_runs.spirits.EFFECTS.values() if e['name']}
        for name, tip in trait_page.ABOUT['Traits'].items():
            self.assertFalse(names & {line.strip('. ') for line in tip['says']}, name)
        self.assertEqual(trait_page.ABOUT['Traits']['Walking Fortress (330)']['says'][1], 'Does 15% more damage and takes 44% less, but walks and runs 30% slower.')

    def test_how_often_a_trait_had_what_it_needs(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        for f in match['fighters']:
            f['spirit'] = {'id': next(iter(spirit_stats.MAIN)), 'level': 1, 'supports': [378]}
        match['item_owners'] = {'12': 0}
        counts = trait_page.Counts()
        counts.add(match, {**self.result, 'frames': 6000})
        self.assertEqual(counts.tables()['Traits']['needs']['Eats for Two (378)'], 'It could work for 50% of the 6 fighters who had it.')

    def test_every_name_says_what_it_is(self):
        tables, words = json.loads(self.ask('/data'))['tables'], trait_page.trait_tips.WORDS
        for kind in ('Traits', 'Items', 'Pokémon', 'Assist Trophies', 'Stages', 'Downsides', *(['Values'] if 'Values' in tables else [])):
            about = trait_page.ABOUT.get(kind) or trait_page.ABOUT['Traits']
            self.assertEqual([r[0] for r in tables[kind]['rows'] if r[0] not in about and r[0] not in words], [], kind)
        self.assertEqual([p for p in trait_page.PICTURES if not (trait_page.trait_tips.ART / p).is_file()], [])
        self.assertEqual(self.ask('/art/items/hammer-s.webp')[8:12], b'WEBP')
        for wrong in ('/art/items/hammer.webp', '/art/../../../package.json', '/art/fighters/mario-s.webp'):
            with self.assertRaises(urllib.error.HTTPError):
                self.ask(wrong)

    def test_the_downsides_get_prices_of_their_own(self):
        games = [g['match'] for g in spirit_runs.make_plan(150, 2)['matches']]
        beta = spirit_stats.truth(np.random.default_rng(1))
        beta[1] = 0.6
        margin = spirit_stats.play(games, beta, np.random.default_rng(1))
        line = {'damage_dealt': 100, 'damage_taken': 90, 'stocks_lost': 3}
        played = [(m, {'winner': int(d < 0), 'stocksLeft': [max(0, d), max(0, -d)], 'reason': 'stocks', 'lines': [line] * 6}) for m, d in zip(games, margin)]
        one, early, table = (trait_page.downsides(played[:n]) for n in (1, spirit_stats.LEAST, 150))
        self.assertEqual([len(t['rows']) for t in (one, table)], [9 + len(spirit_runs.NEGATIVE)] * 2)
        self.assertTrue(all(len(r) == len(t['columns']) for t in (one, early, table) for r in t['rows']))
        dealt = table['columns'].index('Damage dealt')
        self.assertTrue(all((r[dealt] == 100) == bool(r[3]) and r[9] is None for r in one['rows']))  # plain numbers from the first match
        self.assertTrue(all(r[9] is not None and r[8] == 'very rough' for r in early['rows'] if r[3]))
        self.assertEqual([r[0] for r in one['rows']], [r[0] for r in table['rows']])  # no row comes or goes
        names = [r[0] for r in table['rows']]
        self.assertEqual(names[5:9], ['CPU level 9 to 8', 'CPU level 8 to 7', 'CPU level 7 to 6', 'CPU level 6 to 5'])
        self.assertEqual(names[9:], sorted(spirit_runs.NEGATIVE.values()))
        costs = {r['name']: r['stocks'][0] for r in spirit_stats.given_up(played, rough=True)[0]}
        self.assertAlmostEqual(sum(costs[name] for name in names[5:9]), 4 * costs[names[0]], delta=1)  # four steps from 9 to 5, from a calculation of their own: 0.3 apart over eight tries, give or take 0.3
        self.assertTrue(all((r[8] == 'very rough') == (r[3] < spirit_stats.THIN) for r in table['rows']))
        self.assertAlmostEqual(table['rows'][0][1], table['rows'][0][6] - table['rows'][0][7], delta=0.011)
        json.dumps([one, early, table], allow_nan=False)

    def test_every_cpu_level_is_held_against_level_9(self):
        has, level = spirit_stats.gives_up(), lambda n: {'level': n}
        self.assertEqual([has['CPU level 7 to 6'](level(n)) for n in (6, 7, 9)], [True, None, False])
        self.assertEqual([has['A CPU level below 5'](level(n)) for n in (4, 5, 9)], [True, None, False])

    def test_the_points_are_on_the_page_and_in_a_file(self):
        page = trait_page.Page(self.root)
        data = page.get()
        fair = sum(spirit_runs.fair(r) for _, r in page.games.values())
        kept = json.loads((self.root / 'points.json').read_text(encoding='utf8'))
        self.assertEqual(kept['matches'], fair)
        self.assertIn('10 points are one stock', data['balance'])
        self.assertEqual(next(iter(data['tables'])), 'Values')
        table = data['tables']['Values']
        shown = {r[0]: dict(zip(table['columns'], r)) for r in table['rows']}
        self.assertEqual(len(shown), len(page.points))
        self.assertEqual(shown['Starting at 10%']['Began at'], -1)  # below 0: it gives points
        self.assertAlmostEqual(shown['Lead Shoes (204)']['Points now'], -page.points[10001]['exact'], delta=0.051)
        self.assertLessEqual({n for n in shown if n.startswith(('A CPU level', 'Starting at', 'Bad With Elements'))}, {*table['negative']})
        for row in shown.values():
            self.assertEqual(row['Won %'] is None, not row['Fighters'], row)
        self.assertTrue(any('Last match' in r and r['Last match'] for r in shown.values()))  # what the only match changed
        json.dumps(data, allow_nan=False)

    def test_a_value_crosses_0_and_then_changes_sides(self):
        row = lambda exact, kind: {'kind': kind, 'start': 2.0, 'exact': exact, 'points': 0, 'turned': kind != 'payment' and exact + 1.96 < 0, 'error': 1.0, 'known': 0.5, 'mark': None}  # noqa: E731
        points = {10001: row(-1.5, 'negative'), 10002: row(-3.0, 'negative'), 82: row(-3.0, 'extra'), 113: row(-0.5, 'extra'), next(iter(spirit_stats.MAIN)): row(-3.0, 'main')}
        table = trait_page.values(points, {**points, 82: row(-2.5, 'extra')}, {})
        got = [[r[3], r[4], r[6], r[8], r[9]] for r in table['rows']]
        self.assertEqual({tuple(r[1:3]) for r in table['rows']}, {(None, None)})
        raw = trait_page.values({10001: points[10001]}, None, {}, raw={table['rows'][0][0]: [-0.4, '-1.0 to 0.2']})
        self.assertEqual(raw['rows'][0][1:3], [-0.4, '-1.0 to 0.2'])  # as on the tab Traits
        self.assertEqual(got[0], [1.5, 'Gives 0.5 to costs 3.5', 0.0, -2.0, '50% measured, may help'])
        self.assertEqual(got[1], [3.0, 'Costs 1.0 to 5.0', 0.0, -2.0, '50% measured, changed sides'])
        self.assertEqual(got[2], [-3.0, 'Gives 1.0 to 5.0', -0.5, 2.0, '50% measured, changed sides'])
        self.assertEqual([got[3][-1], got[4][0], got[4][-1]], ['50% measured, may hurt', -3.0, '50% measured, changed sides'])  # a main trait too
        self.assertEqual([r[0] in table['negative'] for r in table['rows']], [True, False, True, False, True])
        paid = trait_page.values({'Starting at 10%': row(-3.0, 'payment')}, None, {})['rows'][0]
        self.assertEqual([paid[3], paid[4], paid[9]], [0, 'Gives 0.0 to 0.0', '50% measured, may help'])  # a way to pay never costs

    def test_a_control_has_a_row_and_the_others_are_held_against_it(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        team = {'spirit': None}, {'spirit': {'id': next(iter(spirit_stats.MAIN)), 'level': 1, 'supports': []}}
        match['fighters'] = [{**f, **team[i % 2]} for i, f in enumerate(match['fighters'])]
        own = spirit_runs.SUMMONS['pokemon'][0]
        match['summons']['pokemon'], match['item_owners'] = {'0': [own], '1': []}, {'12': 0, '27': 0, '29': 1}
        counts, name = trait_page.Counts(), spirit_runs.SUMMON_NAMES[own]['name']
        for times in range(1, trait_page.SOME + 1):
            counts.add(match, {**self.result, 'frames': 6000})
            tables = counts.tables()
            rows = {kind: {r[0]: dict(zip(t['columns'], r)) for r in t['rows']} for kind, t in tables.items()}
            self.assertEqual((rows['Pokémon']['No Pokémon']['Teams'], rows['Items']['No item']['Teams'], rows['Assist Trophies']['No Assist Trophy']['Teams']), (times, times, 0))
            self.assertEqual((rows['Traits']['No main trait']['Fighters'], rows['Traits']['No extra trait']['Fighters']), (3 * times, 3 * times))
            self.assertEqual(rows['Pokémon'][name][trait_page.trait_tips.GAINED], -4.0 if times == trait_page.SOME else None)  # lost by 2, the control won by 2
        self.assertEqual(rows['Pokémon'][name][trait_page.trait_tips.GAINED_RANGE], '-4.0 to -4.0')
        self.assertEqual(rows['Pokémon']['No Pokémon'][trait_page.trait_tips.GAINED], 0.0)
        self.assertTrue(all(len(r) == len(t['columns']) for t in tables.values() for r in t['rows']))

    def test_a_trait_no_longer_dealt_has_no_row_until_it_is_again(self):
        match, old = spirit_runs.make_plan(1, 1)['matches'][0]['match'], 787
        self.assertEqual(trait_page.deck(old), trait_page.GONE)
        for f in match['fighters']:
            f['spirit'] = {'id': old, 'level': 1, 'supports': []}
        counts = trait_page.Counts()
        counts.add(match, {**self.result, 'frames': 6000})
        rows = lambda: {r[0]: r for r in counts.tables()['Traits']['rows']}  # noqa: E731
        self.assertNotIn(spirit_runs.trait(old), rows())
        self.assertEqual(sum(r[3] for r in counts.tables()['Fighters']['rows']), 6)  # the match still counts everywhere else
        with unittest.mock.patch.object(spirit_runs, 'offered', return_value=spirit_runs.offered() | {old}):
            self.assertEqual(rows()[spirit_runs.trait(old)][4], 6)

    def test_the_three_elements_are_one_row(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        spirit = {'id': next(iter(spirit_stats.MAIN)), 'level': 1}
        for i, f in enumerate(match['fighters']):
            f['spirit'] = {**spirit, 'supports': [[112], [112, 94, 65], [94, 65], [], [], []][i]}
        counts = trait_page.Counts()
        counts.add(match, {**self.result, 'frames': 6000})
        counts.add({k: v for k, v in match.items() if k != 'deck'}, {**self.result, 'frames': 6000})  # from before it began again
        rows = {r[0]: r for r in counts.tables()['Traits']['rows'] if r[3] == 'Negative'}
        self.assertEqual(rows['Bad With Elements (10011)'][4], 1)  # the fighter with all three
        self.assertEqual(len(rows), len(spirit_runs.NEGATIVE))  # the others are there from the start, and no row for one element

    def test_what_a_team_has_counts_once(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        counts = trait_page.Counts()
        counts.add(match, {**self.result, 'frames': 6000})
        tables = counts.tables()
        for kind in trait_page.OF_A_TEAM:
            self.assertEqual(tables[kind]['columns'][3], 'Teams')
            self.assertEqual({r[3] for r in tables[kind]['rows']}, {0, 1})
        dealt = tables['Pokémon']['columns'].index('Damage dealt')
        self.assertEqual({r[dealt] for r in tables['Pokémon']['rows'] if r[3]}, {sum(line['damage_dealt'] for f, line in zip(match['fighters'], self.result['lines']) if f['team'] == t) for t in (0, 1)})
        three = trait_page.Counts()  # three teammates at one trait level: three fighters, one result
        for f in match['fighters']:
            f['level'] = 9
        three.add(match, self.result)
        row = next(r for r in three.tables()['CPU level']['rows'] if r[0] == 9)
        self.assertEqual((row[3], row[5]), (6, '9 to 91'))

    def test_a_number_it_does_not_know_or_a_broken_match_does_not_take_the_page_away(self):
        path = self.root / 'round-1' / 'plan.json'
        plan = json.loads(path.read_text())
        plan['matches'][0]['match']['fighters'][0]['spirit'] = {'id': next(iter(spirit_stats.MAIN)), 'level': 5, 'supports': [91235]}
        path.write_text(json.dumps(plan))
        data = trait_page.Page(self.root).get()
        self.assertEqual((data['count'], data['unread']), (1, 0))
        self.assertIn('Unknown (91235)', data['newest'][0]['fighters'][0]['traits'])
        with mock.patch.object(trait_page.Counts, 'add', side_effect=KeyError(5)):
            data = trait_page.Page(self.root).get()
        self.assertEqual((data['count'], data['unread']), (0, 1))

    def test_an_error_is_told(self):
        with mock.patch.object(trait_page.Page, 'get', side_effect=KeyError(10314)), self.assertRaises(urllib.error.HTTPError) as failed:
            self.ask('/data?-1')
        self.assertIn('10314', json.loads(failed.exception.read())['failed'])

    def test_new_code_is_taken_only_when_it_works(self):
        page, did = trait_page.Page(self.root), []
        new = lambda **more: trait_page.Renewal(page, lambda: did.append('stop'), lambda: did.append('again'), **more)  # noqa: E731
        with mock.patch.object(trait_page, 'SETTLES', 0), mock.patch.object(trait_page.time, 'sleep'), mock.patch.object(trait_page.tests.jobs, 'start') as start:
            self.assertFalse(new().look())  # nothing changed
            with mock.patch.object(trait_page.Renewal, 'trial', return_value='KeyError'):
                self.assertFalse(new(made={}).look())
            self.assertEqual((did, start.called), ([], False))
            with mock.patch.object(trait_page.Renewal, 'trial', return_value=None):
                with mock.patch.object(trait_page, 'answers', return_value=False):
                    self.assertFalse(new(made={}).look())  # tried, and the old page came back
                self.assertEqual(did, ['stop', 'again'])
                with mock.patch.object(trait_page, 'answers', return_value=True):
                    self.assertTrue(new(made={}).look())

    def test_with_and_without_a_downside(self):
        match = spirit_runs.make_plan(1, 1)['matches'][0]['match']
        for i, f in enumerate(match['fighters']):
            f.update(level=9 - (i == 0), start_percent=0, launched=0, spirit=None)
            f.pop('stocks', None)
        lines = [{'damage_dealt': 10 * i, 'damage_taken': 5, 'stocks_lost': i} for i in range(6)]
        rows = trait_page.with_and_without([(match, {'winner': 0, 'stocksLeft': [3, 0], 'lines': lines})])
        self.assertEqual(rows['A CPU level, 9 to 5'], ([100, 40, 0, 30, 5, 5, 0, 3], {'results': 1, 'by': 3, 'square': 9}, {'results': 2, 'by': 0, 'square': 18}))
        self.assertEqual(rows['CPU level 8 to 7'], ([None, 40, None, 30, None, 5, None, 3], trait_page.sums_of_teams(), {'results': 2, 'by': 0, 'square': 18}))  # no level 7, and the base is level 9

    def test_a_fighter_that_began_with_fewer_stocks_is_placed_by_what_it_lost(self):
        line = lambda left, lost: {'stocks_remaining': left, 'stocks_lost': lost, 'kos': 0, 'damage_dealt': 5 * left}  # noqa: E731
        self.assertEqual(trait_page.places([line(2, 2), line(1, 0)], [4, 1]), {0: 2, 1: 1})

    OLD = {'build': {'plugin': '4df239e4c09c85f6'}}

    def test_a_negative_trait_is_not_mixed_with_the_main_trait_of_the_same_spirit(self):
        match = json.loads(json.dumps(spirit_runs.make_plan(1, 1)['matches'][0]['match']))
        for f, spirit in zip(match['fighters'], ({'id': 28, 'level': 5, 'supports': []}, {'id': 204, 'level': 5, 'supports': [28]}, *[None] * 4)):
            f['spirit'] = spirit
        counts = trait_page.Counts()
        counts.add(match, self.result)
        rows = [r[:5] for r in counts.tables()['Traits']['rows'] if r[0].endswith('(28)') and r[4]]
        self.assertEqual(sorted((r[3], r[4]) for r in rows), [('Main', 1), ('Negative', 1)])
        self.assertIn('Lightweight (28)', trait_page.setup(match)['fighters'][1]['traits'])

    def test_a_main_trait_counts_only_with_its_effect(self):
        skipped = lambda m: [f['spirit']['id'] for f in m['fighters'] if spirit_runs.main_effect_skipped(f['spirit'], self.OLD, m)]  # noqa: E731
        match = next(g['match'] for g in spirit_runs.make_plan(50, 1)['matches'] if skipped(g['match']))
        counts = trait_page.Counts()
        patch = mock.patch.object(spirit_runs, 'PERSONAL_WORKS', ('abcdef012345',))
        patch.start()
        self.addCleanup(patch.stop)
        number = next(n for g in spirit_runs.make_plan(50, 1)['matches'] for f in g['match']['fighters'] if spirit_runs.main_effect_skipped(f['spirit'], self.OLD, g['match']) == 'then' for n in [f['spirit']['id']])
        match = next(g['match'] for g in spirit_runs.make_plan(50, 1)['matches'] if number in skipped(g['match']))
        row = lambda: [(r[3], r[4]) for r in counts.tables()['Traits']['rows'] if r[0] == spirit_runs.trait(number)]  # noqa: E731
        counts.add(match, {**self.result, **self.OLD})
        self.assertEqual(row(), [('Main', 0)])  # it stays on the page
        self.assertIn('1 earlier fighter isn’t counted', counts.tables()['Traits']['needs'][spirit_runs.trait(number)])
        self.assertEqual(sum(r[3] for r in counts.tables()['Fighters']['rows']), 6)  # and the match counts for everything else
        counts.add(match, {**self.result, 'build': {'plugin': 'abcdef0123456789'}})
        self.assertEqual(row(), [('Main', 1)])
        never = json.loads(json.dumps(match))
        never['fighters'][0]['spirit'] = {'id': 1106, 'level': 5, 'supports': []}  # does nothing more in any match, so it has nothing to wait for
        counts.add(never, {**self.result, **self.OLD})
        self.assertIn(('Main', 1), [(r[3], r[4]) for r in counts.tables()['Traits']['rows'] if r[0] == spirit_runs.trait(1106)])

    def test_stocks_gained_is_raw(self):
        row = trait_page.sums_of_teams
        one, base, few = row(), row(), row()
        trait_page.won_by(one, [2, 4, 3])
        trait_page.won_by(base, [-1, 1, -3])
        trait_page.won_by(few, [1])
        self.assertEqual(trait_page.gained(one, base), (4.0, '1.5 to 6.5'))  # 3 less -1, with the spread of both
        self.assertEqual([trait_page.gained(one, base, True), trait_page.gained(few, base), trait_page.gained(one, few), trait_page.gained(row(), base)], [(0.0, None), (2.0, None), (None, None), (None, None)])
        self.assertEqual(trait_page.against('No item', base), 'Compared with No item: lost by 1.0.')

    def test_everything_is_held_against_its_base_case_or_the_lowest(self):
        counts = trait_page.Counts()
        for g in spirit_runs.make_plan(60, 1)['matches']:
            red = g['id'] % 7 - 3 or 1
            counts.add(g['match'], {**self.result, 'winner': int(red < 0), 'stocksLeft': [max(red, 0), max(-red, 0)]})
        tables = counts.tables()
        for kind, first in (('CPU level', 1), ('Starting percent', 0), ('Launched further', 0), ('Stocks', 4), ('Number of traits', 0), ('Trait level', '1 to 10'), ('Items', 'No item'), ('Traits', 'No main trait')):
            rows = {r[0]: dict(zip(tables[kind]['columns'], r)) for r in tables[kind]['rows']}
            base = rows[first]
            self.assertEqual((base['Stocks gained'], base['Stocks gained, could be']), (0.0, None), kind)
            for name, r in rows.items():
                if r['Stocks gained'] is not None and r.get('Deck', 'Main') == 'Main':
                    self.assertAlmostEqual(r['Stocks gained'], r['Stocks won by'] - base['Stocks won by'], delta=0.011, msg=(kind, name))
        fighters = [r for r in tables['Fighters']['rows'] if r[2]]
        self.assertTrue(all(r[1] >= 0 for r in fighters))  # nobody is below the one who did worst
        self.assertEqual(sum(row['results'] for row in counts.rows['CPU level'].values()), sum(len({f['level'] for f in g['match']['fighters'] if f['team'] == t}) for g in spirit_runs.make_plan(60, 1)['matches'] for t in (0, 1)))  # a team counts once

    def test_only_its_own_button_turns_it_off(self):
        with mock.patch.object(st, 'tend'):
            for headers in ({}, {'X-Trait-Tests': '1', 'Origin': 'http://example.com'}, {'X-Trait-Tests': '1', 'Host': 'example.com'}):
                with self.assertRaises(urllib.error.HTTPError):
                    self.ask('/switch', b'{"on":false}', **headers)
            self.assertTrue(st.switch()['on'])
            self.ask('/switch', b'{"on":false}', **{'X-Trait-Tests': '1'})
            self.assertFalse(st.switch()['on'])
            self.ask('/switch', b'{"on":true}', **{'X-Trait-Tests': '1'})
            self.assertTrue(st.switch()['on'])

    def test_a_trait_is_switched_off_and_on(self):
        ask = lambda body, **headers: json.loads(self.ask('/trait', json.dumps(body).encode(), **{'X-Trait-Tests': '1', **headers}))  # noqa: E731
        first = json.loads(self.ask('/data'))
        self.assertEqual((first['tested'], first['later']), (152, True))  # round 1 was dealt from all of them
        off = {'kind': 'main', 'number': 1460, 'on': False}
        name = spirit_runs.trait(1460)
        self.assertNotIn(name, first['off'])
        for headers in ({'X-Trait-Tests': '0'}, {'Origin': 'http://example.com'}, {'Host': 'example.com'}):  # another website can't do it
            with self.assertRaises(urllib.error.HTTPError):
                ask(off, **headers)
        self.assertEqual(ask(off), {'why': None})
        data = json.loads(self.ask('/data?1'))
        self.assertIn(name, data['off'])
        self.assertEqual(data['tested'], 151)
        self.assertNotIn(1460, spirit_runs.traits_on(self.root)['main'])  # kept in a file, so over a restart too
        self.assertIn(name, [r[0] for r in first['tables']['Traits']['rows']])  # its row and its results stay
        self.assertEqual(ask({**off, 'on': True}), {'why': None})
        self.assertNotIn(name, json.loads(self.ask('/data?1'))['off'])
        for wrong in ({**off, 'number': 1}, {**off, 'kind': 'none'}, {**off, 'on': 'yes'}):
            self.assertTrue(ask(wrong)['why'])
        for n in spirit_runs.traits_on(self.root)['main']:
            why = ask({**off, 'number': n})['why']
        self.assertIn('At least 20 main', why)
        self.assertIsNone(spirit_runs.too_few(spirit_runs.traits_on(self.root)))

    def play(self, matches, leads):
        """Results for the whole of round 2. leads: what team 0 wins by, for a match."""
        (self.root / 'round-2').mkdir(exist_ok=True)
        (self.root / 'round-2' / 'plan.json').write_text(json.dumps(matches))
        for g in matches['matches']:
            lead = leads(g['match'])
            left = [max(lead, 0), max(-lead, 0)]
            spirit_runs.keep(self.root / 'round-2', {**self.result, 'id': g['id'], 'winner': 0 if lead > 0 else 1, 'stocksLeft': left})

    def test_traits_that_lose_stocks_are_removed(self):
        weak = 485  # Spare Jump: whoever has it loses by 8
        has = lambda m: next((f['team'] for f in m['fighters'] if f['spirit'] and weak in f['spirit']['supports']), None)  # noqa: E731
        self.play(spirit_runs.make_plan(400, 3, on=spirit_runs.traits_on(self.root)), lambda m: {None: 1 if m['seed'] % 2 else -1, 0: -8, 1: 8}[has(m)])
        weeding = spirit_weeding.Weeding(self.root)
        weeding.read()
        counts, page = trait_page.Counts(), trait_page.Page(self.root)
        for match, result in spirit_runs.played(self.root):
            counts.add(match, result)
        rows = {r[0]: r for r in counts.tables()['Traits']['rows']}  # the same numbers as on the page
        for kind in ('main', 'extra'):
            for n in spirit_runs.traits_on(self.root)[kind]:
                row = rows[trait_page.NAMES[kind, n]]
                self.assertEqual((weeding.gained(kind, n), weeding.fighters[kind, n]), (row[1], row[4]), row[0])
        self.assertEqual(weeding.losers()[0][1:3], ('extra', weak))
        names = st.remove_losers(weeding)
        self.assertIn('Spare Jump', names[0])
        self.assertNotIn(weak, spirit_runs.traits_on(self.root)['extra'])
        self.assertEqual(len(spirit_runs.traits_on(self.root)['negative']), 52)
        self.assertEqual(st.remove_losers(weeding), [])
        self.assertIn('Spare Jump (485)', [r[0] for r in page.switches()['removed']])
        self.assertEqual(st.choose(self.root, 'extra', weak, True), None)  # by hand
        self.assertEqual(st.remove_losers(weeding), [])  # it stays
        self.assertIn(weak, spirit_runs.traits_on(self.root)['extra'])
        self.assertNotIn('Spare Jump (485)', [r[0] for r in page.switches()['removed']])
        self.assertEqual(st.choose(self.root, 'extra', weak, False), None)
        self.assertEqual(spirit_weeding.record(self.root)['kept'], [])

    def test_the_removal_leaves_enough_to_deal(self):
        weeding = spirit_weeding.Weeding(self.root)
        worst = [(-3.0, 'main', n, 30) for n in spirit_runs.traits_on(self.root)['main']]
        with mock.patch.object(weeding, 'read'), mock.patch.object(weeding, 'losers', return_value=worst):
            st.remove_losers(weeding)
        self.assertIsNone(spirit_runs.too_few(spirit_runs.traits_on(self.root)))
        self.assertLess(len(spirit_runs.traits_on(self.root)['main']), 23)

    def test_the_steps_get_stricter(self):
        self.assertEqual([spirit_weeding.limit(n) for n in (19, 20, 39, 40, 80, 150, 900)], [None, -1.5, -1.5, -1.0, -.5, 0, 0])

    def test_a_lock_left_behind_does_not_stop_a_switch(self):
        lock = self.root / 'traits-on.lock'
        lock.write_text('')
        os.utime(lock, (1, 1))
        self.assertIsNone(st.choose(self.root, 'main', 1460, False))
        self.assertFalse(lock.exists())

    def test_every_trait_row_has_a_switch(self):
        tables = json.loads(self.ask('/data'))['tables']
        for kind in ('Traits', 'Values', 'Downsides'):
            known = {*trait_page.WITHOUT, *trait_page.spirit_points.PAYMENTS, *trait_page.spirit_points.STEPS}
            self.assertEqual({r[0] for r in tables[kind]['rows']} - set(trait_page.SWITCHES) - known, set(), kind)

    def test_devices_on_the_network_can_switch_nothing(self):
        server = trait_page.serve(trait_page.Page(self.root), 0, ipaddress.ip_interface('127.0.0.1/8'))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        for path in ('/trait', '/switch'):
            request = urllib.request.Request(f'http://127.0.0.1:{server.server_port}{path}', b'{"kind":"main","number":1460,"on":false}', {'X-Trait-Tests': '1'})
            with self.assertRaises(urllib.error.HTTPError):
                urllib.request.urlopen(request, timeout=10)
        self.assertEqual(len(spirit_runs.traits_on(self.root)['main']), 50)


if __name__ == '__main__':
    unittest.main()
