"""Exercise the desktop's balance worker without launching an emulator or changing Windows tasks."""
import datetime
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desktop
import game_balance
import games
import jobs
import nightly
import overnight


class GameBalanceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.image = self.root / 'test.fake'
        self.image.write_bytes(b'fixture')
        self.folder = self.root / 'fake' / '2026-12-20'

    def run_games(self, allowed=lambda: True):
        game_balance.run(games.FAKE, self.image, self.folder, 2, allowed)

    def test_resume_and_report(self):
        self.run_games(iter([True, False]).__next__)
        first, = game_balance.results(self.folder.parent)
        first_time = first.stat().st_mtime_ns
        self.run_games()
        files = game_balance.results(self.folder.parent)
        self.assertEqual(len(files), 2)
        self.assertEqual(first.stat().st_mtime_ns, first_time)
        a, b = [json.loads(path.read_text())['settings'] for path in files]
        self.assertEqual(a['stage'], b['stage'])
        self.assertEqual(a['items'], b['items'])
        for p, q in zip(a['fighters'], b['fighters'][2:] + b['fighters'][:2]):
            self.assertEqual(dict(p, team=1-p['team']), q)
        for view in ['fighters', 'levels', 'stages']:
            count, rows = game_balance.report(games.FAKE, self.folder.parent, view)
            self.assertEqual(count, 2)
            self.assertEqual(sum(r['games'] for r in rows), 2 if view == 'stages' else 8)
            self.assertTrue(all(r['winRate'] == (0 if view == 'stages' else 50) for r in rows))

    def test_changed_image_rejected_on_resume(self):
        self.run_games(lambda: False)
        self.image.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'build'):
            self.run_games()
        self.assertFalse(game_balance.results(self.folder.parent))

    def test_reject_unverified(self):
        with patch('fake_adapter.FakeAdapter.verify', return_value=['stage mismatch']):
            with self.assertRaisesRegex(ValueError, 'stage mismatch'):
                self.run_games()
        self.assertFalse(game_balance.results(self.folder.parent))

    def test_status_isolated(self):
        self.run_games()
        job = dict(game='fake', folder=self.folder.name, until='08:00')
        with patch.object(nightly, 'NIGHTS', self.root), patch.object(nightly, 'EARLIER', []), patch.object(jobs, 'balance', return_value=job):
            self.assertEqual(jobs.balance_status('fake')['thisRun'], 2)
            self.assertEqual(jobs.balance_status()['total'], 0)
            self.assertTrue(jobs.balance_status()['running'])

    def test_pause_preserves_game_and_image(self):
        until = (datetime.datetime.now() + datetime.timedelta(hours=1)).strftime('%H:%M')
        job = dict(game='fake', image=str(self.image), until=until)
        with patch.object(jobs, 'balance', side_effect=[job, None]), patch.object(jobs, 'stop'), patch.object(jobs, 'start') as start:
            jobs.resume_balance(jobs.pause_balance())
            self.assertEqual(start.call_args.args[-4:], ('--game', 'fake', '--image', str(self.image)))

    def test_recent_matches_filter_before_limit(self):
        rows = [{'winner': 0}, {'game': 'fake', 'winner': 1}]
        (self.root / 'history.jsonl').write_text('\n'.join(map(json.dumps, rows)))
        with patch.object(jobs, 'FOLDER', self.root):
            self.assertEqual(jobs.history(1, 'melee'), rows[:1])
            self.assertEqual(jobs.history(1, 'fake'), rows[1:])

    def test_schedule_defaults_to_melee(self):
        with patch.object(overnight, 'CHOICE', self.root / 'choice.json'):
            self.assertEqual(overnight.selected(), 'melee')
            jobs.write_json(overnight.CHOICE, {'game':'fake'})
            self.assertEqual(overnight.selected(), 'fake')


if __name__ == '__main__':
    unittest.main()
