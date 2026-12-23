"""Offline desktop controls. No game file or display required."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desktop


class LocalTests(unittest.TestCase):
    def test_setup(self):
        match = desktop.settings([(1,9),(2,8),(3,7),(4,6)], 8, 4, 1, [4,None,6,7], 'medium')
        self.assertEqual(match['item_owners'], {'4':0,'6':1,'7':1})
        self.assertEqual([f['handicap'] for f in match['fighters']], [5,5,5.1875,5.1875])

    def test_reject_duplicate_items(self):
        with self.assertRaises(ValueError):
            desktop.settings([(1,9)]*4, 8, 4, 1, [4,None,4,7], 'medium')

    def test_disc(self):
        with tempfile.TemporaryDirectory() as folder:
            disc = Path(folder) / 'any name.iso'
            disc.write_bytes(b'invalid')
            with self.assertRaises(ValueError):
                desktop.verify(disc)
            other = Path(folder) / 'test.fake'
            other.write_bytes(b'test')
            self.assertEqual(desktop.verify(other, 'fake'), desktop.games.sha256(other))

    def test_each_game_keeps_its_file(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(desktop, 'DISC', Path(folder) / 'disc.json'):
            desktop.jobs.write_json(desktop.DISC, {'path': 'C:/old/melee.iso'})  # from 0.3 and earlier
            self.assertEqual(desktop.read_disc(), {'melee': {'path': 'C:/old/melee.iso'}})
            self.assertFalse(desktop.save_disc('fake', 'C:/a.fake', 'one'))
            self.assertTrue(desktop.save_disc('fake', 'C:/a.fake', 'two'))  # the file changed
            kept = desktop.jobs.read_json(desktop.DISC)
            self.assertEqual(kept['path'], 'C:/old/melee.iso')  # overnight.py still finds Melee
            self.assertEqual(kept['games']['fake']['sha256'], 'two')

    def test_every_game_gets_the_home_boost(self):
        for game in ('melee', 'ssb64', 'smash-remix', 'brawl', 'smash4', 'smash4-3ds', 'ultimate'):
            match = desktop.settings([(1,9),(2,8),(3,7),(4,6)], 8, 3, 0, [None]*4, 'off', game)
            boost = 5 if game in desktop.NO_HOME_BOOST else 5.1875
            self.assertEqual([f['handicap'] for f in match['fighters']], [boost,boost,5,5], game)

    def test_quick_matches_of_ultimate_use_the_final_smash_meter(self):
        for game in ('brawl', 'ultimate'):
            match = desktop.settings([(1,9),(2,8),(3,7),(4,6)], 8, 3, 0, [None]*4, 'off', game)
            self.assertEqual(match.get('final_smash_meter'), True if game == 'ultimate' else None)
        self.assertEqual(desktop.games.get('ultimate').items[desktop.FINAL_SMASH_METER['ultimate']], 'Smash Ball')

    def test_startup(self):
        with patch.object(desktop, 'winreg') as registry:
            registry.OpenKey.side_effect = FileNotFoundError
            self.assertFalse(desktop.startup())
            registry.SetValueEx.assert_not_called()
            desktop.set_startup(True)
            self.assertTrue(registry.SetValueEx.call_args.args[-1].endswith('FantasySmash.exe"'))
            desktop.set_startup(False)
            registry.DeleteValue.assert_called_once()


if __name__ == '__main__':
    unittest.main()
