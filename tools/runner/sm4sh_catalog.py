"""Super Smash Bros. for Wii U (USA, base game v16): its own IDs, as the runner and the site use them.

No decompilation or symbol map exists for this game, so everything here was read live from the game in Cemu 2.6
(December 21, 2026; docs/multi-game-plan.md, G.3):
- Fighters are the game's fighter kinds: the order of its kind-name table (rodata, pointer array at 0x102C83B0:
  miifighter, miiswordsman, miigunner, mario, ...). The character select's own IDs ("UI IDs") map to kinds through a table of
  96-byte records at 0x11001B64 (the first word of record n is the kind of UI ID n); UI_ID below is that table.
- Stages are the IDs the stage select keeps for the stage under the cursor (0x10E140DC), in the order of its 40 tiles.
- Items are numbered by their place in the Item Switch grid (the game's own item IDs are not exposed there).
"""

# kind: (name, slug)
FIGHTERS = {
    0: ('Mii Brawler', 'mii-brawler'), 1: ('Mii Swordfighter', 'mii-swordfighter'), 2: ('Mii Gunner', 'mii-gunner'),
    3: ('Mario', 'mario'), 4: ('Donkey Kong', 'donkey-kong'), 5: ('Link', 'link'), 6: ('Samus', 'samus'), 7: ('Yoshi', 'yoshi'),
    8: ('Kirby', 'kirby'), 9: ('Fox', 'fox'), 10: ('Pikachu', 'pikachu'), 11: ('Luigi', 'luigi'), 12: ('Captain Falcon', 'captain-falcon'),
    13: ('Ness', 'ness'), 14: ('Peach', 'peach'), 15: ('Bowser', 'bowser'), 16: ('Zelda', 'zelda'), 17: ('Sheik', 'sheik'),
    18: ('Marth', 'marth'), 19: ('Mr. Game & Watch', 'mr-game-and-watch'), 20: ('Ganondorf', 'ganondorf'), 21: ('Falco', 'falco'),
    22: ('Wario', 'wario'), 23: ('Meta Knight', 'meta-knight'), 24: ('Pit', 'pit'), 25: ('Zero Suit Samus', 'zero-suit-samus'),
    26: ('Olimar', 'olimar'), 27: ('Diddy Kong', 'diddy-kong'), 28: ('King Dedede', 'king-dedede'), 29: ('Ike', 'ike'),
    30: ('Lucario', 'lucario'), 31: ('R.O.B.', 'rob'), 32: ('Toon Link', 'toon-link'), 33: ('Charizard', 'charizard'),
    34: ('Sonic', 'sonic'), 35: ('Jigglypuff', 'jigglypuff'), 36: ('Dr. Mario', 'dr-mario'), 37: ('Lucina', 'lucina'),
    38: ('Dark Pit', 'dark-pit'), 39: ('Rosalina & Luma', 'rosalina-and-luma'), 40: ('Wii Fit Trainer', 'wii-fit-trainer'),
    41: ('Little Mac', 'little-mac'), 42: ('Villager', 'villager'), 43: ('Palutena', 'palutena'), 44: ('Robin', 'robin'),
    45: ('Duck Hunt', 'duck-hunt'), 46: ('Bowser Jr.', 'bowser-jr'), 47: ('Shulk', 'shulk'), 48: ('Greninja', 'greninja'),
    49: ('Pac-Man', 'pac-man'), 50: ('Mega Man', 'mega-man'),
}

# UI ID -> fighter kind (0x11001B64 table). UI 0 is Random.
UI_ID = {1: 0, 2: 1, 3: 2, **{u: u - 1 for u in range(4, 36)}, 36: 36, 37: 39, 38: 40, 39: 41, 40: 42, 41: 43, 42: 44, 43: 45,
         44: 46, 45: 47, 46: 35, 47: 37, 48: 38, 49: 48, 50: 49, 51: 50}
KIND_UI = {kind: ui for ui, kind in UI_ID.items()}

# Fighters this save does not have yet. Smash 4 unlocks them through VS matches and challenger fights; until they appear
# on the character select, the runner can't pick them (Ryan's base-game image has no update or DLC either).
LOCKED = {19, 21, 22, 31, 36, 37, 38, 45}  # Mr. Game & Watch, Falco, Wario, R.O.B., Dr. Mario, Lucina, Dark Pit, Duck Hunt
MIIS = {0, 1, 2}  # need Miis made on the console first

