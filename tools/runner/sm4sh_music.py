"""Which song a Smash 4 battle plays, on Wii U and 3DS.

The game reads its song lists from sound/config/bgm_mymusic.mmb at boot, into a row of songs for each stage, and draws one by
its odds. The runner leaves odds only on the song it wants, before the stage select. A song in memory has its music ID at 0, its
number in the row at 4 (16 bits) and its odds at 8. A song in parts has several entries with one number.
Wii U: big-endian, a linked list (the next song's address is 8 before each song) with the odds again at 0x3C.
3DS: little-endian, one after another, 0x40 apart. Found in memory snapshots of both games (December 22, 2026).
"""

import struct

from adapter import GameFailed

WIIU = {'order': '>', 'step': None, 'odds': (8, 0x3C)}
N3DS = {'order': '<', 'step': 0x40, 'odds': (8,)}


def find(regions, row, layout):
    """Every copy of this row, as the addresses of its songs. regions are (address, bytes) pairs of memory."""
    regions = [(start, bytes(data)) for start, data in regions]
    entries = [struct.pack(layout['order'] + 'ih', *song) for song in row]

    def at(address, size):
        for start, data in regions:
            if start <= address and address + size <= start + len(data):
                return data[address - start:address - start + size]
        return b''
    found = []
    for start, data in regions:
        i = data.find(entries[0])
        while i >= 0:
            songs = [start + i]
            for entry in entries[1:]:
                if layout['step']:
                    songs.append(songs[-1] + layout['step'])
                else:
                    link = at(songs[-1] - 8, 4)
                    songs.append(struct.unpack('>I', link)[0] + 8 if link else 0)
                if at(songs[-1], 6) != entry:
                    break
            else:
                found.append(songs)
            i = data.find(entries[0], i + 1)
    return found


def set_song(read, write, regions, module, stage, song, layout):
    """Leaves only this song (its ID as text) in the stage's rows. module is sm4sh_songs or sm4sh3ds_songs."""
    places, own = module.SONGS[stage]
    if int(song) not in {s[0] for s in own}:
        raise GameFailed(f"Not one of the stage's songs: {song}")
    for place in places:
        row = module.ROWS[place]
        numbers = {number for music, number in row if music == int(song)}
        copies = find(regions, row, layout)
        if not numbers or not copies:
            raise GameFailed("Smash 4's song list for this stage was not found")
        for songs in copies:
            for address, (_, number) in zip(songs, row):
                odds = struct.pack(layout['order'] + 'i', 100 if number in numbers else 0)
                for offset in layout['odds']:
                    write(address + offset, odds)
                    if read(address + offset, 4) != odds:
                        raise GameFailed('Smash 4 did not take the song')
