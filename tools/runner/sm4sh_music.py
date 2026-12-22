"""Which song a Smash 4 battle plays, on Wii U and 3DS.

The game draws a song from bgm_mymusic.mmb, which it keeps in memory: a header, then for each row (a stage, a menu, ...) the
offset of its songs, each 0x3C bytes with the music ID at 0, its number in the row at 4 and its odds at 8. The runner leaves
odds only on the song it wants, before the stage select. A song in parts has several entries with one number. Little-endian on
both consoles. Format: Sm4shExplorer's MyMusicFile.cs.
"""

import struct

from adapter import GameFailed

MAGIC = b'MMB\0\4\0\0\0'
ENTRY = 0x3C


def rows(data):
    """Every row of the table, as (offset, music ID, number, odds) for each song entry."""
    count, = struct.unpack_from('<I', data, 8)
    start, found = 12 + 4 * count + 0x20, []
    for offset in struct.unpack_from(f'<{count}I', data, 12):
        songs, = struct.unpack_from('<I', data, start + offset)
        at = start + offset + 4
        found.append([(at + ENTRY * i, *struct.unpack_from('<ih', data, at + ENTRY * i), *struct.unpack_from('<i', data, at + ENTRY * i + 8))
                      for i in range(songs)])
    return found


def find(regions):
    """Where the table may be: every address holding MAGIC, in (address, bytes) pairs of memory."""
    found = []
    for start, data in regions:
        data = bytes(data)
        at = data.find(MAGIC)
        while at >= 0:
            found.append(start + at)
            at = data.find(MAGIC, at + 1)
    return found


def size(read, at):
    """How many bytes the table at this address takes."""
    count, = struct.unpack('<I', read(at + 8, 4))
    if not 0 < count < 1000:
        return 0
    start = 12 + 4 * count + 0x20
    last = max(struct.unpack(f'<{count}I', read(at + 12, 4 * count)))
    if last > 0x100000:
        return 0
    songs, = struct.unpack('<I', read(at + start + last, 4))
    return start + last + 4 + ENTRY * songs if songs < 1000 else 0


def set_song(read, write, tables, songs, song):
    """Leaves only this song in every copy of the table the game holds (tables: addresses where MAGIC was found)."""
    done = 0
    for at in tables:
        length = size(read, at)
        if not length:
            continue  # MAGIC by chance, or a copy already thrown away
        writes = odds_for(read(at, length), songs, song)
        for offset, odds in writes.items():
            write(at + offset, struct.pack('<i', odds))
        after = read(at, length)
        if any(struct.unpack_from('<i', after, offset)[0] != odds for offset, odds in writes.items()):
            raise GameFailed('Smash 4 did not take the song')
        done += 1
    if not done:
        raise GameFailed("Smash 4's song table was not found")


def odds_for(data, songs, song):
    """{offset: odds} that leave only this song (its ID as text) on every row the stage uses."""
    places, own = songs
    if int(song) not in {s[0] for s in own}:
        raise GameFailed(f'Not one of the stage\'s songs: {song}')
    writes, table = {}, rows(data)
    for place in places:
        numbers = {number for _, music, number, _ in table[place] if music == int(song)}
        if not numbers:
            raise GameFailed(f'The game has no song {song} on this stage')
        for at, _, number, _ in table[place]:
            writes[at + 8] = 100 if number in numbers else 0
    return writes
