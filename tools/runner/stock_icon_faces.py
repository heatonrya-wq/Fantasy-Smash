"""Make the website's Smash 64 faces, and Remix's that remix_faces.py has not read, from SmashWiki's copies of the games' stock icons.

SmashWiki has them at three times their 8 by 10 pixels. Six Remix icons made by remix_faces.py from the running game were
compared with SmashWiki's: same pixels (December 22, 2026). Addresses are in docs/fighter-icon-sources.md.

    python stock_icon_faces.py FOLDER     FOLDER holds the pictures under SmashWiki's names, such as MarioHeadSSB.png

Needs Pillow (this PC's own Python has it; the runner's does not).
"""
import sys
from pathlib import Path

from PIL import Image

FACES = Path(__file__).resolve().parents[2] / 'apps/web/public/faces'
SETS = {
    'ssb64': ('SSB', 'mario fox donkey-kong samus luigi link yoshi captain-falcon kirby pikachu jigglypuff ness'),
    'smash-remix': ('SR', 'bowser dr-mario falco ganondorf marth mewtwo peach roy sheik young-link'),
}


def main(folder):
    for game, (ending, slugs) in SETS.items():
        (FACES / game).mkdir(exist_ok=True)
        for slug in slugs.split():
            name = ''.join(word.capitalize() for word in slug.split('-'))
            icon = Image.open(Path(folder) / f'{name}Head{ending}.png').convert('RGBA')
            icon = icon.resize((icon.width // 3, icon.height // 3), Image.NEAREST)
            face = Image.new('RGBA', (10, 10))
            face.paste(icon, (1, 0))
            face.resize((80, 80), Image.NEAREST).save(FACES / game / f'{slug}.png', optimize=True)
            print(game, slug)


if __name__ == '__main__':
    main(sys.argv[1])
