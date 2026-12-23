"""Quick checks that need no emulator. Run: .runner-venv\\Scripts\\python.exe tools/control/test_control.py"""

import base64
import http.client
import datetime
import json
import tempfile
import threading
import time
import unittest
import unittest.mock
from unittest import mock

import connection
import highlights
import league
import screen
import server
import stream
import youtube
from common import HEADERS


def form(**changes):
    return {'fighters': [{'character': c, 'level': 9} for c in (2, 20, 9, 0)], 'items': [['12'], ['11']], 'stage': '31', 'frequency': 'medium',
            'stocks': '4', 'home': 0, **changes}


class Settings(unittest.TestCase):
    def test_form_becomes_a_match(self):
        settings = server.match_settings(form())
        self.assertEqual([f['handicap'] for f in settings['fighters']], [5.1875, 5.1875, 5, 5])
        self.assertEqual([f['team'] for f in settings['fighters']], [0, 0, 1, 1])
        self.assertEqual(settings['item_owners'], {'12': 0, '11': 1})

    def test_no_items(self):
        self.assertEqual(server.match_settings(form(items=[[], []]))['item_frequency'], 'off')

    def test_bad_matches_are_refused(self):
        for changes in ({'items': [['12'], ['12']]}, {'stage': '99'}, {'stocks': 'x'}, {'fighters': []}):
            with self.subTest(changes), self.assertRaises(server.Refused):
                server.match_settings(form(**changes))


class Requests(unittest.TestCase):
    def setUp(self):
        self.web = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.web.serve_forever, daemon=True).start()
        self.addCleanup(self.web.server_close)
        self.addCleanup(self.web.shutdown)

    def send(self, method, path, host='127.0.0.1:3190', headers=None, body=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.web.server_port)
        connection.request(method, path, body, {'Host': host, **(headers or {})})
        reply = connection.getresponse()
        status = reply.status
        reply.read()
        connection.close()
        return status

    def test_other_websites_cannot_use_it(self):
        with mock.patch.dict(server.POSTS, {'/api/stop': mock.Mock()}) as posts:
            self.assertEqual(self.send('GET', '/api/options', host='evil.test'), 403)
            self.assertEqual(self.send('POST', '/api/stop', body='{}'), 403)
            posts['/api/stop'].assert_not_called()
            self.assertEqual(self.send('POST', '/api/stop', headers=HEADERS, body='{}'), 200)
            posts['/api/stop'].assert_called_once()

    def test_one_match_at_a_time(self):
        with mock.patch.object(server.jobs, 'is_watching', return_value=True), mock.patch.object(server.jobs, 'start_watch') as start:
            self.assertEqual(self.send('POST', '/api/play', headers=HEADERS, body=json.dumps(form())), 409)
            start.assert_not_called()


def code(**changes):
    link = {'api': 'https://api.example', 'web': 'https://web.example/', 'token': 't', **changes}
    return 'fs1.' + base64.urlsafe_b64encode(json.dumps(link).encode()).decode().rstrip('=')


class Connection(unittest.TestCase):
    def test_codes(self):
        self.assertEqual(connection.read_code(f' {code()} '), {'api': 'https://api.example', 'web': 'https://web.example', 'token': 't'})
        connection.read_code(code(api='http://localhost:3000', web='http://127.0.0.1:3001'))
        for bad in ('', 'fs1.nonsense', code()[:-9], code(api='http://api.example'), code(web='file:///c:/x')):
            with self.subTest(bad), self.assertRaises(ValueError):
                connection.read_code(bad)


class Layout(unittest.TestCase):
    def test_the_scoreboard_comes_up_over_other_windows(self):
        board = screen.Scoreboard.__new__(screen.Scoreboard)
        board.process = unittest.mock.Mock(pids=lambda: [7])
        with unittest.mock.patch.object(screen, 'windows_of', return_value=[11, 12]), unittest.mock.patch.object(screen, 'raise_window') as raised:
            self.assertTrue(board.front())
        self.assertEqual([c.args[0] for c in raised.call_args_list], [11, 12])
        with unittest.mock.patch.object(screen, 'windows_of', return_value=[]):
            self.assertFalse(board.front())  # not open yet: try again

    def test_the_game_fills_the_left_of_the_screen(self):
        self.assertEqual(screen.game_area({'left': 2560, 'top': -10, 'width': 1920, 'height': 1080}), (2560, -10, 1440, 1080))

    def test_a_wide_game_has_no_bars_on_the_tv_or_the_stream(self):
        import games
        self.assertEqual(screen.game_area({'left': 2560, 'top': -10, 'width': 1920, 'height': 1080}, wide=True), (2560, -10, 1440, 810))
        for web, size in (('https://web.example', {'x': 1440.0, 'y': 810.0}), (None, {'x': 1920.0, 'y': 1080.0})):
            match = next(s for s in stream.scene(web, game='ultimate')['sources'] if s['name'] == 'Match')
            self.assertEqual(next(i['bounds'] for i in match['settings']['items'] if i['name'] == 'Game'), size)
        self.assertEqual(stream.WIDE, {game for game in stream.CAPTURE if games.get(game).wide})


class Hidden(unittest.TestCase):
    def test_nothing_is_drawn_unless_there_is_a_screen(self):
        with mock.patch.object(league, 'MeleeAdapter') as adapter:
            league.emulator(None, None, image=league.Path('disc'))
            self.assertEqual(adapter.call_args.kwargs, {'worker': 2, 'live': True, 'graphics': False})

    def test_remix_matches_open_bizhawk(self):
        with mock.patch.object(league.game_list, 'get') as get:
            league.emulator(None, None, game='smash-remix', image=league.Path('remix.z64'))
            get.assert_called_with('smash-remix')
            self.assertEqual(get.return_value.adapter.call_args.kwargs, {'worker': 2, 'window': False, 'frame': None})


