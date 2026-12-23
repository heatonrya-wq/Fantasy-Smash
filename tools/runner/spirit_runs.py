"""Spirit tests: Ultimate matches with random spirits, to learn what each effect and each spirit level is worth.

    python spirit_runs.py plan <folder> --matches 3000    writes the plan; nothing is launched
    python spirit_runs.py plan <new folder> --matches 1500 --after <folder>    a second round, mostly on the effects that look strongest
    python spirit_runs.py run <folder> --until 06:00 --image <game>    plays from where it stopped; Ryan names the hours
    python spirit_stats.py report <folder>...             what the matches played so far say

Nothing starts these by itself. Every match, for all six fighters: one shared random spirit level, and for each fighter a
random CPU level and starting percent, so that spirits are priced in the same matches that show what a level and a percent
are worth. One fighter in ten has no spirit. See docs/spirit-testing.md.
"""
import argparse
import datetime
import json
import os
import random
import shutil
import time
from collections import Counter
from pathlib import Path

import batch
import ultimate_catalog as catalog
import ultimate_spirits as spirits

TEAM, STOCKS = 3, 4
WITHOUT = 0.1  # share of fighters with no spirit
SUPPORTS = 3  # most support spirits on one fighter
CPU_LEVELS = range(5, 10)  # the league's
PERCENTS = (20, 40, 60, 80, 100, 120)  # half the fighters start at 0
FOCUS = 5  # how many times as often a second round tests the effects it is about
# Only some fighters can use these effects at all, so they are only tested on those fighters. An owner would put them
# there too. From general knowledge of the game, not from its data: check before a price is final.
SWORDS = ('Link', 'Young Link', 'Toon Link', 'Marth', 'Lucina', 'Roy', 'Chrom', 'Ike', 'Meta Knight', 'Pit', 'Dark Pit', 'Robin', 'Shulk',
          'Cloud', 'Corrin', 'Hero', 'Byleth', 'Sephiroth', 'Pyra', 'Mythra', 'Sora', 'Arthur (Mii Swordfighter)',
          'Dante (Mii Swordfighter)', 'Dragonborn (Mii Swordfighter)')
FITS = {'Sword Attack ↑': SWORDS, 'Weapon Attack ↑': SWORDS, 'Weapon Attack & Move Speed ↑': SWORDS, 'Weapon Attack & Move Speed ↑↑': SWORDS,
        'PSI Attack ↑': ('Ness', 'Lucas', 'Mewtwo'), 'Aura Attack ↑': ('Lucario',)}
MAX_FAILURES = 5  # matches in a row that couldn't be played before a run gives up


def effect_of(number):
    """The name of a spirit's effect, or None if it has none or it can't do anything in our matches."""
    return spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['name'] if spirits.works(number) else None


class Least:
    """Hands out whatever has come up least so far, ties at random, so a run can stop anywhere and still be even."""

    def __init__(self, rng, weights=None):
        self.rng, self.seen, self.weights = rng, Counter(), weights or {}

    def take(self, options):
        options = list(options)
        share = {o: self.seen[o] / self.weights.get(o, 1) for o in options}
        low = min(share.values())
        chosen = self.rng.choice([o for o in options if share[o] == low])
        self.seen[chosen] += 1
        return chosen


class Planner:
    def __init__(self, seed, without=WITHOUT, supports=SUPPORTS, focus=()):
        self.rng = random.Random(seed)
        self.without, self.supports = without, supports
        self.even = {name: Least(self.rng) for name in ('fighter', 'stage', 'spirit level', 'cpu level', 'percent', 'plain')}
        self.even['effect'] = Least(self.rng, {e: FOCUS for e in focus})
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
    return {'game': 'ultimate', 'seed': seed, 'focus': list(options.get('focus', ())), 'matches': [{'id': i, 'match': planner.match()} for i in range(matches)]}


def write_plan(folder, matches, seed, focus=()):
    """A plan can only grow: the matches already in it stay as they are, because results point at them."""
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / 'plan.json'
    if path.exists():
        old = json.loads(path.read_text())
        seed, focus = old['seed'], old['focus']
        if matches < len(old['matches']):
            raise ValueError(f'The plan already has {len(old["matches"])} matches')
    plan = make_plan(matches, seed, focus=focus)
    if path.exists() and plan['matches'][:len(old['matches'])] != old['matches']:
        raise ValueError('The planner or the spirit list has changed since this plan was made. Use a new folder')
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(plan))
    temporary.replace(path)
    return plan


