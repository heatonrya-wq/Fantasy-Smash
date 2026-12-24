"""The spirit tests' switch and worker, with a stand-in for the game. No emulator."""
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import spirit_tests as st
import background
import batch
import spirit_runs
import turn
import win32event

SLEEPER = [sys.executable, '-c', 'import time; time.sleep(60)']


class Stub:
    """Stands in for the game. does: what a launch does, by number: 'ok', a failure's text, or 'hang' (a real hidden program)."""
    launches = 0

    def __init__(self, does):
        self.does, self.process = does, None

    def setup_match(self, settings, folder):
        Stub.launches += 1
        self.now = self.does(Stub.launches)
        if self.now == 'hang':
            self.process = background.BackgroundProcess(SLEEPER)

    def wait_for_end(self):
        if self.now == 'hang':
            self.process.wait()
            raise batch.GameFailed('Eden closed before the battle ended')
        if self.now != 'ok':
            raise batch.GameFailed(self.now)

    def verify(self, recording, settings):
        return []

    def extract_stats(self, recording):
        return {'winnerTeam': 1, 'endReason': 'stocks', 'lines': [{'teamId': t, 'stocks_remaining': t} for t in (0, 0, 0, 1, 1, 1)]}

    def close(self):
        if self.process:
            self.process.kill_all()


class SpiritTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        Stub.launches = 0
        self.lock = f'FantasySmashSpiritTest{time.time_ns()}'
        for patch in (mock.patch.object(st, 'ROOT', Path(temporary.name) / 'tests'), mock.patch.object(spirit_runs, 'ROUND', 20)):
            patch.start()
            self.addCleanup(patch.stop)
        real = spirit_runs.next_match
        patch = mock.patch.object(spirit_runs, 'next_match', lambda root: real(root, 20))
        patch.start()
        self.addCleanup(patch.stop)
        st.ROOT.mkdir()
        self.windows = []
        self.wanted = lambda: None

    def worker(self, does=lambda n: 'ok', short=lambda: None):
        return st.Worker(lambda show: self.windows.append(show) or Stub(does), lambda: self.wanted(), short, lambda: st.HeavyTurn(self.lock), lambda seconds: None)

    def test_plays_and_counts(self):
        worker = self.worker()
        for _ in range(3):
            self.assertIsNone(worker.step())
        self.assertEqual((st.state()['played'], len(spirit_runs.played(st.ROOT))), (3, 3))
        self.assertEqual(self.worker().played, 3)  # after a restart

    def test_matches_in_one_launch(self):
        self.assertEqual(st.stay(), 5)
        for _ in range(20):
            st.followed()
        self.assertEqual(st.stay(), 10)
        st.followed('left over')
        self.assertEqual(st.stay(), 10)  # once is no pattern
        st.followed()
        st.followed('left over')
        st.followed('left over')
        self.assertEqual((st.stay(), st.switch()['one_a_launch']), (1, 'left over'))
        st.jobs.write_json(st.switch_file(), {**st.switch(), 'one_a_launch': None, 'old_menus': 'x'})
        self.assertEqual(st.stay(), 1)

    def test_a_match_notes_which_of_its_launch_it_was(self):
        worker = self.worker()
        for fight, missed, good, bad in ((1, None, 0, 0), (2, None, 1, 0), (1, 'left over', 1, 1), (2, None, 2, 0)):
            with mock.patch.multiple(Stub, create=True, fight=fight, missed=missed, start_seconds=24.0):
                worker.step()
            self.assertEqual((st.switch().get('followed', 0), st.switch().get('missed', 0)), (good, bad))
        rows = spirit_runs.results(spirit_runs.rounds(st.ROOT)[0]).values()
        self.assertEqual([(r['fight'], r['start']) for r in rows], [(1, 24.0), (2, 24.0), (1, 24.0), (2, 24.0)])
        worker = self.worker(lambda n: 'The battle did not begin as asked')
        with mock.patch.multiple(Stub, create=True, fight=3, missed=None, start_seconds=24.0):
            worker.step()
        self.assertEqual(st.switch()['missed'], 1)

    def test_wrong_percents_twice_in_a_row_are_only_marked_from_then_on(self):
        wrong = 'The battle did not begin as asked: fighter 1 begins at 0%, asked 40%'
        worker = self.worker(lambda n: 'ok' if n == 2 or n > 4 else wrong)
        for _ in range(3):
            worker.step()
        self.assertFalse(st.switch().get('percents_wrong'))  # a good one came between
        worker.step()
        self.assertIn('begins at', st.switch()['percents_wrong'])
        made = []
        make = worker.make_adapter
        worker.make_adapter = lambda show: made.append(make(show)) or made[-1]
        self.assertIsNone(worker.step())  # the run goes on
        self.assertEqual(made[0].ends_match, ('song',))

    def test_a_match_has_the_mod_its_launch_was_started_with(self):
        worker = self.worker()
        worker.versions = lambda: {'plugin': 'the file now'}
        with mock.patch.object(Stub, 'mod', 'what the open game has', create=True):
            worker.step()
        row, = spirit_runs.results(spirit_runs.rounds(st.ROOT)[0]).values()
        self.assertEqual(row['build'], {'plugin': 'what the open ga'})

    def test_which_matches_count_toward_prices(self):
        build = {'plugin': 'a11a'}
        self.assertFalse(spirit_runs.fair({'build': build}))
        self.assertTrue(spirit_runs.fair({'build': build, 'began': [0, 10], 'began_wrong': []}))
        self.assertFalse(spirit_runs.fair({'build': build, 'began': [0, 0], 'began_wrong': ['fighter 2']}))

    def test_a_start_the_faster_menus_spoil_ends_them(self):
        self.addCleanup(setattr, st.ultimate_setup, 'FAST', False)
        for started, tries, off in ((9.0, 1, False), (None, 0, False), (None, 1, True)):  # a battle that failed later says nothing about the menus, and one failed start little
            st.jobs.write_json(st.switch_file(), {**st.switch(), 'old_menus': None})
            worker = self.worker(lambda n: 'cards are wrong')
            worker.played, worker.tries = 1, tries
            with mock.patch.object(Stub, 'start_seconds', started, create=True):
                worker.step()
            self.assertEqual(bool(st.switch().get('old_menus')), off)
        worker = self.worker()
        worker.played = 1
        worker.step()
        self.assertFalse(st.ultimate_setup.FAST)
        self.assertIsNone(st.switch()['old_menus'])  # a match was played, so the next start is a fast one again

    def test_a_match_without_a_winner_is_played_again(self):
        worker = self.worker()
        with mock.patch.object(Stub, 'extract_stats', lambda self, recording: {'winnerTeam': None, 'endReason': 'stocks', 'lines': []}):
            self.assertIsNone(worker.step())
        first = st.state()['game']
        self.assertEqual((worker.played, len(spirit_runs.played(st.ROOT))), (0, 0))
        self.assertIn('No winner', (st.ROOT / 'thrown-away.jsonl').read_text())
        worker.step()
        self.assertEqual((st.state()['game'], worker.played), (first, 1))

    def test_keeps_everything_and_the_tables(self):
        worker = self.worker()
        worker.step()
        with mock.patch.object(Path, 'open', side_effect=PermissionError):  # open in a spreadsheet
            worker.tables.write()
        worker.step()
        count = lambda kind: len((st.ROOT / f'{kind}.csv').read_text(encoding='utf-8-sig').strip().splitlines())
        self.assertEqual((count('matches'), count('fighters')), (3, 13))
        self.worker()  # after a restart: written anew, nothing twice
        self.assertEqual((count('matches'), count('fighters')), (3, 13))

    def test_a_match_people_watch_closes_the_emulator_within_a_second(self):
        asked = []

        def wanted():
            if asked and time.monotonic() > asked[0]:
                return 'Waiting for a match'
        self.wanted = wanted
        worker = self.worker(lambda n: asked.append(time.monotonic() + 0.5) or 'hang')
        self.assertIsNone(worker.step())
        self.assertLess(time.monotonic() - asked[0], 1.5)
        self.assertIn('Waiting for a match', (st.ROOT / 'thrown-away.jsonl').read_text())
        self.assertEqual((st.state()['doing'], worker.failures, spirit_runs.played(st.ROOT)), ('Waiting for a match', [], []))
        self.wanted = lambda: None
        self.assertEqual(spirit_runs.next_match(st.ROOT)[1]['id'], 0)  # played again

    def test_many_matches_in_one_launch(self):
        launched = []

        class Open(Stub):
            def __init__(self, does):
                super().__init__(does)
                launched.append(self)
                self.process = mock.Mock()

            def close(self):
                self.process = None
        worker, room = self.worker(), [5]
        worker.make_adapter, worker.room = lambda show: Open(lambda n: 'ok' if n != 7 else 'crash'), lambda: room[0]
        with mock.patch.object(st, 'switch', lambda: {'on': worker.played < 4}):
            worker.step()  # until it is switched off
        self.assertEqual((len(launched), worker.played, launched[0].process), (1, 4, None))
        room[0] = st.ROOM - 0.1
        st.jobs.write_json(st.switch_file(), {'on': True})
        worker.step()  # too little memory to keep it open
        self.assertEqual((len(launched), worker.played), (2, 5))
        room[0] = 5
        worker.step()  # one more, then a failure: closed
        self.assertEqual((len(launched), worker.played, len(worker.failures), launched[2].process), (3, 6, 1, None))

    def test_says_what_to_expect(self):
        st.jobs.write_json(st.switch_file(), {'on': True})
        self.assertIn('expect about 6 an hour   /   first prices in about 10 days', st.describe())
        st.jobs.write_json(st.state_file(), {'played': 1400, 'rate': 7.5, 'doing': 'Playing'})
        self.assertIn('1,400 matches   /   7.5 an hour   /   first prices in about 1 day', st.describe())
        self.assertLess(len(st.describe()), 110)
        st.jobs.write_json(st.state_file(), {'played': 3000, 'rate': 7.5})
        self.assertIn('prices are in the report', st.describe())

    def test_matches_are_shown_until_someone_says_otherwise(self):
        worker = self.worker()
        worker.step()
        self.assertFalse(st.normal_speed())
        st.play_at_normal_speed(True)
        self.assertTrue(st.normal_speed() and st.shown())
        st.show_matches(False)
        worker.step()
        with mock.patch.object(st, 'tend'):
            st.turn_off()
            st.turn_on('game.nsp')  # the choice outlives the switch
        worker.step()
        st.show_matches(True)
        worker.step()
        self.assertEqual(self.windows, [True, False, False, True])

    def test_a_stuck_match_is_closed(self):
        with mock.patch.object(st.Guard.__init__, '__defaults__', (st.match_wanted, 0.5)):
            worker = self.worker(lambda n: 'hang')
            self.assertIsNone(worker.step())
        self.assertEqual(len(worker.failures), 1)

    def test_waits_for_development_work(self):
        _, place = turn.join(self.lock, 'someone', 5)
        worker = self.worker()
        worker.step()
        self.assertEqual((Stub.launches, st.state()['doing']), (0, 'Waiting for development work'))
        place.Close()
        worker.step()
        self.assertEqual(Stub.launches, 1)
        self.assertIsNone(turn.running(self.lock))  # the turn is given back

    def test_a_held_job_does_not_stop_it(self):
        name, place = turn.join(self.lock, 'someone', 5)
        turn.tell(self.lock, name.split()[1], 'hold')
        self.worker().step()
        place.Close()
        self.assertEqual(Stub.launches, 1)

    def test_waits_for_memory(self):
        self.worker(short=lambda: 'Waiting for free memory').step()
        self.assertEqual((Stub.launches, st.state()['doing']), (0, 'Waiting for free memory'))

    def test_the_same_failure_three_times_stops_it(self):
        worker = self.worker(lambda n: f'fighter {n} has no spirit')
        self.assertEqual([worker.step(), worker.step()], [None, None])
        self.assertIn('The same failure came 3 times', worker.step())

    def test_different_failures_pass_over_a_match_first(self):
        texts = ['a', 'b', 'c', 'ok']
        worker = self.worker(lambda n: texts[n - 1])
        self.assertEqual([worker.step() for _ in range(4)], [None] * 4)
        results = spirit_runs.results(spirit_runs.rounds(st.ROOT)[0])
        self.assertEqual((results[0]['problem'], results[1]['winner'], worker.failures), ('c', 1, []))

    def test_the_switch(self):
        st.jobs.write_json(st.switch_file(), {'on': False, 'error': 'x'})
        self.assertIn('Off', st.describe())
        started = []

        def start(script):
            process = background.BackgroundProcess(SLEEPER)
            started.append(process)
            st.jobs.write_json(st.state_file(), {**st.state(), 'pid': process.pid, 'created': st.nightly.created(process.pid)})
        with mock.patch.object(st.jobs, 'start', start):
            st.turn_on('game')
            st.tend()
            self.assertEqual(len(started), 1)
            before = time.monotonic()
            st.turn_off()
            self.assertLess(time.monotonic() - before, 2)
            self.assertIsNotNone(started[0].poll())
            st.tend()
            self.assertEqual((len(started), st.switch()['on']), (1, False))  # off stays off

    def test_a_worker_that_keeps_dying_is_switched_off(self):
        starts = []
        with mock.patch.object(st.jobs, 'start', lambda script: starts.append(script)):
            st.turn_on('game')
            for _ in range(5):
                st.jobs.write_json(st.state_file(), {**st.state(), 'started': 0})
                st.tend()
        self.assertEqual((len(starts), st.switch()['on']), (3, False))
        self.assertIn('stopped unexpectedly', st.describe())

    def test_a_failure_is_tried_again_later_but_off_stays_off(self):
        starts = []
        with mock.patch.object(st.jobs, 'start', lambda script: starts.append(script)):
            st.turn_on('game')
            st.turn_off('a failure')
            self.assertIn('tries again at', st.describe())
            st.jobs.write_json(st.state_file(), {'started': 0})
            st.tend()
            self.assertFalse(st.switch()['on'])  # not yet
            st.jobs.write_json(st.switch_file(), {**st.switch(), 'retry': time.time() - 1})
            st.tend()
            self.assertEqual((st.switch()['on'], st.switch()['retry'], len(starts)), (True, None, 2))
            st.turn_off()  # a person
            st.jobs.write_json(st.state_file(), {'started': 0})
            st.tend()
            self.assertEqual((st.switch()['on'], len(starts)), (False, 2))

    def test_the_page_is_started_when_it_is_gone(self):
        starts = []
        with mock.patch.object(st.jobs, 'start', lambda *a: starts.append(a[0].name)), st.socket.socket() as page:
            page.bind(('127.0.0.1', 0))
            page.listen()
            with mock.patch.object(st, 'PAGE', page.getsockname()[1]):
                st.keep_page()
                self.assertEqual(starts, [])
                page.close()
                st.keep_page()
        self.assertEqual(starts, ['trait_page.py'])

    def test_the_lock_of_a_match_is_noticed(self):
        with mock.patch.object(background, 'take_turn', lambda seconds: None), mock.patch.object(st.jobs, 'league_on', lambda: False), \
                mock.patch.object(st.jobs, 'is_watching', lambda: False):
            self.assertEqual(st.match_wanted(), 'Waiting for a match')

    def test_a_window_can_give_way_to_other_programs(self):
        import win32con
        import win32process
        for more, wanted in (({'window': True}, win32con.NORMAL_PRIORITY_CLASS), ({'window': True, 'low': True}, win32process.BELOW_NORMAL_PRIORITY_CLASS), ({}, win32process.BELOW_NORMAL_PRIORITY_CLASS)):
            process = background.BackgroundProcess(SLEEPER, **more)
            try:
                self.assertEqual(win32process.GetPriorityClass(process._handle), wanted)
            finally:
                process.kill_all()
                process.wait()


if __name__ == '__main__':
    unittest.main()
