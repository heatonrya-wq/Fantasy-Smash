"""Super Smash Bros. Ultimate's league catalog: the 96 draftable fighters, every VS stage and the item switch.

This file is the source. tools/runner/export_ultimate_catalog.py writes the website's copy
(apps/api/src/seed/ultimateCatalog.ts) from it, and test_ultimate_catalog.py checks they match.

Fighters (Ryan, December 20 and 21, 2026; docs/season-options.md, "Ultimate"): the 89-fighter count, which counts
Pokémon Trainer's Squirtle, Ivysaur and Charizard one by one, Pyra and Mythra apart, every Echo Fighter on its own and the
three original Miis, plus seven named Mii builds. 96 fighters make 32 teams of three.

IDs:
- A fighter's ID is Ultimate's own FIGHTER_KIND number (ultimate-research/skyline-smash, src/lua_const.rs). Ice Climbers
  are POPO; the Trainer's Pokémon are the P-kinds (PZENIGAME, PFUSHIGISOU, PLIZARDON), which is what the game spawns for
  each one; Pyra is EFLAME and Mythra ELIGHT.
- A named Mii build has no kind of its own, so it has a stable made-up ID from 1000 up. MII_BUILDS gives every Mii
  (the originals too) its class kind, its specials and its costume, which is what the runner sets up.
- A stage's ID is its place in STAGES, in the order of SmashWiki's list of Ultimate stages (version 13.0). STAGE_IDS has
  the game's own number for each. Never renumber: add new entries at the end.
- An item's ID is Ultimate's ITEM_KIND number (same lua_const.rs). ITEMS are the items in the VS item switch, without
  containers (capsules, crates, barrels, rolling crates and party balls), so nothing off the list can come out of one.
"""

# Fighter kind -> name. Every entry is draftable.
FIGHTERS = {
    0x00: 'Mario', 0x01: 'Donkey Kong', 0x02: 'Link', 0x03: 'Samus', 0x04: 'Dark Samus', 0x05: 'Yoshi', 0x06: 'Kirby',
    0x07: 'Fox', 0x08: 'Pikachu', 0x09: 'Luigi', 0x0A: 'Ness', 0x0B: 'Captain Falcon', 0x0C: 'Jigglypuff', 0x0D: 'Peach',
    0x0E: 'Daisy', 0x0F: 'Bowser', 0x10: 'Sheik', 0x11: 'Zelda', 0x12: 'Dr. Mario', 0x13: 'Pichu', 0x14: 'Falco',
    0x15: 'Marth', 0x16: 'Lucina', 0x17: 'Young Link', 0x18: 'Ganondorf', 0x19: 'Mewtwo', 0x1A: 'Roy', 0x1B: 'Chrom',
    0x1C: 'Mr. Game & Watch', 0x1D: 'Meta Knight', 0x1E: 'Pit', 0x1F: 'Dark Pit', 0x20: 'Zero Suit Samus', 0x21: 'Wario',
    0x22: 'Snake', 0x23: 'Ike', 0x24: 'Squirtle', 0x25: 'Ivysaur', 0x26: 'Charizard', 0x27: 'Diddy Kong', 0x28: 'Lucas',
    0x29: 'Sonic', 0x2A: 'King Dedede', 0x2B: 'Olimar', 0x2C: 'Lucario', 0x2D: 'R.O.B.', 0x2E: 'Toon Link', 0x2F: 'Wolf',
    0x30: 'Villager', 0x31: 'Mega Man', 0x32: 'Wii Fit Trainer', 0x33: 'Rosalina & Luma', 0x34: 'Little Mac',
    0x35: 'Greninja', 0x36: 'Palutena', 0x37: 'Pac-Man', 0x38: 'Robin', 0x39: 'Shulk', 0x3A: 'Bowser Jr.',
    0x3B: 'Duck Hunt', 0x3C: 'Ryu', 0x3D: 'Ken', 0x3E: 'Cloud', 0x3F: 'Corrin', 0x40: 'Bayonetta', 0x41: 'Inkling',
    0x42: 'Ridley', 0x43: 'Simon', 0x44: 'Richter', 0x45: 'King K. Rool', 0x46: 'Isabelle', 0x47: 'Incineroar',
    0x48: 'Knuckles (Mii Brawler)', 0x49: 'Arthur (Mii Swordfighter)', 0x4A: 'X (Mii Gunner)', 0x4B: 'Ice Climbers',
    0x51: 'Piranha Plant', 0x52: 'Joker', 0x53: 'Hero', 0x54: 'Banjo & Kazooie', 0x55: 'Terry', 0x56: 'Byleth',
    0x57: 'Min Min', 0x58: 'Steve', 0x59: 'Sephiroth', 0x5A: 'Pyra', 0x5B: 'Mythra', 0x5C: 'Kazuya', 0x5D: 'Sora',
    # Named Mii builds (made-up IDs; see MII_BUILDS).
    1001: 'Bomberman (Mii Brawler)', 1002: 'Shantae (Mii Brawler)',
    1011: 'Dante (Mii Swordfighter)', 1012: 'Dragonborn (Mii Swordfighter)',
    1021: 'Sans (Mii Gunner)', 1022: 'Cuphead (Mii Gunner)', 1023: 'Doom Slayer (Mii Gunner)',
}

