"""Orders from the website. No emulator, broadcast or internet."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import jobs
import matchnight
import remote
import server
import stream


class Orders(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        for target, name, value in ((remote, 'FILE', self.folder / 'remote.json'), (stream, 'SOUND', self.folder / 'sound.json')):
            p = patch.object(target, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.panel = MagicMock()
        self.remote = remote.Remote(self.panel)

    def give(self, kind, data=None):
        self.remote.orders.put({'id': 7, 'kind': kind, 'data': data or {}})
        self.remote.poll()

    def test_starts_like_the_buttons(self):
        self.give('league', {'screen': 'A', 'stream': True, 'record': False})
        self.panel.begin.assert_called_once_with('league', {'screen': 'A', 'stream': True, 'record': False})
        self.assertEqual(self.remote.done.get(timeout=1), {'id': 7, 'error': None})

    def test_says_why_it_refused(self):
        self.panel.begin.side_effect = ValueError('Verify a game file first.')
        self.give('practice', {'screen': 'A', 'stream': False, 'record': False, 'home': 'h', 'away': 'a'})
        self.assertEqual(self.remote.done.get(timeout=1)['error'], 'Verify a game file first.')

    def test_unknown_and_switched_off(self):
        self.give('format-disk')
        self.assertIn('update', self.remote.done.get(timeout=1)['error'])
        remote.allow(False)
        self.give('league', {'screen': 'A', 'stream': False, 'record': False})
        self.panel.begin.assert_not_called()
        self.assertIn('turned off', self.remote.done.get(timeout=1)['error'])

    def test_stop_needs_something_on(self):
        self.panel.enabled.return_value = False
        with patch.object(jobs, 'league_on', return_value=False):
            self.give('stop', {'now': True})
        self.assertEqual(self.remote.done.get(timeout=1)['error'], 'Nothing is on')

    def test_settings(self):
        kept = {'video': 'aaaaaaaaaaa', 'delay': 15, 'key': True}
        with patch.object(stream, 'view', return_value=kept), patch.object(server, 'set_stream') as save:
            remote.settings({'delay': 20})
            save.assert_called_once_with({'video': 'aaaaaaaaaaa', 'delay': 20, 'key': ''})  # a blank key keeps the old one
        remote.settings({'musicVolume': 0.3, 'loudness': {'melee': 4}})
        self.assertEqual((stream.sound()['music'], stream.sound()['games']['melee'], stream.sound()['games']['brawl']), (0.3, 4.0, stream.LOUDER['brawl']))
        with self.assertRaises(server.Refused):
            remote.settings({'keyLost': True})

    def test_report_has_no_secrets(self):
        with patch.object(stream, 'load', return_value={'key': 'top-secret', 'video': 'aaaaaaaaaaa', 'delay': 15}), patch.object(stream, 'room', return_value=True), \
             patch.object(server, 'screens', return_value=[{'id': 'A', 'primary': True, 'width': 1920, 'height': 1080}]):
            self.assertNotIn('top-secret', str(remote.report(self.panel)))


class Begin(unittest.TestCase):
    def test_same_checks_as_the_window(self):
        panel = matchnight.Panel.__new__(matchnight.Panel)
        panel.session = None
        with patch.object(jobs, 'league_on', return_value=False), patch.dict('os.environ', {'FS_LOCAL_DISC': 'x'}), \
             patch.object(matchnight.connection, 'load', return_value={'api': 'a', 'token': 't'}), patch.object(server, 'start_league') as start:
            with self.assertRaises(ValueError):
                panel.begin('practice', {'screen': 'hidden', 'stream': True, 'record': False})
            start.assert_not_called()


if __name__ == '__main__':
    unittest.main()