def results(folder):
    """The last word on each match: a match that failed before may have been played since."""
    return {r['id']: r for r in batch.read_results(Path(folder) / 'results.jsonl')}


def played(folder):
    """(match settings, result) of every match with a winner."""
    plan = json.loads((Path(folder) / 'plan.json').read_text())['matches']
    return [(plan[i]['match'], r) for i, r in sorted(results(folder).items()) if r.get('winner') in (0, 1)]


def run(folder, adapter, may_start, clock=time.monotonic):
    """Plays the planned matches that have no result yet. Safe to stop at any moment and start again: a match cut off
    leaves no result and is played again. One that can't be played three times is written down and passed over."""
    folder = Path(folder)
    plan, done, failures = json.loads((folder / 'plan.json').read_text())['matches'], results(folder), 0
    path = folder / 'results.jsonl'
    if path.exists() and not path.read_bytes().endswith(b'\n'):
        with path.open('a') as log:
            log.write('\n')
    for game in plan:
        if game['id'] in done:
            continue
        row, problem = None, None
        for _ in range(batch.MAX_ATTEMPTS):
            if not may_start():
                return
            started, match = clock(), folder / 'match'
            shutil.rmtree(match, ignore_errors=True)
            match.mkdir()
            try:
                adapter.setup_match(game['match'], match)
                recording = adapter.wait_for_end()
                stats, wrong = adapter.extract_stats(recording), adapter.verify(recording, game['match'])
                if wrong:
                    raise batch.GameFailed(f'Wrong settings: {wrong}')
            except (batch.GameFailed, OSError) as error:
                problem = str(error)
                print(f'Match {game["id"]} failed: {error}', flush=True)
                continue
            left = [sum(line['stocks_remaining'] for line in stats['lines'] if line['teamId'] == team) for team in (0, 1)]
            row = {'id': game['id'], 'winner': stats['winnerTeam'], 'stocksLeft': left, 'reason': stats['endReason'],
                   'frames': stats.get('durationFrames'), 'seconds': round(clock() - started, 1)}
            break
        failures = 0 if row else failures + 1
        with path.open('a') as log:
            log.write(json.dumps(row or {'id': game['id'], 'winner': None, 'problem': problem}) + '\n')
            log.flush()
            os.fsync(log.fileno())
        if failures == MAX_FAILURES:
            raise batch.GameFailed(f'{MAX_FAILURES} matches in a row could not be played. The last: {problem}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    planning, running = commands.add_parser('plan'), commands.add_parser('run')
    for command in (planning, running):
        command.add_argument('folder', type=Path)
    planning.add_argument('--matches', type=int, required=True)
    planning.add_argument('--seed', type=int, default=1, help='Give each round its own')
    planning.add_argument('--after', type=Path, nargs='+', default=[], help='Folders already played, to choose what this round is mostly about')
    running.add_argument('--until', type=datetime.time.fromisoformat, required=True, help='When to stop, such as 06:00. Only hours Ryan has named')
    running.add_argument('--image', type=Path, required=True)
    args = parser.parse_args()
    if args.command == 'plan':
        focus = []
        if args.after:
            import spirit_stats
            focus = spirit_stats.strongest([g for folder in args.after for g in played(folder)])
        plan = write_plan(args.folder, args.matches, args.seed, focus)
        return print(f'{len(plan["matches"])} matches planned in {args.folder}' + (', mostly for ' + ', '.join(plan['focus']) if plan['focus'] else ''))
    import nightly
    from background import take_turn
    from ultimate_adapter import UltimateAdapter
    end = nightly.deadline(datetime.datetime.now(), args.until, 24)
    if take_turn(600) is None:
        raise SystemExit('Another match or run is using the emulator')
    nightly.stay_out_of_the_way()
    adapter = UltimateAdapter(args.image, speed=0, graphics=False, window=False)
    try:
        run(args.folder, adapter, lambda: nightly.may_start(end))
    finally:
        adapter.close()
    print(f'{len(played(args.folder))} matches played so far')


if __name__ == '__main__':
    main()