# The character select with the 40 fighters this save has (tile centres in 1280x720 screenshot pixels; the game draws
# 1920x1080, 1.5 times these). Its layout changes when a fighter is unlocked, so the runner reads back every pick.
TILES = {}
for _y, _row in ((125, ((3, 193), (11, 292), (14, 391), (15, 490), (7, 590), (39, 689), (46, 789), (4, 888), (27, 987), (41, 1087))),
                 (200, ((5, 93), (16, 193), (17, 292), (20, 391), (32, 490), (6, 590), (25, 689), (24, 789), (43, 888), (18, 987), (29, 1087), (44, 1186))),
                 (272, ((8, 193), (28, 292), (23, 391), (9, 490), (10, 590), (33, 689), (30, 789), (35, 888), (48, 987), (13, 1087))),
                 (335, ((12, 243), (42, 342), (26, 441), (40, 540), (47, 640), (49, 739), (50, 838), (34, 938)))):
    for _kind, _x in _row:
        TILES[_kind] = (_x, _y)
RANDOM_TILE = (1038, 335)

# The runner's league pool: every fighter on this character select but one, so 39 fighters make 13 trios as in Brawl and
# Smash Remix. Mega Man (the last fighter kind) sits out until a 41st fighter is unlocked; provisional (December 21, 2026).
POOL = tuple(sorted(kind for kind in TILES if kind != 50))

# Each fighter's most red and most blue costume, by its place in the character select's color order. Smash 4 has no team
# colors of its own: its team battles draw a red or blue outline around fighters in any costume. The color order is from
# SmashWiki's "Alternate costume (SSB4)"; a few fighters have no plain red or blue, so the nearest stands in (Samus's and
# Luigi's reds, Fox's purple for blue, the Koopalings Roy and Ludwig for Bowser Jr.).
TEAM_COSTUMES = {
    0: (1, 3), 1: (1, 3), 2: (1, 3), 3: (0, 2), 4: (2, 3), 5: (1, 2), 6: (0, 1), 7: (1, 2), 8: (3, 2), 9: (2, 7), 10: (1, 5), 11: (2, 6),
    12: (2, 4), 13: (0, 4), 14: (2, 3), 15: (6, 7), 16: (1, 2), 17: (1, 0), 18: (1, 5), 19: (1, 3), 20: (4, 7), 21: (3, 2), 22: (1, 0),
    23: (2, 0), 24: (2, 4), 25: (2, 1), 26: (1, 3), 27: (0, 5), 28: (0, 6), 29: (2, 3), 30: (1, 0), 31: (7, 4), 32: (1, 2), 33: (1, 6),
    34: (7, 0), 35: (1, 3), 36: (1, 2), 37: (4, 0), 38: (4, 5), 39: (4, 0), 40: (4, 0), 41: (3, 4), 42: (0, 5), 43: (5, 4), 44: (3, 4),
    45: (7, 2), 46: (2, 7), 47: (0, 4), 48: (1, 0), 49: (6, 1), 50: (1, 0),
}

