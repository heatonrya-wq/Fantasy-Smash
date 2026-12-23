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
import spirit_data
import ultimate_catalog as catalog
import ultimate_spirits as spirits
from ultimate_groups import SWORDS

ROOT = Path('D:/Fantasy Smash Games/Trait tests')  # C is nearly full
TEAM, STOCKS = 3, 4
WITHOUT = 0.1  # share of fighters with no spirit
SUPPORTS = 3  # most support spirits on one fighter
CPU_LEVELS = range(5, 10)  # the league's
PERCENTS = (10, 20, 30, 40, 50, 60)  # half the fighters start at 0. It comes back with every stock, so more would hardly be a stock
# Only some fighters can use these effects at all, so they are only tested on those fighters. An owner would put them
# there too. From general knowledge of the game, not from its data: check before a price is final.
FITS = {'Sword Attack ↑': SWORDS, 'Weapon Attack ↑': SWORDS, 'Weapon Attack & Move Speed ↑': SWORDS, 'Weapon Attack & Move Speed ↑↑': SWORDS,
        'PSI Attack ↑': ('Ness', 'Lucas', 'Mewtwo'), 'Aura Attack ↑': ('Lucario',)}
NEEDING = 0.8  # the share of teams that get an effect that needs an item
ENOUGH, GROUPS_AT, PRICES_AT = 300, 1500, 3000  # matches before a report says anything, sorts effects, and prices them
ITEMS_EACH = 2  # a team's own, as in an Ultimate season
ALWAYS = (0, 6, 104)  # Assist Trophy, Poké Ball and Smash Ball are in every match and belong to nobody
POOL = tuple(i for i in catalog.ITEMS if i not in (*ALWAYS, 7))  # no Master Ball while teams have their own Pokémon
SUMMON_NAMES = {int(n): s for n, s in json.loads(Path(__file__).with_name('ultimate_summons.json').read_text(encoding='utf8')).items() if n != '_'}
SUMMONS = {kind: tuple(n for n, s in SUMMON_NAMES.items() if s['kind'] == kind) for kind in ('pokemon', 'assist')}
# Which items make a general item effect matter. From general knowledge, not from the game's data.
BATTERING = {50, 54, 55, 58, 60, 62, 63, 64}
SHOOTING = {27, 29, 31, 33, 35, 39, 41, 43}
THROWN = {65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 78, 80, 85, 94}
KIND_NEEDS = {'food': {12}, 'hammer': {51, 52}, 'transformation': {20, 22}}
NAME_NEEDS = {'Battering Items Power ↑': BATTERING, 'Battering Items ↑': BATTERING, 'Shooting Items Power ↑': SHOOTING, 'Shooting Items ↑': SHOOTING,
              'Item Throw ↑': THROWN, 'Thrown Items ↑': THROWN}


def needs():
    """Effect -> the items of which its team must have one. Effects that need nothing, or something every match has, are not in it."""
    out = {}
    for number in spirits.OFFERED:
        effect, need = effect_of(number), spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['needs']
        if effect and isinstance(need, int):
            out[effect] = {need}
        elif effect and need == 'items':
            out[effect] = NAME_NEEDS.get(effect, BATTERING | SHOOTING | THROWN)
        elif effect and need in KIND_NEEDS:
            out[effect] = KIND_NEEDS[need]
    return out


def trait(number):
    """What Ryan sees for a spirit: its trait's name and ID, never the spirit character's name (Ryan, December 23, 2026)."""
    return f"{spirits.SPIRITS[number].get('trait') or effect_of(number) or 'Attack and defense only'} ({number})"


ROUND = 500  # matches planned at a time. Each round is even by itself, and there is always a next one


def effect_of(number):
    """The name of a spirit's effect, or None if it has none or it can't do anything in our matches."""
    return spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['name'] if spirits.works(number) else None


NEEDS = needs()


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

    def pair(self, options):
        """Two different ones, the first for team 0."""
        first = self.take(options)
        both = [first, self.take([o for o in options if o != first])]
        self.rng.shuffle(both)
        return both


