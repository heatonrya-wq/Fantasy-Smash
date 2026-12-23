"""Make the website's pictures of Ultimate (apps/web/public/art/ultimate) from the game's own menu art: every fighter's
full body, every item, Pokémon and Assist Trophy character, and every stage.

    python ultimate_pictures.py GAMES [--miis FOLDER] [KIND ...]    KIND is fighters, items, pokemon, assist or stages; all without one

Each picture is written twice, as KIND/<name>.webp and KIND/<name>-s.webp (small, for lists). GAMES holds base and update.
The files are read one by one out of data.arc as ultimate_faces.py does it: ui/replace/chara/chara_5 for the fighters (the
only set that shows the whole body), ui/replace/item/item_0 for things and ui/replace/stage/stage_2 for stages (ui/replace_patch
for what came as DLC). stage_2 is the stage as it is, stage_3 its Omega form and stage_4 its Battlefield form. The
Miis' come from --miis, the folder mii_shot_pictures.py wrote; without it they are left as they are.

docs/ultimate-pictures.md and docs/stage-pages.md have the sources. Needs what ultimate_faces.py needs.
"""
import argparse
from pathlib import Path

from PIL import Image

import ultimate_catalog as catalog
import ultimate_faces as faces
import ultimate_setup as setup
from export_brawl_catalog import slug as slug_of

ART = Path(__file__).resolve().parents[2] / 'apps/web/public/art/ultimate'
SIZES = {'fighters': (480, 160), 'items': (192, 64), 'pokemon': (192, 64), 'assist': (192, 64), 'stages': (512, 160)}  # the longest side: large, small
QUALITY = 84
# Pyra and Mythra share a select screen entry, whose picture shows both. These show one.
ALONE = {0x5A: 'eflame_only', 0x5B: 'elight_only'}