# stage ID: (name, slug, tile index on the stage select)
STAGES = {
    1: ('Battlefield', 'battlefield', 0), 47: ('Big Battlefield', 'big-battlefield', 1), 2: ('Final Destination', 'final-destination', 2),
    4: ('Mushroom Kingdom U', 'mushroom-kingdom-u', 3), 3: ('Mario Galaxy', 'mario-galaxy', 4), 7: ('Delfino Plaza', 'delfino-plaza', 5),
    5: ('Mario Circuit', 'mario-circuit', 6), 8: ('Mario Circuit (Brawl)', 'mario-circuit-brawl', 7), 6: ("Luigi's Mansion", 'luigis-mansion', 8),
    9: ('Jungle Hijinxs', 'jungle-hijinxs', 9), 11: ('Skyloft', 'skyloft', 10), 12: ('Bridge of Eldin', 'bridge-of-eldin', 11),
    38: ('Temple', 'temple', 12), 13: ('Pyrosphere', 'pyrosphere', 13), 14: ('Norfair', 'norfair', 14),
    23: ('Port Town Aero Dive', 'port-town-aero-dive', 15), 15: ('Woolly World', 'woolly-world', 16), 16: ("Yoshi's Island", 'yoshis-island', 17),
    17: ('The Great Cave Offensive', 'the-great-cave-offensive', 18), 18: ('Halberd', 'halberd', 19),
    19: ('Orbital Gate Assault', 'orbital-gate-assault', 20), 20: ('Lylat Cruise', 'lylat-cruise', 21),
    21: ('Kalos Pokémon League', 'kalos-pokemon-league', 22), 28: ('Onett', 'onett', 23), 25: ('Coliseum', 'coliseum', 24),
    26: ('Castle Siege', 'castle-siege', 25), 31: ("Palutena's Temple", 'palutenas-temple', 26), 32: ('Skyworld', 'skyworld', 27),
    27: ('Gamer', 'gamer', 28), 24: ('Garden of Hope', 'garden-of-hope', 29), 29: ('Town and City', 'town-and-city', 30),
    35: ('Wii Fit Studio', 'wii-fit-studio', 31), 36: ('Boxing Ring', 'boxing-ring', 32), 37: ('Gaur Plain', 'gaur-plain', 33),
    41: ('75 m', '75m', 34), 40: ('Wrecking Crew', 'wrecking-crew', 35), 34: ('Pilotwings', 'pilotwings', 36),
    33: ('Wuhu Island', 'wuhu-island', 37), 45: ('Windy Hill Zone', 'windy-hill-zone', 38), 43: ('Wily Castle', 'wily-castle', 39),
}
# Stage select tile centres (1280x720 screenshot pixels), row by row: 5, 6, 6, 6, 6, 6 and 5 tiles.
STAGE_TILES = [(x, 78) for x in (677, 790, 903, 1015, 1128)] \
    + [(x, y) for y in (158, 238, 318, 398, 478) for x in (620, 733, 845, 958, 1070, 1183)] \
    + [(x, 557) for x in (677, 790, 903, 1015, 1128)]