class Games(unittest.TestCase):
    def test_a_match_in_another_game_switches_the_emulator(self):
        melee, remix = mock.Mock(game_id='melee'), mock.Mock(game_id='smash-remix')
        runner = league.LeagueRunner(mock.Mock(), melee, tempfile.mkdtemp(), lambda **changes: None, games=['melee', 'smash-remix'],
                                     make_adapter=lambda game: remix)
        self.assertEqual(runner.games, ['melee', 'smash-remix'])
        runner.use_game('melee')
        melee.close.assert_not_called()
        runner.use_game('smash-remix')
        melee.close.assert_called_once()
        remix.launch.assert_called_once()
        self.assertIs(runner.adapter, remix)

    def test_a_game_without_a_file_says_so(self):
        melee = mock.Mock(game_id='melee')

        def missing(game):
            raise league.GameFailed('Choose the game file in the app first')
        runner = league.LeagueRunner(mock.Mock(), melee, tempfile.mkdtemp(), lambda **changes: None, games=['melee'], make_adapter=missing)
        runner.claim = mock.Mock(return_value=({'kind': 'exhibition', 'game': 'ultimate', 'job': {'id': 'j'}, 'set': {'id': 's', 'gamesPlayed': []}}, False))
        with self.assertRaisesRegex(league.GameFailed, 'Choose the game file'):
            runner.run()
        melee.close.assert_called_once()

    def test_a_practice_match_that_fails_is_not_left_on_the_site(self):
        for ends, dropped in [('failed', True), ('finished', False)]:
            with self.subTest(ends), tempfile.TemporaryDirectory() as folder:
                folder = league.Path(folder)
                (folder / 'league.json').write_text(json.dumps({'screen': league.HIDDEN, 'practice': ['a', 'b'], 'state': 'starting'}))
                api = mock.Mock()
                api.post.return_value = {'set': {'id': 's'}}

                def run(runner, **options):
                    if ends == 'failed':
                        raise league.GameFailed('Choose the game file in the app first')
                    runner.save(state='finished', score=[2, 0])
                out = league.sys.stdout, league.sys.stderr
                try:
                    with mock.patch.object(league.jobs, 'FOLDER', folder), mock.patch.object(league.jobs, 'LEAGUE', folder / 'league.json'), \
                            mock.patch.object(league.jobs, 'STOP_AFTER', folder / 'stop'), mock.patch.object(league.jobs, 'resume_balance'), \
                            mock.patch.object(league, 'take_turn'), mock.patch.object(league, 'stay_awake'), mock.patch.object(league.time, 'sleep'), \
                            mock.patch.object(league.connection, 'load', return_value={'api': 'https://api.example', 'web': 'w', 'token': 't'}), \
                            mock.patch.object(league.service, 'Api', return_value=api), mock.patch.object(league, 'game_files', return_value={'melee': 'disc'}), \
                            mock.patch.object(league, 'emulator', return_value=mock.Mock(game_id='melee')), mock.patch.object(league.LeagueRunner, 'run', run):
                        league.main()
                finally:
                    log, (league.sys.stdout, league.sys.stderr) = league.sys.stdout, out
                    log.close()
                paths = [call.args[0] for call in api.post.call_args_list]
                self.assertEqual(paths, ['/runner/practice/drop', '/runner/practice'] + ['/runner/practice/drop'] * dropped)
                status = json.loads((folder / 'league.json').read_text())
                self.assertEqual((status['state'], status.get('error')), (ends, 'Choose the game file in the app first' if dropped else None))

    def test_claims_say_which_games_this_pc_plays(self):
        runner = league.LeagueRunner(mock.Mock(), mock.Mock(game_id='melee'), tempfile.mkdtemp(), lambda **changes: None, games=['smash-remix'])
        runner.post = mock.Mock(return_value=({'kind': 'idle'}, False))
        runner.claim()
        runner.post.assert_called_with('/runner/jobs/claim', body={'games': ['smash-remix']})
        runner.games = ['ultimate']
        runner.claim()
        self.assertIs(runner.post.call_args.kwargs['body']['finalSmashMeter'], True)  # without it an Ultimate match waits for a newer app


class EarlyLaunch(unittest.TestCase):
    """Games that take long to launch are launched ahead, and announced on time."""

    def runner(self, api=None, frame=object()):
        adapter = mock.Mock(game_id='smash4', frame=frame)
        return league.LeagueRunner(api or mock.Mock(), adapter, 'unused', lambda **changes: None)

    def test_it_is_launched_early_and_told_on_time(self):
        runner, told = self.runner(), []
        at = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=100)  # sooner than Smash 4 needs
        job = {**Timing().job(at.isoformat()), 'game': 'smash4'}
        with mock.patch.object(league.time, 'sleep') as slept:
            self.assertTrue(runner.before_game(job, 1))
        slept.assert_not_called()
        self.assertAlmostEqual(runner.start_at, at.timestamp(), delta=0.01)
        runner.start_at = time.time() + 0.3
        runner.starting(lambda: told.append(time.time()))
        self.assertEqual(told, [])
        runner.ready()
        self.assertGreaterEqual(told[0], runner.start_at)
        runner.ready()  # a second start of the same game
        self.assertEqual(len(told), 1)

    def test_a_hidden_game_is_not_held(self):
        self.assertEqual(self.runner(frame=None).lead({'game': 'smash4'}), 0)
        self.assertEqual(self.runner().lead({'game': 'smash4'}), league.LEAD_SECONDS['smash4'])
        self.assertEqual(self.runner().lead({'game': 'ssb64'}), 0)

    def test_the_test_clock_goes_on_while_a_game_is_launched(self):
        api = mock.Mock(spec=league.Rehearsal)
        runner = self.runner(api)
        self.assertTrue(runner.before_game({**Timing().job('2099-01-01T00:00:00Z'), 'game': 'smash4', 'startsIn': 1.5}, 1))
        runner.starting(lambda: None)
        runner.ready()
        self.assertGreaterEqual(api.wait.call_count, 1)
        self.assertGreater(api.wait.call_args.args[0], 0.5)


