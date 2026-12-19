"""Quick checks that need no emulator. Run: .runner-venv\\Scripts\\python.exe tools/control/test_control.py"""

import http.client
import json
import threading
import unittest
from unittest import mock

import server
from common import HEADERS


def form(**changes):
    return {'fighters': [{'character': c, 'level': 9} for c in (2, 20, 9, 0)], 'items': [['12'], ['11']], 'stage': '31', 'frequency': 'medium',
            'stocks': '4', 'home': 0, **changes}


class Settings(unittest.TestCase):
    def test_form_becomes_a_match(self):
        settings = server.match_settings(form())
        self.assertEqual([f['handicap'] for f in settings['fighters']], [5.25, 5.25, 5, 5])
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


if __name__ == '__main__':
    unittest.main()