# item ID (the game's own, from its item table at 0x103BB410 onward): (name, slug, cell on the Item Switch grid).
# Cells count from the grid's first cell, All Off; ten to a row. The Container cell (7) turns crates, barrels, capsules
# and party balls on together; it is left out, so nothing appears that isn't on the list.
ITEMS = {
    102: ('Smash Ball', 'smash-ball', 1), 1: ('Assist Trophy', 'assist-trophy', 2), 7: ('Poké Ball', 'poke-ball', 3),
    8: ('Master Ball', 'master-ball', 4), 103: ('Dragoon Parts', 'dragoon-parts', 5), 108: ('Daybreak Parts', 'daybreak-parts', 6),
    11: ('Blast Box', 'blast-box', 8), 9: ('Sandbag', 'sandbag', 9),
    15: ('Food', 'food', 10), 13: ('Maxim Tomato', 'maxim-tomato', 11), 14: ('Heart Container', 'heart-container', 12),
    16: ('Fairy Bottle', 'fairy-bottle', 13), 22: ('Super Mushroom', 'super-mushroom', 14), 21: ('Poison Mushroom', 'poison-mushroom', 15),
    26: ('Warp Star', 'warp-star', 16), 24: ('Super Star', 'super-star', 17), 20: ('Metal Box', 'metal-box', 18), 96: ('Bunny Hood', 'bunny-hood', 19),
    18: ('Superspicy Curry', 'superspicy-curry', 20), 23: ('Timer', 'timer', 21), 25: ('Lightning', 'lightning', 22),
    106: ('Bullet Bill', 'bullet-bill', 23), 48: ('Beam Sword', 'beam-sword', 24), 54: ("Lip's Stick", 'lips-stick', 25),
    57: ('Star Rod', 'star-rod', 26), 61: ('Fire Bar', 'fire-bar', 27), 59: ('Ore Club', 'ore-club', 28), 50: ('Hammer', 'hammer', 29),
    52: ('Home-Run Bat', 'home-run-bat', 30), 49: ('Golden Hammer', 'golden-hammer', 31), 40: ('Super Scope', 'super-scope', 32),
    38: ('Ray Gun', 'ray-gun', 33), 37: ('Fire Flower', 'fire-flower', 34), 46: ('Gust Bellows', 'gust-bellows', 35),
    44: ('Steel Diver', 'steel-diver', 36), 42: ('Drill', 'drill', 37), 63: ('Bob-omb', 'bob-omb', 38), 74: ('Motion-Sensor Bomb', 'motion-sensor-bomb', 39),
    67: ('Gooey Bomb', 'gooey-bomb', 40), 75: ('Smart Bomb', 'smart-bomb', 41), 87: ('Bombchu', 'bombchu', 42), 80: ('X Bomb', 'x-bomb', 43),
    81: ('Hocotate Bomb', 'hocotate-bomb', 44), 68: ('Deku Nut', 'deku-nut', 45), 70: ('Freezie', 'freezie', 46), 77: ('Smoke Ball', 'smoke-ball', 47),
    73: ('Pitfall', 'pitfall', 48), 72: ('Hothead', 'hothead', 49),
    69: ('Mr. Saturn', 'mr-saturn', 50), 71: ('Green Shell', 'green-shell', 51), 62: ('Banana Peel', 'banana-peel', 52), 66: ('Bumper', 'bumper', 53),
    78: ('Spring', 'spring', 54), 93: ('Unira', 'unira', 55), 92: ('Soccer Ball', 'soccer-ball', 56), 79: ('Team Healer', 'team-healer', 57),
    91: ('POW Block', 'pow-block', 58), 88: ('Spiny Shell', 'spiny-shell', 59),
    82: ('Boomerang', 'boomerang', 60), 90: ('Beetle', 'beetle', 61), 110: ('Cucco', 'cucco', 62), 83: ('Beehive', 'beehive', 63),
    85: ('Killer Eye', 'killer-eye', 64), 89: ('Boss Galaga', 'boss-galaga', 65), 94: ('Franklin Badge', 'franklin-badge', 66),
    99: ('Back Shield', 'back-shield', 67), 95: ('Screw Attack', 'screw-attack', 68), 97: ('Super Leaf', 'super-leaf', 69),
    100: ('Rocket Belt', 'rocket-belt', 70), 112: ('Special Flag', 'special-flag', 71),
}
ITEM_CELLS = {item: cell for item, (_, _, cell) in ITEMS.items()}

# Each item's bit in the battle's item switch (sm4sh_setup.BATTLE + 0x4C, counted from the first byte's top bit). Measured
# on December 21, 2026: seven battles, battle k with the items whose menu cell has bit k set, checked against an eighth.
SWITCH_BITS = {
    1: 31, 7: 25, 8: 24, 9: 23, 11: 81, 13: 21, 14: 20, 15: 19, 16: 18, 18: 17, 20: 16, 21: 15,
    22: 14, 23: 13, 24: 12, 25: 11, 26: 10, 37: 1, 38: 0, 40: 63, 42: 62, 44: 61, 46: 60, 48: 59,
    49: 58, 50: 57, 52: 55, 54: 54, 57: 53, 59: 52, 61: 51, 62: 50, 63: 49, 66: 48, 67: 47, 68: 46,
    69: 45, 70: 44, 71: 43, 72: 42, 73: 41, 74: 40, 75: 39, 77: 38, 78: 37, 79: 36, 80: 35, 81: 34,
    82: 33, 83: 32, 85: 95, 87: 94, 88: 93, 89: 92, 90: 91, 91: 90, 92: 89, 93: 88, 94: 87, 95: 86,
    96: 85, 97: 84, 99: 83, 100: 82, 102: 80, 103: 79, 106: 78, 108: 77, 110: 76, 112: 75,
}
CONTAINER_BITS = (22, 26, 27, 28, 29, 30)  # on together, with the Container cell


def items_on(switch):
    """The items a battle's item switch (hex) has on, and whether containers are on. Other bits are not items."""
    on = lambda bit: bool(bytes.fromhex(switch)[bit // 8] & 0x80 >> bit % 8)
    return {item for item, bit in SWITCH_BITS.items() if on(bit)}, any(on(bit) for bit in CONTAINER_BITS)
