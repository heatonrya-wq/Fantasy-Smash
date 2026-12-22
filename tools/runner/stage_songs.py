"""Which song a match plays, for games whose runner always sets one: the voted song, or a draw from the stage's own."""

import random

from adapter import GameFailed


def pick(songs, settings, rand=random):
    """The song's ID from the stage's rows of (song, title, odds): the voted one, or one drawn by the game's own odds."""
    if settings.get('song'):
        song = int(settings['song'])
        if song not in [row[0] for row in songs]:
            raise GameFailed(f"Stage {settings['stage']} has no song {song}")
        return song
    return rand.choices([row[0] for row in songs], [row[2] for row in songs])[0]