MII_BRAWLER, MII_SWORDFIGHTER, MII_GUNNER = 0x48, 0x49, 0x4A

# Every Mii fighter: its class's fighter kind, its specials (neutral, side, up, down; each 1 to 3) and its costume.
# Every Mii wears a costume (Ryan, December 21, 2026): the three original builds wear Knuckles, Arthur and X.
# Each build is its own fighter, with its own stats and draft slot. 'name' is the Mii fighter in the runner's save that
# plays it (Games & More, Mii Fighter; at most 10 characters), made with exactly these specials and costume.
MII_BUILDS = {
    0x48: {'kind': MII_BRAWLER, 'specials': '1111', 'costume': 'Knuckles', 'name': 'Knuckles'},
    1001: {'kind': MII_BRAWLER, 'specials': '1322', 'costume': 'Bomberman', 'name': 'Bomberman'},
    1002: {'kind': MII_BRAWLER, 'specials': '2233', 'costume': 'Shantae', 'name': 'Shantae'},
    0x49: {'kind': MII_SWORDFIGHTER, 'specials': '1122', 'costume': 'Arthur', 'name': 'Arthur'},
    1011: {'kind': MII_SWORDFIGHTER, 'specials': '2313', 'costume': 'Dante', 'name': 'Dante'},
    1012: {'kind': MII_SWORDFIGHTER, 'specials': '3231', 'costume': 'Dragonborn', 'name': 'Dragonborn'},
    0x4A: {'kind': MII_GUNNER, 'specials': '1133', 'costume': 'X', 'name': 'X'},
    1021: {'kind': MII_GUNNER, 'specials': '2222', 'costume': 'Sans', 'name': 'Sans'},
    1022: {'kind': MII_GUNNER, 'specials': '3311', 'costume': 'Cuphead', 'name': 'Cuphead'},
    1023: {'kind': MII_GUNNER, 'specials': '1232', 'costume': 'Doom Slayer', 'name': 'DoomSlayer'},
}

# Slugs kept from before a rename, so a season already using the fighter keeps it (the website matches on slug).
SLUGS = {0x48: 'mii-brawler', 0x49: 'mii-swordfighter', 0x4A: 'mii-gunner'}

# The league pool, in ID order.
POOL = tuple(sorted(FIGHTERS))


def fighter_kind(fighter_id):
    """The FIGHTER_KIND the game is given for a league fighter: a Mii build's class, anyone else's own ID."""
    return MII_BUILDS[fighter_id]['kind'] if fighter_id in MII_BUILDS else fighter_id


