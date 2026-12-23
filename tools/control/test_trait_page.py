import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import spirit_tests as st
import spirit_runs
import trait_page


class TraitPageTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        patch = mock.patch.object(st, 'ROOT', self.root)
        patch.start()
        self.addCleanup(patch.stop)
        plan = spirit_runs.make_plan(3, 1)
        (self.root / 'round-1').mkdir()
        (self.root / 'round-1' / 'plan.json').write_text(json.dumps(plan))
        spirit_runs.keep(self.root / 'round-1', {'id': 0, 'winner': 1, 'stocksLeft': [0, 2], 'reason': 'stocks', 'frames': 6000, 'seconds': 200, 'at': 1})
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
        self.assertIn('Too few', data['certainty'])
        self.assertTrue(data['findings'] and all(row['low'] <= row['points'] <= row['high'] for row in data['findings']))
        self.assertNotIn('spirit', self.ask('/').decode().lower())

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


if __name__ == '__main__':
    unittest.main()
