"""What spirits are worth, from the matches spirit_runs.py played.

    python spirit_stats.py report <folder>...             effects, spirit power and prices
    python spirit_stats.py check --matches 1000 3000      the same sums on made-up matches where the right answer is known

One model covers everything at once: the chance that a team wins depends on its fighters, their CPU levels and starting
percents, how strong their main spirits are at the match's spirit level, and every effect they carry. The hundreds of small
numbers (fighters, effects) are pulled toward zero by as much as the matches themselves say is right, because the largest
of many noisy results is usually too large, and a price must not be built on luck. One that stands far out is pulled less,
or the strongest spirits would come out too cheap.

A price is a comparison: the starting percent or CPU levels, measured in the same matches, that cancel what a spirit adds.
"""
import argparse
import math
import random
from pathlib import Path

import numpy as np

import spirit_list
import spirit_runs
import ultimate_catalog as catalog

MAIN, SUPPORT = spirit_list.load()
EFFECTS = sorted({s['effect'] for s in [*MAIN.values(), *SUPPORT.values()]} - {None})
FIXED = ['ports 1-3', 'CPU level', 'starting percent (per 10%)', 'any main spirit', 'attack (per 1000)', 'defense (per 1000)', 'type advantage']
FIGHTERS = list(catalog.FIGHTERS)
COLUMN = {name: i for i, name in enumerate(FIXED + [('fighter', f) for f in FIGHTERS] + [('effect', e) for e in EFFECTS] + [('growth', e) for e in EFFECTS])}
GROUPS = [slice(len(FIXED), len(FIXED) + len(FIGHTERS)), slice(len(FIXED) + len(FIGHTERS), len(FIXED) + len(FIGHTERS) + len(EFFECTS)),
          slice(len(FIXED) + len(FIGHTERS) + len(EFFECTS), len(COLUMN))]
ENOUGH = 300  # matches before a report says anything
STRONGEST = 35  # effects a second round is mostly about
BEATS = {('attack', 'grab'), ('grab', 'shield'), ('shield', 'attack')}
MIDDLE, HALF = 50, 49  # an effect's worth is given at spirit level 50; its growth is the change from there to 99


def effects_of(spirit):
    return [e for e in [MAIN[spirit['id']]['effect'], *(SUPPORT[s]['effect'] for s in spirit['supports'])] if e]


def row(match):
    """What sets the teams apart, as team 0 minus team 1."""
    x = np.zeros(len(COLUMN))
    x[0] = 1
    types = [[], []]
    for f in match['fighters']:
        side = 1 if f['team'] == 0 else -1
        x[1] += side * f['level']
        x[2] += side * f.get('start_percent', 0) / 10
        x[COLUMN['fighter', f['character']]] += side
        spirit = f.get('spirit')
        if spirit:
            attack, defense = spirit_list.power(MAIN[spirit['id']], spirit['level'])
            x[3] += side
            x[4] += side * attack / 1000
            x[5] += side * defense / 1000
            types[f['team']].append(MAIN[spirit['id']]['type'])
            for e in effects_of(spirit):
                x[COLUMN['effect', e]] += side
                x[COLUMN['growth', e]] += side * (spirit['level'] - MIDDLE) / HALF
    x[6] = sum(((a, b) in BEATS) - ((b, a) in BEATS) for a in types[0] for b in types[1])
    return x


TAIL = 3  # how readily a value may stand far out (Student's t, degrees of freedom); None pulls all of them equally


class Pull:
    """How hard each fighter's and effect's value is pulled toward zero, learned from the data (EM). The fixed columns are free."""

    def __init__(self, size):
        self.size, self.scale = np.full(size, 1e6), [0.09, 0.04, 0.01]
        for group, scale in zip(GROUPS, self.scale):
            self.size[group] = scale

    def update(self, beta, variances):
        """Returns how much the pull changed."""
        before = self.size.copy()
        for k, group in enumerate(GROUPS):
            square = beta[group] ** 2 + variances[group]
            weight = (TAIL + 1) / (TAIL + square / self.scale[k]) if TAIL else np.ones(len(square))
            self.scale[k] = max(1e-5, float(np.mean(weight * square)))
            self.size[group] = self.scale[k] / weight
        return float(np.abs(np.log(self.size / before)).max())


