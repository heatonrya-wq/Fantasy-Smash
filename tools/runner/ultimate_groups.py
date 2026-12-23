"""Kinds of Ultimate fighters, fixed on December 22, 2026, before the first spirit test match (docs/spirit-testing.md).

Weight and ground speed are the game's own numbers (ultimate_groups.json, written by export_ultimate_groups.py), cut into
thirds of the league's 96 fighters. Weapons and projectiles are FROM GENERAL KNOWLEDGE, not from the game's data.
"""
import json
from pathlib import Path

import ultimate_catalog as catalog

NUMBERS = {int(k): v for k, v in json.loads(Path(__file__).with_name('ultimate_groups.json').read_text(encoding='utf8')).items()}

SWORDS = ('Link', 'Young Link', 'Toon Link', 'Marth', 'Lucina', 'Roy', 'Chrom', 'Ike', 'Meta Knight', 'Pit', 'Dark Pit', 'Robin', 'Shulk',
          'Cloud', 'Corrin', 'Hero', 'Byleth', 'Sephiroth', 'Pyra', 'Mythra', 'Sora', 'Arthur (Mii Swordfighter)',
          'Dante (Mii Swordfighter)', 'Dragonborn (Mii Swordfighter)')
OTHER_WEAPONS = ('King Dedede', 'Ice Climbers', 'Simon', 'Richter', 'Joker', 'Steve', 'Mr. Game & Watch')
NO_PROJECTILE = ('Donkey Kong', 'Captain Falcon', 'Jigglypuff', 'Ganondorf', 'Bowser', 'Charizard', 'Marth', 'Lucina', 'Roy', 'Chrom', 'Ike',
                 'Meta Knight', 'Shulk', 'Sonic', 'Little Mac', 'Wario', 'Incineroar', 'Min Min', 'Shantae (Mii Brawler)',
                 'Dragonborn (Mii Swordfighter)')


def thirds(what):
    """-1, 0 or 1 for the lowest, middle and highest third. Fighters with the same number stay together."""
    values = sorted(n[what] for n in NUMBERS.values())
    low, high = values[len(values) // 3], values[-len(values) // 3]
    return {f: -1 if n[what] < low else 1 if n[what] >= high else 0 for f, n in NUMBERS.items()}


def among(names):
    return {f: 1 if name in names else -1 for f, name in catalog.FIGHTERS.items()}


# What the -1 and the 1 are called, and every fighter's place. Middle fighters count halfway between the two ends.
AXES = {'weight': ('light', 'heavy', thirds('weight')), 'ground speed': ('slow', 'fast', thirds('speed')),
        'weapon': ('bare-handed', 'armed', among(SWORDS + OTHER_WEAPONS)),
        'projectile': ('with projectiles', 'without', among(NO_PROJECTILE))}
