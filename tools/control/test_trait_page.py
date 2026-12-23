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
        self.assertEqual(len(data['tables']), 10)
        for kind, table in data['tables'].items():
            self.assertTrue(table['rows'], kind)
            self.assertTrue(all(len(row) == len(table['columns']) for row in table['rows']), kind)
        fighters = {row[0]: row[1:] for row in data['tables']['Fighters']['rows']}
        last = fighters[data['newest'][0]['fighters'][5]['name']]
        self.assertEqual((last[0], last[1], last[3:]), (1, 100, [105.0, 50.0, 5.0, 2.0, 1.0]))  # won, and first of six
        self.assertNotIn('tables', json.loads(self.ask('/data?1')))
        spirit_runs.keep(self.root / 'round-1', {**self.result, 'id': 2})
        self.assertEqual(json.loads(self.ask('/data?1'))['count'], 2)
        self.assertEqual(len(json.loads(self.ask('/match?round-1/2'))['fighters']), 6)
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
