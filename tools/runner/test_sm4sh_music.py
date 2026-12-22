"""Smash 4's song lists in memory: finding a stage's row and leaving only the voted song. No emulator."""
import struct
import types
import unittest

import games
import sm4sh3ds_adapter
import sm4sh3ds_songs
import sm4sh_adapter
import sm4sh_music as music
import sm4sh_songs
from adapter import GameFailed

ROW = ((10, 1), (11, 2), (12, 2), (13, 3))
MODULE = types.SimpleNamespace(ROWS={1: ROW}, SONGS={5: ((1,), ((10, 'Ten', 100), (11, 'Eleven', 50), (13, 'Thirteen', 25)))})
BASE = 0x1000


class Memory:
    """The row at the given places: linked and big-endian (Wii U), or in a line and little-endian (3DS)."""

    def __init__(self, layout, places):
        self.data, self.layout, self.places = bytearray(0x1000), layout, places
        for k, ((song, number), place) in enumerate(zip(ROW, places)):
            struct.pack_into(layout['order'] + 'ihhi', self.data, place, song, number, -1, 50)
            if not layout['step']:
                struct.pack_into('>I', self.data, place - 8, BASE + places[(k + 1) % len(places)] - 8)

    def read(self, address, size):
        return bytes(self.data[address - BASE:address - BASE + size])

    def write(self, address, data):
        self.data[address - BASE:address - BASE + len(data)] = data

    def set(self, song):
        music.set_song(self.read, self.write, [(BASE, self.data)], MODULE, 5, song, self.layout)
        return [struct.unpack_from(self.layout['order'] + 'i', self.data, place + 8)[0] for place in self.places]


class Setting(unittest.TestCase):
    def test_wii_u_list_keeps_only_the_voted_song_with_all_its_parts(self):
        self.assertEqual(Memory(music.WIIU, [0x100, 0x400, 0x200, 0x700]).set('11'), [0, 100, 100, 0])

    def test_3ds_row_keeps_only_the_voted_song(self):
        self.assertEqual(Memory(music.N3DS, [0x100, 0x140, 0x180, 0x1C0]).set('13'), [0, 0, 0, 100])

    def test_another_stages_song_and_a_missing_list_are_refused(self):
        with self.assertRaises(GameFailed):
            Memory(music.N3DS, [0x100, 0x140, 0x180, 0x1C0]).set('9')
        with self.assertRaises(GameFailed):
            Memory(music.N3DS, [0x100, 0x140, 0x180, 0x300]).set('10')


class Lists(unittest.TestCase):
    def test_every_stage_lists_its_songs_once_and_its_rows_have_them(self):
        for game, module in (('smash4', sm4sh_songs), ('smash4-3ds', sm4sh3ds_songs)):
            self.assertEqual(set(module.SONGS), set(games.get(game).stages))
            for places, own in module.SONGS.values():
                self.assertEqual(len({s[0] for s in own}), len(own))
                self.assertEqual(len({s[1] for s in own}), len(own))
                if module is sm4sh_songs:
                    self.assertEqual(len({module.BANKS[s[0]] for s in own}), len(own))
                for place in places:
                    self.assertLessEqual({s[0] for s in own}, {song for song, _ in module.ROWS[place]})


class ReadBack(unittest.TestCase):
    def test_wii_u_song_from_the_bank_it_loaded(self):
        adapter = sm4sh_adapter.Sm4shAdapter('none')
        for name, song in ((b'snd_bgm_W04_MR_BrinstarShinbu.nus3bank', 1808), (b'snd_bgm_CRS01_Menu.nus3bank', None)):
            adapter.memory = types.SimpleNamespace(read=lambda address, size: name.ljust(size, b'\0'))
            self.assertEqual(adapter._song(14), song)

    def test_3ds_song_from_its_id(self):
        adapter = sm4sh3ds_adapter.Sm4sh3dsAdapter('none')
        for playing, song in ((1270, 1270), (1276, None)):  # the menu's music is not the stage's
            adapter.rpc = types.SimpleNamespace(read=lambda address, size: struct.pack('<i', playing))
            self.assertEqual(adapter._song(9), song)


if __name__ == '__main__':
    unittest.main()
