"""Runner tests that need no emulator: python tools/runner/test_runner.py"""

import contextlib
import io
import json
import random
import re
import struct
import tempfile
import time
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import batch
import datetime
import nightly
import run_set
import service
from adapter import GameAdapter, GameFailed
from match import keep_shaders
from match_codes import POKEMON, POKEMON_CHOSEN, Match, gecko_codes, item_check_ops, pokemon_ops, setup_words

HERE = Path(__file__).parent
DESCRIPTION = json.loads((HERE / 'matches' / 'short-set.json').read_text())


class FakeAdapter(GameAdapter):
    """Plays scripted outcomes: a winner, or an exception to raise."""
    game_id = 'fake'

    def __init__(self, outcomes):
        self.outcomes, self.played = iter(outcomes), []

    def launch(self):
        return {}

    def setup_match(self, settings, folder):
        self.played.append(settings)
        self.folder = folder

    def wait_for_end(self):
        outcome = next(self.outcomes)
        if isinstance(outcome, BaseException):
            raise outcome
        recording = self.folder / 'game.rec'
        recording.write_text(json.dumps({'winnerTeam': outcome}))
        return recording

    def extract_stats(self, recording):
        return json.loads(recording.read_text())

    def verify(self, recording, settings):
        return []

    def close(self):
        pass


