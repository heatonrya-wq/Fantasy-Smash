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
import ultimate_catalog as catalog
import ultimate_spirits as spirits

FILE = Path(__file__).resolve().parents[2] / 'apps' / 'api' / 'src' / 'domain' / 'traitPoints.json'
A_STOCK = 10  # points for one stock at the end of a match. Fixed, so no measured number is hidden in every price
SPREAD = 3  # points a test price is usually off by. Larger: prices move sooner and jump more
POWER = 10, 5  # points for each step of spirit_stats.power (2.7 times the damage dealt, or a 2.7th of it taken), and how far off that may be. From
# the test prices of Glass Jaw and Noodle Arms, 27 to 30 for a step, and the first 105 matches, 7 for attack and 14 for defense
OWN_SPREAD = 3.0  # points by which two main traits with the same effect, attack and defense usually differ, until the matches say it better. No two extra traits have the same effect, and one that shares it with a main trait is told from it by this too
TYPE_SPREAD = 1.0  # and two types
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
OWN = {number: len(COLUMN) + len(STEPS) + k for k, number in enumerate(spirit_stats.MAIN)}  # what a main trait does beyond its attack, defense and effect
TYPE = {kind: len(COLUMN) + len(STEPS) + len(OWN) + k for k, kind in enumerate(range(4))}  # and its type, beyond being strong against one: none, attack, shield, grab
SIZE = len(COLUMN) + len(STEPS) + len(OWN) + len(TYPE)
STEP_SPREAD = 1.5  # points the steps usually differ by
KEEP = [i for i in range(SIZE) if not GROUP['growth'].start <= i < GROUP['growth'].stop]  # a price is for an average trait level
PLACE = {column: i for i, column in enumerate(KEEP)}


def works_in(effect):
    """How often a trait that needs an item of its team or some kind of fighter can do anything, dealt as freely as all are since round 12."""
    if effect in spirit_runs.NEEDS:
        pool, fitting = len(spirit_runs.POOL), len(spirit_runs.NEEDS[effect] & set(spirit_runs.POOL))
        return 1 - math.comb(pool - fitting, spirit_runs.ITEMS_EACH) / math.comb(pool, spirit_runs.ITEMS_EACH)
    return len(spirit_runs.FITS[effect]) / len(spirit_stats.FIGHTERS)


# The matches say what such a trait is worth where it works, and its value is that times how often it does: the average over all it is dealt
# to. Until round 11 it always came with its item and mostly to such fighters, so a plain average would be much too high.
SOMETIMES = {effect: works_in(effect) for effect in {*spirit_runs.NEEDS, *spirit_runs.FITS} if ('effect', effect) in COLUMN}


def quiet(x, match, f, side):
    """Takes out of a row what a fighter's traits can't do in this match, for those in SOMETIMES."""
    spirit = f.get('spirit')
    for effect in spirit_stats.effects_of(spirit) if spirit else ():
        if effect not in SOMETIMES or effect in spirit_runs.POWERS:  # spirit_stats knows about those
            continue
        need = spirit_runs.NEEDS.get(effect)
        if need & {int(i) for i, team in match['item_owners'].items() if team == f['team']} if need else catalog.FIGHTERS[f['character']] in spirit_runs.FITS[effect]:
            continue
        x[COLUMN['effect', effect]] -= side
        x[COLUMN['growth', effect]] -= side * spirit_stats.grown(spirit['level'])


def row(match, result=None):
    """A match for the points: spirit_stats.row, and then red's CPU level steps less blue's."""
    own = lambda f, level: (1 if f['team'] == 0 else -1) * (f['level'] >= level)  # noqa: E731
    x = spirit_stats.row(match, result)
    for f in match['fighters']:
        quiet(x, match, f, 1 if f['team'] == 0 else -1)
    x = np.concatenate([x, [sum(own(f, level) for f in match['fighters']) for level in range(9, spirit_stats.BELOW, -1)], np.zeros(len(OWN) + len(TYPE))])
    for f in match['fighters']:
        its_own(x, f, 1 if f['team'] == 0 else -1)
    return x