class Planner:
    def __init__(self, seed, without=WITHOUT, supports=SUPPORTS, stack=0):
        """stack: give each fighter 1 to this many extra traits, whatever the main one has room for (Ryan, December 23, 2026: no limit)."""
        self.rng, self.stack = random.Random(seed), stack
        self.without, self.supports = without, supports
        self.even = {name: Least(self.rng) for name in ('fighter', 'stage', 'spirit level', 'cpu level', 'percent', 'plain', 'effect', 'item', 'item an effect needs', *SUMMONS)}
        self.on_main, self.on_support = {}, {}
        for number, s in sorted(spirits.SPIRITS.items()):
            if number not in spirits.OFFERED:
                continue
            main = s['role'] == 'primary'
            entry = {'id': number, 'slots': s['slots'] if main else s['cost']}
            (self.on_main if main else self.on_support).setdefault(effect_of(number), []).append(entry)
        self.effects = sorted((set(self.on_main) | set(self.on_support)) - {None})

    def allowed(self, effect, name):
        """An effect for a few fighters only goes to them, and only half the time: always would hide whether it's the fighter or the effect."""
        fits = FITS.get(effect)
        return fits is None or (name in fits and self.rng.random() < 0.5)

    def spirit(self, name, level, used, team, items):
        """One fighter's spirits, built around the effects tested least. No effect comes up twice in a match. An effect that
        needs an item puts it on the team's list. A team has one such effect at most, and some have none: otherwise those effects
        would always come together, and nothing could tell them apart. items[team] is None while the team may still get one."""
        room = self.supports

        def meets(effect):
            return effect not in NEEDS or (items[team] is None and bool(NEEDS[effect] - {items[1 - team]}))

        def add(effect):
            used.add(effect)
            if effect in NEEDS:
                items[team] = self.even['item an effect needs'].take(sorted(NEEDS[effect] - {items[1 - team]}))
            return effect
        open_effects = [e for e in self.effects if e not in used and self.allowed(e, name)]
        slot = lambda e, most: [s for s in self.on_support.get(e, []) if s['slots'] <= most]
        if self.stack:
            count, picked = self.rng.randint(1, self.stack), []
            while len(picked) < count:
                options = [e for e in open_effects if e not in used and meets(e) and slot(e, 3)]
                if not options:
                    break
                picked.append(self.rng.choice(slot(add(self.even['effect'].take(options)), 3)))
            mains = [s for e in [None, *open_effects] if e is None or (e not in used and meets(e)) for s in self.on_main.get(e, [])]
            main = self.rng.choice(mains)
            if effect_of(main['id']):
                add(effect_of(main['id']))
            return {'id': main['id'], 'level': level, 'supports': [s['id'] for s in picked]}
        first = add(self.even['effect'].take([e for e in open_effects if meets(e) and (e in self.on_main or (room and slot(e, 3)))]))
        carried, supports = self.on_main.get(first, []), slot(first, 3) if room else []
        if carried and (not supports or self.rng.random() < 0.5):
            main, picked = self.rng.choice(carried), []
        else:
            picked = [self.rng.choice(supports)]
            main = self.rng.choice([s for s in self.on_main[None] if s['slots'] >= picked[0]['slots']])
        left = main['slots'] - sum(s['slots'] for s in picked)
        while left and len(picked) < room:
            options = [e for e in open_effects if e not in used and meets(e) and slot(e, left)]
            if not options:
                break
            picked.append(self.rng.choice(slot(add(self.even['effect'].take(options)), left)))
            left -= picked[-1]['slots']
        return {'id': main['id'], 'level': level, 'supports': [s['id'] for s in picked]}

    def match(self):
        level, used, items, fighters = self.even['spirit level'].take(range(1, 100)), set(), [None if self.rng.random() < NEEDING else 0 for _ in range(2)], []
        while len(fighters) < 2 * TEAM:
            fighters.append(self.even['fighter'].take([c for c in catalog.FIGHTERS if c not in fighters]))
        self.rng.shuffle(fighters)
        rows = []
        for i, character in enumerate(fighters):
            percent = self.even['percent'].take(range(2 * len(PERCENTS)))
            rows.append({'character': character, 'team': i // TEAM, 'level': self.even['cpu level'].take(CPU_LEVELS), 'handicap': 5,
                         'start_percent': PERCENTS[percent] if percent < len(PERCENTS) else 0, 'spirit': None})
        for i in self.rng.sample(range(2 * TEAM), 2 * TEAM):  # in any order, so neither side gets the first choice of effects
            if self.even['plain'].take(range(1000)) >= 1000 * self.without:
                rows[i]['spirit'] = self.spirit(catalog.FIGHTERS[rows[i]['character']], level, used, i // TEAM, items)
        # Dealt as an Ultimate season deals them (apps/api/src/services/season.ts): two items, one Pokémon and one Assist Trophy
        # character for each team, none shared. Everyone gets the Smash Ball, Poké Balls and Assist Trophies.
        owners = {item: team for team, item in enumerate(items) if item}
        for team in self.rng.sample((0, 1), 2):
            while list(owners.values()).count(team) < ITEMS_EACH:
                owners[self.even['item'].take([i for i in POOL if i not in owners])] = team
        picks = {kind: self.even[kind].pair(numbers) for kind, numbers in SUMMONS.items()}
        return {'fighters': rows, 'spirit_level': level, 'spirits': True, 'stage': self.even['stage'].take(dict(catalog.STAGES)), 'stocks': STOCKS,
                'minutes': 8, 'team_attack': True, 'items': sorted([*owners, *ALWAYS]), 'item_owners': {str(i): owners[i] for i in sorted(owners)},
                'summons': {kind: {'0': [a], '1': [b]} for kind, (a, b) in picks.items()},
                'summons_spare': {kind: [n for n in numbers if n not in picks[kind]] for kind, numbers in SUMMONS.items()},
                'item_frequency': 'medium', 'seed': self.rng.getrandbits(32)}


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
    import spirit_stats
    wrong = spirit_stats.check_independence([g['match'] for f in folders for g in planned(f)] + [g['match'] for g in plan['matches']])
    if wrong:
        raise ValueError(f'The next round is not random enough, so it was not started: {"; ".join(wrong[:3])}')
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
    """Plays one match. Returns everything the runner read about it. Raises GameFailed if it can't be counted."""
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    adapter.setup_match(match, folder)
    recording = adapter.wait_for_end()
    stats, wrong = adapter.extract_stats(recording), adapter.verify(recording, match)
    if wrong:
        raise batch.GameFailed(f'Wrong settings: {wrong}')
    left = [sum(line['stocks_remaining'] for line in stats['lines'] if line['teamId'] == team) for team in (0, 1)]
    return {'winner': stats['winnerTeam'], 'stocksLeft': left, 'reason': stats['endReason'], 'frames': stats.get('durationFrames'),
            'lines': stats['lines'], 'events': stats.get('events', []), **spirit_data.from_trace(recording)}


def keep(folder, row):
    """Adds a result, safe against the power going off at any moment."""
    path = Path(folder) / 'results.jsonl'
    torn = False
    if path.exists() and path.stat().st_size:
        with path.open('rb') as log:
            log.seek(-1, os.SEEK_END)
            torn = log.read() != b'\n'
    with path.open('a') as log:
        log.write(('\n' if torn else '') + json.dumps(row) + '\n')
        log.flush()
        os.fsync(log.fileno())
