"""The two songs each Smash 4 (3DS) stage can play, from the game's own data: music ID, title and how often the game plays it by
default. Read from the cartridge's 1.1.7 patch files, the same formats as the Wii U version's (sm4sh_songs.py): the odds in
sound/config/bgm_mymusic.mmb and the titles in ui/message/sound.msbt. A song that comes in parts goes by its first part's ID.
"""

# stage: (its rows in bgm_mymusic.mmb, ((song, title, odds), ...)), the main song first
SONGS = {
    1: ((0,), (  # Battlefield
        (1277, 'Battlefield', 100),
        (1383, 'Menu (Melee)', 25),
    )),
    2: ((1,), (  # Final Destination
        (1278, 'Final Destination', 100),
        (1384, 'Menu (Melee): Ver. 2', 25),
    )),
    3: ((2,), (  # 3D Land
        (1259, 'Super Mario 3D Land Theme / Beach Theme', 100),
        (1256, 'Super Mario Bros. 3 Medley', 25),
    )),
    4: ((3,), (  # Golden Plains
        (1257, 'Athletic Theme / Ground Theme', 100),
        (1255, 'Ground Theme / Underground Theme', 25),
    )),
    5: ((4,), (  # Rainbow Road
        (1266, 'Rainbow Road Medley', 100),
        (1267, 'Rainbow Road (Mario Kart 7)', 25),
    )),
    6: ((16,), (  # Paper Mario
        (1263, 'Paper Mario Medley', 100),
        (1261, 'Try, Try Again', 25),
    )),
    7: ((27,), (  # Mushroomy Kingdom
        (1253, 'Ground Theme (Super Mario Bros.)', 100),
        (1254, 'Underground Theme (Super Mario Bros.)', 25),
    )),
    8: ((28,), (  # Jungle Japes
        (1367, 'Kongo Jungle', 100),
        (1269, 'Gear Getaway', 25),
    )),
    9: ((7,), (  # Gerudo Valley
        (1273, 'Gerudo Valley', 100),
        (1270, 'Ocarina of Time Medley', 25),
    )),
    10: ((8,), (  # Spirit Train
        (1274, 'Full Steam Ahead (Spirit Tracks)', 100),
        (1271, 'Main Theme / Underworld Theme', 25),
    )),
    11: ((29,), (  # Brinstar
        (1381, 'Brinstar', 100),
        (1375, 'Brinstar Depths', 25),
    )),
    12: ((30,), (  # Yoshi's Island
        (1302, 'Obstacle Course (Spring/Summer)', 100),
        (1301, "Ending (Yoshi's Story)", 25),
    )),
    14: ((31,), (  # Corneria
        (1376, 'Corneria', 100),
        (1386, "Star Wolf's Theme / Sector Z", 25),
    )),
    15: ((5,), (  # Unova Pokémon League
        (1313, "N's Castle Medley", 100),
        (1314, 'Battle! (Reshiram / Zekrom)', 25),
    )),
    16: ((6,), (  # Prism Tower
        (1315, 'Battle! (Trainer Battle)', 100),
        (1316, 'Lumiose City', 25),
    )),
    19: ((12,), (  # Arena Ferox
        (1320, 'Id (Purpose)', 100),
        (1378, 'Fire Emblem', 25),
    )),
    21: ((13,), (  # Reset Bomb Forest
        (1340, 'Wrath of the Reset Bomb', 100),
        (1345, "Dark Pit's Theme", 25),
    )),
    23: ((32,), (  # Distant Planet
        (1323, 'Main Theme (Pikmin)', 100),
        (1324, 'Stage Select', 25),
    )),
    24: ((11,), (  # Tortimer Island
        (1337, 'Tortimer Island Medley', 100),
        (1338, "Kapp'n's Song", 25),
    )),
    25: ((25, 26), (  # Boxing Ring
        (1350, 'Jogging / Countdown', 100),
        (1356, 'Minor Circuit', 25),
    )),
    26: ((24,), (  # Gaur Plain
        (1358, 'Gaur Plain', 100),
        (1359, 'You Will Know Our Names', 25),
    )),
    28: ((18,), (  # Living Room
        (1353, 'Bath Time Theme', 100),
        (1354, 'Bath Time Theme (Vocal Mix)', 25),
    )),
    29: ((20,), (  # Find Mii
        (1362, 'Dark Lord', 100),
        (1361, 'Save the World, Heroes!', 25),
    )),
    30: ((17,), (  # Tomodachi Life
        (1388, 'Tomodachi Life', 100),
        (1355, 'Mii Plaza', 25),
    )),
    31: ((21,), (  # PictoChat 2
        (1351, 'PictoChat', 100),
        (1379, 'Dr. Mario', 25),
    )),
    32: ((35,), (  # Green Hill Zone
        (1369, 'Green Hill Zone', 100),
        (1370, 'Live & Learn', 25),
    )),
    33: ((23,), (  # Wily Castle
        (1363, 'Mega Man 2 Medley', 100),
        (1366, 'Mega Man 2 Retro Medley', 25),
    )),
    40: ((76,), (  # Duck Hunt
        (1934, 'Duck Hunt Medley', 100),
        (1935, 'Wrecking Crew Retro Medley', 25),
    )),
}

# Each row the stages use, whole: (music ID, its number in the row). A song in parts has several IDs with one number.
ROWS = {
    0: ((1277, 1), (1383, 2),),
    1: ((1278, 1), (1384, 2), (1280, 3), (1281, 3), (1281, 3), (1281, 3),),
    2: ((1259, 1), (1260, 1), (1256, 2), (1258, 3),),
    3: ((1257, 1), (1255, 2),),
    4: ((1266, 1), (1267, 2),),
    5: ((1313, 1), (1314, 2),),
    6: ((1315, 1), (1316, 2),),
    7: ((1273, 1), (1270, 2),),
    8: ((1274, 1), (1271, 2),),
    11: ((1337, 1), (1338, 2),),
    12: ((1320, 1), (1378, 2),),
    13: ((1340, 1), (1341, 1), (1345, 2), (1339, 3),),
    16: ((1263, 1), (1264, 1), (1265, 1), (1261, 2), (1262, 3),),
    17: ((1388, 1), (1355, 2),),
    18: ((1353, 1), (1354, 2),),
    20: ((1362, 1), (1361, 2),),
    21: ((1351, 1), (1379, 2),),
    23: ((1363, 1), (1366, 2),),
    24: ((1358, 1), (1359, 2),),
    25: ((1350, 1), (1356, 2),),
    26: ((1350, 1), (1356, 2),),
    27: ((1253, 1), (1254, 2),),
    28: ((1367, 1), (1269, 2),),
    29: ((1381, 1), (1375, 2),),
    30: ((1302, 1), (1303, 1), (1301, 2),),
    31: ((1376, 1), (1386, 2),),
    32: ((1323, 1), (1324, 2),),
    35: ((1369, 1), (1370, 2),),
    76: ((1934, 1), (1935, 2),),
}
