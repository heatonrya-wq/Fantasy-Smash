"""Points that balance themselves (Ryan, December 23, 2026: "a mechanism that auto balances positive and negative points as we go").

One scale: A_STOCK points are one stock at the end of a match. A good trait costs what it gains its team, a negative trait or a
payment gives what it costs, so 4 and 4 cancel out. Each starts at the site's test price (apps/api/src/domain/traitPoints.json) and
is moved by the matches only as far as they are sure: the test price is the best guess before any match, SPREAD points wide, and
the matches are weighed against it (Bayes). A trait that has hardly come up stays where it began.

This only reads matches. Nothing here changes what is dealt, or a price on the site.
"""

import json
import math
from pathlib import Path

import numpy as np

import spirit_runs
import spirit_stats
import ultimate_spirits as spirits

FILE = Path(__file__).resolve().parents[2] / 'apps' / 'api' / 'src' / 'domain' / 'traitPoints.json'
A_STOCK = 10  # points for one stock at the end of a match. Fixed, so no measured number is hidden in every price
SPREAD = 3  # points a test price is usually off by. Larger: prices move sooner and jump more
POWER = 10, 5  # points for each step of spirit_stats.power (2.7 times the damage dealt, or a 2.7th of it taken), and how far off that may be. From
# the test prices of Glass Jaw and Noodle Arms, 27 to 30 for a step, and the first 105 matches, 7 for attack and 14 for defense
ANY = 1.5  # points a main trait may be worth beyond its attack, defense and effect
# Effects that only main traits have, and what they may be worth at first. A judgment, on the same scale as the extra traits' test prices.
OF_MAINS = {'Speed ↑': 4, 'Speed ↓': -3, 'Weight ↑': 2, 'Weight ↑ ↑': 3, 'Lifesteal': 5, 'Critical-Health Healing': 4, 'Critical-Health Stats ↑': 4, 'Metal and Giant': 4,
            'Mouthful of Curry': 3, 'Chance of Double Final Smash': 2, 'Hammer Duration ↑': 0, 'Battering Items Power ↑': 1, 'Shooting Items Power ↑': 1,
            'Bane of Darkness': 0, 'Bane of Light': 0}
USUAL = 2  # today's price of most extra traits, for an effect without a price of its own
FOLDS = 5
ON_SITE = {204: 10001, 140: 10002, 28: 10003, 112: 10004, 94: 10005, 65: 10006}  # the negative traits the site has under another number
# name -> (the site's word, its column, the way that costs)
PAYMENTS = {'A CPU level, 9 to 5': ('levels', 1, -1), 'A CPU level below 5': ('levels', 9, 1), 'Starting at 10%': ('percent', 2, 1),
            'Launched 20% further': ('launched', 7, 1), 'A stock fewer': ('stocks', 8, 1)}
COLUMN, GROUP, EFFECT = spirit_stats.COLUMN, spirit_stats.GROUP, spirit_stats.GROUP['effect']
STEPS = {spirit_stats.step_name(level): len(COLUMN) + k for k, level in enumerate(range(9, spirit_stats.BELOW, -1))}  # how far a step from 9 to 5 is from the usual one
SIZE = len(COLUMN) + len(STEPS)
STEP_SPREAD = 1.5  # points the steps usually differ by
KEEP = [i for i in range(SIZE) if not GROUP['growth'].start <= i < GROUP['growth'].stop]  # a price is for an average trait level
PLACE = {column: i for i, column in enumerate(KEEP)}


def row(match, result=None):
    """A match for the points: spirit_stats.row, and then red's CPU level steps less blue's."""
    own = lambda f, level: (1 if f['team'] == 0 else -1) * (f['level'] >= level)  # noqa: E731
    return np.concatenate([spirit_stats.row(match, result), [sum(own(f, level) for f in match['fighters']) for level in range(9, spirit_stats.BELOW, -1)]])


def today(file=FILE):
    """({trait's own number: points}, {payment: points a step}) as the site has them: above 0 costs, a negative trait is below 0."""
    kept = json.loads(Path(file).read_text(encoding='utf8'))
    prices = {int(n): float(p) for n, p in kept['prices'].items()}
    out = {n: prices.get(ON_SITE.get(n, n), 0.0) for n in {*spirit_runs.offered(), *spirit_runs.NEGATIVE, *spirit_runs.ONCE, *spirit_runs.BUNDLES, *spirit_runs.MERGED}}
    return out, {name: float(kept['pay'][word]['gives']) for name, (word, _, _) in PAYMENTS.items()}