def fit(x, won, rounds=60):
    """Logistic regression on who won. Returns the values and their covariance."""
    beta, pull = np.zeros(x.shape[1]), Pull(x.shape[1])
    for _ in range(rounds):
        for _ in range(25):
            p = 1 / (1 + np.exp(-x @ beta))
            information = (x * (p * (1 - p))[:, None]).T @ x + np.diag(1 / pull.size)
            step = np.linalg.solve(information, x.T @ (won - p) - beta / pull.size)
            beta += step
            if abs(step).max() < 1e-7:
                break
        covariance = np.linalg.inv(information)
        if pull.update(beta, np.diag(covariance)) < 0.02:
            break
    return beta, covariance


def fit_margin(x, margin, rounds=200):
    """The same model for how many stocks the winner had left (below zero when team 1 won), which says more than who won.
    Values come back on the scale of win chances, so the two can be compared."""
    information, noise, pull = x.T @ x, 1.0, Pull(x.shape[1])
    margin = margin / margin.std()
    target = x.T @ margin
    for _ in range(rounds):
        inverse = np.linalg.inv(information / noise + np.diag(1 / pull.size))
        beta = inverse @ target / noise
        used = x.shape[1] - float(np.sum(np.diag(inverse) / pull.size))
        noise = float(np.sum((margin - x @ beta) ** 2) / (len(margin) - used))
        if pull.update(beta, np.diag(inverse)) < 0.02:
            break
    # How a predicted lead in stocks turns into a chance to win. Each match is predicted from all the others: one that
    # helped to predict itself looks easier to predict than it was, and every win chance would come out too large.
    own = np.einsum('ij,jk,ik->i', x, inverse, x) / noise
    scale, lead, won = 0.0, (x @ beta - own * margin) / (1 - own), margin > 0
    for _ in range(30):
        p = 1 / (1 + np.exp(-scale * lead))
        scale += float(lead @ (won - p)) / float((lead ** 2) @ (p * (1 - p)))
    return beta * scale, inverse * scale ** 2


class Prices:
    """Draws whole sets of plausible values, so a price's margin includes how unsure we are of a level and a percent too."""

    def __init__(self, beta, covariance, draws=4000, seed=1):
        rng = np.random.default_rng(seed)
        self.beta = beta
        root = np.linalg.cholesky(covariance + 1e-12 * np.eye(len(beta)))
        self.draws = beta + rng.standard_normal((draws, len(beta))) @ root.T

    def value(self, weights):
        """(best, low, high) win chance added to an even match, in points, for a team with this."""
        points = lambda v: 100 / (1 + np.exp(-v)) - 50
        return (points(self.beta @ weights), *np.percentile(points(self.draws @ weights), (2.5, 97.5)))

    def per(self, weights, unit):
        """(best, low, high) of the same thing counted in CPU levels ('CPU level') or tens of percent."""
        sign = 1 if unit == 'CPU level' else -1
        i = COLUMN[unit]
        with np.errstate(divide='ignore', invalid='ignore'):
            return (sign * (self.beta @ weights) / self.beta[i], *np.percentile(sign * (self.draws @ weights) / self.draws[:, i], (2.5, 97.5)))

    def ready(self, unit):
        """A price needs its unit first: the unit's own effect has to be clear of zero."""
        i = COLUMN[unit]
        return abs(self.beta[i]) > 3 * self.draws[:, i].std()


def effect_weights(effect, level=MIDDLE):
    w = np.zeros(len(COLUMN))
    w[COLUMN['effect', effect]] = 1
    w[COLUMN['growth', effect]] = (level - MIDDLE) / HALF
    return w


def spirit_weights(number, level):
    """A main spirit on its own at a level: its power and its effect. Type counts for nothing, because it helps as often as it hurts."""
    w = effect_weights(MAIN[number]['effect'], level) if MAIN[number]['effect'] else np.zeros(len(COLUMN))
    attack, defense = spirit_list.power(MAIN[number], level)
    w[3], w[4], w[5] = 1, attack / 1000, defense / 1000
    return w


def values(games):
    """(columns, fit) for the matches played, from the stocks the winner had left."""
    x = np.array([row(m) for m, _ in games])
    return x, fit_margin(x, np.array([lead(r) for _, r in games], float))


def lead(result):
    """Stocks left, team 0 minus team 1. A match the clock ended level on stocks still has a winner, by percent: half a stock."""
    a, b = result['stocksLeft']
    return a - b or (0.5 if result['winner'] == 0 else -0.5)


def strongest(games):
    beta = values(games)[1][0]
    return sorted(EFFECTS, key=lambda e: -abs(beta[COLUMN['effect', e]]))[:STRONGEST]


