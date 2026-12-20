"""Desktop election and menu tests. No broadcast or emulator."""
import os
import unittest
from unittest.mock import patch
import desktop
import matchnight
import jobs


class MatchNight(unittest.TestCase):
    def test_default_display(self):
        two, one = ['A','B','offscreen','hidden'], ['A','offscreen','hidden']
        self.assertEqual(matchnight.default_display(two, None), 1)  # the TV, as the old page chose
        self.assertEqual(matchnight.default_display(one, None), 0)  # never hidden by default
        self.assertEqual(matchnight.default_display(two, 'hidden'), 3)  # a saved choice wins
        self.assertEqual(matchnight.default_display(one, 'B'), 0)  # a screen that is gone
        self.assertEqual(matchnight.default_display(['offscreen','hidden'], None), 1)

    def session(self):
        return matchnight.Session({'api':'http://localhost','token':'test'},
                                  {'screen':'hidden','stream':False,'record':False})

    def test_standby_and_transfer(self):
        s = self.session()
        calls = []
        def grant(stop=False):
            if stop:
                calls.append('release')
                return 'off'
            return ['standby','active','yield'][len(calls)]
        def wait(seconds):
            calls.append('wait')
            if len(calls) >= 3:
                s.cancel.set()
        with patch.object(s,'lease',side_effect=grant), patch.object(s.cancel,'wait',side_effect=wait), \
             patch.object(matchnight.server,'start_league') as start, patch.object(jobs,'stop_league') as stop, \
             patch.object(jobs,'is_watching',return_value=False), patch.object(jobs,'league_on',return_value=True):
            s.run()
            start.assert_called_once_with(s.form)
            stop.assert_called_once_with(True)
            self.assertTrue(s.done)
            self.assertNotIn('FS_MATCH_SESSION',os.environ)

    def test_expired_connection_stops(self):
        s = self.session()
        s.worker = True
        with patch.object(s,'lease',side_effect=TimeoutError()), \
             patch.object(s.cancel,'wait',side_effect=lambda seconds:s.cancel.set()), \
             patch.object(jobs,'league_on',return_value=True), patch.object(jobs,'stop_league') as stop:
            s.run()
            stop.assert_called_once_with(True)

    def test_standby_never_starts(self):
        s = self.session()
        with patch.object(s,'lease',return_value='standby'), \
             patch.object(s.cancel,'wait',side_effect=lambda seconds:s.cancel.set()), \
             patch.object(matchnight.server,'start_league') as start:
            s.run()
            start.assert_not_called()


if __name__ == '__main__':
    unittest.main()