class MatchTests(unittest.TestCase):
    def match(self, **changes):
        return {**DESCRIPTION['match'], 'stage': 31, **changes}

    def test_setup_block(self):
        words = dict(setup_words(Match.from_dict(self.match(items=['bob-omb', 'poke-ball'], item_frequency='high', minutes=5))))
        self.assertEqual(words[0x08], 0x01000003)
        self.assertEqual(words[0x0C], 0xFF6E001F)
        self.assertEqual(words[0x10], 300)
        self.assertEqual((words[0x20], words[0x24]), (0x4, 0x40))
        self.assertEqual(words[0x60 + 0x24], 0x13010101)  # CPU Sheik with one stock, in red

    def test_one_against_one(self):
        four = self.match()['fighters']
        words = dict(setup_words(Match.from_dict(self.match(fighters=[{**four[0], 'team': 0}, {**four[1], 'team': 1}]))))
        self.assertEqual([words[0x60 + 0x24 * i] >> 16 & 0xFF for i in range(4)], [1, 1, 3, 3])  # two CPUs and two empty places
        for fighters in (four[:1], four[:3], [{**four[0], 'team': 0}, {**four[1], 'team': 0}]):
            with self.assertRaises(ValueError):
                Match.from_dict(self.match(fighters=fighters))

    def test_handicap_sets_the_knockback_ratios(self):
        fighters = [{**fighter, 'handicap': 6} for fighter in self.match()['fighters']]
        words = dict(setup_words(Match.from_dict(self.match(fighters=fighters))))
        self.assertEqual((words[0x78], words[0x7C]), (0x3F333333, 0x3FB6E979))  # 0.7 and 1.429

    def test_fighters_wear_their_teams_color(self):
        fighters = [{**fighter, 'character': character} for fighter, character in zip(self.match()['fighters'], (9, 2, 9, 16))]
        match = Match.from_dict(self.match(fighters=fighters))
        color = {0: {9: 1, 2: 1, 16: 0}, 1: {9: 0, 2: 2, 16: 4}}  # Marth's own blue is his first costume, and Samus's red is hers
        self.assertEqual([f.costume for f in match.fighters], [color[f.team][f.character] for f in match.fighters])
        self.assertEqual(Match.from_dict(self.match(fighters=[{**f, 'costume': 3} for f in fighters])).fighters[0].costume, 3)

    def test_part_steps_fall_between_whole_steps(self):
        fighters = [{**fighter, 'handicap': 5.25} for fighter in self.match()['fighters']]
        words = dict(setup_words(Match.from_dict(self.match(fighters=fighters))))
        self.assertEqual(words[0x68] >> 24, 5)
        dealt, taken = (struct.unpack('>f', struct.pack('>I', words[offset]))[0] for offset in (0x78, 0x7C))
        self.assertAlmostEqual(dealt / 0.61, (0.7 / 0.61) ** 0.25, places=5)  # about 3.5% more
        self.assertAlmostEqual(taken / 1.639, (1.429 / 1.639) ** 0.25, places=5)  # about 3.4% less
        with self.assertRaises(ValueError):
            Match.from_dict(self.match(fighters=[{**fighter, 'handicap': 9.25} for fighter in fighters]))

    def test_items_belong_to_one_team(self):
        match = Match.from_dict(self.match(items=['bob-omb', 'hammer'], item_owners={'6': 0, 'hammer': 1}))
        self.assertEqual(match.item_owners, {'bob-omb': 0, 'hammer': 1})
        ops = item_check_ops(match, 0x8026B1A4, 28)
        self.assertIn(0x2C050106, ops)  # team 1 cannot use item 6
        self.assertIn(0x2C05001C, ops)  # team 0 cannot use item 28
        blocked = len(ops) - 1
        for position, op in enumerate(ops):
            if op >> 16 == 0x4182:
                self.assertEqual(position + (op & 0xFFFF) // 4, blocked)
        for owners in ({'fan': 0}, {'hammer': 2}):
            with self.assertRaises(ValueError):
                Match.from_dict(self.match(items=['hammer'], item_owners=owners))

    def opened(self, picks, team, *draws):
        """Run the Pokémon code on a tiny PowerPC: the Pokémon that comes out for a fighter of this team (None: nobody's ball)."""
        ops, draws = pokemon_ops(picks), list(draws)
        reg, at, equal, asked, chosen = [0] * 32, 0, False, [], None
        signed = lambda value: value - 0x10000 if value & 0x8000 else value
        while at < len(ops):
            op = ops[at]
            top, d, a, low = op >> 26, op >> 21 & 31, op >> 16 & 31, op & 0xFFFF
            step = 1
            if op == 0x807F0518: reg[3] = 0 if team is None else 0x1000  # the ball's owner
            elif op == 0xA0030000: reg[0] = 4                            # a fighter
            elif op == 0x8063002C: reg[3] = 0x2000
            elif op == 0x8B83061B: reg[28] = team
            elif op == 0x4E800421:
                self.assertEqual(reg[12], 0x80380580)
                asked.append(reg[3])
                reg[3] = draws.pop(0)
                self.assertLess(reg[3], asked[-1])
            elif op == 0x7D8903A6: pass
            elif op == 0x839E002C: self.assertEqual(at, len(ops) - 1)
            elif op == 0x90010024: chosen = reg[0]
            elif top == 14: reg[d] = signed(low) + (reg[a] if a else 0)
            elif top == 15: reg[d] = low << 16
            elif top == 24: reg[a] = reg[d] | low
            elif top in (10, 11): equal = reg[a] == low
            elif top == 16: step = signed(low) // 4 if equal == (d == 12) else 1
            elif top == 18: step = (op & 0x3FFFFFC) // 4
            else: self.fail(f'{op:08X}')
            at += step
        self.assertEqual(draws, [])
        return chosen + 161

    def test_a_poke_ball_releases_its_teams_pokemon(self):
        picks = {0: [163, 184], 1: [161, 190, 177]}
        for team, team_picks in picks.items():
            for draw, pokemon in enumerate(team_picks):
                self.assertEqual(self.opened(picks, team, draw), pokemon)
        self.assertEqual(self.opened(picks, None, 0, 1), 184)  # nobody's ball: a team is drawn, then its Pokémon
        self.assertEqual(self.opened(picks, None, 1, 2), 177)
        self.assertEqual(self.opened({0: [170], 2: [171]}, 2, 0), 171)  # one each, green against red
        self.assertEqual(len(POKEMON), 29)

        match = Match.from_dict(self.match(items=['poke-ball'], item_owners={}, summons={'pokemon': {'0': [163], '1': [161]}}))
        codes = dict(gecko_codes(match))
        self.assertTrue(codes['Fantasy Smash: Team Pokemon'][0].startswith(f'C2{POKEMON_CHOSEN & 0xFFFFFF:06X} '))
        self.assertNotIn('Fantasy Smash: Team Pokemon', dict(gecko_codes(Match.from_dict(self.match()))))
        for wrong in ({'pokemon': {'0': [163]}}, {'pokemon': {'0': [163], '1': []}}, {'pokemon': {'0': [163], '1': [180]}}, {'assist': {'0': [1], '1': [2]}}):
            with self.assertRaises(ValueError):
                Match.from_dict(self.match(items=['poke-ball'], item_owners={}, summons=wrong))
        with self.assertRaises(ValueError):  # no balls to open
            Match.from_dict(self.match(items=['hammer'], item_owners={}, summons={'pokemon': {'0': [163], '1': [161]}}))

    def test_a_voted_song_is_one_of_the_stages_own(self):
        def code(song, stage=31):
            return dict(gecko_codes(Match.from_dict({**self.match(), 'stage': stage, 'song': song}))).get('Fantasy Smash: Stage Song')
        self.assertIsNone(code(None))
        main, second = code('81'), code('38')
        self.assertEqual(main[0], 'C21C24F8 00000004')
        self.assertIn('60840001 7C0802A6', main)
        self.assertIn('60840002 7C0802A6', second)
        for song, stage in (('78', 31), ('81', 2)):  # another stage's song, and a stage with only one
            with self.assertRaises(ValueError):
                code(song, stage)

    def test_codes_are_complete_lines(self):
        for seed in (None, 7):
            for _, lines in gecko_codes(Match.from_dict(self.match(seed=seed))):
                index = 0
                while index < len(lines):
                    kind, size = lines[index].split()[:2]
                    if kind.startswith('C2'):
                        self.assertTrue(lines[index + int(size, 16)].endswith('00000000'))
                        index += int(size, 16)
                    index += 1
                self.assertEqual(index, len(lines))

    def test_rejects_bad_descriptions(self):
        fighters = DESCRIPTION['match']['fighters']
        for changes in ({'stage': 21}, {'items': ['banana']}, {'fighters': fighters[:3]}, {'stocks': 0},
                        {'fighters': [{**fighters[0], 'team': 1}, *fighters[1:]]}, {'fighters': [{**fighters[0], 'level': 10}, *fighters[1:]]}):
            with self.assertRaises(ValueError):
                Match.from_dict(self.match(**changes))


class ShaderTests(unittest.TestCase):
    def test_shaders_outlive_the_settings_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            kept, game = Path(folder, 'kept'), Path(folder, 'game')
            keep_shaders(kept, game)  # the first game has none to start from
            (game / 'Shaders').mkdir(parents=True)
            (game / 'Shaders/D3D-uber-ps.cache').write_bytes(b'one')
            (game / 'GALE01.uidcache').write_bytes(b'two')
            (game / 'other.txt').write_bytes(b'no')
            keep_shaders(game, kept)
            keep_shaders(kept, Path(folder, 'next'))
            found = {path.name: path.read_bytes() for path in Path(folder, 'next').rglob('*') if path.is_file()}
            self.assertEqual(found, {'D3D-uber-ps.cache': b'one', 'GALE01.uidcache': b'two'})


class SetTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / 'set'
        self.played = []

    def play(self, outcomes):
        adapter = FakeAdapter(outcomes)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                return run_set.run_set(DESCRIPTION, self.folder, adapter)
        finally:
            self.played += [(settings['stage'], settings['seed']) for settings in adapter.played]

    def test_stops_when_decided(self):
        self.assertEqual(self.play([1, 1]), 1)
        self.assertEqual([stage for stage, _ in self.played], [31, 8])

    def test_crash_replays_only_that_game_with_a_new_seed(self):
        self.assertEqual(self.play([0, GameFailed('Dolphin exited'), 1, 0]), 0)
        self.assertEqual([stage for stage, _ in self.played], [31, 8, 8, 2])
        self.assertEqual(len({seed for _, seed in self.played}), 4)

    def test_runner_stop_keeps_finished_games(self):
        with self.assertRaises(KeyboardInterrupt):
            self.play([0, KeyboardInterrupt()])
        with (self.folder / 'set.jsonl').open('a') as log:
            log.write('{"type": "game_comp')  # power lost while writing
        self.played.clear()
        self.assertEqual(self.play([1, 1]), 1)
        self.assertEqual([stage for stage, _ in self.played], [8, 2])

    def test_gives_up_after_repeated_failures(self):
        with self.assertRaises(GameFailed):
            self.play([GameFailed('x')] * 3)

    def test_no_winner_is_replayed(self):
        self.assertEqual(self.play([None, 1, 1]), 1)
        self.assertEqual([stage for stage, _ in self.played], [31, 31, 8])


class FakeApi:
    """The parts of the runner API the service relies on."""

    def __init__(self):
        self.games, self.idle, self.uploads = [], False, []

    def post(self, path, body=None, raw=None, headers=None):
        if path.endswith('/claim'):
            if self.idle:
                return {'kind': 'idle'}
            fighter = {'characterInternalId': 2, 'level': 5, 'effectiveLevel': 6, 'handicap': 6}
            return {'kind': 'league_set', 'job': {'id': 'j'}, 'set': {'id': 's', 'gamesPlayed': list(self.games)},
                    'rules': {'stocks': 4, 'timerMinutes': 8, 'teamAttack': True, 'itemFrequency': 'medium'},
                    'ports': {str(port): {**fighter, 'characterInternalId': port, 'team': 'home' if port < 3 else 'away'} for port in (4, 3, 2, 1)},
                    'stagePoolByGame': {'1': ['a'], '2': ['b'], '3': ['a']}, 'rngDelayFrames': 12,
                    'stages': [{'id': 'a', 'internal_id': 31}, {'id': 'b', 'internal_id': 8}], 'items': [{'slug': 'bob-omb', 'internal_id': 6, 'owner': 'away'}]}
        if path.endswith('/replay'):
            self.games.append(len(self.games) + 1)
            self.uploads.append(headers['x-stage-id'])
            self.idle = len(self.games) == 2
            return {'score': [len(self.games), 0]}
        return {'ok': True}


class ServiceTests(unittest.TestCase):
    def test_plays_a_claimed_set_and_replays_a_crashed_game(self):
        api, adapter = FakeApi(), FakeAdapter([0, GameFailed('Dolphin exited'), 0])
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()), mock.patch.object(service.time, 'sleep'):
            runner = service.Runner(api, adapter, folder)
            while runner.play_next():
                pass
            log = [json.loads(line) for line in (Path(folder) / 'games.jsonl').read_text().splitlines()]
        self.assertEqual([settings['stage'] for settings in adapter.played], [31, 8, 8])
        self.assertEqual(api.uploads, ['a', 'b'])
        self.assertEqual(['error' in entry for entry in log], [False, True, False])
        fighters = adapter.played[0]['fighters']
        self.assertEqual([(f['character'], f['level'], f['handicap'], f['team']) for f in fighters], [(1, 6, 6, 0), (2, 6, 6, 0), (3, 6, 6, 1), (4, 6, 6, 1)])
        match = Match.from_dict(adapter.played[0])
        self.assertEqual((match.items, match.item_owners), (['bob-omb'], {'bob-omb': 1}))

    def test_what_a_fighter_gave_up_reaches_the_game(self):
        job = FakeApi().post('/claim')
        job['ports']['2'].update({'startPercent': 30, 'launched': 20, 'stocks': 2})
        first, second = service.game_settings(job, 1)[0]['fighters'][:2]
        self.assertEqual([second[k] for k in ('start_percent', 'launched', 'stocks')], [30, 20, 2])
        self.assertFalse({'start_percent', 'launched', 'stocks'} & set(first))

    def test_the_final_smash_meter_reaches_the_game_only_when_the_match_has_it(self):
        job = FakeApi().post('/claim')
        self.assertNotIn('final_smash_meter', service.game_settings(job, 1)[0])
        job['rules'] = {**job['rules'], 'finalSmashMeter': True}
        self.assertIs(service.game_settings(job, 1)[0]['final_smash_meter'], True)

    def test_the_drawn_song_is_played_and_reported(self):
        class Songs(FakeApi):
            def __init__(self):
                super().__init__()
                self.songs = []

            def post(self, path, body=None, raw=None, headers=None):
                if path.endswith('/replay'):
                    self.songs.append(headers.get('x-song-id'))
                reply = super().post(path, body=body, raw=raw, headers=headers)
                if path.endswith('/claim') and 'job' in reply:
                    reply['songsByGame'] = {'1': {'a': {'id': 'song', 'internalId': '38', 'name': 'Multi-Man Melee'}}}
                return reply
        for able, reported in ((True, ['song', None]), (False, [None, None])):
            with mock.patch.object(FakeAdapter, 'played_song', lambda self, recording, settings, able=able: settings.get('song') if able else None):
                api = Songs()
                played = self.play(api, 2)
            self.assertEqual([settings.get('song') for settings in played], ['38', None])
            self.assertEqual(api.songs, reported)

    def play(self, api, games):
        adapter = FakeAdapter([0] * games)
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()), mock.patch.object(service.time, 'sleep'):
            runner = service.Runner(api, adapter, folder)
            while runner.play_next():
                pass
        return adapter.played

    def test_problems_reach_the_site_but_never_stop_a_match(self):
        class Wrong(FakeAdapter):
            def verify(self, recording, settings):
                return ['stocks: 3 instead of 4']

        class Reports(FakeApi):
            def __init__(self):
                super().__init__()
                self.reports = []

            def post(self, path, body=None, **options):
                if path.endswith('/events') and body['type'] != 'game_started':
                    self.reports.append((body['type'], body['data']['game']))
                    raise urllib.error.URLError('refused')
                return super().post(path, body=body, **options)
        api = Reports()
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()), mock.patch.object(service.time, 'sleep'):
            runner = service.Runner(api, Wrong([0, GameFailed('Dolphin exited'), 0]), folder)
            while runner.play_next():
                pass
        self.assertEqual(api.reports, [('wrong_settings', 1), ('game_failed', 2), ('wrong_settings', 2)])
        self.assertEqual(api.uploads, ['a', 'b'])

    def test_live_stats_never_hold_up_or_fail_a_match(self):
        class Live(FakeAdapter):
            def follow(self, folder):
                yield {'done': False, 'lines': [], 'events': []}
                raise ValueError('half a line')

        class Site(FakeApi):
            def __init__(self, error):
                super().__init__()
                self.error, self.live = error, []

            def post(self, path, body=None, timeout=None, **options):
                if path.endswith('/live'):
                    self.live.append(body)
                    if self.error:
                        raise self.error
                    return {'ok': True}
                return super().post(path, body=body, **options)
        for error in (None, OSError('no network'), service.ApiError(404, 'an older site'), service.ApiError(500, 'down')):
            with self.subTest(error), tempfile.TemporaryDirectory() as folder:
                api = Site(error)
                runner = service.Runner(api, Live([1, 1]), folder)
                with contextlib.redirect_stdout(io.StringIO()):
                    runner.play_next()
                    time.sleep(0.2)
                self.assertEqual(runner.failures, 0)
                self.assertEqual(api.live[0], {'game': 1, 'done': False, 'lines': [], 'events': []})

    def test_a_finished_game_survives_the_pc_dying_before_its_upload(self):
        class PowerCut(BaseException):
            pass

        class Adapter(FakeAdapter):
            def finished_recording(self, folder):
                return next(Path(folder).glob('*'), None)
        api, adapter = FakeApi(), Adapter([0, 0])
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()):
            with mock.patch.object(service.Runner, 'upload', side_effect=PowerCut), self.assertRaises(PowerCut):
                service.Runner(api, adapter, folder).play_next()
            runner = service.Runner(api, adapter, folder)
            while runner.play_next():
                pass
            log = [json.loads(line) for line in (Path(folder) / 'games.jsonl').read_text().splitlines()]
            self.assertFalse((Path(folder) / 'unsent.json').exists())
        self.assertEqual(len(adapter.played), 2)  # one per game, so the first was not played again
        self.assertEqual([entry.get('recovered') for entry in log], [True, None])
        self.assertEqual(len(api.uploads), 2)

    def test_the_melee_adapter_tells_finished_recordings_from_cut_off_ones(self):
        from melee_adapter import MeleeAdapter
        adapter = MeleeAdapter('emulator.exe', 'disc.iso')
        with tempfile.TemporaryDirectory() as folder:
            self.assertIsNone(adapter.finished_recording(folder))
            self.assertIsNone(adapter.finished_recording(Path(folder) / 'missing'))
            (Path(folder) / 'Game_1.slp').write_bytes(b'{U\x03raw[$U#l\x00\x00\x00\x00' + bytes(400))
            self.assertIsNone(adapter.finished_recording(folder))

    def test_an_outage_never_replays_a_finished_game(self):
        refused = urllib.error.URLError('refused')

        class Flaky(FakeApi):
            """Every kind of request fails a few times first."""
            troubles = {'/claim': [refused, service.ApiError(503, 'restarting')], '/events': [refused], '/replay': [refused, TimeoutError(), service.ApiError(502, 'bad gateway')]}

            def post(self, path, **options):
                trouble = self.troubles['/' + path.rsplit('/', 1)[1]]
                if trouble:
                    raise trouble.pop(0)
                return super().post(path, **options)
        api = Flaky()
        self.assertEqual(len(self.play(api, 2)), 2)
        self.assertEqual(api.uploads, ['a', 'b'])

    def test_an_upload_with_a_lost_reply_counts_once(self):
        class LostReply(FakeApi):
            tries = 0

            def post(self, path, **options):
                if path.endswith('/replay'):
                    self.tries += 1
                    if self.tries == 1:
                        super().post(path, **options)
                        raise ConnectionResetError()
                    if self.tries == 2:
                        raise service.ApiError(409, 'duplicate_game')
                return super().post(path, **options)
        api = LostReply()
        self.assertEqual(len(self.play(api, 2)), 2)
        self.assertEqual(api.uploads, ['a', 'b'])

    def test_takes_its_set_back_after_a_long_silence(self):
        class Requeued(FakeApi):
            held = False

            def post(self, path, **options):
                if path.endswith('/claim'):
                    self.held = True
                if path.endswith('/replay') and self.held and not self.games:
                    self.held, self.games_before = False, True
                    if not getattr(self, 'silent', False):
                        self.silent = True
                        raise service.ApiError(403, 'not_your_job')
                return super().post(path, **options)
        api = Requeued()
        self.assertEqual(len(self.play(api, 2)), 2)
        self.assertEqual(api.uploads, ['a', 'b'])

    def test_only_the_adapter_knows_melee(self):
        for name in ('service.py', 'run_set.py', 'adapter.py'):
            lines = (HERE / name).read_text().splitlines()
            imports = [line for line in lines if line.startswith(('import ', 'from '))]
            self.assertFalse([line for line in imports if 'melee' in line or 'match' in line or 'slippi' in line], name)


class BatchTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    class Simulated:
        """A game where the better team wins with a known chance and ports 1-2 have an edge."""

        def __init__(self, seed=0, fail_on=()):
            import random
            self.random, self.calls, self.fail_on = random.Random(seed), 0, fail_on

        def setup_match(self, settings, folder):
            self.calls += 1
            if self.calls in self.fail_on:
                raise GameFailed('crash')
            power = [sum(f['level'] + f['handicap'] for f in settings['fighters'] if f['team'] == team) for team in (0, 1)]
            chance = 0.5 + (0.25 if power[0] > power[1] else -0.25) + 0.1
            self.winner = 0 if self.random.random() < chance else 1
            self.replay = folder / 'game.slp'
            self.replay.write_text('x')

        def wait_for_end(self):
            return self.replay

        def extract_stats(self, recording):
            return {'winnerTeam': self.winner, 'lines': []}

        def verify(self, recording, settings):
            return []

    def test_blocks_swap_only_the_advantage(self):
        plan = batch.make_plan(['levels:9v5', 'handicap:2', 'chemistry:full'], 20, seed=3)
        self.assertEqual(len(plan['games']), 120)
        for first, second in zip(plan['games'][::2], plan['games'][1::2]):
            for game in (first, second):
                Match.from_dict(game['match'])
            self.assertEqual([f['character'] for f in first['match']['fighters']], [f['character'] for f in second['match']['fighters']])
            self.assertEqual([(f['level'], f['handicap']) for f in first['match']['fighters']][:2],
                             [(f['level'], f['handicap']) for f in second['match']['fighters']][2:])
            self.assertEqual((first['match']['stage'], first['match']['items']), (second['match']['stage'], second['match']['items']))

    def test_report_recovers_the_advantage_despite_a_port_edge(self):
        with contextlib.redirect_stdout(io.StringIO()):
            batch.run_batch(batch.make_plan(['levels:9v5'], 400, seed=1), self.folder, self.Simulated())
        rows, ports = batch.summarize([self.folder])
        self.assertLess(abs(rows[0]['favored_win_rate'] - 0.75), 0.06)
        self.assertLess(abs(ports[0] - 0.6), 0.06)
        self.assertFalse(any((self.folder / 'replays').iterdir()))

    def test_resumes_without_repeating_games(self):
        plan = batch.make_plan(['handicap:1'], 5, seed=1)
        first, second = self.Simulated(fail_on=(2,)), self.Simulated()
        with contextlib.redirect_stdout(io.StringIO()):
            batch.run_batch(plan, self.folder, first, limit=4)
            with (self.folder / 'results-0.jsonl').open('a') as log:
                log.write('{"id": "handi')
            batch.run_batch(plan, self.folder, second)
        self.assertEqual((first.calls, second.calls), (5, 6))
        self.assertEqual(len({r['id'] for r in batch.folder_results(self.folder)}), 10)

    def test_workers_share_a_batch(self):
        plan = batch.make_plan(['random'], 10, seed=1)
        with contextlib.redirect_stdout(io.StringIO()):
            for worker in (0, 1, 2):
                batch.run_batch(plan, self.folder, self.Simulated(seed=worker), worker=worker, workers=3)
        self.assertEqual(sorted(r['id'] for r in batch.folder_results(self.folder)), sorted(game['id'] for game in plan['games']))

    @mock.patch.object(batch, 'CASTS', 1)  # faster, and who plays doesn't matter here
    def test_effects_find_what_wins(self):
        with contextlib.redirect_stdout(io.StringIO()):
            batch.run_batch(batch.make_plan(['random'], 400, seed=1), self.folder, self.Simulated())
        count, effects = batch.setting_effects([self.folder])
        effects = {name: (value, error) for name, value, error in effects}
        self.assertEqual(count, 800)
        self.assertGreater(effects['level (per step, both fighters)'][0], 3 * effects['level (per step, both fighters)'][1])
        self.assertLess(abs(effects['item 6'][0]), 4 * effects['item 6'][1])

    @mock.patch.object(batch, 'CASTS', 1)  # faster, and who plays doesn't matter here
    def test_levels_and_pairs_of_levels(self):
        import math
        rand, games = random.Random(3), []
        even = batch.Even(rand)
        worth = {5: -0.8, 6: -0.4, 7: 0, 8: 0.2, 9: 1.2}  # the last level is worth the most, and 9 + 5 is worse than its parts

        def strength(match, team):
            levels = batch.team_levels(match, team)
            return sum(worth[level] for level in levels) - (0.9 if levels == (9, 5) else 0)
        for _ in range(4000):
            match = even.mixed()
            games.append((match, {'winner': int(rand.random() > 1 / (1 + math.exp(strength(match, 1) - strength(match, 0))))}))
        found = batch.level_stats(games)
        levels, pairs = {row['level']: row for row in found['levels']}, {row['name']: row for row in found['pairs']}
        self.assertEqual([len(levels), len(pairs)], [5, 15])
        self.assertGreater(levels[9]['points'] - levels[8]['points'], 2 * (levels[8]['points'] - levels[7]['points']))
        self.assertEqual([levels[9]['clear'], levels[5]['clear']], [True, True])
        self.assertGreater(pairs['9 + 6']['points'], pairs['9 + 5']['points'] + 10)
        average = sum(strength({'fighters': [{'level': a, 'team': 0}, {'level': b, 'team': 0}]}, 0) for a in worth for b in worth) / 25
        for name, true in (('9 + 5', -0.5), ('9 + 9', 2.4), ('7 + 7', 0), ('6 + 5', -1.2)):
            expected = 100 / (1 + math.exp(average - true))
            self.assertLess(abs(pairs[name]['points'] - expected), 8, name)
        different = sum(batch.team_levels(match, 0) != batch.team_levels(match, 1) for match, _ in games)
        self.assertEqual([found['games'], sum(row['games'] for row in found['pairs'])], [different, 2 * different])
        self.assertEqual(batch.level_stats([])['pairs'], [])

    NO_STATS = dict.fromkeys(('kos', 'ko_assists', 'stocks_lost', 'sds', 'team_kills', 'stocks_remaining', 'damage_dealt', 'damage_to_partner', 'spike_kos',
                              'item_kos', 'last_standing', 'game_win', 'shutout', 'comeback'), 0)

    def test_fantasy_rules_match_the_league(self):
        source = (Path(__file__).resolve().parents[2] / 'apps/api/src/domain/scoring.ts').read_text(encoding='utf8')
        rules = source.split('V1_WEIGHTS: Weights = {')[1].split('}')[0]
        self.assertEqual({key: float(value) for key, value in re.findall(r'(\w+): (-?[\d.]+)', rules)}, batch.FANTASY)
        line = {'kos': 3, 'ko_assists': 1, 'stocks_lost': 2, 'sds': 1, 'team_kills': 1, 'stocks_remaining': 2, 'damage_dealt': 250, 'damage_to_partner': 50,
                'spike_kos': 1, 'item_kos': 1, 'last_standing': True, 'game_win': True, 'shutout': False, 'comeback': True}
        self.assertAlmostEqual(batch.fantasy_points(line), 14)

    @mock.patch.object(batch, 'CASTS', 1)  # faster, and who plays doesn't matter here
    def test_fantasy_effects_find_who_scores(self):
        rand, games = random.Random(4), []
        even = batch.Even(rand)
        for _ in range(500):  # fighter 2 scores 4 more than others, and item 6 gives each fighter on its team 1.5 more
            match, swing, lines = even.mixed(), rand.gauss(0, 2), []
            for fighter in match['fighters']:
                side = 1 if fighter['team'] == 0 else -1
                item = {0: 1, 1: -1}.get(match['item_owners'].get('6'), 0) * side
                score = 10 + 4 * (fighter['character'] == 2) + 1.5 * item + side * swing + rand.gauss(0, 2)
                lines.append({**self.NO_STATS, 'damage_dealt': 100 * score})
            games.append((match, {'winner': 0, 'lines': lines}))
        effects = batch.fantasy_effects(games)
        for name, expected in (('fighter 2', 4 * 25 / 26), ('item 6', 1.5), ('handicap (per step)', 0)):
            self.assertLess(abs(effects[name][0] - expected), 3 * effects[name][1], name)
        self.assertGreater(effects['fighter 2'][0], 5 * effects['fighter 2'][1])

    def test_stage_stats_find_a_fighter_who_likes_a_stage(self):
        games = []
        for number in range(400):  # fighter 2 always wins on stage 31 and is average on stage 32
            stage, home = 31 + number % 2, number // 2 % 2
            others = [3 + (number + step) % 9 for step in (0, 3, 6)]
            characters = [2, *others] if home == 0 else [others[0], others[1], 2, others[2]]
            winner = home if stage == 31 else number // 4 % 2
            games.append(({'stage': stage, 'fighters': [{'character': c, 'team': i // 2, 'level': 7, 'handicap': 5} for i, c in enumerate(characters)]},
                          {'winner': winner, 'frames': 3600, 'lines': [{**self.NO_STATS, 'sds': 1, 'stocks_lost': 4, 'damage_dealt': 400}] * 4}))
        cells, _ = batch.fighter_stage_effects(games, batch.fit_settings(games)[1], 20)
        found = {(character, stage): (value, margin) for character, stage, _, value, margin in cells}
        self.assertGreater(found[2, 31][0], found[2, 31][1])
        self.assertLess(found[2, 32][0], 0)
        self.assertEqual((batch.stage_stats(games)[31]['games'], batch.stage_stats(games)[31]['sds']), (200, 800))

    def test_partner_stats_find_a_good_pair(self):
        games = []
        for number in range(600):  # fighters 1 and 2 win together but lose with anyone else
            kind = number % 3
            a, b, c = [3 + (number + step) % 20 for step in (0, 5, 11)]
            characters = [[1, 2, a, b], [1, a, b, c], [2, a, b, c]][kind]
            games.append(({'stage': 31, 'fighters': [{'character': c, 'team': i // 2, 'level': 7, 'handicap': 5} for i, c in enumerate(characters)]},
                          {'winner': 0 if kind == 0 else 1}))
        cells, _ = batch.partner_effects(games, batch.fit_settings(games)[1], 20)
        pair = next(row for row in cells if row[:2] == (1, 2))
        self.assertEqual(pair[2], 200)
        self.assertGreater(pair[3], pair[4])

    def test_nightly_keeps_to_its_window(self):
        at = lambda hour, minute=0, day=20: datetime.datetime(2026, 12, day, hour, minute)
        eight = datetime.time(8)
        self.assertEqual(nightly.deadline(at(0), eight, 8.25), at(8))
        self.assertEqual(nightly.deadline(at(23, 50), eight, 8.25), at(8, day=21))
        self.assertIsNone(nightly.deadline(at(14), eight, 8.25))  # started late, so the night is skipped
        self.assertTrue(nightly.may_start(at(8), now=lambda: at(7), memory=lambda: 2000))
        self.assertFalse(nightly.may_start(at(8), now=lambda: at(7, 56), memory=lambda: 2000))

    def test_nightly_plans_again_when_the_experiments_change(self):
        end = datetime.datetime(2026, 12, 20, 8)
        with mock.patch.object(nightly, 'NIGHTS', self.folder):
            self.assertEqual(nightly.folder_name(end), '2026-12-20')
            for name, experiments in (('2026-12-20', sorted(set(nightly.EXPERIMENTS))), ('2026-12-20-2', nightly.EXPERIMENTS)):
                (self.folder / name).mkdir()
                (self.folder / name / 'plan.json').write_text(json.dumps(batch.make_plan(experiments, 2, seed=1)))
                self.assertEqual(nightly.folder_name(end), '2026-12-20-2')

    def test_home_steps_are_played_evenly_and_compared(self):
        plan = batch.make_plan(nightly.EXPERIMENTS, 60, seed=20261220)
        gaps = {}
        for game in plan['games']:
            Match.from_dict({**game['match'], 'seed': 1})
            if game['favored'] is not None:
                boosts = [game['match']['fighters'][index]['handicap'] for index in (0, 2)]
                self.assertGreater(boosts[game['favored']], boosts[1 - game['favored']])
                gaps[abs(boosts[0] - boosts[1])] = gaps.get(abs(boosts[0] - boosts[1]), 0) + 1
        self.assertEqual(gaps, {0.0625: 120, 0.125: 120, 0.1875: 120, 0.25: 120})
        mixed = [game for game in plan['games'] if game['experiment'] == 'random']
        self.assertEqual([len(mixed), len({game['id'] for game in plan['games']})], [480, 960])  # half the games, each played once
        self.assertGreater(sum(batch.team_levels(game['match'], 0) != batch.team_levels(game['match'], 1) for game in mixed), 400)
        with contextlib.redirect_stdout(io.StringIO()):
            batch.run_batch(plan, self.folder, self.Simulated(), limit=12)
        rows = batch.boost_rows([self.folder])
        self.assertEqual([row['step'] for row in rows], batch.HOME_STEPS)
        json.dumps(rows, allow_nan=False)
        self.assertTrue(all(row['low'] <= row['points'] <= row['high'] for row in rows if row['games']))

    def test_games_are_spread_evenly_over_the_nights(self):
        def spread(games):
            counts, found = batch.Even(random.Random(1), games).count, {}
            for kind in ('fighter', 'stage', 'item', 'levels', 'boosts', 'frequency'):
                played = [number for key, number in counts.items() if key[0] == kind]
                found[kind] = (len(played), max(played) - min(played))
            return found
        first = batch.make_plan(nightly.EXPERIMENTS, 15, seed=1)['games'][:200]  # stopped early
        self.assertEqual(first, batch.make_plan(nightly.EXPERIMENTS, 15, seed=1)['games'][:200])
        found = spread(first)
        self.assertEqual({kind: number for kind, (number, _) in found.items()}, {'fighter': 26, 'stage': 29, 'item': 30, 'levels': 15, 'boosts': 25, 'frequency': 3})
        self.assertLessEqual(max(gap for _, gap in found.values()), 4)
        uneven = [game for game in first if 2 not in [fighter['character'] for fighter in game['match']['fighters']]]  # nobody has played fighter 2 yet
        second = batch.make_plan(nightly.EXPERIMENTS, 15, seed=2, history=uneven)['games']
        self.assertLessEqual(spread([*uneven, *second])['fighter'][1], 4)  # so the next night catches up
        for game in second:
            self.assertEqual([len({f['character'] for f in game['match']['fighters']}), len(set(game['match']['items']))], [4, 4])
            if game['experiment'] == 'random':
                self.assertNotEqual(batch.team_levels(game['match'], 0), batch.team_levels(game['match'], 1))

    def test_nightly_waits_for_memory(self):
        free, naps = iter([100, 100, 100, 2000]), []
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(nightly.may_start(datetime.datetime(2026, 12, 20, 8), now=lambda: datetime.datetime(2026, 12, 20, 3),
                                              memory=lambda: next(free), sleep=naps.append))
        self.assertEqual(naps, [60, 60])

    def test_season_effects_separate_home_from_levels(self):
        import math
        import random
        rand, entries = random.Random(5), []
        for number in range(3000):
            levels = [rand.randint(5, 9) for _ in range(4)]
            gap = (levels[0] + levels[1] - levels[2] - levels[3]) / 2
            home = rand.random() < 1 / (1 + math.exp(-(0.3 + 0.5 * gap)))
            entries.append({'set': str(number), 'score': [int(home), int(not home)],
                            'settings': {'fighters': [{'level': level, 'team': i // 2} for i, level in enumerate(levels)]}})
        found = batch.season_effects(entries)
        self.assertLess(abs(found['home'][0] - 0.3), 0.15)
        self.assertLess(abs(found['level'][0] - 0.5), 0.1)


if __name__ == '__main__':
    unittest.main()