# The site's name for each, as in its picture's file name -> the game's own, in item_0_<name>.bntx.
ITEMS = {
    'assist-trophy': 'assist', 'poke-ball': 'pokeball', 'master-ball': 'masterball', 'sandbag': 'sandbag', 'maxim-tomato': 'maximtomato',
    'heart-container': 'heart', 'food': 'tabemono', 'fairy-bottle': 'fairybottle', 'healing-field': 'teamhealfield', 'superspicy-curry': 'curry',
    'metal-box': 'metalblock', 'poison-mushroom': 'mushd', 'super-mushroom': 'mushroom', 'timer': 'slow', 'super-star': 'superstar',
    'lightning': 'thunder', 'warp-star': 'warpstar', 'fire-flower': 'fireflower', 'ray-gun': 'raygun', 'super-scope': 'superscope', 'drill': 'drill',
    'steel-diver': 'steeldiver', 'gust-bellows': 'magicpot', 'rage-blaster': 'revengeshooter', 'banana-gun': 'bananagun', 'staff': 'staff',
    'ramblin-evil-mushroom': 'walkmush', 'beam-sword': 'beamsword', 'golden-hammer': 'goldenhammer', 'hammer': 'hammer',
    'home-run-bat': 'homerunbat', 'lips-stick': 'ripstick', 'star-rod': 'starrod', 'ore-club': 'club', 'fire-bar': 'firebar',
    'killing-edge': 'killsword', 'deaths-scythe': 'deathscythe', 'banana-peel': 'banana', 'bob-omb': 'bombhei', 'bumper': 'bumper',
    'gooey-bomb': 'chewing', 'deku-nut': 'deku', 'mr-saturn': 'doseisan', 'freezie': 'freezer', 'green-shell': 'greenshell', 'hothead': 'pasaran',
    'pitfall': 'pitfall', 'motion-sensor-bomb': 'sensorbomb', 'smart-bomb': 'smartbomb', 'smoke-ball': 'smokescreen', 'x-bomb': 'crossbomb',
    'boomerang': 'boomerang', 'beehive': 'honeycomb', 'killer-eye': 'killereye', 'bombchu': 'bombchu', 'spiny-shell': 'togezoshell',
    'boss-galaga': 'bossgalaga', 'beetle': 'beetle', 'pow-block': 'powblock', 'super-launch-star': 'starring', 'black-hole': 'blackball',
    'soccer-ball': 'soccerball', 'unira': 'unira', 'franklin-badge': 'badge', 'screw-attack': 'screw', 'bunny-hood': 'usagihat',
    'super-leaf': 'superleaf', 'back-shield': 'backshield', 'rocket-belt': 'rocketbelt', 'smash-ball': 'smashball', 'dragoon': 'dragoon',
    'bullet-bill': 'killer', 'daybreak': 'genesis', 'cucco': 'chicken', 'special-flag': 'specialflag', 'bomber': 'bomber',
}
POKEMON = {
    'meowth': 'nyarth', 'electrode': 'marumine', 'goldeen': 'tosakinto', 'staryu': 'hitodeman', 'snorlax': 'kabigon', 'togepi': 'togepy',
    'bellossom': 'kireihana', 'gardevoir': 'sirnight', 'metagross': 'metagross', 'moltres': 'fire', 'mew': 'mew', 'entei': 'entei',
    'suicune': 'suicune', 'lugia': 'lugia', 'latias-latios': 'latiaslatios', 'kyogre': 'kyogre', 'deoxys': 'deoxys', 'eevee': 'eievui',
    'abomasnow': 'yukinooh', 'fletchling': 'yayakoma', 'spewpa': 'kofuurai', 'inkay': 'maaiika', 'giratina': 'giratina', 'darkrai': 'darkrai',
    'zoroark': 'zoroark', 'meloetta': 'meloetta', 'genesect': 'genesect', 'snivy': 'tsutarja', 'oshawott': 'mijumaru', 'chespin': 'harimaron',
    'fennekin': 'fokko', 'gogoat': 'gogoat', 'swirlix': 'peroppafu', 'dedenne': 'dedenne', 'palkia': 'palkia', 'arceus': 'arceus',
    'victini': 'victini', 'kyurem': 'kyurem', 'keldeo': 'keldeo', 'xerneas': 'xerneas', 'ditto': 'metamon', 'alolan-vulpix': 'rokona',
    'alolan-exeggutor': 'nassya', 'bewear': 'kiteruguma', 'mimikyu': 'mimikkyu', 'solgaleo': 'solgaleo', 'lunala': 'lunala', 'vulpix': 'rokon',
    'alolan-raichu': 'raichua', 'pyukumuku': 'namakobushi', 'togedemaru': 'togedemaru', 'abra': 'kasey', 'tapu-koko': 'kapukokeko',
    'marshadow': 'marshadow', 'scizor': 'hassam',
}
ASSISTS = {
    'andross': 'andross', 'samurai-goroh': 'goroh', 'waluigi': 'waluigi', 'starfy': 'stafy', 'devil': 'devil', 'metroid': 'metroid',
    'hammer-bro': 'hammerbros', 'knuckle-joe': 'joe', 'jeff': 'jeff', 'shadow': 'shadow', 'dr-wright': 'wright', 'lyn': 'lin',
    'nintendog': 'nintendogs', 'midna': 'midna', 'mother-brain': 'motherbrain', 'phosphora': 'eleka', 'ghirahim': 'ghirahim', 'starman': 'starman',
    'sheriff': 'sheriff', 'skull-kid': 'skullkid', 'ashley': 'ashley', 'chain-chomp': 'wanwan', 'ghosts': 'monsters', 'dr-kawashima': 'kawashima',
    'riki': 'riki', 'color-tv-game-15': 'tvgame', 'prince-of-sable': 'sable', 'takamaru': 'takamaru', 'nightmare': 'nightmare', 'dillon': 'jiro',
    'isaac': 'robin', 'gray-fox': 'cyborg', 'guile': 'guile', 'squid-sisters': 'shiokarazu', 'krystal': 'krystal', 'moon': 'moon', 'zero': 'zero',
    'alucard': 'alucard', 'akira': 'akira', 'bomberman': 'bomberman', 'black-knight': 'darkknight', 'burrowing-snagret': 'hebigarasu',
    'chef-kawasaki': 'kawasaki', 'rathalos': 'lioleus', 'shovel-knight': 'shovelknight', 'rodin': 'rodin', 'knuckles': 'knuckles',
    'yuri-kozukata': 'kozukata', 'sukapon': 'sukapon', 'arcade-bunny': 'baito', 'klaptrap': 'claptrap', 'kappn': 'driver', 'thwomp': 'dossun',
    'spring-man': 'springman', 'wily-capsule': 'wilycapsule', 'flies-hand': 'flyandhand', 'vince': 'vince', 'tiki': 'tiki', 'nikki': 'nikki',
}
# The game's own name for each stage, in catalog.STAGES order.
STAGES = '''
battlefield battlefields battlefieldl end mario_castle64 dk_jungle
zelda_hyrule yoshi_cartboard kirby_pupupu64 poke_yamabuki mario_past64 mario_castledx
mario_rainbow dk_waterfall dk_lodge zelda_greatbay zelda_temple metroid_zebesdx yoshi_yoster
yoshi_story kirby_fountain kirby_greens fox_corneria fox_venom poke_stadium mother_onett
mario_pastusa metroid_kraid fzero_bigblue mother_fourside mario_dolpic mario_pastx
kart_circuitx wario_madein zelda_oldin metroid_norfair metroid_orpheon yoshi_island
kirby_halberd fox_lylatcruise poke_stadium2 fzero_porttown fe_siege pikmin_planet
animal_village mother_newpork ice_top icarus_skyworld mg_shadowmoses luigimansion zelda_pirates
poke_tengam 75m mariobros plankton sonic_greenhill mario_3dland mario_newbros2 mario_paper
zelda_gerudo zelda_train kirby_gameboy poke_unova poke_tower fzero_mutecity3ds
mother_magicant fe_arena icarus_uprising animal_island balloonfight nintendogs streetpass
tomodachi pictochat2 mario_uworld mario_galaxy kart_circuitfor zelda_skyward
kirby_cave poke_kalos fe_colloseum flatzonex icarus_angeland wario_gamer
pikmin_garden animal_city wiifit punchoutsb xeno_gaur duckhunt wreckingcrew
pilotwings wufuisland sonic_windyhill rock_wily pac_land mario_maker sf_suzaku
ff_midgar bayo_clock mario_odyssey zelda_tower spla_parking dracula_castle
jack_mementoes brave_altar buddy_spiral dolly_stadium fe_shrine
tantan_spring pickel_world ff_cave xeno_alst demon_dojo trail_castle
'''.split()
# The menu art holds linear brightness, and the game brightens it when it draws. Shown as it is, it is much too dark.
SCREEN = [round(255 * (12.92 * v / 255 if v <= 0.8 else 1.055 * (v / 255) ** (1 / 2.4) - 0.055)) for v in range(256)]
THINGS = {'items': (ITEMS, ''), 'pokemon': (POKEMON, 'poke_'), 'assist': (ASSISTS, 'assist_')}