def its_own(x, f, side):
    """The part of a row that is the main trait itself, and its type. One from an early match that is not dealt any more has only a type."""
    if f.get('spirit'):
        number = f['spirit']['id']
        x[TYPE[spirits.SPIRITS[number]['type']]] += side
        if number in OWN:
            x[OWN[number]] += side


# First guesses for traits the site has at 0 or doesn't offer. 28 is Lightweight: launched further, but it falls out of combos sooner.
# 573 slows the other team's Final Smash Meters. 1360 fills its own faster at high damage, when a Final Smash is not far away.
FIRST = {28: -1.0, 573: 2.0, 1360: 2.0}


def today(file=FILE):
    """({trait's own number: points}, {payment: points a step}) as the site has them: above 0 costs, a negative trait is below 0."""
    kept = json.loads(Path(file).read_text(encoding='utf8'))
    prices = {int(n): float(p) for n, p in kept['prices'].items()}
    out = {n: prices.get(ON_SITE.get(n, n), 0.0) for n in {*spirit_runs.offered(), *spirit_runs.NEGATIVE, *spirit_runs.ONCE, *spirit_runs.BUNDLES, *spirit_runs.MERGED}}
    out.update({n: points for n, points in FIRST.items() if not out[n]})
    return out, {name: float(kept['pay'][word]['gives']) for name, (word, _, _) in PAYMENTS.items()}


def beginning(prices, pay, often=None):
    """What each column is thought to be worth before any match, in points, and how far off that usually is."""
    guess, wide = np.zeros(SIZE), np.full(SIZE, 30.0)
    wide[list(STEPS.values())] = STEP_SPREAD
    wide[EFFECT], guess[EFFECT] = SPREAD, USUAL
    wide[list(OWN.values())], wide[list(TYPE.values())] = OWN_SPREAD, TYPE_SPREAD
    guess[[4, 5]], wide[[4, 5]] = POWER
    wide[3], wide[6] = ANY, SPREAD
    wide[GROUP['none']] = A_STOCK  # a team without an item, a Pokémon or a trophy: a stock either way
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


FINE_FROM = 20  # matches
APART = 2.5  # points by which doing better than the partners and helping the team to win usually differ, for an effect or a payment ..
APART_FIGHTER = 1.5  # .. and for a character ..
APART_OWN = 1.0  # .. and for a main trait beyond its effect
# What these do shows in what others do, so their fighter's own numbers say nothing of what they are worth: they are learned from results alone.
THROUGH_OTHERS = ('Punching Bag', 'Public Enemy', 'Delicious', 'Drama Queen', 'Hasn’t Showered', 'Gift Wrapped', 'Bad Trainer', 'Jam FS Charge')
TEAM_OF = np.array([[1, -1, 0], [1, 1, -2]], float) / np.sqrt([[2], [6]])  # what sets three partners apart, in two numbers


def did(match, result):
    """What each fighter did, in stocks: those its opponents lost, shared out by who did the damage, less the ones its partners lost to its own
    damage, less its own (one it gave up before the match is lost too), and a little for the time it stayed in."""
    fighters, hurt, lines = match['fighters'], np.array(result['hurt'], float), result['lines']
    lost, out, length = np.array([line['stocks_lost'] for line in lines], float), np.zeros(len(fighters)), max(1, result['frames'])
    for j, f in enumerate(fighters):
        by = np.where(np.arange(len(fighters)) == j, 0, hurt[:, j])
        if lost[j] and by.sum():
            out += lost[j] * by / by.sum() * [1 if other['team'] != f['team'] else -1 for other in fighters]
        falls = [e['frame'] for e in result['events'] if e['victim'] == j]
        out[j] += ALIVE * (min(1, falls[-1] / length) if falls and not lines[j]['stocks_remaining'] else 1) - lost[j] - (match['stocks'] - f.get('stocks', match['stocks']))
    return out


ALIVE = 8  # stocks for a whole match: staying in a tenth of it longer than the partners counts as 0.8 (tested on 104 matches)


