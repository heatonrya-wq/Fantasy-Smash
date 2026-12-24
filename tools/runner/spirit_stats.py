"""What spirits are worth, from the matches spirit_runs.py played.

    python spirit_stats.py report                         effects, spirit power and prices, from the matches played so far
    python spirit_stats.py check --matches 1000 3000      the same sums on made-up matches where the right answer is known

One model covers everything at once: the chance that a team wins depends on its fighters, their CPU levels and starting
percents, how strong their main spirits are at the match's spirit level, every effect they carry, and each team's own items, Pokémon
and Assist Trophy. What each fighter,
item, Pokémon and Assist Trophy is worth, and how much an effect grows with the spirit level, is pulled toward zero by as much as the matches themselves say
is right. What an effect is worth is not: made-up matches showed that the pull makes the strongest spirits a third too
cheap and their ranges too narrow. The cost is that the top of the list is partly luck, so the
strongest spirits are played again with their downsides on before a price goes live.

A price is a comparison: the starting percent or CPU levels, measured in the same matches, that cancel what a spirit adds.
"""
import argparse
import math
from pathlib import Path
from statistics import NormalDist

import numpy as np

import spirit_runs
import ultimate_attacks
import ultimate_catalog as catalog
import ultimate_groups
import ultimate_spirits as spirits

MAIN = [number for number, s in spirits.SPIRITS.items() if s['role'] == 'primary' and number in spirit_runs.offered()]
APART = ' (main trait)'


def effect_of(number):
    """A trait's effect in the model. Of the seven "personal" effects that share a name with an ordinary one, only Jump ↑ has another
    strength in the game's file (1.1 on every jump value; the ordinary one up to 1.4), so it is priced apart. So is a main trait's own
    weakness to an element: Bad With Elements learns only from matches with Bad With Elements."""
    name = spirit_runs.effect_of(number)
    apart = spirits.SPIRITS.get(number, {}).get('effect') == 'personal_jump_up_small' or name in ultimate_attacks.WEAK_TO and number not in spirit_runs.SETS[10011]
    return name + APART if apart else name


def of_the_main(number):
    """effect_of for a fighter's main trait. The three weaknesses that are dealt as extras were main traits in early matches."""
    effect = effect_of(number)
    return effect + APART if effect in ultimate_attacks.WEAK_TO else effect


GAME_HAS = {number: spirit_runs.SETS.get(number, (number,)) for number in (*spirit_runs.NEGATIVE, *spirit_runs.BUNDLES)}  # a negative trait or a bundle -> what a fighter with it holds
EFFECTS = sorted({effect_of(number) for number in [*spirit_runs.offered(), *spirit_runs.ONCE, *spirit_runs.MERGED, *(n for held in GAME_HAS.values() for n in held)]} - {None})
FIXED = ['ports 1-3', 'CPU level', 'starting percent (per 10%)', 'any main spirit', 'attack', 'defense', 'type advantage', 'launched further (per 20%)', 'a stock fewer', 'a level below 5']
BELOW = 5  # CPU levels under this are counted apart: a level there need not be worth the same
OF_MAIN = FIXED[3:7]  # what comes with a main spirit
FIGHTERS = list(catalog.FIGHTERS)
PARTS = {'fighter': FIGHTERS, 'effect': EFFECTS, 'growth': EFFECTS, 'item': spirit_runs.POOL, **spirit_runs.SUMMONS, 'none': tuple(spirit_runs.CONTROLS)}
COLUMN = {name: i for i, name in enumerate(FIXED + [(part, one) for part, ones in PARTS.items() for one in ones])}
GROUP = {part: slice(COLUMN[part, ones[0]], COLUMN[part, ones[-1]] + 1) for part, ones in PARTS.items()}
PULLED = [group for part, group in GROUP.items() if part not in ('effect', 'none')]
DOWN = sorted({effect_of(n) for number in spirit_runs.NEGATIVE for n in GAME_HAS[number]})  # the effects of the negative traits
# The columns the prices of the downsides come from: FIXED first, then the negative traits and the fighters. Everything else is dealt
# independently of them, so leaving it out makes no downside cheaper or dearer, and leaves far less to learn from few matches.
FEW = [*range(len(FIXED)), *(COLUMN['effect', e] for e in DOWN), *range(GROUP['fighter'].start, GROUP['fighter'].stop)]
FEW_PULLED = [np.arange(len(FEW) - len(FIGHTERS), len(FEW))]
ENOUGH, GROUPS_AT, PRICES_AT = spirit_runs.ENOUGH, spirit_runs.GROUPS_AT, spirit_runs.PRICES_AT
BEATS = {(1, 3), (3, 2), (2, 1)}  # attack beats grab, grab beats shield, shield beats attack
MIDDLE = 50  # an effect's worth is given at spirit level 50; its growth is the change from there to 99


def power(number, level):
    """What a main trait's attack and defense do: the logarithm of how many times the damage its fighter deals, and of how many times less it
    takes. The game multiplies damage dealt by 1 + 0.4 for every 1,000 attack and divides damage taken by 1 + 0.6 for every 1,000 defense
    (SmashWiki, Spirit; Smashboards thread 465379). Checked on 105 of our matches (December 23, 2026): an average main trait deals 2.0
    times the damage, 2.1 by the formula. With it, "any main spirit" explains nothing more, and left-out matches are foretold better."""
    attack, defense = spirits.stats(number, level)
    return math.log(1 + 0.4 * attack / 1000), math.log(1 + 0.6 * defense / 1000)


def grown(level):
    """How far a level is from level 50 (0) to level 99 (1), on the game's own growth curve: its steps are far from equal."""
    share = lambda n: spirits.GROWTH[n - 1] if spirits.GROWTH else (n - 1) / 98
    return (share(level) - share(MIDDLE)) / (share(99) - share(MIDDLE))


def effects_of(spirit):
    """Its effects in the model. An early match may have one that is not tested any more."""
    return [e for e in [*[of_the_main(spirit['id'])] * (not spirit.get('no_main_effect')), *(effect_of(n) for n in spirit['supports'] if n not in spirit.get('left_out', ()))] if ('effect', e) in COLUMN]


