"""Brawl's item numbers. Everything else in the project names an item by its bit in the rules' item switch (gmItSwitch);
in a battle each item object holds an itKind (BrawlHeaders, it_create.h). KINDS maps the first to what a fighter picks up."""

KINDS = {
    15: (0x32,), 16: (0x01,), 17: (0x41,), 18: (0x3C,), 19: (0x43,), 20: (0x39,), 21: (0x08,), 22: (0x02,), 23: (0x1C,), 24: (0x13,),
    25: (0x28,), 26: (0x29,), 27: (0x38,), 28: (0x1A,), 29: (0x12,), 30: (0x36,), 31: (0x0C,), 32: (0x34,), 33: (0x06,), 34: (0x0D,),
    35: (0x18,), 36: (0x2C,), 37: (0x3D,), 38: (0x1B,), 39: (0x1D,), 40: (0x3A,), 41: (0x2E,), 42: (0x1F,), 43: (0x21,), 44: (0x04,),
    45: (0x42,), 46: (0x35,), 47: (0x10,), 48: (0x44,), 49: (0x27,), 50: (0x3F,), 51: (0x45,), 52: (0x25,), 53: (0x26,), 54: (0x14,),
    55: (0x20,), 56: (0x24,), 57: (0x40,), 58: (0x31,), 59: (0x2B,), 61: (0x2A,), 62: (0x00,), 63: (0x37,),
}
ITEMS = {kind: item for item, kinds in KINDS.items() for kind in kinds}

# itKinds of what comes out of a Poké Ball and an Assist Trophy, in the order of their switch bits: the first is the last bit of
# the switch's third word (Pokémon) or fourth word (Assist Trophies), read from the game's own table at 0x8042C0D0.
POKEMON = (98, 99, 100, 102, 103, 104, 105, 106, 107, 108, 110, 112, 113, 114, 115, 117, 118, 120, 121, 122, 123, 124, 125, 127, 128, 129, 130,
           131, 132, 133)
ASSISTS = (134, 136, 137, 138, 141, 142, 143, 144, 147, 148, 150, 152, 153, 155, 156, 157, 158, 159, 161, 162, 164, 167, 170, 171, 173, 175, 176)
SUMMON_BITS = {'pokemon': {kind: 95 - n for n, kind in enumerate(POKEMON)}, 'assist': {kind: 127 - n for n, kind in enumerate(ASSISTS)}}
