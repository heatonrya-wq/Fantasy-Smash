"""Every project file the app's code imports is on build.ps1's lists. A missing one stops the app, or shows only when that game starts."""

import ast
import re
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent
NOT_SHIPPED = {'fake_adapter'}  # a pretend game for tests


def imports(path):
    for node in ast.walk(ast.parse(path.read_text(encoding='utf8'))):
        if isinstance(node, ast.Import):
            yield from (name.name for name in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            yield node.module


class BuildList(unittest.TestCase):
    def test_every_imported_file_is_packed(self):
        lines = (HERE / 'build.ps1').read_text(encoding='utf8').splitlines()
        line = lambda text: next(line for line in lines if text in line and 'Copy-Item' in line)
        packed = {
            'runner': set(re.findall(r"'(\w+)'", line("'adapter','service'"))),
            'control': set(re.findall(r"'(\w+)\.py'", line("'jobs.py'"))),
            'desktop': set(re.findall(r'(\w+)\.py"', line('desktop.py"'))),
        }
        ours = {path.stem for folder in packed for path in (TOOLS / folder).glob('*.py')}
        every = set().union(*packed.values())
        self.assertGreater(min(map(len, packed.values())), 3)
        needed = {name for folder, names in packed.items() for module in names for name in imports(TOOLS / folder / f'{module}.py')}
        self.assertEqual((needed & ours) - every - NOT_SHIPPED, set())
        # The tables they read, too.
        tables = {name for module in packed['runner'] for name in re.findall(r'((?:ultimate_\w+|traitPoints)\.json)', re.sub(r'#.*|"""(?:.|\n)*?"""', '', (TOOLS / 'runner' / f'{module}.py').read_text(encoding='utf8')))
                  if (TOOLS / 'runner' / name).exists() or name == 'traitPoints.json'}
        self.assertEqual({name for name in tables if name not in '\n'.join(lines)}, set())
        self.assertIn("'site_tips.json'", line("'jobs.py'"))  # what trait_tips.py says about items and traits, and the pictures beside it
        self.assertIn("foreach($kind in 'items','pokemon','assist','stages')", '\n'.join(lines))


if __name__ == '__main__':
    unittest.main()