def report(games):
    if len(games) < ENOUGH:
        return f'{len(games)} matches played. The first report comes at {ENOUGH}'
    lost = sum(r['reason'] == 'time' for _, r in games)
    seconds = [r['seconds'] for _, r in games if r.get('seconds')]
    x, (beta, covariance) = values(games)
    prices = Prices(beta, covariance)
    seen = np.abs(x).sum(0)
    lines = [f'{len(games)} matches, {lost} decided by the clock' + (f', {3600 / np.mean(seconds):.1f} an hour' if seconds else ''),
             'Points are win chance added to an otherwise even match, with the 95% range. "?" means zero is still possible.', '']
    show = lambda name, w, note='': '{:<42}{:+6.1f} ({:+.1f} to {:+.1f}){} {}'.format(name, *(v := prices.value(w)), '  ' if v[1] * v[2] > 0 else ' ?', note)
    unit = np.eye(len(COLUMN))
    lines += ['WHAT ONE FIGHTER GETS FROM', show('One CPU level', unit[1]), show('Starting at 10%', unit[2]), show('Type advantage over one opponent', unit[6])]
    for level in (1, 25, 50, 75, 99):
        middle = np.mean([spirit_weights(n, level) * [i < len(FIXED) for i in range(len(COLUMN))] for n in MAIN], 0)
        lines.append(show(f'An average main spirit at level {level}', middle))
    in_percent = prices.ready('starting percent (per 10%)')
    if not prices.ready('CPU level'):
        return '\n'.join(lines + ['', 'No prices yet: what a CPU level is worth is not clear enough to price anything in it.'])
    lines += ['', 'EFFECTS at spirit level 50, best first, with the downside that cancels each and its range in CPU levels'
              + ('' if in_percent else '. No prices in percent yet: what a starting percent is worth is not clear')]
    rows = []
    for e in EFFECTS:
        w = effect_weights(e)
        levels, percent = prices.per(w, 'CPU level'), 10 * prices.per(w, 'starting percent (per 10%)')[0]
        growth = prices.value(unit[COLUMN['growth', e]])
        grows = f', {growth[0]:+.1f} more at level 99' if growth[1] * growth[2] > 0 else ''
        rows.append((levels[0], show(e, w, (f'{percent:+4.0f}% or ' if in_percent else '') + f'{levels[0]:+.1f} levels ({levels[1]:+.1f} to {levels[2]:+.1f}), {seen[COLUMN["effect", e]]:.0f} times{grows}')))
    return '\n'.join(lines + [text for _, text in sorted(rows, reverse=True)])


# Made-up matches ----------------------------------------------------------------

