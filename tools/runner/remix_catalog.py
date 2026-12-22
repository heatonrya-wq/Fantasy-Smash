"""Smash Remix 2.0.1 catalog, generated from Remix's source at tag 2.0.1 (src/Stages.asm, src/CharacterSelect.asm, src/Item.asm).

IDs are the game's own. Stage IDs 0x29 and up are numbered in the order Stages.asm adds them (0x28 + n).
Not yet confirmed in memory except where docs/multi-game-plan.md says so.
"""

# Every battle-class stage (no Break the Targets, Board the Platforms or Race to the Finish). ID: name.
STAGES = {
    0x00: "Peach's Castle",
    0x01: 'Sector Z',
    0x02: 'Congo Jungle',
    0x03: 'Planet Zebes',
    0x04: 'Hyrule Castle',
    0x05: "Yoshi's Island",
    0x06: 'Dream Land',
    0x07: 'Saffron City',
    0x08: 'Mushroom Kingdom',
    0x09: 'Dream Land Beta 1',
    0x0A: 'Dream Land Beta 2',
    0x0B: 'How to Play',
    0x0C: "Mini Yoshi's Island",
    0x0D: 'Meta Crystal',
    0x0E: 'Duel Zone',
    0x10: 'Final Destination',
    0x29: 'Deku Tree',
    0x2A: 'First Destination',
    0x2B: "Ganon's Tower",
    0x2C: 'Gym Leader Castle',
    0x2D: 'Pokemon Stadium',
    0x2E: 'Tal Tal Heights',
    0x2F: 'Glacial River',
    0x30: 'WarioWare, Inc.',
    0x31: 'Battlefield',
    0x32: 'Flat Zone',
    0x33: 'Dr. Mario',
    0x34: 'Cool Cool Mountain',
    0x35: 'Dragon King',
    0x36: 'Great Bay',
    0x37: "Fray's Stage",
    0x38: 'Tower of Heaven',
    0x39: 'Fountain of Dreams',
    0x3A: 'Muda Kingdom',
    0x3B: 'Mementos',
    0x3C: 'Showdown',
    0x3D: 'Spiral Mountain',
    0x3E: 'N64',
    0x3F: 'Mute City DL',
    0x40: 'Mad Monster Mansion',
    0x41: 'Mushroom Kingdom DL',
    0x42: 'Mushroom Kingdom Ω',
    0x43: "Bowser's Stadium",
    0x44: "Peach's Castle II",
    0x45: 'Delfino Plaza',
    0x46: 'Corneria',
    0x47: 'Kitchen Island',
    0x48: 'Big Blue',
    0x49: 'Onett',
    0x4A: 'Crateria',
    0x4B: 'Frosty Village',
    0x4C: 'Smashville',
    0x50: 'Battlefield DL',
    0x55: 'Hyrule Temple',
    0x58: 'New Pork City',
    0x5A: 'Smashketball',
    0x5C: 'Norfair',
    0x5D: 'Raid Blue',
    0x5E: 'Congo Falls',
    0x5F: 'Pigmask Fortress',
    0x60: "Yoshi's Story",
    0x61: 'World 1-1',
    0x62: 'Flat Zone II',
    0x63: 'Gerudo Valley',
    0x67: 'Hyrule Castle DL',
    0x68: 'Hyrule Castle Ω',
    0x69: 'Congo Jungle DL',
    0x6A: 'Congo Jungle Ω',
    0x6B: "Peach's Castle DL",
    0x6C: "Peach's Castle Ω",
    0x6E: "Fray's Stage - Night",
    0x6F: 'Goomba Road',
    0x71: 'Sector Z DL',
    0x72: 'Saffron City DL',
    0x73: "Yoshi's Island DL",
    0x74: 'Planet Zebes DL',
    0x75: 'Sector Z Ω',
    0x76: 'Saffron City Ω',
    0x77: "Yoshi's Island Ω",
    0x78: 'Dream Land Ω',
    0x79: 'Planet Zebes Ω',
    0x7C: "Bowser's Keep",
    0x7D: 'Rith Essa',
    0x7E: 'Venom',
    0x83: 'Windy',
    0x84: 'dataDyne Central',
    0x85: 'Planet Clancer',
    0x86: 'Jungle Japes',
    0x88: 'Game Boy Land',
    0x8B: 'Allstar Rest Area',
    0x8D: 'Castle Siege',
    0x8E: "Yoshi's Island II",
    0x8F: 'Final Destination DL',
    0x90: 'Final Tentination',
    0x91: 'Cool Cool Mountain SR',
    0x92: 'Duel Zone DL',
    0x93: 'Cool Cool Mountain DL',
    0x94: 'Meta Crystal DL',
    0x95: 'Dream Greens',
    0x96: "Peach's Castle Beta",
    0x97: 'Hyrule Castle SR',
    0x98: 'Sector Z SR',
    0x99: 'Mute City',
    0x9B: 'Mushroom Kingdom SR',
    0x9C: 'Green Hill Zone',
    0x9D: 'Subcon',
    0x9E: 'Pirate Land',
    0x9F: 'Casino Night Zone',
    0xA2: 'Metallic Madness',
    0xA3: 'Rainbow Road',
    0xA4: 'Pokemon Stadium 2',
    0xA5: 'Norfair Remix',
    0xA6: "Toad's Turnpike",
    0xA7: 'Tal Tal Heights Remix',
    0xA9: 'Winter Dream Land',
    0xAB: 'Glacial River Remix',
    0xAD: 'Dragon King Remix',
    0xB0: "Dracula's Castle",
    0xB1: 'Reverse Castle',
    0xB3: 'Mt. Dedede',
    0xB4: 'Edo Town',
    0xB5: 'Deku Tree DL',
    0xB6: 'Crateria DL',
    0xB8: 'First Destination Remix',
    0xBA: 'Twilight City',
    0xBB: 'Melrode',
    0xBC: 'Meta Crystent',
    0xBE: "Grim Reaper's Cavern",
    0xBF: 'Scuttle Town',
    0xC0: "Big Boo's Haunt",
    0xC1: 'Dinosaur Land',
    0xC3: 'Spawned Fear',
    0xC4: 'Smashville Remix',
    0xC6: 'Poke Floats',
    0xC7: 'Big Snowman',
    0xC8: 'Dream Land Beta DL',
    0xC9: 'LMAO Castle',
    0xCA: 'Discovery Falls',
    0xCC: 'Discovery Falls Remix',
    0xCD: 'N64 Remix',
    0xD2: 'Time Twister',
    0xD4: 'N. Sanity Beach',
    0xD5: 'Snow Go',
    0xD6: 'Future Frenzy',
    0xD7: 'Autumn How to Play',
}