def beginning(prices, pay, often=None):
    """What each column is thought to be worth before any match, in points, and how far off that usually is."""
    guess, wide = np.zeros(SIZE), np.full(SIZE, 30.0)
    wide[list(STEPS.values())] = STEP_SPREAD
    wide[EFFECT], guess[EFFECT] = SPREAD, USUAL
    guess[[4, 5]], wide[[4, 5]] = POWER
    wide[3], wide[6] = ANY, SPREAD
    for effect, points in OF_MAINS.items():
        if ('effect', effect) in COLUMN:
            guess[COLUMN['effect', effect]] = points
    for number in sorted(prices):
        effect = spirit_stats.effect_of(number)
        role = spirits.SPIRITS.get(number, {}).get('role')
        if (number in spirit_runs.offered() or number in spirit_runs.MERGED) and role == 'support' and ('effect', effect) in COLUMN:
            guess[COLUMN['effect', effect]] = prices[number]
    for number in spirit_stats.GAME_HAS:
        parts = [COLUMN['effect', spirit_stats.effect_of(n)] for n in spirit_stats.GAME_HAS[number]]
        for n, column in zip(spirit_stats.GAME_HAS[number], parts):  # a price is for an average match, a column for one in which it matters fully
            if spirit_stats.effect_of(n) in spirit_stats.USES:  # its fighter uses this part and no other
                guess[column], wide[column] = prices.get(number, 0), SPREAD
                continue
            guess[column] = prices.get(number, 0) / len(parts) / max(0.1, (often or {}).get(spirit_stats.effect_of(n), 1))
            wide[column] = max(SPREAD, abs(prices.get(number, 0)) / 3) / math.sqrt(len(parts))  # a dear one is guessed less closely. Parts together are as unsure as one trait
    for effect in spirit_stats.ultimate_attacks.WEAK_TO:  # a main trait's own weakness is the same, and learned apart
        guess[COLUMN['effect', effect + spirit_stats.APART]] = guess[COLUMN['effect', effect]]
    for name, (_, column, sign) in PAYMENTS.items():
        guess[column], wide[column] = -sign * pay[name], SPREAD
    return guess, wide


class Balance:
    """The points after some matches. x: their rows (row), margin: stocks the winner had left."""

    def __init__(self, x, margin, start=None, often=None, rounds=60):
        self.prices, self.pay = start or today()
        guess, wide = beginning(self.prices, self.pay, often)
        self.guess, first = guess[KEEP], wide[KEEP] ** 2
        self.first, size = first, first.copy()
        pulled = [[PLACE[c] for c in range(GROUP[part].start, GROUP[part].stop)] for part in GROUP if part not in ('effect', 'growth')]
        for group in pulled:  # fighters, items, Pokémon, Assist Trophies: how much they differ is learned from the matches
            size[group] = 9.0
        x, y = np.asarray(x, float).reshape(-1, SIZE)[:, KEEP], A_STOCK * np.asarray(margin, float)
        left = y - x @ self.guess
        information, target, noise = x.T @ x, x.T @ left, max(float(np.mean(left ** 2)), 1.0) if len(y) else 1600.0
        for _ in range(rounds):
            self.unsure = np.linalg.inv(information / noise + np.diag(1 / size))
            moved = self.unsure @ target / noise
            if len(y) < 20:
                break
            used = len(size) - float(np.sum(np.diag(self.unsure) / size))
            before, noise = noise, float(np.sum((left - x @ moved) ** 2)) / max(len(y) - used, len(y) / 4)
            for group in pulled:
                size[group] = min(400.0, max(0.25, float(np.mean(moved[group] ** 2 + np.diag(self.unsure)[group]))))
            if abs(math.log(noise / before)) < 1e-3:
                break
        self.values, self.count = self.guess + moved, len(y)

    def worth(self, weights):
        """(points it is worth, standard error, how much of the first doubt is gone: 0 to 1)."""
        w = np.asarray(weights)[KEEP]
        error = math.sqrt(max(0.0, float(w @ self.unsure @ w)))
        return float(w @ self.values), error, max(0.0, 1 - error ** 2 / float(w ** 2 @ self.first))


def weights_of(number, often=None):
    """The columns of a trait. often: {effect: how much it matters in an average match}, for those that only matter against some."""
    w = np.zeros(SIZE)
    for n in spirit_stats.GAME_HAS.get(number, (number,)):
        effect = spirit_stats.effect_of(n)
        if ('effect', effect) in COLUMN:
            w[COLUMN['effect', effect]] += (often or {}).get(effect, spirit_stats.USES.get(effect, 1) if number in spirit_runs.BUNDLES else 1)
    return w


def main_weights(often=None):
    """A main trait's columns, against the average main trait at the same level: everybody has one, so only the difference costs."""
    level, all_of = spirit_stats.MIDDLE, {}
    for number in spirit_stats.MAIN:
        w = weights_of(number)
        for effect in spirit_stats.ultimate_attacks.WEAK_TO:  # its own weakness counts as in an average match too
            w[COLUMN['effect', effect + spirit_stats.APART]] *= (often or {}).get(effect, 1)
        w[4], w[5] = spirit_stats.power(number, level)
        all_of[number] = w
    average = np.mean(list(all_of.values()), 0)
    return {number: w - average for number, w in all_of.items()}


