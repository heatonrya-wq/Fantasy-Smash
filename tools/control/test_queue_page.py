import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import queue_page as page


class Words(unittest.TestCase):
    def test_a_job_is_named_by_its_own_words_or_a_guess(self):
        self.assertEqual(page.job({'who': 'x', 'what': 'New Donk song, Ultimate', 'command': 'python battle.py'}), {'label': 'New Donk song, Ultimate', 'more': ''})
        self.assertEqual(page.job({'who': 'summons-sm4sh', 'what': '', 'command': 'C:/ultimate/python.exe C:/x/battle.py'}), {'label': 'Teams’ own Pokémon', 'more': 'Smash 4 Wii U · Test battle'})
        self.assertEqual(page.job({'who': 'claude/new-thing', 'what': ''}), {'label': 'New thing', 'more': ''})

    def test_log_lines_lose_commits_ids_and_paths(self):
        self.assertEqual(page.short('Plugin built at 9ce3546 (with x). First hidden Ultimate battle: 7 openings, no freeze; more'), 'First hidden Ultimate battle: 7 openings, no freeze')
        self.assertNotIn('/', page.short('Changed tools/runner/turn.py and one line in admin-tools.tsx for the new season form'))

    def test_each_session_shows_its_newest_line(self):
        import time
        now = time.time()
        rows = page.Page.latest([(now - 60, 'Claude Code (no-markers session)', 'main', 'READY', 'All seven games are clean of markers'), (now - 90, 'claude', 'music-votes', 'in progress', 'Something is being built for songs now'),
                                 (now - 30, 'Claude Code (no-markers session)', 'no-markers', 'waiting', 'One more battle waits in the line')])
        self.assertEqual([(r['label'], r['state']) for r in rows], [('No CPU markers', 'Waiting'), ('Song votes', 'Working')])


class Running(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.notes = page.Notes(Path(folder.name) / 'queue-page.log')

    def text(self):
        return self.notes.path.read_text(encoding='utf8')

    def test_a_start_says_when_the_last_copy_was_killed(self):
        self.notes.started()
        self.assertNotIn('without a reason', self.text())
        self.notes.add('stopped: KeyboardInterrupt')
        self.notes.started()
        self.assertNotIn('without a reason', self.text())
        self.notes.started()
        self.assertIn('without a reason', self.text())

    def test_an_error_is_noted_once_and_the_page_goes_on(self):
        class Broken:
            fails = True

            def get(self):
                if self.fails:
                    raise ValueError('no queue')
                return {'lanes': []}
        broken = Broken()
        server = page.serve(broken, self.notes, 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        address = f'http://127.0.0.1:{server.server_port}/data'
        for _ in range(2):
            with self.assertRaises(urllib.error.HTTPError) as failed:
                urllib.request.urlopen(address, timeout=5)
            failed.exception.close()
        self.assertEqual(self.text().count('ValueError: no queue'), 1)
        broken.fails = False
        with urllib.request.urlopen(address, timeout=5) as reply:
            self.assertEqual(json.load(reply), {'lanes': []})


if __name__ == '__main__':
    unittest.main()
