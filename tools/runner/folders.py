"""The games folder: a folder outside the project for what is too big or too private for Git. It holds the game files, the
documents of the old seasons ("Past seasons") and the data of the trait tests ("Trait tests").

It differs from computer to computer, so no path is written in the code. The first of these that is set counts:
1. The environment variable FS_GAMES.
2. "games" in .runner-local/control/folders.json, which Git ignores: in this checkout, then in the project root when this is
   a worktree. folders.example.json beside this file shows what goes in it.
3. .runner-local/games in the project root.
"""

import json
import os
from pathlib import Path

CHECKOUT = Path(__file__).resolve().parents[2]


def project_root(checkout=CHECKOUT):
    """The main checkout, also when this file is in a worktree. An installed app has no Git: its own folder."""
    link = Path(checkout) / '.git'
    if link.is_file():  # a worktree's .git is a file: "gitdir: <main checkout>/.git/worktrees/<name>"
        folder = (link.parent / link.read_text(encoding='utf8').partition('gitdir:')[2].strip()).resolve()
        if folder.parent.name == 'worktrees':
            return folder.parents[2]
    return Path(checkout)


def games_folder(checkout=CHECKOUT):
    if os.environ.get('FS_GAMES'):
        return Path(os.environ['FS_GAMES'])
    root = project_root(checkout)
    for place in dict.fromkeys((Path(checkout), root)):
        file = place / '.runner-local' / 'control' / 'folders.json'
        if file.is_file():  # one that can't be read stops the program: another folder would look like lost data
            games = json.loads(file.read_text(encoding='utf-8-sig')).get('games')
            if games:
                return Path(games)
    return root / '.runner-local' / 'games'