# Every stage playable in VS, all of which hold four fighters. ID = place in this list.
STAGES = tuple(enumerate((
    'Battlefield', 'Small Battlefield', 'Big Battlefield', 'Final Destination', "Peach's Castle", 'Kongo Jungle',
    'Hyrule Castle', 'Super Happy Tree', 'Dream Land', 'Saffron City', 'Mushroom Kingdom', "Princess Peach's Castle",
    'Rainbow Cruise', 'Kongo Falls', 'Jungle Japes', 'Great Bay', 'Temple', 'Brinstar', "Yoshi's Island (Melee)",
    "Yoshi's Story", 'Fountain of Dreams', 'Green Greens', 'Corneria', 'Venom', 'Pokémon Stadium', 'Onett',
    'Mushroom Kingdom II', 'Brinstar Depths', 'Big Blue', 'Fourside', 'Delfino Plaza', 'Mushroomy Kingdom',
    'Figure-8 Circuit', 'WarioWare, Inc.', 'Bridge of Eldin', 'Norfair', 'Frigate Orpheon', "Yoshi's Island",
    'Halberd', 'Lylat Cruise', 'Pokémon Stadium 2', 'Port Town Aero Dive', 'Castle Siege', 'Distant Planet',
    'Smashville', 'New Pork City', 'Summit', 'Skyworld', 'Shadow Moses Island', "Luigi's Mansion", 'Pirate Ship',
    'Spear Pillar', '75 m', 'Mario Bros.', 'Hanenbow', 'Green Hill Zone', '3D Land', 'Golden Plains', 'Paper Mario',
    'Gerudo Valley', 'Spirit Train', 'Dream Land GB', 'Unova Pokémon League', 'Prism Tower', 'Mute City SNES',
    'Magicant', 'Arena Ferox', 'Reset Bomb Forest', 'Tortimer Island', 'Balloon Fight', 'Living Room', 'Find Mii',
    'Tomodachi Life', 'PictoChat 2', 'Mushroom Kingdom U', 'Mario Galaxy', 'Mario Circuit', 'Skyloft',
    'The Great Cave Offensive', 'Kalos Pokémon League', 'Coliseum', 'Flat Zone X', "Palutena's Temple", 'Gamer',
    'Garden of Hope', 'Town and City', 'Wii Fit Studio', 'Boxing Ring', 'Gaur Plain', 'Duck Hunt', 'Wrecking Crew',
    'Pilotwings', 'Wuhu Island', 'Windy Hill Zone', 'Wily Castle', 'Pac-Land', 'Super Mario Maker', 'Suzaku Castle',
    'Midgar', 'Umbra Clock Tower', 'New Donk City Hall', 'Great Plateau Tower', 'Moray Towers', "Dracula's Castle",
    'Mementos', "Yggdrasil's Altar", 'Spiral Mountain', 'King of Fighters Stadium', 'Garreg Mach Monastery',
    'Spring Stadium', 'Minecraft World', 'Northern Cave', 'Cloud Sea of Alrest', 'Mishima Dojo', 'Hollow Bastion',
)))

# The game's own number for each stage, in STAGES order: smash's StageID (skyline-smash, src/lua_const.rs), the normal form.
# (Battlefield and Omega forms have their own numbers.) The plugin's `stage` takes these, and battles report them.
STAGE_IDS = (
    0x0, 0x15B, 0x2, 0x3, 0x5, 0x8, 0xB, 0xE, 0x11, 0x14, 0x17, 0x1A, 0x1D, 0x20, 0x23, 0x26, 0x29, 0x3E, 0x2F, 0x2C,
    0x32, 0x35, 0x38, 0x3B, 0x44, 0x41, 0x50, 0x47, 0x4D, 0x4A, 0x53, 0x86, 0x7D, 0x68, 0x5C, 0x7A, 0x80, 0x56, 0x6E,
    0x59, 0x6B, 0x89, 0x65, 0x83, 0x5F, 0x74, 0x77, 0x62, 0x71, 0x8C, 0x8F, 0x92, 0x95, 0x98, 0x9B, 0x9E, 0xA1, 0xA4,
    0xA7, 0xAA, 0xAD, 0xDA, 0xB0, 0xB3, 0xE0, 0xD7, 0xB6, 0xB9, 0xBC, 0xDD, 0xC8, 0xCB, 0xCE, 0xD1, 0xE3, 0xE6, 0xE9,
    0xEC, 0xEF, 0xF2, 0xF5, 0x116, 0xF8, 0xFB, 0xFE, 0x101, 0x104, 0xBF, 0xC5, 0x119, 0x107, 0x10A, 0x10D, 0x110,
    0xD4, 0x113, 0x11F, 0x11C, 0x122, 0x125, 0x131, 0x12E, 0x128, 0x12B, 0x148, 0x14C, 0x14F, 0x152, 0x155, 0x158,
    0x15C, 0x15F, 0x163, 0x166, 0x169,
)

# What a Poké Ball, Master Ball or Assist Trophy brings out (its item kind -> the kind of summon).
OPENS = {0: 'assist', 6: 'pokemon', 7: 'pokemon'}
MASTER_BALL = 7