def inside(match, result):
    """((4, SIZE) rows, 4 numbers in stocks): what sets the three fighters of each team apart, and what they did apart from each other. A
    match's result says how the teams differ and this how partners do, so nothing is counted twice. None for a match without the numbers."""
    if not result.get('hurt') or not result.get('lines') or not result.get('frames'):
        return None
    own = np.array([alone(match, f, result) for f in match['fighters']])
    done, rows, stocks = did(match, result), [], []
    for team in (0, 1):
        three = [i for i, f in enumerate(match['fighters']) if f['team'] == team]
        if len(three) != 3:
            return None
        rows.append(TEAM_OF @ own[three])
        stocks.append(TEAM_OF @ done[three])
    return np.concatenate(rows), np.concatenate(stocks)


def alone(match, fighter, result=None):
    """One fighter's own part of a match's row, as if it were on red's side."""
    x = np.zeros(SIZE)
    spirit_stats.add_fighter(x, match, fighter, 1)
    quiet(x, match, fighter, 1)
    if fighter.get('spirit'):
        kind = lambda f: spirits.SPIRITS[f['spirit']['id']]['type']  # noqa: E731
        met = [(kind(fighter), kind(f)) for f in match['fighters'] if f['team'] != fighter['team'] and f.get('spirit')]
        x[6] = sum((pair in spirit_stats.BEATS) - (pair[::-1] in spirit_stats.BEATS) for pair in met) / 2
        if result and spirits.types_turned(match, result.get('read')):
            x[6] = -x[6]
    x[list(STEPS.values())] = [fighter['level'] >= level for level in range(9, spirit_stats.BELOW, -1)]
    its_own(x, fighter, 1)
    return x


class Inside:
    """What the differences between partners say about the points. Doing better than one's partners is worth as much to the team, give or take
    APART for each effect: so as matches add up, the results have the last word."""

    def __init__(self, rows, stocks):
        rest = [i for i, c in enumerate(KEEP) if c < len(spirit_stats.FIXED) or EFFECT.start <= c < EFFECT.stop or c in STEPS.values()]
        own = [PLACE[c] for c in OWN.values()]
        fighters = [PLACE[c] for c in range(GROUP['fighter'].start, GROUP['fighter'].stop)]
        self.free = np.array(rest + fighters + own)
        others = {PLACE[COLUMN['effect', e]] for e in THROUGH_OTHERS if ('effect', e) in COLUMN}
        wide = np.array([1e3 if i in others else APART for i in rest] + [APART_FIGHTER] * len(fighters) + [APART_OWN] * len(own)) ** 2
        self.tight, self.count, self.total = np.diag(1 / wide), len(stocks), float(stocks @ stocks)
        self.gram, self.aim = rows.T @ rows, rows.T @ stocks
        self.part, self.noise = self.gram[:, self.free], max(1.0, float(np.mean(stocks ** 2)))

    def says(self):
        self.inverse = np.linalg.inv(self.gram[np.ix_(self.free, self.free)] / self.noise + self.tight)
        held = self.part @ self.inverse / self.noise ** 2
        return self.gram / self.noise - held @ self.part.T, self.aim / self.noise - held @ self.aim[self.free]

    def settle(self, moved, used):
        """How much luck there is in what partners do, from what these points leave unexplained."""
        own = self.inverse @ (self.aim[self.free] - self.part.T @ moved) / self.noise
        whole = moved.copy()
        whole[self.free] += own
        left = self.total - 2 * float(whole @ self.aim) + float(whole @ self.gram @ whole)
        used += len(self.free) - float(np.sum(np.diag(self.inverse) * np.diag(self.tight)))
        self.noise = max(1.0, left / max(self.count - used, self.count / 4))