# Stages Remix's own Tournament profile marks legal (add_stage's tournament_legal flag). The originals have no flag.
TOURNAMENT_LEGAL = frozenset({0x2A, 0x2B, 0x2C, 0x2D, 0x2E, 0x2F, 0x30, 0x31, 0x33, 0x37, 0x39, 0x3B, 0x3D, 0x3F, 0x41, 0x45, 0x4C, 0x50, 0x58, 0x60, 0x63, 0x67, 0x69, 0x6B, 0x6E, 0x6F, 0x71, 0x72, 0x73, 0x74, 0x7C, 0x84, 0x85, 0x8D, 0x8E, 0x8F, 0x92, 0x94, 0x9C, 0xA4, 0xA9, 0xAB, 0xB5, 0xB6, 0xBB, 0xC0, 0xC4})

# The 30 fighters on Remix's main character select screen (CharacterSelect.asm layout, slots 1 to 30), by internal ID.
MAIN_ROSTER = (0x3F, 0x20, 0x04, 0x00, 0x02, 0x05, 0x03, 0x07, 0x1E, 0x3B,
               0x40, 0x1F, 0x0B, 0x06, 0x08, 0x01, 0x09, 0x0A, 0x1D, 0x3E,
               0x41, 0x48, 0x21, 0x49, 0x34, 0x37, 0x38, 0x39, 0x3A, 0x44)

# Ryan's league pool, December 20, 2026: the main roster plus Lucas, Dark Samus, Roy, Lanky Kong, Peppy, Slippy, Dr. Luigi,
# Dragon King and Ebisumaru, as 13 trios.
LEAGUE_POOL = MAIN_ROSTER + (0x26, 0x22, 0x4A, 0x4C, 0x42, 0x43, 0x4B, 0x47, 0x46)

# Remix's own items (Item.asm add_item order). The first 12 use bits 20 to 31 of the item switch word; the Stopwatch uses
# Remix's second switch word (see RemixAdapter in ssb64_adapter.py).
CUSTOM_ITEMS = {
    0x2D: 'Cloaking Device',
    0x2E: 'Super Mushroom',
    0x2F: 'Poison Mushroom',
    0x30: 'Blue Shell',
    0x31: 'Lightning',
    0x32: 'Deku Nut',
    0x33: 'Franklin Badge',
    0x34: 'Pitfall',
    0x35: 'Golden Gun',
    0x36: 'Dango',
    0x37: 'P-Wing',
    0x38: 'Mr. Saturn',
    0x39: 'Stopwatch',
}