def truth(rng):
    """Right answers to look for, in the same columns: many effects do nothing, some help or hurt a little, one in twenty a lot."""
    beta = np.zeros(len(COLUMN))
    beta[:len(FIXED)] = [0, 0.25, -0.05, 0, 0.05, 0.05, 0.04]
    beta[GROUPS[0]] = rng.normal(0, 0.35, len(FIGHTERS))
    beta[GROUPS[1]] = [0 if rng.random() < 0.4 else rng.normal(0.1, 0.25) for _ in EFFECTS]
    for i in rng.choice(np.arange(GROUPS[1].start, GROUPS[1].stop), len(EFFECTS) // 20, replace=False):
        beta[i] = rng.uniform(0.5, 1.0) * (1 if rng.random() < 0.8 else -1)
    beta[GROUPS[2]] = [0 if rng.random() < 0.7 else rng.normal(0, 0.1) for _ in EFFECTS]
    return beta


def play(matches, beta, rng, rough=0.25, scale=0.21, luck=None):
    """Plays the matches out knockout by knockout. The report's model is deliberately not quite how this works: every
    pairing of fighter, partner, stage and effect has its own luck (rough), and a team that is ahead gets further ahead."""
    luck = {} if luck is None else luck  # pass the same one to carry on in the same world
    quirk = lambda *key: luck[key] if key in luck else luck.setdefault(key, rng.normal(0, rough))
    out = []
    for m in matches:
        edge = row(m) @ beta
        for f in m['fighters']:
            side = 1 if f['team'] == 0 else -1
            edge += side * quirk(f['character'], 'on', m['stage'])
            edge += side * sum(quirk(f['character'], 'beside', p['character']) for p in m['fighters'] if p['team'] == f['team'] and p is not f) / 2
            edge += side * sum(quirk(f['character'], e) for e in (effects_of(f['spirit']) if f['spirit'] else [])) / 2
        left = [spirit_runs.TEAM * m['stocks']] * 2
        while min(left):
            lead = (left[0] - left[1]) / (spirit_runs.TEAM * m['stocks'])
            left[int(rng.random() < 1 / (1 + math.exp(-scale * edge - lead)))] -= 1
        out.append(left[0] - left[1])
    return np.array(out, float)  # the stocks the winner had left, below zero when team 1 won


def check(matches, worlds=4, stocks=True, second=0, **options):
    """How far the prices are from the right answers, in CPU levels, over several made-up worlds.
    second: a further round of this many matches on the effects that looked strongest after the first."""
    miss, inside, width, found, false, rate, percent, power, strong = [], [], [], [], [], [], [], [], []
    for world in range(worlds):
        rng = np.random.default_rng(world)
        games = [g['match'] for g in spirit_runs.make_plan(matches, world, **options)['matches']]
        beta = truth(rng)
        x, margin = np.array([row(m) for m in games]), play(games, beta, rng, luck=(luck := {}))
        if second:
            first = fit_margin(x, margin)[0]
            focus = sorted(EFFECTS, key=lambda e: -abs(first[COLUMN['effect', e]]))[:STRONGEST]
            more = [g['match'] for g in spirit_runs.make_plan(second, 1000 + world, focus=focus, **options)['matches']]
            x, margin = np.vstack([x, [row(m) for m in more]]), np.append(margin, play(more, beta, rng, luck=luck))
        prices = Prices(*(fit_margin(x, margin) if stocks else fit(x, margin > 0)), draws=1500)
        rate.append(100 / (1 + math.exp(-prices.beta[1])) - 50)
        percent.append(-prices.beta[2] / prices.beta[1] / 0.2)
        average = np.mean([spirit_weights(n, 99) * (np.arange(len(COLUMN)) < len(FIXED)) for n in MAIN], 0)
        power.append(prices.per(average, 'CPU level')[0] - beta @ average / beta[1])
        for e in EFFECTS:
            w = effect_weights(e)
            best, low, high = prices.per(w, 'CPU level')
            right = beta @ w / beta[1]
            miss.append(best - right)
            inside.append(low <= right <= high)
            width.append((high - low) / 2)
            if abs(right) >= 2:
                strong.append((best / right, low <= right <= high, low * high > 0))
            (found if abs(right) >= 1 else false if right == 0 else []).append(low * high > 0)
    levels = 1.96 * float(np.sqrt(np.mean(np.square(miss))))
    return {'matches': matches + second, 'margin': levels, 'strong price': 100 * np.mean([s[0] for s in strong]), 'strong inside': 100 * np.mean([s[1] for s in strong]),
            'strong clear': 100 * np.mean([s[2] for s in strong]), 'half width': float(np.median(width)), 'inside': 100 * np.mean(inside),
            'strong found': 100 * np.mean(found), 'false alarms': 100 * np.mean(false), 'power': 1.96 * float(np.sqrt(np.mean(np.square(power)))), 'level points': float(np.mean(rate)), 'percent ratio': float(np.mean(percent))}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('report').add_argument('folders', type=Path, nargs='+')
    checking = commands.add_parser('check')
    checking.add_argument('--matches', type=int, nargs='+', default=[1000, 3000])
    checking.add_argument('--worlds', type=int, default=4)
    checking.add_argument('--second', type=int, default=0, help='Then this many more, mostly on what looked strongest')
    checking.add_argument('--wins-only', action='store_true')
    checking.add_argument('--supports', type=int, default=spirit_runs.SUPPORTS)
    checking.add_argument('--without', type=float, default=spirit_runs.WITHOUT)
    args = parser.parse_args()
    if args.command == 'report':
        games = [g for folder in args.folders for g in spirit_runs.played(folder)]
        return print(report(games) if games else 'No matches played yet')
    for n in args.matches:
        r = check(n, args.worlds, not args.wins_only, args.second, supports=args.supports, without=args.without)
        print(f'{n}' + (f' + {args.second}' if args.second else '') + f' matches, up to {args.supports} supports, {args.without:.0%} without: 95% of prices within {r["margin"]:.2f} CPU levels; '
              f'right answer inside the stated range {r["inside"]:.0f}% of the time; {r["strong found"]:.0f}% of effects worth a level or more and {r["false alarms"]:.0f}% of those worth nothing are clear of zero; '
              f'power of a level 99 spirit within {r["power"]:.2f}; a level = {r["level points"]:.1f} points; percent price {r["percent ratio"]:.2f} of right; '
              f'effects worth 2 levels or more are priced at {r["strong price"]:.0f}% of right, inside the range {r["strong inside"]:.0f}%, clear of zero {r["strong clear"]:.0f}%', flush=True)


if __name__ == '__main__':
    main()
