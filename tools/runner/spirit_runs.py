"""Spirit tests: Ultimate matches with random spirits, to learn what each effect and each spirit level is worth.

This file plans matches and plays one. tools/control/spirit_tests.py is the switch and the program that plays on and on;
spirit_stats.py says what the matches show. Every match, for all six fighters: one shared random spirit level, and for each
fighter a random CPU level and starting percent, so that spirits are priced in the same matches that show what a level and a
percent are worth. One fighter in ten has no spirit. See docs/spirit-testing.md.
"""
import json
import os
import random
import shutil
from collections import Counter
from pathlib import Path

import batch
import ultimate_catalog as catalog
import ultimate_spirits as spirits

ROOT = Path('D:/Fantasy Smash Games/Spirit tests')  # C is nearly full
TEAM, STOCKS = 3, 4
WITHOUT = 0.1  # share of fighters with no spirit
SUPPORTS = 3  # most support spirits on one fighter
CPU_LEVELS = range(5, 10)  # the league's
PERCENTS = (10, 20, 30, 40, 50, 60)  # half the fighters start at 0. It comes back with every stock, so more would hardly be a stock
# Only some fighters can use these effects at all, so they are only tested on those fighters. An owner would put them
# there too. From general knowledge of the game, not from its data: check before a price is final.
SWORDS = ('Link', 'Young Link', 'Toon Link', 'Marth', 'Lucina', 'Roy', 'Chrom', 'Ike', 'Meta Knight', 'Pit', 'Dark Pit', 'Robin', 'Shulk',
          'Cloud', 'Corrin', 'Hero', 'Byleth', 'Sephiroth', 'Pyra', 'Mythra', 'Sora', 'Arthur (Mii Swordfighter)',
          'Dante (Mii Swordfighter)', 'Dragonborn (Mii Swordfighter)')
FITS = {'Sword Attack ↑': SWORDS, 'Weapon Attack ↑': SWORDS, 'Weapon Attack & Move Speed ↑': SWORDS, 'Weapon Attack & Move Speed ↑↑': SWORDS,
        'PSI Attack ↑': ('Ness', 'Lucas', 'Mewtwo'), 'Aura Attack ↑': ('Lucario',)}
ROUND = 500  # matches planned at a time. Each round is even by itself, and there is always a next one


def effect_of(number):
    """The name of a spirit's effect, or None if it has none or it can't do anything in our matches."""
    return spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['name'] if spirits.works(number) else None


class Least:
    """Hands out whatever has come up least so far, ties at random, so a run can stop anywhere and still be even."""

    def __init__(self, rng):
        self.rng, self.seen = rng, Counter()

    def take(self, options):
        options = list(options)
        low = min(self.seen[o] for o in options)
        chosen = self.rng.choice([o for o in options if self.seen[o] == low])
        self.seen[chosen] += 1
        return chosen


