"""Who attacks with fire, water and electricity in Ultimate, for the weaknesses that only matter then.

Each fighter's share comes from the game's own move scripts (public dump: github.com/WuBoytH/SSBU-Dumped-Scripts, folder
smashline): of the damage of all its moves and projectiles, each counted once, how much is of that kind. Final Smashes are left
out. It says what a fighter can do, not how often a CPU does it. The items, Pokémon and Assist Trophies are FROM GENERAL
KNOWLEDGE of the game, not from its data.

    python ultimate_attacks.py <the smashline folder>     writes ultimate_attacks.json again
"""
import json
import random
import re
import sys
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

import ultimate_catalog as catalog

DATA = Path(__file__).with_name('ultimate_attacks.json')
KINDS = {'fire': 'fire', 'water': 'water', 'electricity': 'elec'}  # in the scripts: collision_attr_<...>
WEAK_TO = {'Fire Weakness': 'fire', 'Water Weakness': 'water', 'Electric Weakness': 'electricity'}  # effect -> the kind it needs
ITEMS = {'fire': {18, 27, 62, 66, 68, 73, 75, 76, 78, 85, 108, 116}, 'water': set(), 'electricity': set()}  # curry, Fire Flower and Bar, and what explodes
SUMMONS = {'fire': {283, 292, 294, 320, 341, 177, 233, 242}, 'water': {299}, 'electricity': {324, 343, 345, 348, 190}}
ITEM = 0.1  # what such an item, Pokémon or Assist Trophy counts for, beside a fighter whose every attack is of the kind: 1. A guess
PARTNER = 0.67  # a partner did 55 damage to a fighter in a match, an opponent 81 (90 trait matches, December 23, 2026)
HARDLY = 0.02  # less than this counts as nobody

# The scripts' folder of each fighter the catalog names otherwise.
FOLDERS = {'Donkey Kong': 'donkey', 'Dark Samus': 'samusd', 'Captain Falcon': 'captain', 'Jigglypuff': 'purin', 'Bowser': 'koopa', 'Dr. Mario': 'mariod', 'Young Link': 'younglink',
           'Ganondorf': 'ganon', 'Mr. Game & Watch': 'gamewatch', 'Meta Knight': 'metaknight', 'Dark Pit': 'pitb', 'Zero Suit Samus': 'szerosuit', 'Squirtle': 'pzenigame',
           'Ivysaur': 'pfushigisou', 'Charizard': 'plizardon', 'Diddy Kong': 'diddy', 'King Dedede': 'dedede', 'Olimar': 'pikmin', 'R.O.B.': 'robot', 'Toon Link': 'toonlink',
           'Villager': 'murabito', 'Mega Man': 'rockman', 'Wii Fit Trainer': 'wiifit', 'Rosalina & Luma': 'rosetta', 'Little Mac': 'littlemac', 'Greninja': 'gekkouga', 'Pac-Man': 'pacman',
           'Robin': 'reflet', 'Bowser Jr.': 'koopajr', 'Duck Hunt': 'duckhunt', 'Corrin': 'kamui', 'King K. Rool': 'krool', 'Isabelle': 'shizue', 'Incineroar': 'gaogaen',
           'Ice Climbers': 'popo', 'Piranha Plant': 'packun', 'Joker': 'jack', 'Hero': 'brave', 'Banjo & Kazooie': 'buddy', 'Terry': 'dolly', 'Byleth': 'master', 'Min Min': 'tantan',
           'Steve': 'pickel', 'Sephiroth': 'edge', 'Pyra': 'eflame', 'Mythra': 'elight', 'Kazuya': 'demon', 'Sora': 'trail'}


def folder(name):
    for mii in ('Brawler', 'Swordfighter', 'Gunner'):  # all of a Mii's special moves, not only its build's
        if f'(Mii {mii})' in name:
            return {'Brawler': 'miifighter', 'Swordfighter': 'miiswordsman', 'Gunner': 'miigunner'}[mii]
    return FOLDERS.get(name, name.lower())


def read(root):
    """{kind: {fighter: share}} from the scripts."""
    call = re.compile(r'macros::ATTACK(?:_[A-Z0-9_]+)?\((.*?)\);', re.S)
    out = {kind: {} for kind in KINDS}
    for fighter, name in catalog.FIGHTERS.items():
        damage, scripts = defaultdict(float), sorted((Path(root) / folder(name)).rglob('*.txt'))
        if not scripts:
            raise ValueError(f'no scripts for {name}')
        for script in scripts:
            if 'final' in script.stem.lower() or 'final' in script.parent.name.lower() or script.stem.endswith('L') and script.with_name(script.stem[:-1] + 'R.txt').exists():
                continue
            strongest = defaultdict(float)
            for hit in call.finditer(script.read_text(encoding='utf8', errors='replace')):
                kind, numbers = re.search(r'collision_attr_([a-z0-9_]+)', hit[1]), re.findall(r'(?<![\w.])(\d+\.\d+)', hit[1])
                if kind and numbers:
                    strongest[kind[1]] = max(strongest[kind[1]], float(numbers[0]))
            for kind, most in strongest.items():
                damage[kind] += most
        for kind, attribute in KINDS.items():
            if damage[attribute]:
                out[kind][fighter] = round(damage[attribute] / sum(damage.values()), 3)
    return out


SHARES = {kind: {int(f): share for f, share in shares.items()} for kind, shares in json.loads(DATA.read_text(encoding='utf8')).items()} if DATA.exists() else {kind: {} for kind in KINDS}


def chance(match, fighter, kind, brought=()):
    """How much of what hits this fighter can be of a kind: every opponent's share, its partners' by how much less they hurt it, and the
    other team's items, Pokémon and Assist Trophy. brought: (item, team) for the items traits bring."""
    shares, team = SHARES[kind], fighter['team']
    total = sum(shares.get(f['character'], 0) * (1 if f['team'] != team else PARTNER) for f in match['fighters'] if f is not fighter)
    total += ITEM * sum(owner != team and int(item) in ITEMS[kind] for item, owner in [*match['item_owners'].items(), *brought])
    total += ITEM * sum(n in SUMMONS[kind] for summons in match['summons'].values() for side, numbers in summons.items() if int(side) != team for n in numbers)
    return total if total >= HARDLY else 0


@lru_cache
def usual(kind, draws=4000):
    """The middle of the road: the average chance over random teams of three in which there is one at all. Always the same number."""
    rng, found = random.Random(1), []
    for _ in range(draws):
        others = rng.sample(sorted(catalog.FIGHTERS), 5)
        found.append(sum(SHARES[kind].get(f, 0) * (1 if i < 3 else PARTNER) for i, f in enumerate(others)))
    found = [c for c in found if c >= HARDLY]
    return sum(found) / len(found)


if __name__ == '__main__':
    shares = read(sys.argv[1])
    DATA.write_text(json.dumps({kind: {str(f): share for f, share in found.items()} for kind, found in shares.items()}, indent=1) + '\n', encoding='utf8')
    for kind, found in shares.items():
        print(kind, len(found), ', '.join(f'{catalog.FIGHTERS[f]} {share:.0%}' for f, share in sorted(found.items(), key=lambda x: -x[1])))
