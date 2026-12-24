"""Takes main and extra traits that lose stocks out of the trait tests (Ryan, December 24, 2026: "I don't want any positive traits that are going
to be functionally negative traits"). docs/spirit-testing.md, Traits that lose stocks, has the steps and what a simulation says about bad luck.

What counts is the page's own "Stocks gained": what a trait's teams won by, less the same of fighters without a main trait, or without an extra
one. Nothing else is taken out."""
import json
from collections import Counter, defaultdict
from pathlib import Path

import spirit_runs
import spirit_stats

STEPS = ((20, -1.5), (40, -1.0), (80, -.5), (150, 0))  # from this many fighters on, a trait with this many stocks gained or fewer is removed
BASE = {'main': 'No main trait', 'extra': 'No extra trait'}
SOME = 5  # teams that a base case needs


def record(root):
    """{'removed': [{kind, number, gained, fighters, at}], 'kept': [[kind, number]]}. The second are the ones switched on by hand: they stay."""
    try:
        return json.loads((Path(root) / 'removed.json').read_text(encoding='utf8'))
    except (OSError, ValueError):
        return {'removed': [], 'kept': []}


def limit(fighters):
    return next((most for count, most in reversed(STEPS) if fighters >= count), None)


class Weeding:
    """Adds up the matches of a run, each one once."""

    def __init__(self, root):
        self.root, self.seen = Path(root), set()
        self.fighters, self.teams, self.by = Counter(), Counter(), Counter()

    def add(self, match, result):
        match, lead, sides = spirit_runs.as_played(match, result), spirit_stats.lead(result), defaultdict(set)
        for fighter in match['fighters']:
            spirit = fighter['spirit']
            supports, out = (spirit_runs.as_dealt(spirit['supports']), {*spirit.get('left_out', ())}) if spirit else ((), ())
            names = [('extra', n) for n in supports if n not in spirit_runs.NEGATIVE and n not in out and not out & {*spirit_runs.SETS.get(n, ())}]
            if not spirit:
                names.append(BASE['main'])
            else:
                names += [] if spirit_runs.main_effect_skipped(spirit, result, match) == 'then' else [('main', spirit['id'])]
                names += [] if supports else [BASE['extra']]
            for name in names:
                self.fighters[name] += 1
                sides[name].add(fighter['team'])
        for name, teams in sides.items():
            self.teams[name] += len(teams)
            self.by[name] += sum(lead if team == 0 else -lead for team in teams)

    def read(self):
        for folder in spirit_runs.rounds(self.root):
            new = {i: r for i, r in spirit_runs.results(folder).items() if r.get('winner') in (0, 1) and (folder.name, i) not in self.seen}
            plan = spirit_runs.planned(folder) if new else ()
            for i, result in new.items():
                self.add(plan[i]['match'], result)
                self.seen.add((folder.name, i))

    def gained(self, kind, number):
        name, base = (kind, number), BASE[kind]
        if not self.teams[name] or self.teams[base] < SOME:
            return None
        return round(self.by[name] / self.teams[name] - self.by[base] / self.teams[base], 2) + 0.0

    def losers(self):
        """[(stocks gained, kind, number, fighters)] of the traits to remove now, the lowest first."""
        on, kept, out = spirit_runs.traits_on(self.root), {tuple(k) for k in record(self.root)['kept']}, []
        for kind in BASE:
            for number in on[kind]:
                fighters = self.fighters[kind, number]
                most, gained = limit(fighters), self.gained(kind, number)
                if most is not None and gained is not None and gained <= most and (kind, number) not in kept:
                    out.append((gained, kind, number, fighters))
        return sorted(out)