# The songs each league stage can play: (Remix's music ID, name), the main song first, then its occasional and rare ones. Read from
# the 2.0.1 ROM: Stages.default_music_track_table and Stages.alternate_music_table, or the stage file's own song (+0x7C) where the
# table has none. Final Destination DL's file names the Master Hand intro (24); 25 is the song itself, as Remix picks in its demo.
STAGE_SONGS = {
    0x2A: ((54, 'Final Destination (Melee)'), (176, 'Multi-Man Melee 2'), (310, 'Credits (Brawl)')),  # First Destination
    0x2B: ((47, 'Ganondorf Battle'), (230, 'Middle Boss Battle'), (288, 'Ganon Battle Medley'), (353, 'Dark Mountain Forest')),  # Ganon's Tower
    0x2C: ((88, 'Gym Leader Battle'), (100, 'Champion Battle'), (75, 'Trainer Battle')),  # Gym Leader Castle
    0x2D: ((75, 'Trainer Battle'), (100, 'Champion Battle'), (94, 'Red & Blue Medley')),  # Pokemon Stadium
    0x2E: ((204, "Link's Awakening Medley"), (236, 'Ocarina of Time Medley'), (95, 'Gerudo Valley')),  # Tal Tal Heights
    0x2F: ((90, 'River Stage'), (111, 'Clock Tower'), (267, "Roll's Theme"), (328, 'Theme of Morrigan')),  # Glacial River
    0x30: ((218, 'WarioWare, Inc.'), (304, "Ashley's Theme"), (187, 'Monkey Watch')),  # WarioWare, Inc.
    0x31: ((65, 'Battlefield'), (244, 'Battlefield Ver. 2'), (126, 'Multi-Man Melee')),  # Battlefield
    0x33: ((50, 'Fever'), (266, 'Chill'), (282, 'Que Que'), (366, "Lip's Theme")),  # Dr. Mario
    0x37: ((25, 'Final Destination'), (142, 'Targets!'), (265, 'Traveling')),  # Fray's Stage
    0x39: ((59, 'Gourmet Race (Melee)'), (298, "Final Boss (Nightmare's Battle)"), (171, 'Vs. Marx'), (290, 'Nutty Noon')),  # Fountain of Dreams
    0x3B: ((61, 'Last Surprise'), (107, 'The Days When My Mother Was There'), (308, 'Battle C1')),  # Mementos
    0x3D: ((62, 'Spiral Mountain'), (124, 'Main Title (Banjo-Kazooie)'), (145, 'Final Battle (Banjo-Kazooie)'), (368, 'Treasure Trove Cove')),  # Spiral Mountain
    0x3F: ((64, 'Mute City'), (122, 'F-Zero Medley'), (93, 'Mach Rider (Melee)')),  # Mute City DL
    0x41: ((2, 'Mushroom Kingdom'), (315, 'Underground Theme'), (157, 'Overworld Theme')),  # Mushroom Kingdom DL
    0x45: ((79, 'Delfino Plaza'), (342, 'Boss Battle (Sunshine)'), (212, 'Super Mario World Title/Credits')),  # Delfino Plaza
    0x4C: ((257, 'Animal Crossing Theme'), (113, 'Go K.K. Rider!'), (52, "Town Hall and Tom Nook's Store"), (365, 'Balloon Fight')),  # Smashville
    0x50: ((65, 'Battlefield'), (244, 'Battlefield Ver. 2'), (126, 'Multi-Man Melee')),  # Battlefield DL
    0x58: ((105, 'Master Porky Medley'), (106, 'Unfounded Revenge'), (314, 'Porky Means Business!')),  # New Pork City
    0x60: ((168, "Yoshi's Tale"), (120, 'Obstacle Course'), (196, 'Baby Bowser')),  # Yoshi's Story
    0x63: ((95, 'Gerudo Valley'), (236, 'Ocarina of Time Medley')),  # Gerudo Valley
    0x67: ((9, 'Hyrule Castle'), (119, 'Great Temple/Dark Link'), (56, 'Ballad of the Goddess'), (353, 'Dark Mountain Forest')),  # Hyrule Castle DL
    0x69: ((5, 'Congo Jungle'), (135, "K. Rool's Acid Punk"), (114, 'Snakey Chantey'), (322, 'Donkey Kong Medley')),  # Congo Jungle DL
    0x6B: ((6, "Peach's Castle"), (245, 'Main Theme (Super Mario 64)'), (175, 'Slider'), (87, 'Powerful Mario')),  # Peach's Castle DL
    0x6E: ((130, 'Astral Observatory'), (160, "Toad's Turnpike"), (205, 'Corridors of Time')),  # Fray's Stage - Night
    0x6F: ((132, 'Battle Fanfare'), (347, 'Attack of the Koopa Bros.'), (264, 'Fight Against Monsters'), (136, "Beware the Forest's Mushrooms")),  # Goomba Road
    0x71: ((4, 'Sector Z'), (144, 'Surprise Attack'), (48, 'Corneria'), (336, 'Titania')),  # Sector Z DL
    0x72: ((7, 'Saffron City'), (51, 'Game Corner'), (343, 'Cobalt Coast'), (284, 'Goldenrod City')),  # Saffron City DL
    0x73: ((8, "Yoshi's Island"), (120, 'Obstacle Course'), (295, "Yoshi's Song")),  # Yoshi's Island DL
    0x74: ((1, 'Planet Zebes'), (73, 'Brinstar Depths'), (84, 'Upper Brinstar')),  # Planet Zebes DL
    0x7C: ((137, 'Fight Against Bowser'), (133, 'King of the Koopas'), (228, 'In The Final'), (249, 'Boss Encounter')),  # Bowser's Keep
    0x84: ((150, 'dataDyne Central: Defection'), (151, 'dataDyne Central: Investigation X'), (152, 'Antenna Cradle'), (226, 'Control Center')),  # dataDyne Central
    0x85: ((223, 'Trouble Maker'), (153, 'Opening Title (Mischief Makers)'), (154, 'Esperance')),  # Planet Clancer
    0x8D: ((167, 'Fire Emblem Medley'), (177, 'Together We Ride (Melee)'), (273, "With Mila's Divine Protection"), (358, 'Binding Blade Medley')),  # Castle Siege
    0x8E: ((169, 'Flower Garden'), (170, 'Wildlands'), (118, "Yoshi's Island (Mario Golf)"), (120, 'Obstacle Course')),  # Yoshi's Island II
    0x8F: ((25, 'Final Destination'), (54, 'Final Destination (Melee)'), (129, 'Final Destination (Brawl)')),  # Final Destination DL
    0x92: ((36, 'Duel Zone'), (126, 'Multi-Man Melee'), (127, 'Boss Battle Song 2')),  # Duel Zone DL
    0x94: ((37, 'Meta Crystal'), (174, 'Metal Battle'), (86, 'Easton Kingdom')),  # Meta Crystal DL
    0x9C: ((194, 'Green Hill Zone'), (191, 'Emerald Hill Zone'), (195, 'Chemical Plant Zone'), (192, 'Live and Learn')),  # Green Hill Zone
    0xA4: ((276, 'Gold & Silver Medley'), (178, 'Kanto Wild Pokemon Battle'), (173, 'S.S. Aqua')),  # Pokemon Stadium 2
    0xA9: ((0, 'Dream Land'), (220, 'Frozen Hillside'), (286, 'Bumper Crop Bump'), (337, 'Theater')),  # Winter Dream Land
    0xAB: ((90, 'River Stage'), (111, 'Clock Tower'), (267, "Roll's Theme"), (362, 'Level 1 (Silver Surfer)')),  # Glacial River Remix
    0xB5: ((49, 'Kokiri Forest'), (236, 'Ocarina of Time Medley'), (57, "Saria's Song")),  # Deku Tree DL
    0xB6: ((234, 'Crateria Surface'), (84, 'Upper Brinstar'), (73, 'Brinstar Depths')),  # Crateria DL
    0xBB: ((241, 'Battle Theme (Quest 64)'), (243, 'Decisive'), (324, 'Clash on the Big Bridge'), (339, 'Shevat, the Wind is Calling')),  # Melrode
    0xC0: ((277, 'Haunted House'), (256, 'Horror Land'), (291, 'Ghost Gulping')),  # Big Boo's Haunt
    0xC4: ((101, 'Title Theme (Wild World)'), (113, 'Go K.K. Rider!'), (333, 'Bubblegum K.K.'), (279, '7AM')),  # Smashville Remix
}
