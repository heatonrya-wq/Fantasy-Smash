"""Ultimate's spirits as the spirit tests need them, in spirit_list.json.

Numbers, names, power and effects are from SmashWiki's Primary spirit and Support spirit tables (saved December 20, 2026
beside the league's Ultimate saves). Rebuild the file with: python spirit_list.py <primary.html> <support.html>

A main (primary) spirit has a type, attack and defense that grow with its level, zero to three support slots and sometimes
an effect. A support spirit has one effect, costs one to three slots and has no level that matters in a battle.
"""
import html
import json
import re
import sys
from pathlib import Path

FILE = Path(__file__).with_name('spirit_list.json')
NO_EFFECT = {'[None]', 'Can Be Enhanced at Lv. 99'}
# Only some fighters can use these effects at all, so they are only tested on those fighters. An owner would put them
# there too. From general knowledge of the game, not from its data: check before a price is final.
SWORDS = ('Link', 'Young Link', 'Toon Link', 'Marth', 'Lucina', 'Roy', 'Chrom', 'Ike', 'Meta Knight', 'Pit', 'Dark Pit', 'Robin', 'Shulk',
          'Cloud', 'Corrin', 'Hero', 'Byleth', 'Sephiroth', 'Pyra', 'Mythra', 'Sora', 'Arthur (Mii Swordfighter)',
          'Dante (Mii Swordfighter)', 'Dragonborn (Mii Swordfighter)')
FITS = {'Sword Attack ↑': SWORDS, 'Weapon Attack ↑': SWORDS, 'Weapon Attack & Move Speed ↑': SWORDS, 'Weapon Attack & Move Speed ↑↑': SWORDS,
        'PSI Attack ↑': ('Ness', 'Lucas', 'Mewtwo'), 'Aura Attack ↑': ('Lucario',)}


def load():
    """(main spirits, support spirits), each a dictionary by number."""
    data = json.loads(FILE.read_text(encoding='utf8'))
    return {s['id']: s for s in data['main']}, {s['id']: s for s in data['support']}


def power(spirit, level):
    """(attack, defense) at a level. The tables give levels 1 and 99; a straight line between them is an assumption."""
    share = max(0, level - 1) / 98
    return tuple(low + (high - low) * share for low, high in (spirit['attack'], spirit['defense']))


def _rows(path):
    page = Path(path).read_text(encoding='utf8', errors='replace')
    for row in re.findall(r'<tr.*?</tr>', page, re.S):
        cells = re.findall(r'<t[dh].*?</t[dh]>', row, re.S)
        yield [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<img[^>]*alt="([^"]*)"[^>]*>', r'\1', cell)))).strip() for cell in cells]


def build(main_page, support_page):
    main = [{'id': int(r[0]), 'name': r[1], 'type': r[3].lower(), 'slots': len(r[4]), 'attack': [int(r[5]), int(r[6])], 'defense': [int(r[7]), int(r[8])],
             'effect': None if r[9] in NO_EFFECT else r[9]} for r in _rows(main_page) if len(r) > 9 and r[0].isdigit()]
    support = [{'id': int(r[0]), 'name': r[1], 'slots': len(r[3]), 'effect': r[4]} for r in _rows(support_page) if len(r) > 4 and r[0].isdigit()]
    lines = [f' "{kind}": [\n  ' + ',\n  '.join(json.dumps(s, ensure_ascii=False) for s in spirits) + '\n ]' for kind, spirits in (('main', main), ('support', support))]
    FILE.write_text('{\n' + ',\n'.join(lines) + '\n}\n', encoding='utf8')
    print(f'{len(main)} main spirits and {len(support)} support spirits')


if __name__ == '__main__':
    build(*sys.argv[1:])
