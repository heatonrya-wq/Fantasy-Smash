"""Compatibility entry point for pinned shortcuts from the browser edition."""
import ctypes
import os
import subprocess
from pathlib import Path


def main():
    desktop = Path(os.environ['LOCALAPPDATA']) / 'Programs/Fantasy Smash Local/FantasySmash.exe'
    if desktop.is_file():
        subprocess.Popen([desktop], cwd=desktop.parent)
    else:
        ctypes.windll.user32.MessageBoxW(None, 'Run FantasySmashSetup.exe to install the Windows app.',
                                       'Fantasy Smash Command Center', 64)


if __name__ == '__main__':
    main()