class Timing(unittest.TestCase):
    def runner(self, folder):
        self.saved = []
        runner = league.LeagueRunner(mock.Mock(), mock.Mock(), folder, lambda **changes: self.saved.append(changes))
        runner.post = mock.Mock(return_value=({}, False))
        return runner

    def job(self, scheduled):
        return {'kind': 'league_set', 'job': {'id': 'j'}, 'ports': {'1': {'team': 'home', 'character': 'fox'}, '2': {'team': 'away', 'character': 'roy'}},
                'set': {'bestOf': 3, 'score': [0, 0], 'scheduledAt': scheduled}}

    def test_trio_sets_play_every_game(self):
        with tempfile.TemporaryDirectory() as folder:
            runner, trio = self.runner(folder), self.job('')
            trio['set']['playAll'] = True
            runner.between = False  # a game is on
            runner.after_game(trio, [2, 0])  # won already, but the third pair still plays
            self.assertFalse(runner.between)
            runner.after_game(trio, [2, 1])
            self.assertTrue(runner.between)

    def test_nothing_starts_early(self):
        clock = [1_797_700_000.0]
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(league.time, 'time', lambda: clock[0]), \
                mock.patch.object(league.time, 'sleep', lambda seconds: clock.__setitem__(0, clock[0] + seconds)), mock.patch.object(league.LeagueRunner, 'stopping', return_value=False) as stopping:
            runner = self.runner(folder)
            at = datetime.datetime.fromtimestamp(clock[0] + 300, datetime.timezone.utc)
            self.assertTrue(runner.before_game(self.job(at.isoformat().replace('+00:00', 'Z')), 1))
            self.assertGreaterEqual(clock[0], at.timestamp())
            self.assertEqual([s['state'] for s in self.saved], ['soon', 'playing'])
            # The result of one match stays up before the next one, even when that is overdue.
            runner.after_game(self.job(''), [2, 1])
            ended = clock[0]
            self.assertTrue(runner.before_game(self.job(at.isoformat()), 1))
            self.assertGreaterEqual(clock[0], ended + league.RESULT_SECONDS)
            # After a match that ran long, the site gives the next one a later start.
            late = self.job(at.isoformat())
            late['set']['startsAt'] = datetime.datetime.fromtimestamp(clock[0] + 210, datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
            begun = clock[0]
            self.assertTrue(runner.before_game(late, 1))
            self.assertGreaterEqual(clock[0], begun + 210)
            # A break between games, counted from the end of the last one.
            runner.after_game(late, [1, 0])
            clock[0] += 10
            self.assertTrue(runner.before_game(late, 2))
            self.assertAlmostEqual(clock[0], runner.recorded + league.GAME_BREAK_SECONDS, delta=1)
            # Turned off while waiting: the match goes back in the queue.
            stopping.return_value = True
            runner.after_game(self.job(''), [2, 1])
            self.assertFalse(runner.before_game(self.job(at.isoformat()), 1))
            self.assertIn('/fail', runner.post.call_args.args[0])
            self.assertTrue(runner.stop.is_set())



class Clips(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.clock = [1000.0]
        for patch in (mock.patch.object(stream, 'FOLDER', league.Path(folder.name) / 'stream'), mock.patch.object(stream, 'RECORDINGS', league.Path(folder.name) / 'videos'),
                      mock.patch.object(highlights.threading, 'Timer'), mock.patch.object(highlights.time, 'monotonic', side_effect=lambda: self.clock[0])):
            patch.start()
            self.addCleanup(patch.stop)
        stream.RECORDINGS.mkdir(parents=True)

    @staticmethod
    def ko(**changes):
        return {'killer': 1, 'teamKill': False, 'percent': 120, 'spike': False, 'itemKo': False, 'blastZone': 'side', **changes}

    def test_the_best_three_are_shown_in_order(self):
        sending, number = mock.Mock(), iter(range(1, 20))
        sending.save_clip.side_effect = lambda: next(number)
        found, events = highlights.Highlights(sending), []

        def happen(wait=10, **changes):
            if wait > highlights.AFTER_SECONDS:  # the timer runs out
                self.clock[0] += highlights.AFTER_SECONDS
                found.flush()
            self.clock[0] += wait
            events.append(self.ko(**changes))
            found.watch(1, {'done': False, 'events': events})
        found.begin(1)
        happen()                                  # 1: plain
        happen(spike=True)                        # 2
        happen(killer=None)                       # a self-destruct
        happen(teamKill=True)                     # a partner
        happen(itemKo=True)                       # 3
        happen()                                  # 4, two at once
        happen(wait=1)
        happen()                                  # 5, which wins the game
        found.watch(1, {'done': True, 'events': [*events[:-1], self.ko(victim=1)], 'lines': [{'playerIndex': 1, 'port': 4, 'teamId': 1, 'stocks_remaining': 0}]})
        self.assertEqual(sending.save_clip.call_count, 5)
        self.assertEqual([clip['number'] for clip in found.best()], [2, 4, 5])
        self.assertEqual([clip['number'] for clip in found.best({1, 3, 5})], [1, 3, 5])  # the others were lost
        found.watch(1, {'done': True, 'events': events})  # the same news again
        self.assertEqual(sending.save_clip.call_count, 5)
        found.begin(2)
        found.watch(2, {'done': False, 'events': [self.ko(spike=True)]})
        found.flush()
        found.begin(2)  # game 2 failed and is played again
        self.assertEqual([clip['game'] for clip in found.clips], [1] * 5)
        self.assertEqual(sending.clear_clips.call_count, 1)
        found.begin(1)
        self.assertEqual([found.best(), sending.clear_clips.call_count], [[], 2])

    def test_a_restart_during_a_match_keeps_its_clips(self):
        def play(found, game, match='a match'):
            found.begin(game, match=match)
            found.watch(game, {'done': False, 'events': [self.ko(spike=True)]})
            found.flush()
        before = stream.Stream('https://web.example', 'key', clips=True)
        play(highlights.Highlights(before), 1)
        saved = stream.RECORDINGS / f'{stream.CLIP} 2026-12-22 15-43-46.mp4'
        saved.touch()
        stream.jobs.write_json(stream.FOLDER / 'status.json', {'clips': f'1 {saved.as_posix()}'})
        again = stream.Stream('https://web.example', 'key', clips=True)  # the program was started again
        found = highlights.Highlights(again)
        play(found, 2)
        self.assertEqual([(clip['game'], clip['number']) for clip in found.clips], [(1, 1), (2, 2)])
        play(found, 2, 'another match')
        self.assertEqual([clip['number'] for clip in found.clips], [3])
        found.begin(1, match='a third match')
        self.assertEqual([found.clips, again.clip_list('another match'), again.collect_clips()], [[], [], {}])

    def test_the_page_is_told_who_did_what(self):
        sending = mock.Mock()
        sending.save_clip.return_value = 1
        sending.collect_clips.return_value = {1: 'a file'}
        found = highlights.Highlights(sending)
        ports = {'1': {'character': 'fox', 'team': 'home'}, '4': {'character': 'marth', 'team': 'away'}}
        lines = [{'playerIndex': 0, 'port': 1, 'teamId': 0, 'stocks_remaining': 2}, {'playerIndex': 1, 'port': 4, 'teamId': 1, 'stocks_remaining': 0}]
        found.begin(1, ports)
        found.watch(1, {'done': True, 'lines': lines, 'events': [self.ko(killer=0, victim=1, percent=88.4, spike=True)]})
        found.show()
        highlights.threading.Timer.call_args.args[1]()  # the result has been up long enough
        self.assertEqual(sending.play_clips.call_args.args[0], {1: {'game': 1, 'won': True, 'kos': [
            {'killer': {'slug': 'fox', 'side': 'home'}, 'victim': {'slug': 'marth', 'side': 'away'}, 'percent': 88.4, 'how': 'Spike'}]}})
        self.assertEqual([highlights.how(self.ko(**k)) for k in ({}, {'itemKo': True}, {'screenKo': True}, {'blastZone': 'star'}, {'blastZone': 'other'})], ['Blast KO', 'Item KO', 'Screen KO', 'Star KO', 'KO'])

    def test_only_a_knockout_that_ends_the_game_wins_it(self):
        def state(left):
            return {'events': [self.ko(killer=0, victim=1)], 'lines': [{'playerIndex': i, 'teamId': t, 'stocks_remaining': n} for i, t, n in ((0, 0, 2), (1, 1, 0), (2, 1, left))]}
        self.assertTrue(highlights.decided(state(0)))
        self.assertFalse(highlights.decided(state(1)), 'time ran out while the partner still had a stock')
        self.assertFalse(highlights.decided({'events': [self.ko(killer=0, victim=1)]}))

    def test_the_frame_goes_over_the_clip(self):
        made = stream.scene('https://web.example', True)
        names = [i['name'] for i in next(s for s in made['sources'] if s['name'] == 'Match')['settings']['items']]
        self.assertLess(names.index('Clip'), names.index('Highlights'))
        self.assertEqual(made['modules']['scripts-tool'][0]['settings']['highlights'], 'https://web.example/live/highlights')
        self.assertNotIn('Highlights', [s['name'] for s in stream.scene('https://web.example')['sources']])

    def test_clips_fit_in_memory(self):
        self.assertLess(highlights.MOST_SECONDS + 1, stream.CLIP_MEMORY_SECONDS - 4.2)  # the shortest OBS makes, with the knockout in it

    def test_clips_stay_apart_from_videos_and_are_deleted(self):
        videos, sending = stream.RECORDINGS, stream.Stream('https://web.example', 'key', clips=True)
        mine, clip = videos / '2026-12-19 19-00-00.mp4', videos / f'{stream.CLIP} 2026-12-19 19-00-00.mp4'
        mine.touch()
        clip.touch()
        self.assertEqual(sending._videos(), {mine})
        self.assertEqual([sending.save_clip(), sending.save_clip()], [1, 2])
        stream.jobs.write_json(stream.FOLDER / 'status.json', {'clips': f'2 {clip.as_posix()}\n3 {mine.as_posix()}\n4 {(videos / "gone.mp4").as_posix()}'})
        sending.play_clips({1: {'game': 1}, 2: {'game': 2}})
        want = stream.jobs.read_json(stream.FOLDER / 'want.json')
        self.assertEqual([want['play'], want['list']], [1, [{'path': (stream.clip_folder() / '2.mp4').as_posix()}]])  # the first was never saved
        self.assertEqual(stream.json.loads(want['about']), [{'game': 2}])  # what the page says stays with its clip
        sending.clear_clips()
        self.assertEqual([list(videos.iterdir()), list(stream.clip_folder().iterdir())], [[mine], []])
        sending.play_clips({2: {}})
        self.assertEqual(stream.jobs.read_json(stream.FOLDER / 'want.json')['play'], 1)  # nothing to show, so nothing is asked

    def test_a_crash_of_obs_keeps_the_clips_so_far(self):
        sending, clip = stream.Stream('https://web.example', 'key', clips=True), stream.RECORDINGS / f'{stream.CLIP} 2026-12-22 14-41-53.mp4'
        clip.touch()
        stream.jobs.write_json(stream.FOLDER / 'status.json', {'clips': f'1 {clip.as_posix()}'})
        with mock.patch.object(stream, 'prepare', return_value=None), mock.patch.object(stream, 'BackgroundProcess'):
            sending._open()
        self.assertFalse((stream.FOLDER / 'status.json').exists())
        sending.play_clips({1: {'game': 1}})
        self.assertEqual(stream.jobs.read_json(stream.FOLDER / 'want.json')['list'], [{'path': (stream.clip_folder() / '1.mp4').as_posix()}])

    def test_only_a_stream_has_clips(self):
        self.assertIsNone(league.Broadcast({'web': 'https://web.example'}, mock.Mock(), None, True).highlights)
        self.assertNotIn('Clip', [s['name'] for s in stream.scene('https://web.example')['sources']])
        made = {s['name']: s for s in stream.scene('https://web.example', True, 1280)['sources']}
        item = next(i for i in made['Match']['settings']['items'] if i['name'] == 'Clip')
        self.assertEqual([item['pos']['x'], item['crop_right'], made['Clip']['muted'], made['Clip']['settings']['local_file']], [stream.AWAY, 320, True, ''])

    def test_the_last_knockout_is_saved_before_the_game_leaves(self):
        order, sending = [], league.Broadcast({'web': 'https://web.example'}, mock.Mock(), {'key': 'k', 'video': 'v'})
        sending.highlights, sending.stream = mock.Mock(), mock.Mock()
        sending.highlights.flush.side_effect = lambda: order.append('clip')
        sending.stream.show_game.side_effect = lambda on: order.append(on)
        sending.show_game(True)
        sending.show_game(False)
        self.assertEqual(order, [True, 'clip', False])

    def test_clips_play_out_before_the_stream_ends(self):
        sending = league.Broadcast({'web': 'https://web.example'}, mock.Mock(), {'key': 'k', 'video': 'v'})
        sending.highlights, sending.stream = mock.Mock(shown=True), mock.Mock(state='live')
        playing = iter([True, True, False, True, False, False])  # still to come, between two clips, then over
        sending.highlights.waiting.return_value = False
        sending.stream.clip_on.side_effect = lambda: next(playing, False)
        clock, slept = [0.0], []
        def sleep(seconds):
            slept.append(seconds)
            clock[0] += seconds
        with mock.patch.object(league.time, 'monotonic', lambda: clock[0]), mock.patch.object(league.time, 'sleep', sleep), mock.patch.object(league.Broadcast, '_tell'):
            sending.stop()
        self.assertEqual(slept[-2:], [league.END_SECONDS, stream.DELAY])  # the result stays up after the last clip, then the site waits for the video
        self.assertGreaterEqual(sum(slept[:-2]), 2)
        sending.stream.stop.assert_called_once()
        sending.highlights.shown = False  # stopped during a match: no clips to wait for
        slept.clear()
        sending.stream.stop.reset_mock()
        with mock.patch.object(league.time, 'sleep', sleep), mock.patch.object(league.Broadcast, '_tell'):
            sending.stop()
        self.assertNotIn(league.END_SECONDS, slept)


class OnAir(unittest.TestCase):
    def test_the_first_game_waits_for_youtube(self):
        sending = league.Broadcast({'web': 'https://web.example'}, mock.Mock(), {'key': 'k', 'video': 'v', 'delay': 15})
        sending.stream = mock.Mock(state='live')
        sending.stream.on_air_for.return_value = 10
        self.assertFalse(sending.on_air_long_enough())
        sending.stream.on_air_for.return_value = 15 + league.ON_AIR_SECONDS
        self.assertTrue(sending.on_air_long_enough())
        self.assertTrue(league.Broadcast({'web': 'https://web.example'}, mock.Mock(), None, True).on_air_long_enough())  # only a video: nothing to wait for

    def test_a_stream_that_never_starts_does_not_hold_up_the_match(self):
        sending = league.Broadcast({'web': 'https://web.example'}, mock.Mock(), {'key': 'k', 'video': 'v'})
        sending.stream = mock.Mock(state='failed')
        sending.stream.on_air_for.return_value = 0
        clock = [0.0]
        def sleep(seconds):
            clock[0] += seconds
        with mock.patch.object(league.time, 'monotonic', lambda: clock[0]), mock.patch.object(league.time, 'sleep', sleep):
            self.assertFalse(sending.wait_on_air())
        self.assertLessEqual(clock[0], league.ON_AIR_LIMIT + 1)
        clock[0] = 0
        with mock.patch.object(league.time, 'monotonic', lambda: clock[0]), mock.patch.object(league.time, 'sleep', sleep):
            self.assertFalse(sending.wait_on_air(lambda: True))  # Stop now
        self.assertLess(clock[0], 1)

    def test_embedding_turned_off_when_live_holds_the_first_game_and_clears(self):
        sending = league.Broadcast({'web': 'https://web.example'}, mock.Mock(), {'key': 'k', 'video': 'v', 'delay': 15})
        sending.stream = mock.Mock(state='live')
        sending.stream.on_air_for.return_value = 15 + league.ON_AIR_SECONDS
        for found, warned in ((False, True), (None, True), (True, False)):  # off when it went live, offline, ticked again
            with mock.patch.object(league.stream, 'embeddable', return_value=found):
                sending.check_video()
            self.assertEqual(bool(sending.warning), warned)
            self.assertEqual(sending.on_air_long_enough(), not warned)

    def test_a_video_youtube_wont_embed_is_reported(self):
        refused = league.stream.urllib.error.HTTPError('u', 401, 'Unauthorized', {}, None)
        with mock.patch.object(stream.urllib.request, 'urlopen', side_effect=refused):
            self.assertIs(stream.embeddable('abc'), False)
        with mock.patch.object(stream.urllib.request, 'urlopen', side_effect=OSError):
            self.assertIsNone(stream.embeddable('abc'))  # offline: don't know
        answer = mock.MagicMock(status=200)
        answer.__enter__.return_value = answer
        with mock.patch.object(stream.urllib.request, 'urlopen', return_value=answer):
            self.assertIs(stream.embeddable('abc'), True)
        self.assertIsNone(stream.embeddable(None))


class Streaming(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for name, value in (('SECRETS', league.Path(folder.name) / 'stream.bin'), ('FOLDER', league.Path(folder.name) / 'stream'), ('RECORDINGS', league.Path(folder.name) / 'videos'), ('FILE', league.Path(folder.name) / 'youtube.bin')):
            patch = mock.patch.object(youtube if name == 'FILE' else stream, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def test_links(self):
        for link in ('https://youtu.be/abc-DEF_123?si=x', 'https://www.youtube.com/watch?v=abc-DEF_123&t=1', 'youtube.com/live/abc-DEF_123',
                     'https://studio.youtube.com/video/abc-DEF_123/livestreaming'):
            self.assertEqual(stream.video_id(link), 'abc-DEF_123', link)
        for bad in ('', 'abc-DEF_123', 'https://evil.test/watch?v=abc-DEF_123', 'https://youtu.be/short', 'https://www.youtube.com/@someone/live'):
            with self.subTest(bad), self.assertRaises(ValueError):
                stream.video_id(bad)

    def test_only_the_game_and_the_site_can_be_shown(self):
        with mock.patch.object(stream, 'MUSIC', stream.FOLDER / 'none'):
            sources = {s['name']: s for s in stream.scene('https://web.example')['sources']}
        self.assertEqual(sorted(s['id'] for s in sources.values()), ['browser_source', 'browser_source', 'game_capture', 'scene', 'wasapi_process_output_capture'])
        for name in ('Game', 'Game sound'):
            self.assertEqual((sources[name]['settings']['window'].split(':')[-1], sources[name]['settings']['priority']), ('Slippi_Dolphin_worker2.exe', 2))
        items = {i['name']: i for i in sources['Match']['settings']['items']}
        self.assertEqual([items['Game']['visible'], sources['Game sound']['muted']], [False, True])  # menus stay out until the game starts
        self.assertLess(items['Game']['pos']['x'], -1920)
        self.assertEqual([sources[n]['settings']['url'] for n in ('Scoreboard', 'Pop-ups')], ['https://web.example/live?tv', 'https://web.example/live/overlay'])

    def test_attaching_early_does_not_show_the_game(self):
        asked = []
        with mock.patch.object(stream.jobs, 'write_json', side_effect=lambda path, want: asked.append((want['near'], want['game']))):
            sending = stream.Stream('https://web.example', 'key')
            sending.attach()
            sending.show_game(True)
            sending.show_game(False)
        self.assertEqual(asked, [(True, False), (False, True), (False, False)])

    def test_the_key_is_kept_secret(self):
        with mock.patch.object(server.jobs, 'league_on', return_value=False):
            server.set_stream({'video': 'https://youtu.be/abc-DEF_123', 'key': 'very-secret', 'delay': '12'})
            server.set_stream({'video': 'https://youtu.be/abc-DEF_124', 'key': '', 'delay': 12})  # an empty key keeps the saved one
            for bad in ({'video': 'nonsense'}, {'video': 'https://youtu.be/abc-DEF_124', 'delay': 'x'}, {'video': 'https://youtu.be/abc-DEF_124', 'delay': 500}):
                with self.subTest(bad), self.assertRaises(server.Refused):
                    server.set_stream(bad)
        self.assertEqual(stream.load(), {'video': 'abc-DEF_124', 'key': 'very-secret', 'delay': 12})
        self.assertNotIn(b'very-secret', stream.SECRETS.read_bytes())
        self.assertNotIn('very-secret', json.dumps(stream.view()))

    def test_the_stream_follows_the_show(self):
        with tempfile.TemporaryDirectory() as folder:
            broadcast, show = mock.Mock(), mock.Mock(return_value=False)
            broadcast.stream.state = 'off'
            melee, remix = mock.Mock(game_id='melee'), mock.Mock(game_id='smash-remix')
            broadcast.stream.game = 'melee'
            runner = league.LeagueRunner(mock.Mock(), melee, folder, lambda **changes: None, broadcast, show, games=['melee', 'smash-remix'], make_adapter=lambda game: remix)
            runner.follow_show()
            broadcast.start.assert_not_called()
            broadcast.stop.assert_not_called()
            show.return_value = 'smash-remix'  # the opening, before there is a match to play
            broadcast.start.side_effect = lambda: self.assertEqual(broadcast.stream.game, 'smash-remix')
            runner.follow_show()
            broadcast.start.assert_called_once()
            broadcast.stream.stop.reset_mock()
            runner.use_game('smash-remix')  # its first match
            broadcast.stream.stop.assert_not_called()
            broadcast.stream.state = 'live'
            show.side_effect = OSError  # the site can't be reached: leave it as it is
            runner.follow_show()
            show.side_effect, show.return_value = None, None
            runner.finished = league.time.time()
            runner.follow_show()
            broadcast.stop.assert_not_called()  # people are still looking at a practice result
            runner.finished -= league.RESULT_SECONDS + 1
            runner.follow_show()
            broadcast.stop.assert_called_once()
            broadcast.start.reset_mock()
            broadcast.kept, show.return_value = None, 'smash-remix'  # only saving videos: nobody is watching between matches
            runner.follow_show()
            broadcast.start.assert_not_called()

    def test_music_comes_from_one_folder(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(stream, 'MUSIC', league.Path(folder)):
            self.assertNotIn('Music', [s['name'] for s in stream.scene('https://web.example')['sources']])
            for name in ('a.mp3', 'b.WAV', 'notes.txt'):
                (league.Path(folder) / name).write_bytes(b'')
            made = stream.scene('https://web.example')
            music, script = next(s for s in made['sources'] if s['name'] == 'Music'), made['modules']['scripts-tool'][0]['settings']
            self.assertEqual(sorted(league.Path(t['path']).name for t in script['music']), ['a.mp3', 'b.WAV'])
            self.assertIn(music['settings']['local_file'], [t['path'] for t in script['music']])
            self.assertEqual([music['volume'], music['settings']['looping']], [0.0, False])  # silent until the guard fades it in

    def test_a_stream_needs_a_picture_and_a_key(self):
        ready = {'installed': True, 'key': True, 'video': 'abc-DEF_123', 'delay': 15}
        with mock.patch.object(server, 'refuse_if_busy'), mock.patch.object(server.connection, 'load', return_value={'web': 'x'}), mock.patch.object(server.jobs, 'start_league') as start, \
                mock.patch.object(server.stream, 'view', side_effect=lambda: ready):
            for form in ({'screen': 'hidden', 'stream': True}, {'screen': 'offscreen'}):
                with self.subTest(form), self.assertRaises(server.Refused):
                    server.start_league(form)
            server.start_league({'screen': 'offscreen', 'stream': True})
            start.assert_called_once_with('offscreen', None, True, False)
            ready = {**ready, 'key': False}
            with self.assertRaises(server.Refused):
                server.start_league({'screen': 'offscreen', 'stream': True})

    def test_a_video_needs_a_picture_and_room(self):
        ready, room = {'installed': True, 'key': False, 'video': None, 'delay': 15}, [True]
        with mock.patch.object(server, 'refuse_if_busy'), mock.patch.object(server.connection, 'load', return_value={'web': 'x'}), mock.patch.object(server.jobs, 'start_league') as start, \
                mock.patch.object(server.stream, 'view', side_effect=lambda: ready), mock.patch.object(server.stream, 'room', side_effect=lambda: room[0]):
            server.start_league({'screen': 'offscreen', 'record': True})  # without any YouTube account
            start.assert_called_once_with('offscreen', None, False, True)
            with self.assertRaises(server.Refused):
                server.start_league({'screen': 'hidden', 'record': True})
            room[0] = False
            with self.assertRaises(server.Refused):
                server.start_league({'screen': 'offscreen', 'record': True})

    def test_a_video_is_named_after_its_match(self):
        videos = stream.RECORDINGS
        videos.mkdir(parents=True)
        (videos / 'old.mp4').touch()
        saving = stream.Stream(None)
        with mock.patch.object(stream.time, 'sleep'):
            saving.record('A match that failed')
            (videos / '2026-12-19 19-00-00.mp4').touch()
            saving.record('Fox + Falco vs Mr. Game & Watch + "Dr/Mario"')
            (videos / '2026-12-19 20-00-00.mp4').touch()
            saving.record('Fox + Falco vs Mr. Game & Watch + "Dr/Mario"')  # game 2
            self.assertTrue(saving.want['record'])
            self.assertFalse(saving.want['stream'])
            saving.keep()
            saving.keep()
        self.assertFalse(saving.want['record'])
        self.assertEqual(sorted(v.name for v in videos.iterdir()), ['2026-12-19 19-00-00 A match that failed.mp4', '2026-12-19 20-00-00 Fox + Falco vs Mr. Game & Watch + DrMario.mp4', 'old.mp4'])

    def test_one_unreadable_answer_is_not_a_failure(self):
        saving, clock, answer = stream.Stream(None), [1000.0], [{'recording': True}]
        saving.want['record'], saving.started = True, 900.0
        with mock.patch.object(saving, '_running', return_value=True), mock.patch.object(stream.time, 'monotonic', side_effect=lambda: clock[0]), \
                mock.patch.object(stream.jobs, 'read_json', side_effect=lambda path: answer[0]):
            for answer[0], later, state in (({'recording': True}, 0, 'live'), (None, 2, 'live'), ({'recording': False}, 10, 'failed'), ({'recording': True}, 2, 'live')):
                clock[0] += later
                saving._read()
                self.assertEqual(saving.state, state)

    def test_without_a_site_only_the_game_is_shown(self):
        self.assertEqual(sorted(s['id'] for s in stream.scene(None)['sources']), ['game_capture', 'scene', 'wasapi_process_output_capture'])


class Rehearsals(unittest.TestCase):
    def test_youtube_requires_an_explicit_rehearsal_choice(self):
        form = {'testSeason': 'test', 'screen': 'tv', 'stream': True}
        with mock.patch.object(server, 'refuse_if_busy'), mock.patch.object(server.connection, 'load', return_value={'web': 'x'}), \
                mock.patch.object(server, 'test_seasons', return_value=[{'id': 'test'}]), mock.patch.object(server.jobs, 'start_league') as start, \
                mock.patch.object(server.stream, 'view', return_value={'installed': True, 'key': True, 'video': 'v'}):
            with self.assertRaises(server.Refused):
                server.start_league(form)
            with self.assertRaises(server.Refused):
                server.start_league({**form, 'stream': False, 'testSeason': 'real'})
            start.assert_not_called()
            server.start_league({**form, 'stream': False})
            start.assert_called_once_with('tv', None, False, False, test_season='test', games_only=False, test_site=False)
            server.start_league({**form, 'testYouTube': True, 'gamesOnly': True})
            start.assert_called_with('tv', None, True, False, test_season='test', games_only=True, test_site=False)

    def test_the_test_site_is_listed_beside_the_live_one_and_used_with_its_own_pairing(self):
        live, here = {'api': 'https://live', 'token': 'l', 'web': 'w'}, {'api': 'http://127.0.0.1:3310', 'token': 'h', 'web': 'w'}
        with mock.patch.object(server.testsite, 'on', return_value=True), mock.patch.object(server.connection, 'load', side_effect=lambda test=False: here if test else live), \
                mock.patch.object(server.service.Api, 'post', autospec=True, side_effect=lambda api, *a, **k: [{'id': api.token, 'name': 'S'}]), \
                mock.patch.object(server, 'refuse_if_busy'), mock.patch.object(server.jobs, 'start_league') as start:
            self.assertEqual([(s['id'], s['name'], s.get('testSite')) for s in server.test_seasons()], [('h', 'S (test site)', True), ('l', 'S', None)])
            for season, used in [('h', True), ('l', False)]:
                server.start_league({'testSeason': season, 'screen': 'tv'})
                self.assertIs(start.call_args.kwargs['test_site'], used)

    def test_the_pairing_of_the_test_site_never_reaches_its_log(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(server.testsite, 'LOG', server.Path(folder) / 'log'), mock.patch.object(server.connection, 'save') as save:
            ready = mock.Mock()
            server.testsite.follow(mock.Mock(stdout=['PAIR {"token": "secret"}\n', 'api listening on 3310\n']), ready)
            save.assert_called_once_with({'token': 'secret'}, test=True)
            self.assertNotIn('secret', (server.Path(folder) / 'log').read_text(encoding='utf-8'))

    def test_games_only_passes_every_countdown_by_itself(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(server.rehearsal, 'NEXT', server.Path(folder) / 'next'), \
                mock.patch.object(server.service.Api, 'post', return_value={'ticket': 'private', 'kind': 'idle'}) as post:
            api = league.Rehearsal({'api': 'https://api.example', 'token': 'pc'}, 'test', True)
            for _ in range(2):
                api.post('/runner/jobs/claim')
                self.assertTrue(post.call_args.args[1]['skip'])

    def test_quick_match_capture_follows_game(self):
        for game, exe in [('ssb64', 'EmuHawk.exe'), ('melee', 'Slippi_Dolphin_worker2.exe'), ('brawl', 'Dolphin.exe'), ('project-m', 'Dolphin.exe'), ('smash4', 'Cemu.exe')]:
            scene = stream.scene(None, game=game)
            expected = 'Fantasy Smash:none:' + exe
            sources = {s['name']: s['settings'] for s in scene['sources']}
            self.assertEqual(sources['Game']['capture_mode'], 'window')
            for name in ('Game', 'Game sound'):
                self.assertEqual(sources[name]['window'], expected)
                self.assertEqual(sources[name]['priority'], stream.EXACT_PROGRAM)
            self.assertEqual(scene['modules']['scripts-tool'][0]['settings']['game'], expected)
            sound = next(s for s in scene['sources'] if s['name'] == 'Game sound')
            self.assertEqual([sound['volume'], sound['muted'], sound['mixers']], [stream.LOUDER[game], True, 255])
        self.assertEqual(set(stream.LOUDER), set(stream.CAPTURE))
        with self.assertRaises(KeyError):
            stream.scene(None, game='unknown')

    def test_tv_and_obs_use_only_the_private_read_ticket(self):
        web = {'site': 'https://web.example', 'ticket': 'read-only'}
        sources = {s['name']: s for s in stream.scene(web)['sources']}
        self.assertEqual(sources['Scoreboard']['settings']['url'], 'https://web.example/live?tv&rehearsal#show=read-only')
        self.assertEqual(sources['Pop-ups']['settings']['url'], 'https://web.example/live/overlay?rehearsal#show=read-only')
        self.assertEqual(stream.page_url(web, '/live/overlay?key'), 'https://web.example/live/overlay?key&rehearsal#show=read-only')

    def test_clock_and_skip_are_private_and_do_not_wait_for_the_calendar(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(server.rehearsal, 'NEXT', server.Path(folder) / 'next'), \
                mock.patch.object(server.service.Api, 'post') as post:
            post.return_value = {'ticket': 'private'}
            api = league.Rehearsal({'api': 'https://api.example', 'token': 'pc'}, 'test')
            broadcast = mock.Mock()
            runner = league.LeagueRunner(api, mock.Mock(), folder, mock.Mock(), broadcast)
            post.return_value = {'kind': 'idle', 'onAir': True, 'label': 'opening'}
            with mock.patch.object(runner, 'stopping', return_value=False):
                self.assertFalse(runner.play_next())
            broadcast.start.assert_called_once()
            with mock.patch.object(server.jobs, 'league', return_value={'state':'playing', 'testSeason':'test'}):
                with self.assertRaises(server.Refused):
                    server.next_segment({})
            with mock.patch.object(server.jobs, 'league', return_value={'state':'waiting','testSeason':'test','cue':api.cue}):
                server.next_segment({})
            api.post('/runner/jobs/claim')
            self.assertEqual(post.call_args.args[0], '/runner/rehearsal/step')
            self.assertTrue(post.call_args.args[1]['skip'])
            api.post('/runner/jobs/claim')
            self.assertFalse(post.call_args.args[1]['skip'])
            api.post('/runner/video', {'videoId':'test'})
            self.assertEqual(post.call_args.args[0], '/runner/rehearsal/video')
            with mock.patch.object(league.time, 'sleep', side_effect=AssertionError('calendar wait')):
                self.assertTrue(runner.before_game(Timing().job('2099-01-01T00:00:00Z'), 1))
                self.assertTrue(runner.before_game(Timing().job('2099-01-01T00:00:00Z'), 2))

    def test_recording_includes_the_entire_show(self):
        with mock.patch.object(league, 'Stream') as builder:
            obs = builder.return_value
            obs.name = None
            show = league.ShowRecording({'web': 'local'}, mock.Mock(), None, True)
            show.start()
            obs.record.assert_called_once_with('Test season rehearsal')
            show.film({})
            with mock.patch.object(highlights.threading, 'Timer'):
                show.wrap()
                show.follow({'label': 'postgame'})
                obs.stop_clips.assert_not_called()
                show.follow({'label': 'pregame'})
                show.follow({'label': 'pregame'})
            obs.stop_clips.assert_called_once()  # Next segment ends the clips
            obs.keep.assert_not_called()
            show.stop()
            obs.stop.assert_called_once()


if __name__ == '__main__':
    unittest.main()


class PracticeTeams(unittest.TestCase):
    def test_each_games_current_season_is_offered(self):
        import connection
        answers = {
            '/v1/seasons': [{'id': 'm2', 'game_id': 'melee', 'name': 'Season 2', 'phase': 'drafting'},
                            {'id': 'r1', 'game_id': 'smash-remix', 'name': 'Smash Remix Season 1', 'phase': 'drafting'},
                            {'id': 'm1', 'game_id': 'melee', 'name': 'Season 1', 'phase': 'regular'}],
            '/v1/seasons/m2/standings': [{'id': 'b', 'name': 'Bravo'}, {'id': 'a', 'name': 'Alpha'}],
            '/v1/seasons/r1/standings': [{'id': 'w', 'name': 'Wolves'}],
        }
        with mock.patch.object(connection, 'get', lambda link, path: answers[path]):
            self.assertEqual([t['name'] for t in connection.teams({})], ['Alpha (Season 2)', 'Bravo (Season 2)', 'Wolves (Smash Remix Season 1)'])