class Planner:
    def __init__(self, seed, without=WITHOUT, supports=SUPPORTS):
        self.rng = random.Random(seed)
        self.without, self.supports = without, supports
        self.even = {name: Least(self.rng) for name in ('fighter', 'stage', 'spirit level', 'cpu level', 'percent', 'plain', 'effect')}
        self.on_main, self.on_support = {}, {}
        for number, s in sorted(spirits.SPIRITS.items()):
            main = s['role'] == 'primary'
            entry = {'id': number, 'slots': s['slots'] if main else s['cost']}
            (self.on_main if main else self.on_support).setdefault(effect_of(number), []).append(entry)
        self.effects = sorted((set(self.on_main) | set(self.on_support)) - {None})

    def allowed(self, effect, name):
        """An effect for a few fighters only goes to them, and only half the time: always would hide whether it's the fighter or the effect."""
        fits = FITS.get(effect)
        return fits is None or (name in fits and self.rng.random() < 0.5)

    def spirit(self, name, level, used):
        """One fighter's spirits, built around the effects tested least. No effect comes up twice in a match."""
        room = self.supports
        open_effects = [e for e in self.effects if e not in used and self.allowed(e, name)]
        slot = lambda e, most: [s for s in self.on_support.get(e, []) if s['slots'] <= most]
        first = self.even['effect'].take([e for e in open_effects if e in self.on_main or (room and slot(e, 3))])
        used.add(first)
        carried, supports = self.on_main.get(first, []), slot(first, 3) if room else []
        if carried and (not supports or self.rng.random() < 0.5):
            main, picked = self.rng.choice(carried), []
        else:
            picked = [self.rng.choice(supports)]
            main = self.rng.choice([s for s in self.on_main[None] if s['slots'] >= picked[0]['slots']])
        left = main['slots'] - sum(s['slots'] for s in picked)
        while left and len(picked) < room:
            options = [e for e in open_effects if e not in used and slot(e, left)]
            if not options:
                break
            effect = self.even['effect'].take(options)
            used.add(effect)
            picked.append(self.rng.choice(slot(effect, left)))
            left -= picked[-1]['slots']
        return {'id': main['id'], 'level': level, 'supports': [s['id'] for s in picked]}

    def match(self):
        level, used, fighters = self.even['spirit level'].take(range(1, 100)), set(), []
        while len(fighters) < 2 * TEAM:
            fighters.append(self.even['fighter'].take([c for c in catalog.FIGHTERS if c not in fighters]))
        self.rng.shuffle(fighters)
        rows = []
        for i, character in enumerate(fighters):
            plain = self.even['plain'].take(range(1000)) < 1000 * self.without
            percent = self.even['percent'].take(range(2 * len(PERCENTS)))
            rows.append({'character': character, 'team': i // TEAM, 'level': self.even['cpu level'].take(CPU_LEVELS),
                         'start_percent': PERCENTS[percent] if percent < len(PERCENTS) else 0,
                         'spirit': None if plain else self.spirit(catalog.FIGHTERS[character], level, used)})
        return {'fighters': rows, 'spirit_level': level, 'spirits': True, 'stage': self.even['stage'].take(dict(catalog.STAGES)), 'stocks': STOCKS,
                'items': list(catalog.ITEMS), 'item_frequency': 'medium'}


def make_plan(matches, seed, **options):
    planner = Planner(seed, **options)
    return {'game': 'ultimate', 'seed': seed, 'matches': [{'id': i, 'match': planner.match()} for i in range(matches)]}


def rounds(root):
    """The folders of matches, oldest first."""
    return sorted(Path(root).glob('round-*'), key=lambda folder: int(folder.name[6:]))


def results(folder):
    return {r['id']: r for r in batch.read_results(Path(folder) / 'results.jsonl')}


def planned(folder):
    return json.loads((Path(folder) / 'plan.json').read_text())['matches']


def next_match(root, matches=ROUND):
    """(folder, match) of the first planned match without a result. Plans the next round when there is none."""
    folders = rounds(root)
    if folders:
        done = results(folders[-1])
        for game in planned(folders[-1]):
            if game['id'] not in done:
                return folders[-1], game
    number = len(folders) + 1
    folder = Path(root) / f'round-{number}'
    plan = make_plan(matches, number)
    draft = Path(root) / 'plan.tmp'
    draft.write_text(json.dumps(plan))
    folder.mkdir(parents=True, exist_ok=True)
    os.replace(draft, folder / 'plan.json')
    return folder, plan['matches'][0]


def played(root):
    """(match settings, result) of every match with a winner, from all rounds."""
    out = []
    for folder in rounds(root):
        plan = planned(folder)
        out += [(plan[i]['match'], r) for i, r in sorted(results(folder).items()) if r.get('winner') in (0, 1)]
    return out


def play(adapter, match, folder):
    """Plays one match. Returns what is kept of it. Raises GameFailed if it can't be counted."""
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    adapter.setup_match(match, folder)
    recording = adapter.wait_for_end()
    stats, wrong = adapter.extract_stats(recording), adapter.verify(recording, match)
    if wrong:
        raise batch.GameFailed(f'Wrong settings: {wrong}')
    left = [sum(line['stocks_remaining'] for line in stats['lines'] if line['teamId'] == team) for team in (0, 1)]
    return {'winner': stats['winnerTeam'], 'stocksLeft': left, 'reason': stats['endReason'], 'frames': stats.get('durationFrames')}


def keep(folder, row):
    """Adds a result, safe against the power going off at any moment."""
    path = Path(folder) / 'results.jsonl'
    torn = path.exists() and path.stat().st_size and not path.read_bytes().endswith(b'\n')
    with path.open('a') as log:
        log.write(('\n' if torn else '') + json.dumps(row) + '\n')
        log.flush()
        os.fsync(log.fileno())