class Balance:
    """The points after some matches. x: their rows (row), margin: stocks the winner had left. fine: what the fighters of each team did apart
    from each other (inside), one for each match, or None to learn from the results alone."""

    def __init__(self, x, margin, start=None, often=None, fine=None, rounds=60):
        self.prices, self.pay = start or today()
        guess, wide = beginning(self.prices, self.pay, often)
        self.guess, first = guess[KEEP], wide[KEEP] ** 2
        self.first, size = first, first.copy()
        pulled = [[PLACE[c] for c in range(GROUP[part].start, GROUP[part].stop)] for part in GROUP if part not in ('effect', 'growth', 'none')]
        own = [PLACE[c] for c in OWN.values()]
        for group in pulled:  # fighters, items, Pokémon, Assist Trophies: how much they differ is learned from the matches
            size[group] = 9.0
        x, y = np.asarray(x, float).reshape(-1, SIZE)[:, KEEP], A_STOCK * np.asarray(margin, float)
        left = y - x @ self.guess
        gram, aim, noise, inner = x.T @ x, x.T @ left, max(float(np.mean(left ** 2)), 1.0) if len(y) else 1600.0, None
        fine = [match for match in fine or () if match]
        if len(fine) >= FINE_FROM:
            rows = np.concatenate([match[0] for match in fine])[:, KEEP]
            inner = Inside(rows, A_STOCK * np.concatenate([match[1] for match in fine]) - rows @ self.guess)
        for _ in range(rounds):
            information, target = gram / noise, aim / noise
            if inner:
                more, further = inner.says()
                information, target = information + more, target + further
            self.unsure = np.linalg.inv(information + np.diag(1 / size))
            moved = self.unsure @ target
            if len(y) < 20:
                break
            used = float(np.sum(self.unsure * gram)) / noise
            before, noise = noise, float(np.sum((left - x @ moved) ** 2)) / max(len(y) - used, len(y) / 4)
            if inner:
                inner.settle(moved, float(np.sum(self.unsure * more)))
            for group in pulled:
                size[group] = min(400.0, max(0.25, float(np.mean(moved[group] ** 2 + np.diag(self.unsure)[group]))))
            seen = float(np.sum(moved[own] ** 2 + np.diag(self.unsure)[own]))
            size[own] = (seen + OWN_SPREAD ** 2 * len(own) / 2) / (1.5 * len(own))  # the first width counts as half as many traits again
            if abs(math.log(noise / before)) < 1e-3:
                break
        self.values, self.count, self.noise = self.guess + moved, len(y), noise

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
            w[COLUMN['effect', effect]] += SOMETIMES.get(effect, (often or {}).get(effect, 1))
    return w


def main_columns(often=None):
    """A main trait's columns, against having none."""
    level, all_of = spirit_stats.MIDDLE, {}
    for number in spirit_stats.MAIN:
        w = weights_of(number)
        for effect in spirit_stats.ultimate_attacks.WEAK_TO:  # its own weakness counts as in an average match too
            w[COLUMN['effect', effect + spirit_stats.APART]] *= (often or {}).get(effect, 1)
        w[4], w[5] = spirit_stats.power(number, level)
        w[3] = w[OWN[number]] = w[TYPE[spirits.SPIRITS[number]['type']]] = 1
        all_of[number] = w
    return all_of


def level_of_main(level, often=None):
    """The columns of an average main trait at a level, against having none."""
    mains, w = main_columns(often), np.zeros(SIZE)
    for number, own in mains.items():
        own[4], own[5] = spirit_stats.power(number, level)
        w += own / len(mains)
    return w


def gave_up(level=9, percent=0, launched=0, fewer=0):
    """The columns of a fighter who gave this up, against one who gave up nothing."""
    x = np.zeros(SIZE)
    x[1], x[9] = max(level, spirit_stats.BELOW) - 9, max(0, spirit_stats.BELOW - level)
    for k, column in enumerate(STEPS.values()):
        x[column] = -(level < 9 - k)
    x[2], x[7], x[8] = percent / 10, launched / 20, fewer
    return x