def matters(match, fighter, effect):
    """How much an effect can matter in this match: 1, except for a weakness to one kind of attack. That one goes by how much of what hits
    the fighter can be of that kind: 0 when nobody can attack that way, 1 when it is as usual among matches in which somebody can."""
    if effect in spirit_runs.POWERS:  # nothing for a fighter without such attacks. Some had it before December 23, 2026
        return float(catalog.FIGHTERS[fighter['character']] in spirit_runs.POWERS[effect])
    kind = ultimate_attacks.WEAK_TO.get((effect or '').removesuffix(APART))
    if not kind:
        return 1
    brought = [(item, f['team']) for f in match['fighters'] if f.get('spirit') for n in f['spirit']['supports'] if (item := spirit_runs.item_of(n)) is not None]
    return ultimate_attacks.chance(match, fighter, kind, brought) / ultimate_attacks.usual(kind)


def add_fighter(x, match, f, side):
    """Adds one fighter to a match's row: side 1 for red, -1 for blue."""
    x[1] += side * max(f['level'], BELOW)
    x[9] += side * max(0, BELOW - f['level'])
    x[2] += side * f.get('start_percent', 0) / 10
    x[COLUMN['fighter', f['character']]] += side
    spirit = f.get('spirit')
    if spirit:
        attack, defense = power(spirit['id'], spirit['level'])
        x[3] += side
        x[4] += side * attack
        x[5] += side * defense
        for e in effects_of(spirit):
            size = side * matters(match, f, e)
            x[COLUMN['effect', e]] += size
            x[COLUMN['growth', e]] += size * grown(spirit['level'])
    x[7] += side * f.get('launched', 0) / 20
    x[8] += side * (match['stocks'] - f.get('stocks', match['stocks']))


def row(match, result=None):
    """What sets the teams apart, as team 0 minus team 1."""
    x = np.zeros(len(COLUMN))
    x[0] = 1
    types = [[], []]
    for f in match['fighters']:
        add_fighter(x, match, f, 1 if f['team'] == 0 else -1)
        if f.get('spirit'):
            types[f['team']].append(spirits.SPIRITS[f['spirit']['id']]['type'])
    for item, team in match['item_owners'].items():
        x[COLUMN['item', int(item)]] += 1 if team == 0 else -1
    for kind, teams in match['summons'].items():
        for team, side in (('0', 1), ('1', -1)):
            for number in teams[team]:
                x[COLUMN[kind, number]] += side
    for kind, teams in spirit_runs.controls(match).items():
        x[COLUMN['none', kind]] = teams.count(0) - teams.count(1)
    x[6] = sum(((a, b) in BEATS) - ((b, a) in BEATS) for a in types[0] for b in types[1])
    if result and spirits.types_turned(match, result.get('read')):
        x[6] = -x[6]
    return x


class Pull:
    """How far from zero the values in PULLED are, learned from the data (EM). Everything else is free."""

    def __init__(self, size, groups):
        self.size, self.groups = np.full(size, 1e4), groups
        for group in groups:
            self.size[group] = 0.05

    def update(self, beta, variances):
        """Returns how much the pull changed."""
        before = self.size.copy()
        for group in self.groups:
            self.size[group] = max(1e-5, float(np.mean(beta[group] ** 2 + variances[group])))
        return float(np.abs(np.log(self.size / before)).max())


def fit_margin(x, margin, rounds=200, full=False, pulled=PULLED, few=False):
    """Least squares on how many stocks the winner had left (below zero when team 1 won), which says more than who won.
    Returns the values, on the scale of win chances (log odds), and their covariance. few: the scale comes from how far leads scatter
    around what is expected, which can be told from far fewer matches than who won when."""
    information, noise, pull = x.T @ x, 1.0, Pull(x.shape[1], pulled)
    margin = margin / margin.std()
    target = x.T @ margin
    for _ in range(rounds):
        inverse = np.linalg.inv(information / noise + np.diag(1 / pull.size))
        beta = inverse @ target / noise
        used = x.shape[1] - float(np.sum(np.diag(inverse) / pull.size))
        noise = float(np.sum((margin - x @ beta) ** 2) / (len(margin) - used))
        if pull.update(beta, np.diag(inverse)) < 0.02:
            break
    if few:
        scale = 1.7 / math.sqrt(noise)  # a normal spread's win chance as log odds
        return (beta * scale, inverse * scale ** 2) + ((scale, noise) if full else ())
    # How a predicted lead in stocks turns into a chance to win. Each match is predicted from all the others: one that
    # helped to predict itself looks easier to predict than it was, and every win chance would come out too large.
    own = np.einsum('ij,jk,ik->i', x, inverse, x) / noise
    scale, lead, won = 0.0, (x @ beta - own * margin) / (1 - own), margin > 0
    for _ in range(30):
        p = 1 / (1 + np.exp(-scale * lead))
        scale += float(lead @ (won - p)) / float((lead ** 2) @ (p * (1 - p)))
    return (beta * scale, inverse * scale ** 2) + ((scale, noise) if full else ())


class Prices:
    """Draws whole sets of plausible values, so a price's margin includes how unsure we are of a level and a percent too."""

    def __init__(self, beta, covariance, draws=4000, seed=1, stocks=None):
        self.stocks = stocks  # what one unit of the values is in stocks at the end of a match
        rng = np.random.default_rng(seed)
        self.beta = beta
        root = np.linalg.cholesky(covariance + 1e-12 * np.eye(len(beta)))
        self.draws = beta + rng.standard_normal((draws, len(beta))) @ root.T

    def value(self, weights):
        """(best, low, high) win chance added to an even match, in points, for a team with this."""
        points = lambda v: 100 / (1 + np.exp(-v)) - 50
        return (points(self.beta @ weights), *np.percentile(points(self.draws @ weights), (2.5, 97.5)))

    def costs(self, weights):
        """(best, low, high) stocks a team ends with fewer. It hangs on no other measured number, so it can be told first."""
        return tuple(float(-self.stocks * v) for v in (self.beta @ weights, *np.percentile(self.draws @ weights, (97.5, 2.5))))

    def per(self, weights, unit):
        """(best, low, high) of the same thing counted in CPU levels ('CPU level') or tens of percent."""
        sign = 1 if unit == 'CPU level' else -1
        i = COLUMN[unit]
        with np.errstate(divide='ignore', invalid='ignore'):
            return (sign * (self.beta @ weights) / self.beta[i], *np.percentile(sign * (self.draws @ weights) / self.draws[:, i], (2.5, 97.5)))

    def ready(self, unit, errors=3):
        """A price needs its unit first: the unit's own effect has to be clear of zero."""
        i = COLUMN[unit]
        return abs(self.beta[i]) > errors * self.draws[:, i].std()


