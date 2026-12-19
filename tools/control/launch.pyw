"""What the taskbar icon runs: start the command center if it is down or out of date, then open it in the browser."""

import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import HEADERS, URL, code_version

START_SECONDS = 20


def running_version():
    try:
        with urllib.request.urlopen(URL + '/api/version', timeout=1) as reply:
            return reply.read().decode()
    except OSError:
        return None


def main():
    version = running_version()
    if version and version != code_version():
        try:
            urllib.request.urlopen(urllib.request.Request(URL + '/api/quit', method='POST', data=b'{}', headers=HEADERS), timeout=2).close()
        except OSError:
            pass
        while running_version():
            time.sleep(0.05)
        version = None
    if not version:
        pythonw = Path(sys.executable).with_name('pythonw.exe')
        subprocess.Popen([pythonw, Path(__file__).with_name('server.py')], cwd=Path(__file__).resolve().parents[2], close_fds=True,
                         creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
        deadline = time.monotonic() + START_SECONDS
        while not running_version() and time.monotonic() < deadline:
            time.sleep(0.05)
    if '--no-browser' not in sys.argv:
        webbrowser.open(URL)


if __name__ == '__main__':
    main()