def against_none(found, often=None):
    """{(kind, which): (stocks a team ends better with it than with none of the kind, standard error)}. kind: item, pokemon, assist or trait,
    and a trait by its number in the matches. A fighter is compared with the average one, a CPU level with 9, and a starting percent, a
    launch or a number of stocks with what a fighter has who gave up nothing. The level of a main trait: the average one, against none."""
    one, rows = np.eye(SIZE), {('trait', number): w for number, w in main_columns(often).items()}
    for kind in spirit_runs.CONTROLS:
        rows.update({(kind, which): one[COLUMN[kind, which]] - one[COLUMN['none', kind]] for which in spirit_stats.PARTS[kind]})
    for number in ({*spirit_runs.offered(), *spirit_runs.BUNDLES} - {*spirit_stats.MAIN}):
        rows['trait', number] = weights_of(number, often)
    for number in spirit_runs.NEGATIVE:  # apart, because the spirit of one can also be a main trait
        rows['trait', (number, 'negative')] = weights_of(number, often)
    average = one[GROUP['fighter']].mean(0)
    rows.update({('fighter', name): one[COLUMN['fighter', name]] - average for name in spirit_stats.FIGHTERS})
    rows.update({('CPU level', level): gave_up(level=level) for level in spirit_runs.CPU_LEVELS if level != 9})
    rows.update({('Starting percent', n): gave_up(percent=n) for n in spirit_runs.PERCENTS if n})
    rows.update({('Launched further', n): gave_up(launched=n) for n in spirit_runs.LAUNCHED if n})
    rows.update({('Stocks', spirit_runs.STOCKS - n): gave_up(fewer=n) for n in spirit_runs.FEWER if n})
    rows.update({('Trait level', f'{low} to {min(99, low + 9)}'): level_of_main(min(99, low + 4), often) for low in range(1, 100, 10)})
    return {key: tuple(v / A_STOCK for v in found.worth(w)[:2]) for key, w in rows.items()}


def points(x, margin, often=None, start=None, fine=None, found=None):
    """{key: {'kind', 'start', 'exact', 'points', 'error', 'known' (0 to 1), 'mark'}}, key: a trait's number on the site or a payment's name.
    points: what it costs, or for a negative trait and a payment what it gives. Below 0 only once it has turned: all of what it could be
    lies beyond 0, so a negative trait costs and a good one gives (Ryan, December 23, 2026: "anything can become positive or negative if the
    results bear it out"). A payment never turns. mark: 'helps' or 'hurts' once it is likely (five to one) that it does the opposite of what it is for."""
    found, out = found or Balance(x, margin, start, often, fine), {}

    def add(key, kind, began, exact, error, known):
        gives = kind in ('negative', 'payment')
        mark, turned = ('helps' if gives else 'hurts') if exact < -error else None, kind != 'payment' and exact + 1.96 * error < 0
        out[key] = {'kind': kind, 'start': began, 'exact': exact, 'turned': turned, 'points': math.floor(exact + 0.5) if turned else max(0, math.floor(exact + 0.5)), 'error': error, 'known': known, 'mark': mark}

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
    mains = main_columns(often)
    began = {number: float(w[KEEP] @ found.guess) for number, w in mains.items()}
    # Everybody has a main trait, so 0 is what the weakest began with against having none. It never moves. Until 182 matches it moved with the
    # average main trait: that one lost 1.4 points, and so traits that lost all their matches rose.
    weakest = min(began.values())
    for number, w in mains.items():
        value, error, _ = found.worth(w)
        its = w.copy()
        its[:len(spirit_stats.FIXED)] = 0  # what attack and defense do is learned from every main trait, so it says nothing of how well this one is known
        add(number, 'main', began[number] - weakest, value - weakest, error, found.worth(its)[2])
    for number in sorted((spirit_runs.offered() | set(spirit_runs.BUNDLES)) - set(spirit_stats.MAIN)):
        w = weights_of(number, often)
        sometimes = any(spirit_stats.effect_of(n) in SOMETIMES for n in spirit_stats.GAME_HAS.get(number, (number,)))
        add(number, 'extra', float(w[KEEP] @ found.guess) if sometimes else found.prices[number], *found.worth(w))  # the site's price is for a match in which it works
    return out


def balance(x, margin, often=None, start=None, fine=None):
    """Whether the prices balance: (best, low, high) stocks a team really ends ahead for each stock its points say. 1 is right. Each
    match is judged by prices from the other matches only: prices that helped to make themselves would always look right."""
    x, margin = np.asarray(x, float), np.asarray(margin, float)
    if len(margin) < 50:
        return None
    ours = [PLACE[c] for c in [column for _, column, _ in PAYMENTS.values()] + [*STEPS.values()] + [4, 5, *OWN.values(), *TYPE.values()] + list(range(EFFECT.start, EFFECT.stop))]
    ahead, rest = np.zeros(len(margin)), np.zeros(len(margin))
    for fold in range(FOLDS):
        out = np.arange(len(margin)) % FOLDS == fold
        found = Balance(x[~out], margin[~out], start, often, fine and [match for match, left in zip(fine, out) if not left])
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
