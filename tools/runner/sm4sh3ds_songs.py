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

# Each song's sound bank: the file is snd_bgm_<name>.nus3bank. bgm_property.mpb has no names on 3DS; the game fills them in as
# it loads the table, so these are from its memory (December 22, 2026).
BANKS = {
    1253: 'A01_SMB_Chijyou_3DS',
    1254: 'A02_SMB_Chika_3DS',
    1255: 'A24_SMB_Chijyou_Chika_3DS',
    1256: 'A25_SMB3_Medley_3DS',
    1257: 'A26_NEW2_Athletic_Chijyou_3DS',
    1259: 'A27a_3DL_SMB_Theme_Part1_3DS',
    1261: 'A28_MALRPG4_TryAndTry_3DS',
    1263: 'A29a_PPM_Medley_Part1_3DS',
    1266: 'A30_MKT_RainbowRoad_Medley_3DS',
    1267: 'A31_MKT7_RainbowRoad_3DS',
    1269: 'B11_RTN_ThrillGearFlight_3DS',
    1270: 'C09_TNO_Medley_3DS',
    1271: 'C20_ZLD_MainTheme_Chika_3DS',
    1273: 'C22_TNO_GerudoNoTani_3DS',
    1274: 'C23_DNK_TrainField2_3DS',
    1277: 'CRS02_Senjyou_3DS',
    1278: 'CRS03_Shuuten_3DS',
    1301: 'E01_STR_Ending_3DS',
    1302: 'E02a_ILD_Athletic_Spring_Summer_3DS',
    1313: 'H11_BW_N_Medley_3DS',
    1314: 'H12_BW_Sentou_Zekrom_Reshiram_3DS',
    1315: 'H13_XY_Sentou_Trainer_3DS',
    1316: 'H14_XY_MiareCity_3DS',
    1320: 'J14_KSI_I_I_3DS',
    1323: 'L06_PIK_MainTheme_3DS',
    1324: 'L09_PIK2_StageSelect_3DS',
    1337: 'N13_TBD_KotobukiLand_Medley_3DS',
    1338: 'N14_TBD_KappeiNoUta_3DS',
    1340: 'P05a_SHS_SyokikaBakudanNoKyoufu_Part1_3DS',
    1345: 'P09_SHS_BlackPitNoTheme_3DS',
    1350: 'Q18_PO_Running_CountDown_3DS',
    1351: 'R02_PictoChat_3DS',
    1353: 'R18_NTD_Shower_3DS',
    1354: 'R19_NTD_Shower_ver2_3DS',
    1355: 'R20_NGC_NigaoeHiroba_3DS',
    1356: 'R21_WPO_MinorCircuit_3DS',
    1358: 'R23_XBD_GaurHeigen_3DS',
    1359: 'R24_XBD_NawoKansuruMonotachi_3DS',
    1361: 'R26_SCD2_SekaiWoSukueYuushayo_3DS',
    1362: 'R27_SCD2_YamiNoOu_3DS',
    1363: 'S01_RM2_Medley_3DS',
    1366: 'S04_RM2_OriginalMedley_3DS',
    1367: 'T06_SPR_KongoJungle_3DS',
    1369: 'U01_SNC_GreenHillZone_3DS',
    1370: 'U09_SADV2_LiveAndLearn_3DS',
    1375: 'W04_MR_BrinstarShinbu_3DS',
    1376: 'W08_SFX_Cornelia_3DS',
    1378: 'W17_FEM_FireEmblem_3DS',
    1379: 'W20_DRM_DrMario_3DS',
    1381: 'W27_MR_Brinstar_3DS',
    1383: 'W34_SBDX_Menu_3DS',
    1384: 'W35_SBDX_Menu_ver2_3DS',
    1386: 'G12_SFX64_StarWolf_SectorZ_3DS',
    1388: 'R22_TDCS_TomodachiCollection_3DS',
    1934: 'Q19_DKH_Title_3DS',
    1935: 'Q24_WCR_BgmA_3DS',
}