# Item kind -> name, for the items in the VS item switch (no containers).
ITEMS = {
    0: 'Assist Trophy', 6: 'Poké Ball', 7: 'Master Ball', 8: 'Sandbag', 10: 'Maxim Tomato', 11: 'Heart Container',
    12: 'Food', 13: 'Fairy Bottle', 17: 'Healing Field', 18: 'Superspicy Curry', 20: 'Metal Box', 21: 'Poison Mushroom',
    22: 'Super Mushroom', 23: 'Timer', 24: 'Super Star', 25: 'Lightning', 26: 'Warp Star', 27: 'Fire Flower',
    29: 'Ray Gun', 31: 'Super Scope', 33: 'Drill', 35: 'Steel Diver', 37: 'Gust Bellows', 39: 'Rage Blaster',
    41: 'Banana Gun', 43: 'Staff', 47: "Ramblin' Evil Mushroom", 50: 'Beam Sword', 51: 'Golden Hammer', 52: 'Hammer',
    54: 'Home-Run Bat', 55: "Lip's Stick", 58: 'Star Rod', 60: 'Ore Club', 62: 'Fire Bar', 63: 'Killing Edge',
    64: "Death's Scythe", 65: 'Banana Peel', 66: 'Bob-omb', 67: 'Bumper', 68: 'Gooey Bomb', 69: 'Deku Nut',
    70: 'Mr. Saturn', 71: 'Freezie', 72: 'Green Shell', 73: 'Hothead', 74: 'Pitfall', 75: 'Motion-Sensor Bomb',
    76: 'Smart Bomb', 77: 'Smoke Ball', 78: 'X Bomb', 80: 'Boomerang', 81: 'Beehive', 83: 'Killer Eye', 85: 'Bombchu',
    86: 'Spiny Shell', 87: 'Boss Galaga', 88: 'Beetle', 89: 'POW Block', 90: 'Super Launch Star', 91: 'Black Hole',
    93: 'Soccer Ball', 94: 'Unira', 95: 'Franklin Badge', 96: 'Screw Attack', 97: 'Bunny Hood', 98: 'Super Leaf',
    100: 'Back Shield', 101: 'Rocket Belt', 104: 'Smash Ball', 105: 'Dragoon', 108: 'Bullet Bill', 110: 'Daybreak',
    112: 'Cucco', 114: 'Special Flag', 116: 'Bomber',
}

# Kept from when it was named after the older games' Team Healer, so seasons that use it still find it.
ITEM_SLUGS = {17: 'team-healer'}

# The item switch's own order: SWITCH[bit] is the item kind that bit turns on, None for containers (crates, barrels, capsules
# and party balls). Read on December 21, 2026 by writing seven bit patterns into saved rulesets and reading the game's Items
# screen. Five kinds have a switch but aren't league items, so they stay off: Healing Sprout (16), Hocotate Bomb (79),
# Beastball (92), Blast Box (103) and Fake Smash Ball (115).
SWITCH = (
    104, 0, 6, 7, 105, 110, None, 103, 116, 115, 8, 12, 10, 11, 13, 16, 17, 22, 21, 26, 24, 20, 97, 23, 25, 108, 50,
    55, 58, 60, 52, 54, 51, 39, 63, 64, 31, 29, 27, 33, 37, 35, 47, 41, 43, 66, 75, 68, 76, 85, 78, 79, 69, 71, 74,
    73, 70, 72, 67, 93, 89, 86, 80, 88, 87, 91, 95, 100, 96, 98, 101, 114, 90, 18, 62, 65, 77, 94, 112, 81, 83, 92,
)

# Crates, barrels, capsules, carrier crates, party balls and grass: never in a match.
CONTAINERS = (1, 2, 3, 4, 5, 9)
# Items with a switch that come out of something else, whatever the switch says: what fighters pull out as part of a move
# (the character -> kinds), and what a listed item leaves behind (the item's kind -> kinds).
MOVES_MAKE = {0x0D: (66, 70), 0x0E: (66, 70), 0x27: (65,)}  # Peach, Daisy: Bob-omb and Mr. Saturn. Diddy Kong: Banana Peel
LEAVES = {41: (65,)}  # an empty Banana Gun is a peel
# Assist Trophies that leave items: Chef Kawasaki, Shovel Knight, Rodin and Rathalos, and everything they can leave. One comes
# out only in a match with all of it on its list. The same as BRINGS in apps/api/src/seed/summons/index.ts.
BRINGS = {239: (12,), 244: (12, 10, 11), 247: (29, 35, 31, 33, 50, 60), 242: (76, 66)}


def can_come(number, items):
    """Whether a Pokémon or Assist Trophy may come out in a match with these items."""
    return set(BRINGS.get(number, ())) <= set(items)


# In every league match unless the home fans vote it off, and never owned by a team.
ALWAYS_ON = ('smash-ball',)

assert len(STAGE_IDS) == len(set(STAGE_IDS)) == len(STAGES)
assert len(POOL) == 96, len(POOL)
assert len(SWITCH) == len(set(SWITCH)) == 82 and set(ITEMS) <= set(SWITCH)
assert set(MII_BUILDS) <= set(FIGHTERS)
