"""Where the games folder is found. Needs no emulator and no game files."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import folders


class Folders(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve() / 'project'
        self.tree = self.root / '.claude' / 'worktrees' / 'one'
        (self.root / '.git' / 'worktrees' / 'one').mkdir(parents=True)
        self.tree.mkdir(parents=True)
        (self.tree / '.git').write_text(f'gitdir: {(self.root / ".git/worktrees/one").as_posix()}\n', encoding='utf8')
        clean = mock.patch.dict(os.environ)
        clean.start()
        self.addCleanup(clean.stop)
        os.environ.pop('FS_GAMES', None)

    def setting(self, place, value, encoding='utf8'):
        file = place / '.runner-local' / 'control' / 'folders.json'
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(value, encoding=encoding)

    def test_a_worktree_finds_the_project_root(self):
        self.assertEqual(folders.project_root(self.tree), self.root)
        self.assertEqual(folders.project_root(self.root), self.root)

    def test_without_a_setting_it_is_in_the_project_root(self):
        for place in (self.root, self.tree):
            self.assertEqual(folders.games_folder(place), self.root / '.runner-local' / 'games')

    def test_the_project_roots_setting_counts_in_a_worktree(self):
        self.setting(self.root, json.dumps({'games': 'C:/x/games'}), 'utf-8-sig')  # as Windows PowerShell saves it
        for place in (self.root, self.tree):
            self.assertEqual(folders.games_folder(place), Path('C:/x/games'))

    def test_the_environment_goes_first(self):
        self.setting(self.root, json.dumps({'games': 'C:/x/games'}))
        os.environ['FS_GAMES'] = 'C:/y'
        self.assertEqual(folders.games_folder(self.tree), Path('C:/y'))

    def test_a_broken_setting_is_not_passed_over(self):
        self.setting(self.root, '{"games": ')
        with self.assertRaises(ValueError):
            folders.games_folder(self.root)


if __name__ == '__main__':
    unittest.main()
