"""Smash 4's song table: finding a stage's songs in it and leaving only the voted one. No emulator."""
import struct
import unittest

import games
import sm4sh3ds_songs
import sm4sh_music as music
import sm4sh_songs
from adapter import GameFailed


def table(*places):
    """A table like the game's. Each place is a list of (music ID, number, odds)."""
    body, offsets = b'', []
    for songs in places:
        offsets.append(len(body))
        body += struct.pack('<I', len(songs)) + b''.join(
            struct.pack('<ihhi', music_id, number, 0, odds).ljust(music.ENTRY, b'\0') for music_id, number, odds in songs)
    return music.MAGIC + struct.pack('<I', len(places)) + struct.pack(f'<{len(places)}I', *offsets) + bytes(0x20) + body


DATA = table([(9, 0, 100)], [(10, 0, 100), (11, 1, 50), (12, 1, 50), (13, 2, 25)])
SONGS = ((1,), ((10, 'Ten', 100), (11, 'Eleven', 50), (13, 'Thirteen', 25)))


class Table(unittest.TestCase):
    def test_only_the_voted_song_keeps_odds_with_all_its_parts(self):
        memory = bytearray(0x100) + bytearray(DATA) + bytearray(0x100)

        def write(at, data):
            memory[at:at + len(data)] = data
        read = lambda at, n: bytes(memory[at:at + n])  # noqa: E731
        self.assertEqual(music.size(read, 0x100), len(DATA))
        music.set_song(read, write, [0x100], SONGS, '11')
        rows = music.rows(read(0x100, len(DATA)))
        self.assertEqual([r[3] for r in rows[0]], [100])  # another stage's row is left alone
        self.assertEqual([r[3] for r in rows[1]], [0, 100, 100, 0])

    def test_another_stages_song_is_refused(self):
        with self.assertRaises(GameFailed):
            music.odds_for(DATA, SONGS, '9')

    def test_no_table_is_an_error(self):
        with self.assertRaises(GameFailed):
            music.set_song(lambda at, n: bytes(n), None, [0x10], SONGS, '10')


class Lists(unittest.TestCase):
    def test_every_stage_lists_its_songs_once(self):
        for game, songs in (('smash4', sm4sh_songs.SONGS), ('smash4-3ds', sm4sh3ds_songs.SONGS)):
            self.assertEqual(set(songs), set(games.get(game).stages))
            for _, own in songs.values():
                self.assertEqual(len({s[0] for s in own}), len(own))
                self.assertEqual(len({s[1] for s in own}), len(own))


if __name__ == '__main__':
    unittest.main()
