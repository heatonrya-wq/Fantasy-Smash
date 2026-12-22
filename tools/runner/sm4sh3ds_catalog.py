"""Super Smash Bros. for Nintendo 3DS (USA, Rev 11 cartridge dump, no update or DLC): its own IDs, as the runner and the
site use them.

No decompilation or symbol map exists for this game, so everything here was read live in Azahar 2127.1.1 through its
scripting port (December 21, 2026; docs/multi-game-plan.md, G.4):
- Fighters are the same fighter kinds and character select IDs ("UI IDs") as Smash 4 for Wii U (sm4sh_catalog.py): the
  3DS battle keeps each fighter's kind at +0x14 of its stats object, and Mario, Fox, Ness, Zelda and Falco read back
  as their Wii U kinds. Every fighter of the base game can be written into the character select, unlocked or not
  (Ness and Falco are still locked on the runner's save and played), so all 48 non-Mii fighters are in the catalog.
- Stages are the IDs the stage select keeps for the stage under its cursor, which is also what the battle keeps
  (sm4sh3ds_setup.STAGE). The stage select shows 28 stages on this save, plus Random.
- Items are bits of the rules' item switch (sm4sh3ds_setup.ITEM_BITS). The Item Switch grid is 9 cells wide; a cell's
  bit is its place in the grid, except the Smash Ball's (the first cell), which is bit 71. Bit 0 is no cell and stays off.
  The Containers cell (6) turns crates, barrels, capsules and party balls on together; it is left out, so nothing
  appears that isn't on the list. The names are the Wii U ones: both grids list the same items in the same order.
"""

import sm4sh_catalog as wiiu

# kind: (name, slug), the Wii U table without the three Mii Fighters (they need Miis made on the console first)
FIGHTERS = {kind: entry for kind, entry in wiiu.FIGHTERS.items() if kind not in wiiu.MIIS}
UI_ID = {ui: kind for ui, kind in wiiu.UI_ID.items() if kind in FIGHTERS}
KIND_UI = {kind: ui for ui, kind in UI_ID.items()}
# The costume each fighter wears on the red and on the blue team, by the place of the costume on the character select. The game
# has no such table (it only draws a red or blue outline), so these are the closest colors, picked from its costume portraits.
TEAM_COSTUMES = {
    3: (0, 2), 4: (2, 3), 5: (1, 2), 6: (0, 7), 7: (1, 2), 8: (3, 2), 9: (2, 1), 10: (1, 3), 11: (2, 3), 12: (3, 0), 13: (0, 6),
    14: (2, 3), 15: (6, 7), 16: (1, 2), 17: (1, 3), 18: (1, 0), 19: (1, 3), 20: (6, 7), 21: (3, 6), 22: (5, 6), 23: (2, 0),
    24: (2, 4), 25: (2, 1), 26: (1, 4), 27: (0, 5), 28: (0, 6), 29: (2, 3), 30: (1, 0), 31: (7, 4), 32: (1, 2), 33: (1, 6),
    34: (7, 0), 35: (1, 6), 36: (1, 2), 37: (3, 0), 38: (4, 5), 39: (4, 0), 40: (4, 0), 41: (3, 4), 42: (0, 4), 43: (3, 2),
    44: (3, 4), 45: (1, 2), 46: (2, 7), 47: (0, 4), 48: (1, 0), 49: (6, 1), 50: (1, 0),
}
POOL = tuple(sorted(FIGHTERS))
# The league's fighters: the Wii U league's 39, so a fighter plays the same in both versions' seasons until the approved
# 29-pair format across Wii U and 3DS can run (docs/season-options.md). Quick matches can use all of POOL.
LEAGUE = tuple(wiiu.POOL)

# stage ID: (name, slug, tile on the stage select, counted row by row, six to a row)
STAGES = {
    1: ('Battlefield', 'battlefield', 0), 2: ('Final Destination', 'final-destination', 1), 3: ('3D Land', '3d-land', 2),
    4: ('Golden Plains', 'golden-plains', 3), 5: ('Rainbow Road', 'rainbow-road', 4), 6: ('Paper Mario', 'paper-mario', 5),
    7: ('Mushroomy Kingdom', 'mushroomy-kingdom', 6), 8: ('Jungle Japes', 'jungle-japes', 7), 9: ('Gerudo Valley', 'gerudo-valley', 8),
    10: ('Spirit Train', 'spirit-train', 9), 11: ('Brinstar', 'brinstar', 10), 12: ("Yoshi's Island", 'yoshis-island', 11),
    14: ('Corneria', 'corneria', 12), 15: ('Unova Pokémon League', 'unova-pokemon-league', 13), 16: ('Prism Tower', 'prism-tower', 14),
    19: ('Arena Ferox', 'arena-ferox', 15), 21: ('Reset Bomb Forest', 'reset-bomb-forest', 16), 23: ('Distant Planet', 'distant-planet', 17),
    24: ('Tortimer Island', 'tortimer-island', 18), 25: ('Boxing Ring', 'boxing-ring', 19), 26: ('Gaur Plain', 'gaur-plain', 20),
    28: ('Living Room', 'living-room', 21), 29: ('Find Mii', 'find-mii', 22), 30: ('Tomodachi Life', 'tomodachi-life', 23),
    31: ('PictoChat 2', 'pictochat-2', 24), 32: ('Green Hill Zone', 'green-hill-zone', 25), 33: ('Wily Castle', 'wily-castle', 26),
    40: ('Duck Hunt', 'duck-hunt', 27),
}
# The stage select cursor's coordinates (the top screen's 400x240 pixels) at each tile's centre
STAGE_TILES = [(36 + 66 * col, y) for y in (30, 78, 120, 160, 200) for col in range(6)][:28]

