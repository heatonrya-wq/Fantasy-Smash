"""Write ultimate_groups.json: every league fighter's weight and top ground speed, from the game's own fighter_param.prc.

    py -3.10 tools/runner/export_ultimate_groups.py "<the folder with base, update and dlc>"

Reads the player's own game files as ultimate_faces.py does, and needs the same Python. Only these two numbers are kept.
"""
import json
import struct
import sys
from pathlib import Path

import ultimate_catalog as catalog
import ultimate_faces
import ultimate_setup as setup

SIMPLE = {1: '<B', 2: '<b', 3: '<B', 4: '<h', 5: '<H', 6: '<i', 7: '<I', 8: '<f'}
NAMES = {'ice_climber': 'popo', 'eflame_first': 'eflame', 'elight_first': 'elight'}  # the menu's names that are not the fighter's


def read_prc(data):
    """A parameter file as dictionaries and lists. Keys and names are 40-bit hashes. The layout is from ultimate-research/prc-rs."""
    if data[:8] != b'paracobn':
        raise ValueError('not a parameter file')
    size, extra = struct.unpack_from('<II', data, 8)
    hashes, refs = struct.unpack_from(f'<{size // 8}Q', data, 16), 16 + size

    def read(at):
        kind = data[at]
        if kind in SIMPLE:
            return struct.unpack_from(SIMPLE[kind], data, at + 1)[0]
        number, = struct.unpack_from('<I', data, at + 1)
        if kind == 9:
            return hashes[number]
        if kind == 10:
            return data[refs + number:data.index(b'\0', refs + number)].decode()
        if kind == 11:
            return [read(at + offset) for offset in struct.unpack_from(f'<{number}I', data, at + 5)]
        table = refs + struct.unpack_from('<I', data, at + 5)[0]
        return {hashes[name]: read(at + offset) for name, offset in struct.iter_unpack('<II', data[table:table + 8 * number])}
    return read(refs + extra)


def main(games):
    key = setup.hash40
    params = read_prc(ultimate_faces.open_game(games).read('fighter/common/param/fighter_param.prc'))
    table = {row[key('fighter_kind')]: row for row in params[key('fighter_param_table')]}
    out = {}
    for fighter in catalog.FIGHTERS:
        name = setup.UI_CHARA[catalog.fighter_kind(fighter)]
        row = table[key('fighter_kind_' + NAMES.get(name, name))]
        out[fighter] = {'weight': round(row[key('weight')], 1), 'speed': round(row[key('run_speed_max')], 3)}
    lines = ',\n'.join(f' "{fighter}": {json.dumps(numbers)}' for fighter, numbers in out.items())
    Path(__file__).with_name('ultimate_groups.json').write_text('{\n' + lines + '\n}\n', encoding='utf8')


if __name__ == '__main__':
    main(sys.argv[1])
