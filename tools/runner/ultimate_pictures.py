"""Make the website's pictures of Ultimate (apps/web/public/art/ultimate) from the game's own menu art: every fighter's
full body, and every item, Pokémon and Assist Trophy character.

    python ultimate_pictures.py GAMES [--miis FOLDER] [KIND ...]    KIND is fighters, items, pokemon or assist; all without one

Each picture is written twice, as KIND/<name>.webp and KIND/<name>-s.webp (small, for lists). GAMES holds base and update.
The files are read one by one out of data.arc as ultimate_faces.py does it: ui/replace/chara/chara_5 for the fighters (the
only set that shows the whole body), ui/replace/item/item_0 for the rest (ui/replace_patch for what came as DLC). The
Miis' come from --miis, the folder mii_shot_pictures.py wrote; without it they are left as they are.

docs/ultimate-pictures.md has the sources. Needs what ultimate_faces.py needs.
"""
import argparse
from pathlib import Path

from PIL import Image

import ultimate_catalog as catalog
import ultimate_faces as faces
import ultimate_setup as setup

ART = Path(__file__).resolve().parents[2] / 'apps/web/public/art/ultimate'
SIZES = {'fighters': (480, 160), 'items': (192, 64), 'pokemon': (192, 64), 'assist': (192, 64)}  # the longest side: large, small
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