# Item Switch cells, in grid order (row by row, nine to a row), with the Wii U slugs
CELLS = [
    'smash-ball', 'assist-trophy', 'poke-ball', 'master-ball', 'dragoon-parts', 'daybreak-parts', None, 'blast-box', 'sandbag',
    'food', 'maxim-tomato', 'heart-container', 'fairy-bottle', 'super-mushroom', 'poison-mushroom', 'warp-star', 'super-star', 'metal-box',
    'bunny-hood', 'superspicy-curry', 'timer', 'lightning', 'bullet-bill', 'beam-sword', 'lips-stick', 'star-rod', 'fire-bar',
    'ore-club', 'hammer', 'home-run-bat', 'golden-hammer', 'super-scope', 'ray-gun', 'fire-flower', 'gust-bellows', 'steel-diver',
    'drill', 'bob-omb', 'motion-sensor-bomb', 'gooey-bomb', 'smart-bomb', 'bombchu', 'x-bomb', 'hocotate-bomb', 'deku-nut',
    'freezie', 'smoke-ball', 'pitfall', 'hothead', 'mr-saturn', 'green-shell', 'banana-peel', 'bumper', 'spring',
    'unira', 'soccer-ball', 'team-healer', 'pow-block', 'spiny-shell', 'boomerang', 'beetle', 'cucco', 'beehive',
    'killer-eye', 'boss-galaga', 'franklin-badge', 'back-shield', 'screw-attack', 'super-leaf', 'rocket-belt', 'special-flag',
]
# The kind a spawned item carries: its place in the game's item table (36-byte rows from 0xC2EB40, each starting with its name).
# The item switch numbers its kinds differently.
OBJECTS = {
    'smash-ball': 101, 'assist-trophy': 0, 'poke-ball': 6, 'master-ball': 7, 'dragoon-parts': 102, 'daybreak-parts': 107,
    'blast-box': 100, 'sandbag': 8, 'food': 14, 'maxim-tomato': 12, 'heart-container': 13, 'fairy-bottle': 15,
    'super-mushroom': 21, 'poison-mushroom': 20, 'warp-star': 25, 'super-star': 23, 'metal-box': 19, 'bunny-hood': 95,
    'superspicy-curry': 17, 'timer': 22, 'lightning': 24, 'bullet-bill': 105, 'beam-sword': 47, 'lips-stick': 53,
    'star-rod': 56, 'fire-bar': 60, 'ore-club': 58, 'hammer': 49, 'home-run-bat': 51, 'golden-hammer': 48, 'super-scope': 39,
    'ray-gun': 37, 'fire-flower': 36, 'gust-bellows': 45, 'steel-diver': 43, 'drill': 41, 'bob-omb': 62,
    'motion-sensor-bomb': 73, 'gooey-bomb': 66, 'smart-bomb': 74, 'bombchu': 86, 'x-bomb': 79, 'hocotate-bomb': 80,
    'deku-nut': 67, 'freezie': 69, 'smoke-ball': 76, 'pitfall': 72, 'hothead': 71, 'mr-saturn': 68, 'green-shell': 70,
    'banana-peel': 61, 'bumper': 65, 'spring': 77, 'unira': 92, 'soccer-ball': 91, 'team-healer': 78, 'pow-block': 90,
    'spiny-shell': 87, 'boomerang': 81, 'beetle': 89, 'cucco': 109, 'beehive': 82, 'killer-eye': 84, 'boss-galaga': 88,
    'franklin-badge': 93, 'back-shield': 98, 'screw-attack': 94, 'super-leaf': 96, 'rocket-belt': 99, 'special-flag': 111,
}
CONTAINERS = 6
SMASH_BALL_BIT = 71
NAMES = {slug: name for name, slug, _ in wiiu.ITEMS.values()}


def cell_bit(cell):
    return SMASH_BALL_BIT if cell == 0 else cell


# item ID (its bit): (name, slug, cell)
ITEMS = {cell_bit(cell): (NAMES[slug], slug, cell) for cell, slug in enumerate(CELLS) if slug}
OBJECT_KINDS = {OBJECTS[slug]: item for item, (_, slug, _) in ITEMS.items()}
BITS = 72  # 0 to 71 are the switch; 72 to 95 are always on and not items


def switch(items, on=True):
    """The 12 bytes of the rules' item switch for these items."""
    data = bytearray(12)
    for bit in [*items, *range(BITS, 96)]:
        data[bit // 8] |= 1 << bit % 8
    return bytes(data)


def menu_switch(items):
    """The same for the copy the battle takes its items from, where every item's bit is its cell, the Smash Ball's too."""
    data = bytearray(switch(items))
    data[0] = data[0] & 0xFE | (SMASH_BALL_BIT in items)
    return bytes(data)


def items_on(data):
    """The items a switch (bytes) has on, and whether containers are on."""
    on = lambda bit: bool(data[bit // 8] >> bit % 8 & 1)
    return {item for item in ITEMS if on(item)}, on(CONTAINERS)
