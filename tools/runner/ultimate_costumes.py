"""Which of its eight costumes each Ultimate fighter wears for the red team and for the blue team.

Chosen by eye from the game's own costume pictures (chara_3, December 22, 2026), as the reddest and the bluest each
fighter has. Some have neither: Squirtle's red is its orange shell, Donkey Kong's blue is purple, Jigglypuff's team shows
in its headwear. No marker over a fighter shows its team any more, so this and the display do. Numbers count from 0, as the game's records do.
Mii fighters aren't here: a costume is part of a named build, so they keep their own.
"""

COSTUMES = {  # fighter kind: (red, blue)
    0x00: (0, 2), 0x01: (2, 3), 0x02: (2, 0), 0x03: (2, 1), 0x04: (3, 0), 0x05: (1, 2), 0x06: (3, 2), 0x07: (2, 7),
    0x08: (7, 4), 0x09: (1, 3), 0x0A: (0, 4), 0x0B: (2, 7), 0x0C: (1, 6), 0x0D: (2, 3), 0x0E: (4, 3), 0x0F: (6, 7),
    0x10: (1, 0), 0x11: (1, 2), 0x12: (1, 2), 0x13: (2, 4), 0x14: (3, 0), 0x15: (1, 0), 0x16: (3, 0), 0x17: (1, 2),
    0x18: (0, 2), 0x19: (4, 2), 0x1A: (1, 4), 0x1B: (3, 0), 0x1C: (1, 3), 0x1D: (2, 0), 0x1E: (2, 4), 0x1F: (4, 5),
    0x20: (2, 0), 0x21: (3, 5), 0x22: (2, 0), 0x23: (3, 6), 0x24: (4, 6), 0x25: (1, 6), 0x26: (1, 6), 0x27: (0, 5),
    0x28: (3, 5), 0x29: (0, 2), 0x2A: (0, 4), 0x2B: (1, 4), 0x2C: (7, 0), 0x2D: (7, 4), 0x2E: (1, 2), 0x2F: (2, 3),
    0x30: (0, 5), 0x31: (1, 0), 0x32: (4, 0), 0x33: (4, 0), 0x34: (1, 3), 0x35: (1, 0), 0x36: (5, 2), 0x37: (6, 1),
    0x38: (3, 4), 0x39: (3, 4), 0x3A: (2, 1), 0x3B: (0, 1), 0x3C: (4, 5), 0x3D: (0, 2), 0x3E: (4, 2), 0x3F: (3, 1),
    0x40: (5, 7), 0x41: (4, 1), 0x42: (2, 3), 0x43: (3, 4), 0x44: (1, 0), 0x45: (1, 2), 0x46: (3, 7), 0x47: (0, 3),
    0x4B: (4, 0), 0x51: (0, 7), 0x52: (4, 2), 0x53: (4, 7), 0x54: (0, 6), 0x55: (0, 1), 0x56: (3, 2), 0x57: (2, 1),
    0x58: (4, 0), 0x59: (3, 1), 0x5A: (0, 5), 0x5B: (2, 5), 0x5C: (2, 4), 0x5D: (5, 6),
}


def costume(fighter):
    """The costume a match's fighter wears: the one asked for, else its team's. A Mii fighter's is its build's own."""
    if fighter.get('costume') is not None:
        return fighter['costume']
    return COSTUMES.get(fighter['character'], (0, 0))[fighter['team']]
