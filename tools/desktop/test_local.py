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
            with patch.object(desktop, 'DISC_SHA256', desktop.sha256(disc)):
                desktop.verify(disc)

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
