"""Every runner file the app's code imports is on build.ps1's list. A missing one only shows when that game starts."""

import ast
import re
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNNER = HERE.parent / 'runner'
NOT_SHIPPED = {'fake_adapter'}  # a pretend game for tests


def imports(path):
    for node in ast.walk(ast.parse(path.read_text(encoding='utf8'))):
        if isinstance(node, ast.Import):
            yield from (name.name for name in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            yield node.module


class BuildList(unittest.TestCase):
    def test_every_imported_runner_file_is_packed(self):
        lines = (HERE / 'build.ps1').read_text(encoding='utf8').splitlines()
        packed = set(re.findall(r"'(\w+)'", next(line for line in lines if "'adapter','service'" in line)))
        needed = {name for module in packed for name in imports(RUNNER / f'{module}.py') if (RUNNER / f'{name}.py').exists()}
        self.assertEqual(needed - packed - NOT_SHIPPED, set())


if __name__ == '__main__':
    unittest.main()