THIN = 30  # times an effect must have been on both ends of a kind of fighter before the two are compared
KINDS = [(e, axis) for e in EFFECTS for axis in ultimate_groups.AXES]


def kinds_row(match):
    """For each effect and kind of fighter: which end its holder is on, as team 0 minus team 1. And how often each end came up."""
    z, ends = np.zeros(len(KINDS)), np.zeros((2, len(KINDS)))
    for f in match['fighters']:
        for e in effects_of(f['spirit']) if f.get('spirit') else []:
            for k, (_, _, place) in enumerate(ultimate_groups.AXES.values()):
                i, end = PLACE[e] * len(ultimate_groups.AXES) + k, place[f['character']]
                z[i] += end * (1 if f['team'] == 0 else -1)
                if end:
                    ends[(end + 1) // 2, i] += 1
    return z, ends


PLACE = {e: i for i, e in enumerate(EFFECTS)}


def kinds(matches, x, margin):
    """How much more an effect is worth to one end of a kind than to the other, in CPU levels, each compared by itself on top
    of the whole model. Returns the KINDS compared, best values, one standard error each, and how many errors a difference
    must be to stand out: enough that all the comparisons together have a 5% chance of one false alarm."""
    rows = [kinds_row(m) for m in matches]
    z, ends = np.array([r[0] for r in rows]), sum(r[1] for r in rows)
    enough = np.flatnonzero(ends.min(0) >= THIN)
    if not len(enough):
        return [], np.zeros(0), np.zeros(0), 0
    z, (beta, covariance, scale, noise) = z[:, enough], fit_margin(x, margin, full=True)
    left = margin / margin.std() - x @ (beta / scale)
    shared = x.T @ z / noise
    known = (z ** 2).sum(0) / noise - np.einsum('ij,ik,kj->j', shared, covariance / scale ** 2, shared)
    per_level = scale / beta[COLUMN['CPU level']]
    best = 2 * (z.T @ left / noise) / known * per_level  # from -1 to 1 is two steps
    return [KINDS[i] for i in enough], best, 2 * abs(per_level) / np.sqrt(known), NormalDist().inv_cdf(1 - 0.025 / len(enough))


def kinds_text(matches, x, margin):
    compared, best, error, far = kinds(matches, x, margin)
    lines = ['', 'KINDS OF FIGHTERS: effects worth clearly more to one kind than to another, in CPU levels. For information: a price is the same for everyone.']
    if not compared:
        return [*lines, f'Not enough matches yet. An effect must come up {THIN} times on both kinds.']
    for i in np.argsort(-abs(best)):
        if abs(best[i]) > far * error[i]:
            effect, axis = compared[i]
            low, high = ultimate_groups.AXES[axis][:2]
            more, less, value = (high, low, best[i]) if best[i] > 0 else (low, high, -best[i])
            lines.append(f'{effect}: worth {value:.1f} levels more to {more} than to {less} fighters ({value - far * error[i]:.1f} to {value + far * error[i]:.1f})')
    if len(lines) == 2:
        lines.append('None so far.')
    return [*lines, f'{len(compared)} of {len(KINDS)} pairs had enough matches. A difference must be about {far * np.median(error):.1f} levels to stand out now; smaller ones are not ruled out.']


def effect_weights(effect, level=MIDDLE):
    w = np.zeros(len(COLUMN))
    w[COLUMN['effect', effect]] = 1
    w[COLUMN['growth', effect]] = grown(level)
    return w


# What a report prices: every effect that is dealt by itself, and each set as one, because parts that only come together can't be told apart.
PRICED = {**{e: (e,) for e in sorted({effect_of(n) for n in {*spirit_runs.offered(), *spirit_runs.NEGATIVE} - set(spirit_runs.SETS)} - {None})},
          **{spirit_runs.extra_trait(n).rsplit(' (', 1)[0]: tuple(map(effect_of, held)) for n, held in spirit_runs.SETS.items()}}


# A fighter with Weird Powers uses one of its parts. The trait is worth the average over the fighters who can use one.
USES = {e: len(names) / sum(map(len, spirit_runs.POWERS.values())) for e, names in spirit_runs.POWERS.items()}


def priced_weights(name, level=MIDDLE):
    return sum(effect_weights(e, level) * (USES.get(e, 1) if len(PRICED[name]) > 1 else 1) for e in PRICED[name])


def spirit_weights(number, level):
    """A main spirit on its own at a level: its power and its effect. Type counts for nothing, because it helps as often as it hurts."""
    w = effect_weights(effect_of(number), level) if ('effect', effect_of(number)) in COLUMN else np.zeros(len(COLUMN))
    attack, defense = power(number, level)
    w[3], w[4], w[5] = 1, attack, defense
    return w


def values(games):
    """(columns, fit) for the matches played, from the stocks the winner had left."""
    x = np.array([row(m, r) for m, r in games])
    return x, fit_margin(x, np.array([lead(r) for _, r in games], float))


def lead(result):
    """Stocks left, team 0 minus team 1. A match the clock ended level on stocks still has a winner, by percent: half a stock."""
    a, b = result['stocksLeft']
    return a - b or (0.5 if result['winner'] == 0 else -0.5)


def share(won, count, teams=None):
    """A win rate with its 95% range, as text. teams: how many teams the fighters were in, for teammates share one result."""
    rate = spirit_runs.batch.wilson(won / count * (teams or count), teams or count)
    return f"{rate['points']:.0f}% ({rate['low']:.0f} to {rate['high']:.0f})"


def worth_text(prices, seen):
    """What a team gains from each fighter, item, Pokémon and Assist Trophy, everything else being equal: against the fighter worth least, or
    against having none (Ryan, December 23, 2026: "ALWAYS just compare to the BASE CASE or the LOWEST VALUE IN THE SET")."""
    names = {'fighter': ('FIGHTERS, compared with the one worth least', catalog.FIGHTERS.get), 'item': ("A TEAM'S OWN ITEMS, compared with one item fewer", catalog.ITEMS.get),
             **{kind: (title, lambda n: spirit_runs.SUMMON_NAMES[n]['name']) for kind, title in
                (('pokemon', "A TEAM'S POKÉMON, compared with none"), ('assist', "A TEAM'S ASSIST TROPHY, compared with none"))}}
    lines = []
    for part, (title, name) in names.items():
        lines += ['', title]
        rows, base = [], min((COLUMN[part, one] for one in PARTS[part]), key=lambda c: prices.beta[c]) if part == 'fighter' else COLUMN['none', part]
        for one in PARTS[part]:
            weights = np.zeros(len(COLUMN))
            weights[COLUMN[part, one]] += 1
            weights[base] -= 1
            value = prices.value(weights)
            rows.append((value[0], f"{name(one):<34}{value[0]:+6.1f} ({value[1]:+.1f} to {value[2]:+.1f}){'  ' if value[1] * value[2] > 0 else ' ?'} {seen[COLUMN[part, one]]:.0f} {'fighters' if part == 'fighter' else 'teams'}"))
        lines += [text for _, text in sorted(rows, reverse=True)]
    return lines


def counted_text(games):
    """Plain counts, not corrected for anything else."""
    stages, levels, pairs, cpu = {}, {}, {}, {}
    for match, r in games:
        row = (r['winner'] == 0, (r.get('frames') or 0) / 60, sum(f.get('stocks', match['stocks']) for f in match['fighters']) - sum(r['stocksLeft']), r['reason'] == 'time')
        stages.setdefault(dict(catalog.STAGES)[match['stage']], []).append(row)
        for f in match['fighters']:
            cpu.setdefault(f['level'], []).append((r['winner'] == f['team'], id(match), f['team']))
            if f['spirit']:
                levels.setdefault((f['spirit']['level'] - 1) // 10, []).append((r['winner'] == f['team'], id(match), f['team']))
        for team in (0, 1):
            names = sorted(catalog.FIGHTERS[f['character']] for f in match['fighters'] if f['team'] == team)
            for i, a in enumerate(names):
                for b in names[i + 1:]:
                    pairs.setdefault((a, b), []).append(r['winner'] == team)
    describe = lambda name, rows: (f'{name:<34}{len(rows):>5} matches, {np.mean([x[1] for x in rows]):4.0f} s, {np.mean([x[2] for x in rows]):4.1f} stocks lost, '
                                   f'{np.mean([x[3] for x in rows]):4.0%} by the clock, red won {share(sum(x[0] for x in rows), len(rows))}')
    lines = ['', 'STAGES (red should win about half everywhere)', *(describe(name, rows) for name, rows in sorted(stages.items())),
             '', 'TRAIT LEVELS', *(f'{10 * n + 1} to {min(99, 10 * n + 10)}: won {share(sum(x[0] for x in rows), len(rows), len(set(rows)))}, {len(rows)} fighters' for n, rows in sorted(levels.items())),
             '', 'CPU LEVELS', *(f'Level {level}: won {share(sum(x[0] for x in rows), len(rows), len(set(rows)))}, {len(rows)} fighters' for level, rows in sorted(cpu.items()))]
    known = sorted(((sum(rows) / len(rows), names, rows) for names, rows in pairs.items() if len(rows) >= THIN), reverse=True)
    lines += ['', 'PARTNERS'] + [f"{' + '.join(names):<50}won {share(sum(rows), len(rows))}, {len(rows)} matches" for _, names, rows in known]
    return lines if known else [*lines, f'No two fighters have been partners {THIN} times yet. Each match has 6 of the {len(FIGHTERS) * (len(FIGHTERS) - 1) // 2:,} pairs.']


# Independence ------------------------------------------------------------------

def dependent(a, b):
    """Whether two columns go together by design (docs/spirit-testing.md, "Not fully independent"). Each case is in the model."""
    kind = lambda c: c[0] if isinstance(c, tuple) else 'spirit' if c in OF_MAIN else c
    one = {kind(a): a, kind(b): b}
    if 'growth' in one:
        one['effect'] = one.pop('growth')
    kinds, need, few = set(one), spirit_runs.NEEDS, spirit_runs.FITS
    if kinds == {'CPU level', 'a level below 5'}:
        return True  # one number in two columns
    if 'effect' in one:
        one['effect'] = 'effect', one['effect'][1].removesuffix(APART)
        if weak := ultimate_attacks.WEAK_TO.get(one['effect'][1]):  # counts by who is in the match, so it goes with them
            return kinds & {'fighter', 'item', *spirit_runs.SUMMONS} != set() or kinds <= {'spirit', 'effect', 'spirit level'}
    if kinds <= {'spirit', 'effect', 'spirit level'}:
        return True  # on the same fighter: an effect comes with a spirit, its power, and effects that share its slots
    if kinds == {'effect', 'item'}:
        return any(one['item'][1] in need[e] for e in [one['effect'][1]] if e in need)
    if kinds == {'effect', 'fighter'}:
        return one['effect'][1] in few
    return False


WIDER = 2


def check_independence(matches, alarm=0.001):
    """Problems with a plan: pairs of random variables that go together more than chance explains. Looks at each variable as the
    model does, team 0 minus team 1, and at stage, spirit level and side of the screen against all of them. alarm is the chance of stopping a good plan."""
    stages = [stage for stage, _ in catalog.STAGES]
    whole = np.ones((len(matches), 2 + len(stages)))  # the first: whether either side gets more of anything
    whole[:, 2:] = 0
    for i, m in enumerate(matches):
        whole[i, 1] = sum((1 if f['team'] == 0 else -1) * (f['spirit']['level'] - MIDDLE) / 49 for f in m['fighters'] if f['spirit'])
        whole[i, 2 + stages.index(m['stage'])] = 1
    names = [*COLUMN][1:] + ['side', 'spirit level'] + [('stage', s) for s in stages]
    x = np.hstack([np.array([row(m) for m in matches])[:, 1:], whole])
    size = np.sqrt((x ** 2).T @ (x ** 2))
    with np.errstate(divide='ignore', invalid='ignore'):
        far = np.where(size > 0, x.T @ x / size, 0)  # how many standard errors from none; pairs that rarely meet can't be far
    pairs = len(names) * (len(names) - 1) / 2
    limit = NormalDist().inv_cdf(1 - alarm / pairs / 2)
    count = len(COLUMN) - 1
    wrong = [f'{names[i]} and {names[j]}: {far[i, j]:+.1f}, chance explains {limit:.1f}' for i, j in zip(*np.where(np.triu(abs(far), 1) > limit))
             if not (i >= count and j > count) and not dependent(names[i], names[j])]
    if len(matches) < 400:
        return wrong  # fewer matches than the next look needs; a round has more
    # Pairs that go together by design, and whole groups that do: how much wider they make each range than if the column stood alone.
    same = {COLUMN['effect', effect_of(n)] for b in spirit_runs.BUNDLES for n in GAME_HAS[b][1:]}  # a bundle's parts come together and get one price: its first part stands for it
    free = [1, 2] + [c for c in (7, 8, 9) if x[:, c - 1].any()] + [c for c in range(len(COLUMN))[GROUP['effect']] if c not in same and x[:, c - 1].any()]
    base = [COLUMN[c] for c in OF_MAIN]
    part = x[:, [c - 1 for c in free + base]]
    square = part.T @ part
    inverse = np.linalg.pinv(square + 1e-6 * np.eye(len(square)))
    wider = np.sqrt(np.diag(inverse) * np.diag(square) * max(0.1, 1 - len(square) / len(matches)))  # the last: what few matches do by themselves
    return wrong + [f'{names[c - 1]} can hardly be told from the rest: its range is {w:.1f} times as wide' for c, w in zip(free, wider) if w > WIDER]


LEAST = len(FIXED) + len(DOWN) + 5  # fewer matches than unknowns give no number at all
GIVE_UP_AT = 100  # matches before the page and the report say what a downside costs
STEPS = {'Starting percent, each 10% beyond 30%': lambda f: max(0, f['start_percent'] - 30) / 10, 'Launched further, each 20% beyond 20%': lambda f: max(0, f.get('launched', 0) - 20) / 20,
         'Each stock beyond the first': lambda f: max(0, spirit_runs.STOCKS - f.get('stocks', spirit_runs.STOCKS) - 1)}
A_LEVEL = 5  # points an owner gets for a CPU level now (apps/api/src/domain/traitPoints.json): the scale the others are held against


# A negative trait gets its group's price, not one of its own: the matches can't tell 2 points from 4 (December 23, 2026).
# (name, the stocks it costs at least). Placeholders for where one ends: about as wide as what 1,000 matches can tell apart. In stocks
# and not in CPU levels, because a level's own worth is measured too and was hardly clear of nothing after 87 matches.
PRICE_GROUPS = (('cheap', -math.inf), ('middling', 0.25), ('dear', 0.75))
SURE = 0.8  # less than this and the report says it can't tell yet


def price_group(prices, weights):
    """(the group a downside most likely belongs in, how sure that is), from the draws of plausible values."""
    costs = -prices.stocks * (prices.draws @ weights)
    shares = [(float(np.mean((costs >= low) & (costs < high))), name) for (name, low), high in zip(PRICE_GROUPS, [*(low for _, low in PRICE_GROUPS[1:]), math.inf])]
    share, name = max(shares)
    return name, share


def few_prices(x, margin, more=None):
    """The prices of what a fighter can give up, from the FEW columns. more: further columns, after them."""
    beta, covariance, scale, _ = fit_margin(x[:, FEW] if more is None else np.hstack([x[:, FEW], more]), margin, pulled=FEW_PULLED, few=True, full=True)
    return Prices(beta, covariance, stocks=margin.std() / scale)


# A battle holds a CPU's level as a strength: 42, 48, 60, 75 and 100 for 5 to 9 (seen on December 23, 2026), so a level need not be worth
# the same everywhere. Each of these levels gets a value of its own on top of the straight line from 5 to 9.
BETWEEN = (6, 7, 8)


def step_name(level):  # its last figure is the level of a fighter that gave it up
    return f'CPU level {level} to {level - 1}'


def level_steps(games, x, margin):
    """What each level from 9 down to 5 costs: [(name, (best, low, high) win chance, the same in stocks, in average levels)]. Four steps of the
    average make the way from 9 to 5."""
    more = np.array([[sum(1 if f['team'] == 0 else -1 for f in m['fighters'] if f['level'] == level) for level in BETWEEN] for m, _ in games], float)
    prices, unit = few_prices(x, margin, more), np.eye(len(FEW) + len(BETWEEN))
    at = lambda level: level * unit[1] + (unit[len(FEW) + BETWEEN.index(level)] if level in BETWEEN else 0)  # noqa: E731
    steps = [(step_name(level), at(level - 1) - at(level)) for level in range(9, BELOW, -1)]
    return [(name, prices.value(w), prices.costs(w), tuple(-v for v in np.array(prices.per(w, 'CPU level'))[[0, 2, 1]])) for name, w in steps]


def gives_up(effects=()):
    """name -> whether a fighter gave that up. None: it says nothing about it, in with or without. Every CPU level is held against level 9,
    where nothing is given up (Ryan, December 23, 2026: "ALWAYS just compare to the BASE CASE")."""
    under = lambda gave: lambda f: True if gave(f['level']) else False if f['level'] == 9 else None  # noqa: E731
    out = {'A CPU level, 9 to 5': lambda f: f['level'] < 9, **{step_name(level): under(lambda n, own=level - 1: n == own) for level in range(9, BELOW, -1)}, 'A CPU level below 5': under(lambda n: n < BELOW),
           'Starting at 10%': lambda f: f['start_percent'] > 0, 'Launched 20% further': lambda f: f['launched'] > 0 if 'launched' in f else None,
           'A stock fewer': lambda f: 'stocks' in f if 'launched' in f else None}
    for number, name in spirit_runs.NEGATIVE.items():
        out[name] = lambda f, own=frozenset(effect_of(n) for n in GAME_HAS[number]): bool(f.get('spirit') and own <= set(effects_of(f['spirit'])))
    return out


def given_up(games, rough=False):
    """What each downside costs a team, for the report and the page: they are priced first (Ryan, December 23, 2026).
    [{'name', 'count', 'could' (times a weakness could matter), 'win', 'stocks' (what it costs) and 'levels' (best, low, high) or None, 'group' (name,
    how sure) for a negative trait}], a level first. rough: from the first match that gives any number at all, for the page. And
    whether a further step costs more than the first: [(name, (best, low, high) in stocks)]."""
    unit = np.eye(len(COLUMN))
    fighters = [(m, f) for m, _ in games for f in m['fighters']]
    count = lambda has: sum(has(f) for _, f in fighters)  # noqa: E731
    rows = [('A CPU level, 9 to 5', -unit[1], count(lambda f: f['level'] < 9), None), ('A CPU level below 5', unit[9], count(lambda f: f['level'] < BELOW), None),
            ('Starting at 10%', unit[2], count(lambda f: f['start_percent'] > 0), None), ('Launched 20% further', unit[7], count(lambda f: f.get('launched', 0) > 0), None),
            ('A stock fewer', unit[8], count(lambda f: 'stocks' in f), None)]
    for number, name in spirit_runs.NEGATIVE.items():
        effects = [effect_of(n) for n in GAME_HAS[number]]
        have = [any(matters(m, f, e) > 0 for e in effects) for m, f in fighters if f.get('spirit') and set(effects) <= set(effects_of(f['spirit']))]
        kinds = [e for e in effects if e in ultimate_attacks.WEAK_TO]  # worth what they are in an average match, most of which have no water
        weights = sum(effect_weights(e) * (np.mean([matters(m, f, e) for m, f in fighters] or [0]) if e in kinds else 1) for e in effects)
        rows.append((name, weights, len(have), sum(have) if kinds else None))
    out, steps = [{'name': name, 'count': n, 'could': could, 'win': None, 'stocks': None, 'levels': None, 'group': None} for name, _, n, could in rows], []
    if len(games) < (LEAST if rough else GIVE_UP_AT):
        return out, steps
    margin, x = np.array([lead(r) for _, r in games], float), np.array([row(m, r) for m, r in games])
    prices = few_prices(x, margin)
    ready = prices.ready('CPU level', 2 if rough else 3)
    for one, (_, weights, n, _) in zip(out, rows):
        if n >= (1 if rough else THIN):
            one['win'], one['stocks'] = prices.value(weights[FEW]), prices.costs(weights[FEW])
            one['levels'] = tuple(-v for v in np.array(prices.per(weights[FEW], 'CPU level'))[[0, 2, 1]]) if ready else None
            if one['name'] in spirit_runs.NEGATIVE.values():
                one['group'] = price_group(prices, weights[FEW])
    out[1:1] = [{'name': name, 'count': sum(f['level'] == int(name[-1]) for _, f in fighters), 'could': None, 'win': win, 'stocks': stocks, 'levels': levels if ready else None, 'group': None}
                for name, win, stocks, levels in level_steps(games, x, margin)]
    if not rough:
        more = np.array([[sum((1 if f['team'] == 0 else -1) * step(f) for f in m['fighters']) for step in STEPS.values()] for m, _ in games])
        apart = few_prices(x, margin, more)
        steps = [(name, apart.costs(np.eye(len(FEW) + len(STEPS))[len(FEW) + k])) for k, name in enumerate(STEPS) if more[:, k].any()]
    return out, steps


PAYMENTS = {'A CPU level': (1, -1), 'Starting at 10%': (2, 1), 'Launched 20% further': (7, 1), 'A stock fewer': (8, 1)}  # its column, and the way that costs


def with_the_meter(games):
    """How many stocks more each payment costs with the Final Smash Meter than it did with Smash Balls: [(name, (best, low, high))].
    Both teams always play by the same rule, so the older matches favor nobody. Only if something is worth clearly more or less
    since then should they count for less. Empty until there are enough of both kinds."""
    meter = np.array([bool(m.get('final_smash_meter')) for m, _ in games])
    if min(meter.sum(), (~meter).sum()) < GIVE_UP_AT:
        return []
    margin, x = np.array([lead(r) for _, r in games], float), np.array([row(m, r) for m, r in games])
    dealt = [(name, column, sign) for name, (column, sign) in PAYMENTS.items() if x[meter, column].any() and x[~meter, column].any()]
    prices = few_prices(x, margin, np.array([x[:, column] * meter for _, column, _ in dealt]).T)
    unit = np.eye(len(FEW) + len(dealt))
    return [(name, prices.costs(sign * unit[len(FEW) + k])) for k, (name, _, sign) in enumerate(dealt)]


def given_up_text(games, hidden=()):
    rows, steps = given_up(games)
    rows = [r for r in rows if r['name'] not in hidden]
    lines = ['', 'WHAT A FIGHTER CAN GIVE UP: win chance it changes, stocks it costs, how many CPU levels that is, and in points at ' + f'{A_LEVEL} a level',
             'A stock fewer has the missing stock itself in it, and the partner\'s spare one it may take: it is what the team loses in win chance.']
    for r in rows:
        if not r['win']:
            lines.append(f"{r['name']:<28}not dealt yet" if not r['count'] else f"{r['name']:<28}{r['count']} times, no price yet")
            continue
        best, low, high = r['win']
        text = f"{r['name']:<28}{best:+6.1f} ({low:+.1f} to {high:+.1f}){'  ' if low * high > 0 else ' ?'} {{:5.2f}} stocks ({{:.2f}} to {{:.2f}})".format(*r['stocks'])
        if r['levels']:
            text += ', {:5.2f} levels ({:.2f} to {:.2f}), {:4.1f} points'.format(*r['levels'], A_LEVEL * r['levels'][0])
        if r['group']:
            name, sure = r['group']
            text += f', {name.upper()} ({sure:.0%} sure)' if sure >= SURE else f', group not clear yet (most likely {name}, {sure:.0%})'
        lines.append(text + f", {r['count']} times" + ('' if r['could'] is None else f", and somebody could attack that way in {r['could']}: the price is for an average match"))
    lines.append('Groups for negative traits: ' + ', '.join(f'{name} from {low:g} stocks' if low > 0 else f'{name} under {PRICE_GROUPS[1][1]:g}' for name, low in PRICE_GROUPS) + '. One price for a whole group.')
    if steps:
        lines += ['Does a further step cost more than the first? How many stocks more each one costs:', *('{:<40}{:+.2f} ({:+.2f} to {:+.2f}){}'.format(name, *v, '' if v[1] * v[2] > 0 else ' ?') for name, v in steps)]
    if changed := with_the_meter(games):
        lines += ['How many stocks more it costs with the Final Smash Meter than it did with Smash Balls ("?": it may be the same):',
                  *('{:<40}{:+.2f} ({:+.2f} to {:+.2f}){}'.format(name, *v, '' if v[1] * v[2] > 0 else ' ?') for name, v in changed)]
    return lines


def report(games, on=None):
    """on: the traits that are tested (spirit_runs.traits_on). The others count, and aren't in the lists."""
    on = on or spirit_runs.all_traits()
    effects = lambda which: {effect_of(part) for numbers in which.values() for n in numbers for part in (n, *GAME_HAS.get(n, ()))}  # noqa: E731
    gone = effects(spirit_runs.all_traits()) - effects(on)  # of the traits that are off, and of no other
    listed, hidden = [e for e in PRICED if e not in gone], {name for n, name in spirit_runs.NEGATIVE.items() if n not in on['negative']}
    games = [(spirit_runs.as_played(match, result), result) for match, result in games if spirit_runs.fair(result)]
    if len(games) < ENOUGH:
        return f'{len(games)} matches count toward prices. The first report comes at {ENOUGH}'
    lost = sum(r['reason'] == 'time' for _, r in games)
    seconds = [r['seconds'] for _, r in games if r.get('seconds')]
    x, (beta, covariance) = values(games)
    prices = Prices(beta, covariance)
    seen = np.abs(x).sum(0)
    for effect in ultimate_attacks.WEAK_TO:  # their column says how much they could matter
        seen[COLUMN['effect', effect]] = sum(effect in effects_of(f['spirit']) for m, _ in games for f in m['fighters'] if f.get('spirit'))
    lines = [f'{len(games)} matches, {lost} decided by the clock' + (f', {3600 / np.mean(seconds):.1f} an hour' if seconds else ''),
             'Points are win chance added to an otherwise even match, with the 95% range. "?" means zero is still possible.', '']
    show = lambda name, w, note='': '{:<42}{:+6.1f} ({:+.1f} to {:+.1f}){} {}'.format(name, *(v := prices.value(w)), '  ' if v[1] * v[2] > 0 else ' ?', note)
    unit = np.eye(len(COLUMN))
    lines += ['WHAT ONE FIGHTER GETS FROM', show('One CPU level', unit[1]), show('Starting at 10%', unit[2]), show('Type advantage over one opponent', unit[6])]
    for level in (1, 25, 50, 75, 99):
        middle = np.mean([spirit_weights(n, level) * [i < len(FIXED) for i in range(len(COLUMN))] for n in MAIN], 0)
        lines.append(show(f'An average main trait at level {level}', middle))
    lines += given_up_text(games, hidden)
    in_percent = prices.ready('starting percent (per 10%)')
    if not prices.ready('CPU level'):
        return '\n'.join(lines + ['', 'No prices yet: what a CPU level is worth is not clear enough to price anything in it.'])
    tail = worth_text(prices, seen) + counted_text(games)
    if len(games) < GROUPS_AT:
        return '\n'.join(lines + ['', f'Effects are sorted into groups from {GROUPS_AT} matches, and priced from {PRICES_AT}.'] + tail)
    if len(games) < PRICES_AT:
        groups = {'HELPS': [], 'HURTS': [], 'NOT CLEAR YET': []}
        for e in sorted(listed, key=lambda e: -beta @ priced_weights(e)):
            _, low, high = prices.value(priced_weights(e))
            groups['HELPS' if low > 0 else 'HURTS' if high < 0 else 'NOT CLEAR YET'].append(e)
        return '\n'.join(lines + [f'\n{name} ({len(found)}), best first: ' + ', '.join(found) for name, found in groups.items()]
                         + ['', f'Prices come from {PRICES_AT} matches.'] + tail)
    more = kinds_text([m for m, _ in games], x, np.array([lead(r) for _, r in games], float))
    lines += ['', 'EFFECTS at trait level 50, best first, with the downside that cancels each and its range in CPU levels'
              + ('' if in_percent else '. No prices in percent yet: what a starting percent is worth is not clear')]
    rows = []
    for e, held in ((e, PRICED[e]) for e in listed):
        w = priced_weights(e)
        levels, percent = prices.per(w, 'CPU level'), 10 * prices.per(w, 'starting percent (per 10%)')[0]
        growth = prices.value(sum(unit[COLUMN['growth', part]] for part in held))
        grows = f', {growth[0]:+.1f} more at level 99' if growth[1] * growth[2] > 0 else ''
        rows.append((levels[0], show(e, w, (f'{percent:+4.0f}% or ' if in_percent else '') + f'{levels[0]:+.1f} levels ({levels[1]:+.1f} to {levels[2]:+.1f}), {max(seen[COLUMN["effect", part]] for part in held):.0f} times{grows}')))
    lines += [text for _, text in sorted(rows, reverse=True)]
    lines += ['', 'MAIN TRAITS, with their attack and defense: CPU levels that cancel each at trait level 50, and at 99']
    traits = [(prices.per(spirit_weights(n, 50), 'CPU level'), prices.per(spirit_weights(n, 99), 'CPU level'), spirit_runs.trait(n)) for n in on['main']]
    lines += [f'{name:<48}{a[0]:+5.1f} ({a[1]:+.1f} to {a[2]:+.1f})   at 99: {b[0]:+5.1f} ({b[1]:+.1f} to {b[2]:+.1f})' for a, b, name in sorted(traits, reverse=True)]
    return '\n'.join(lines + more + tail)


# Made-up matches ----------------------------------------------------------------

def truth(rng):
    """Right answers to look for, in the same columns: many effects do nothing, some help or hurt a little, one in twenty a lot."""
    beta = np.zeros(len(COLUMN))
    beta[:len(FIXED)] = [0, 0.25, -0.05, 0, 0.3, 0.3, 0.04, -0.1, 0, -0.35]  # a stock fewer is played out, so its price is no number here
    beta[GROUP['fighter']] = rng.normal(0, 0.35, len(FIGHTERS))
    beta[GROUP['effect']] = [0 if rng.random() < 0.4 else rng.normal(0.1, 0.25) for _ in EFFECTS]
    for i in rng.choice(np.arange(GROUP['effect'].start, GROUP['effect'].stop), len(EFFECTS) // 20, replace=False):
        beta[i] = rng.uniform(0.5, 1.0) * (1 if rng.random() < 0.8 else -1)
    for part in ('item', 'pokemon', 'assist'):
        beta[GROUP[part]] = rng.normal(0, 0.1, len(PARTS[part]))
    beta[GROUP['growth']] = [0 if rng.random() < 0.7 else rng.normal(0, 0.1) for _ in EFFECTS]
    return beta


def play(matches, beta, rng, rough=0.25, scale=0.21, extra=None):
    """Plays the matches out knockout by knockout. The report's model is deliberately not quite how this works: every
    pairing of fighter, partner, stage and effect has its own luck (rough), and a team that is ahead gets further ahead."""
    luck = {}
    quirk = lambda *key: luck[key] if key in luck else luck.setdefault(key, rng.normal(0, rough))
    out = []
    for number, m in enumerate(matches):
        edge = row(m) @ beta + (0 if extra is None else extra[number])
        for f in m['fighters']:
            side = 1 if f['team'] == 0 else -1
            edge += side * quirk(f['character'], 'on', m['stage'])
            edge += side * sum(quirk(f['character'], 'beside', p['character']) for p in m['fighters'] if p['team'] == f['team'] and p is not f) / 2
            edge += side * sum(quirk(f['character'], e) for e in (effects_of(f['spirit']) if f['spirit'] else [])) / 2
        left = [sum(f.get('stocks', m['stocks']) for f in m['fighters'] if f['team'] == team) for team in (0, 1)]
        while min(left):
            lead = (left[0] - left[1]) / (spirit_runs.TEAM * m['stocks'])
            left[int(rng.random() < 1 / (1 + math.exp(-scale * edge - lead)))] -= 1
        out.append(left[0] - left[1])
    return np.array(out, float)  # the stocks the winner had left, below zero when team 1 won


def check(matches, worlds=4, **options):
    """How far the prices are from the right answers, in CPU levels, over several made-up worlds."""
    miss, inside, width, found, false, rate, percent, power, strong = [], [], [], [], [], [], [], [], []
    for world in range(worlds):
        rng = np.random.default_rng(world)
        games = [g['match'] for g in spirit_runs.make_plan(matches, world, **options)['matches']]
        beta = truth(rng)
        x, margin = np.array([row(m) for m in games]), play(games, beta, rng)
        prices = Prices(*fit_margin(x, margin), draws=1500)
        rate.append(100 / (1 + math.exp(-prices.beta[1])) - 50)
        percent.append(-prices.beta[2] / prices.beta[1] / 0.2)
        average = np.mean([spirit_weights(n, 99) * (np.arange(len(COLUMN)) < len(FIXED)) for n in MAIN], 0)
        power.append(prices.per(average, 'CPU level')[0] - beta @ average / beta[1])
        for e in PRICED:
            w = priced_weights(e)
            best, low, high = prices.per(w, 'CPU level')
            right = beta @ w / beta[1]
            miss.append(best - right)
            inside.append(low <= right <= high)
            width.append((high - low) / 2)
            if abs(right) >= 2:
                strong.append((best / right, low <= right <= high, low * high > 0))
            (found if abs(right) >= 1 else false if right == 0 else []).append(low * high > 0)
    levels = 1.96 * float(np.sqrt(np.mean(np.square(miss))))
    return {'matches': matches, 'margin': levels, 'strong price': 100 * np.mean([s[0] for s in strong]), 'strong inside': 100 * np.mean([s[1] for s in strong]),
            'strong clear': 100 * np.mean([s[2] for s in strong]), 'half width': float(np.median(width)), 'inside': 100 * np.mean(inside),
            'strong found': 100 * np.mean(found), 'false alarms': 100 * np.mean(false), 'power': 1.96 * float(np.sqrt(np.mean(np.square(power)))), 'level points': float(np.mean(rate)), 'percent ratio': float(np.mean(percent))}


def check_kinds(matches, worlds=2, gap=2.0):
    """Plants a group difference of this many CPU levels in 40 pairs. Returns the share found, the false alarms and what stands out."""
    found, false, needs = [], [], []
    for world in range(worlds):
        rng = np.random.default_rng(world)
        games = [g['match'] for g in spirit_runs.make_plan(matches, 100 + world)['matches']]
        beta, z = truth(rng), np.array([kinds_row(m)[0] for m in games])
        ends = sum(kinds_row(m)[1] for m in games)
        planted = rng.choice(np.flatnonzero(ends.min(0) >= matches / 100), 40, replace=False)
        x, margin = np.array([row(m) for m in games]), play(games, beta, rng, extra=z[:, planted].sum(1) * gap / 2 * beta[1])
        compared, best, error, far = kinds(games, x, margin)
        where = {KINDS[i] for i in planted}
        for i, pair in enumerate(compared):
            (found if pair in where else false).append(best[i] > far * error[i] if pair in where else abs(best[i]) > far * error[i])
        needs.append(far * np.median(error))
    return {'found': 100 * np.mean(found), 'false alarms a report': sum(false) / worlds, 'stands out from': float(np.mean(needs))}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('report').add_argument('folder', type=Path, nargs='?', default=spirit_runs.ROOT)
    checking = commands.add_parser('check')
    checking.add_argument('--matches', type=int, nargs='+', default=[1000, 3000])
    checking.add_argument('--worlds', type=int, default=4)
    checking.add_argument('--extras', type=int, default=spirit_runs.EXTRAS)
    checking.add_argument('--without', type=float, default=spirit_runs.WITHOUT)
    grouping = commands.add_parser('check-kinds')
    grouping.add_argument('--matches', type=int, nargs='+', required=True)
    grouping.add_argument('--worlds', type=int, default=2)
    grouping.add_argument('--gap', type=float, default=2)
    args = parser.parse_args()
    if args.command == 'check-kinds':
        for n in args.matches:
            print(n, args.gap, {k: round(float(v), 1) for k, v in check_kinds(n, args.worlds, args.gap).items()}, flush=True)
        return
    if args.command == 'report':
        return print(report(spirit_runs.played(args.folder)))
    for n in args.matches:
        r = check(n, args.worlds, extras=args.extras, without=args.without)
        print(f'{n} matches, up to {args.extras} extra traits, {args.without:.0%} without: 95% of prices within {r["margin"]:.2f} CPU levels; '
              f'right answer inside the stated range {r["inside"]:.0f}% of the time; {r["strong found"]:.0f}% of effects worth a level or more and {r["false alarms"]:.0f}% of those worth nothing are clear of zero; '
              f'power of a level 99 spirit within {r["power"]:.2f}; a level = {r["level points"]:.1f} points; percent price {r["percent ratio"]:.2f} of right; '
              f'effects worth 2 levels or more are priced at {r["strong price"]:.0f}% of right, inside the range {r["strong inside"]:.0f}%, clear of zero {r["strong clear"]:.0f}%', flush=True)


if __name__ == '__main__':
    main()