def read(archive, path):
    data = next(filter(None, (archive.read(f'ui/{folder}/{path}.bntx') for folder in ('replace', 'replace_patch'))), None)
    if not data:
        raise SystemExit(f'No {path} in the game')
    *colours, alpha = faces.picture(data).split()
    return Image.merge('RGBA', [c.point(SCREEN) for c in colours] + [alpha])


def pictures(archive, kind, miis):
    """(slug, picture) for everything of a kind."""
    if kind == 'stages':
        for (_, title), name in zip(catalog.STAGES, STAGES, strict=True):
            yield slug_of(title), read(archive, f'stage/stage_2/stage_2_{name}')
        return
    if kind != 'fighters':
        names, prefix = THINGS[kind]
        for slug, name in names.items():
            yield slug, read(archive, f'item/item_0/item_0_{prefix}{name}')
        return
    for slug, fighter in faces.league().items():
        if fighter not in catalog.MII_BUILDS:
            yield slug, read(archive, f'chara/chara_5/chara_5_{ALONE.get(fighter) or setup.UI_CHARA[fighter]}_00')
        elif miis:
            yield slug, Image.open(Path(miis) / f'{slug}.png')


def save(kind, slug, picture):
    """Both sizes, without the empty edges. A picture is never made bigger than it was."""
    picture = picture.crop(picture.getchannel('A').point(lambda a: 255 * (a > 8)).getbbox())
    for side, end in zip(SIZES[kind], ('', '-s')):
        small = picture.copy()
        small.thumbnail((side, side), Image.LANCZOS)
        small.save(ART / kind / f'{slug}{end}.webp', quality=QUALITY, method=4)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('games')
    parser.add_argument('kinds', nargs='*')
    parser.add_argument('--miis')
    given = parser.parse_intermixed_args()
    archive = faces.open_game(given.games)
    for kind in given.kinds or SIZES:
        (ART / kind).mkdir(parents=True, exist_ok=True)
        count = 0
        for slug, picture in pictures(archive, kind, given.miis):
            save(kind, slug, picture)
            count += 1
        print(kind, count)


if __name__ == '__main__':
    main()