def points(x, margin, often=None, start=None):
    """{key: {'kind', 'start', 'exact', 'points', 'error', 'known' (0 to 1), 'mark'}}, key: a trait's number on the site or a payment's name.
    points: what it costs, or for a negative trait and a payment what it gives. It is never below 0:
    no price pays for an advantage. mark: 'helps' or 'hurts' once it is likely (five to one) that it does the opposite of what it is for."""
    found, out = Balance(x, margin, start, often), {}

    def add(key, kind, began, exact, error, known):
        gives = kind in ('negative', 'payment')
        mark = ('helps' if gives else 'hurts') if exact < -error and kind != 'main' else None  # a main trait below 0 is only less good than the average one
        out[key] = {'kind': kind, 'start': began, 'exact': exact, 'points': max(0, math.floor(exact + 0.5)), 'error': error, 'known': known, 'mark': mark}

    for name, (_, column, sign) in PAYMENTS.items():
        w = np.eye(SIZE)[column] * -sign
        if column == 1:  # an average step
            w[list(STEPS.values())] = 1 / len(STEPS)
        add(name, 'payment', found.pay[name], *found.worth(w))
    for name, column in STEPS.items():
        add(name, 'payment', found.pay['A CPU level, 9 to 5'], *found.worth(np.eye(SIZE)[1] + np.eye(SIZE)[column]))
    for number in spirit_runs.NEGATIVE:
        value, error, known = found.worth(weights_of(number, often))
        add(ON_SITE.get(number, number), 'negative', -found.prices[number], -value, error, known)
    mains = main_weights(often)
    began = {number: float(w[KEEP] @ found.guess) for number, w in mains.items()}
    weakest = min(began.values())  # everybody has a main trait, so only the difference costs: the one that begins weakest is 0
    for number, w in mains.items():
        value, error, known = found.worth(w)
        add(number, 'main', began[number] - weakest, value - weakest, error, known)
    for number in sorted((spirit_runs.offered() | set(spirit_runs.BUNDLES)) - set(spirit_stats.MAIN)):
        value, error, known = found.worth(weights_of(number, often))
        add(number, 'extra', found.prices[number], value, error, known)
    return out


def balance(x, margin, often=None, start=None):
    """Whether the prices balance: (best, low, high) stocks a team really ends ahead for each stock its points say. 1 is right. Each
    match is judged by prices from the other matches only: prices that helped to make themselves would always look right."""
    x, margin = np.asarray(x, float), np.asarray(margin, float)
    if len(margin) < 50:
        return None
    ours = [PLACE[c] for c in [column for _, column, _ in PAYMENTS.values()] + [*STEPS.values()] + [4, 5] + list(range(EFFECT.start, EFFECT.stop))]
    ahead, rest = np.zeros(len(margin)), np.zeros(len(margin))
    for fold in range(FOLDS):
        out = np.arange(len(margin)) % FOLDS == fold
        found = Balance(x[~out], margin[~out], start, often)
        said = x[out][:, KEEP] * found.values / A_STOCK
        ahead[out] = said[:, ours].sum(1)
        rest[out] = margin[out] - (said.sum(1) - ahead[out])
    square = float(ahead @ ahead)
    if square < 1e-9:
        return None
    best = float(ahead @ rest) / square
    error = math.sqrt(float(np.mean((rest - best * ahead) ** 2)) / square)
    return best, best - 1.96 * error, best + 1.96 * error


def often_matters(games):
    """{effect: how much it matters in an average match} for the weaknesses to one kind of attack."""
    fighters = [(m, f) for m, _ in games for f in m['fighters']]
    return {effect: float(np.mean([spirit_stats.matters(m, f, effect) for m, f in fighters])) if fighters else 1.0 for effect in spirit_stats.ultimate_attacks.WEAK_TO}


def as_file(found, count, file=FILE):
    """The points in the shape of the site's file, for whoever merges them. `exact` has what the whole numbers hide."""
    kept = json.loads(Path(file).read_text(encoding='utf8'))
    traits = {key: row for key, row in found.items() if not isinstance(key, str)}
    gives = {word: found[name] for name, (word, _, _) in reversed(PAYMENTS.items())}  # reversed: a level from 9 to 5 is the site's one price for a level
    return {**kept, 'final': False, 'matches': count, 'pointsAStock': A_STOCK, 'payNote': f'Balanced by the trait tests after {count} matches.',
            'pay': {word: {**pay, 'gives': gives[word]['points']} for word, pay in kept['pay'].items()},
            'prices': {**kept['prices'], **{str(n): -row['points'] if row['kind'] == 'negative' else row['points'] for n, row in traits.items()}},
            'exact': {str(key): {'points': round(row['exact'], 2), 'error': round(row['error'], 2), 'known': round(row['known'], 3), 'start': row['start'], 'mark': row['mark']}
                      for key, row in found.items()}}
