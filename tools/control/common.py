"""Settings the launcher and the server share. Kept light so the icon opens quickly."""

import os
from pathlib import Path

PORT = int(os.environ.get('FANTASY_SMASH_CONTROL_PORT', 3190))  # a test copy uses another one
URL = f'http://127.0.0.1:{PORT}'
HERE = Path(__file__).resolve().parent
HEADERS = {'X-Fantasy-Smash': '1', 'Content-Type': 'application/json'}


def code_version():
    """Changes when the code does, so the icon never opens an old copy."""
    files = [*HERE.glob('*.py'), *HERE.glob('*.html'), *(HERE.parent / 'runner').glob('*.py')]
    return str(max(file.stat().st_mtime_ns for file in files))
