"""Spirit tests: Ultimate matches with random spirits, to learn what each effect and each spirit level is worth.

This file plans matches and plays one. tools/control/spirit_tests.py is the switch and the program that plays on and on;
spirit_stats.py says what the matches show. Every match, for all six fighters: for each fighter a random spirit level,
CPU level and starting percent, so that spirits are priced in the same matches that show what a level and a
percent are worth. One fighter in ten has no spirit. See docs/spirit-testing.md.
"""
import json
import os
import random
import shutil
import time
from collections import Counter, defaultdict
from pathlib import Path

import batch
import folders
import spirit_data
import ultimate_catalog as catalog
import ultimate_songs
import ultimate_spirits as spirits
from ultimate_groups import SWORDS

ROOT = folders.games_folder() / 'Trait tests'  # outside the project, so every checkout shares it
TEAM, STOCKS = 3, 4
WITHOUT = 0.1  # share of fighters with no spirit
EXTRAS = 5  # most extra traits (support spirits) on one fighter: what the plugin takes
CPU_LEVELS = range(1, 10)
LOW, LOWS = 5, 3  # an owner can pay down to level 1. At most three of a match's six fighters are below 5, so every match has some that play well
PERCENTS = (10, 20, 30, 40, 50, 60)  # half the fighters start at 0. It comes back with every stock, so more would hardly be a stock
# What a fighter can give up besides a CPU level and a starting percent (docs/manager-mode.md, Payments): how much further, in percent, it
# is launched, and stocks fewer. Dealt since December 23, 2026. Half of each match's fighters have one, so there is always one without to
# compare with, and it is the least tested one that comes up.
LAUNCHED = (20, 40, 60)
FEWER = (1, 2, 3)
# Whose attacks are magic, PSI or aura, for a tenth of their damage or more, by the game's own move scripts (the source is in ultimate_attacks.py;
# Final Smashes and items left out). Pyra, Mythra and Joker have a little magic. Mewtwo's attacks are none of the three.
POWERS = {'Magic Attack ↑': ('Zelda', 'Hero', 'Rosalina & Luma', 'Sephiroth', 'Robin', 'Palutena', 'Sora', 'Peach', 'Daisy'), 'PSI Attack ↑': ('Ness', 'Lucas'), 'Aura Attack ↑': ('Lucario',)}
# Only some fighters can use these effects at all, so they are only tested on those fighters. An owner would put them
# there too. From general knowledge of the game, not from its data: check before a price is final.
FITS = {'Sword Attack ↑': SWORDS, 'Weapon Attack ↑': SWORDS, 'Weapon Attack & Move Speed ↑': SWORDS, 'Weapon Attack & Move Speed ↑↑': SWORDS,
        **POWERS, 'Weird Powers': tuple(name for names in POWERS.values() for name in names)}
BROUGHT = 2  # traits on one fighter that bring an item: of three, one fighter got only the first two (docs/ultimate-spirits.md)
ENOUGH, GROUPS_AT, PRICES_AT = 300, 750, 1500  # matches before a report says anything, sorts effects, and prices them
ITEMS_EACH = 2  # a team's own, as in an Ultimate season
ALWAYS = (0, 6)  # Assist Trophy and Poké Ball are in every match and belong to nobody
SMASH_BALL = 104  # in every match until December 23, 2026. Since then Final Smashes come from the meter (`final_smash_meter`)
POOL = tuple(i for i in catalog.ITEMS if i not in (*ALWAYS, 7, SMASH_BALL))  # no Master Ball while teams have their own Pokémon
SUMMON_NAMES = {int(n): s for n, s in json.loads(Path(__file__).with_name('ultimate_summons.json').read_text(encoding='utf8')).items() if n != '_'}
SUMMONS = {kind: tuple(n for n, s in SUMMON_NAMES.items() if s['kind'] == kind) for kind in ('pokemon', 'assist')}
# The controls (Ryan, December 23, 2026: "can we also have a control for each?"): one team in ten has each of them, whatever else it has,
# because everything of the kind is compared with it (Ryan, the same day: "sure 1 in 10"). They are the one thing not dealt by what came up
# least. "No item" takes the place of one of a team's two. Only one team in a match has the same one: on both sides it would say nothing.
CONTROL_EVERY = 10  # teams
NONE = 'none'
CONTROLS = {'item': 'No item', 'pokemon': 'No Pokémon', 'assist': 'No Assist Trophy'}


def controls(match):
    """kind -> the teams that were dealt none of it."""
    owned = Counter(match['item_owners'].values())
    return {'item': [team for team in (0, 1) if owned[team] < ITEMS_EACH], **{kind: [int(team) for team, numbers in match['summons'][kind].items() if not numbers] for kind in SUMMONS}}


# Which items make a general item effect matter. From general knowledge, not from the game's data.
BATTERING = {50, 54, 55, 58, 60, 62, 63, 64}
SHOOTING = {27, 29, 31, 33, 35, 39, 41, 43}
THROWN = {65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 78, 80, 85, 94}
KIND_NEEDS = {'food': {12}, 'hammer': {51, 52}, 'transformation': {20, 22}}
NAME_NEEDS = {'Battering Items Power ↑': BATTERING, 'Battering Items ↑': BATTERING, 'Shooting Items Power ↑': SHOOTING, 'Shooting Items ↑': SHOOTING,
              'Item Throw ↑': THROWN, 'Thrown Items ↑': THROWN}

# The negative traits in the matches. They are in the same deck as the good extra traits and come up as often (Ryan, December 23,
# 2026: "they should be added to the existing positive batch. all of them"). Named as in apps/api/src/domain/traitPoints.json.
# NEW: those of our own mod (ultimate_spirits.WEAKNESSES), only once a battle has shown them. To add some: load the build of the mod
# that has them, add its hash to PERSONAL_WORKS and their numbers here, and call new_round.
NEW = (*range(10101, 10109), *range(10201, 10207), 10211, *range(10214, 10217), *range(10301, 10311), 10312, *range(10314, 10318), *range(10401, 10403), *range(10404, 10407), *range(10601, 10614), *range(10621, 10630))
NEGATIVE = {204: 'Lead Shoes', 140: 'Slowpoke', 28: 'Lightweight', 10011: 'Bad With Elements', **{n: spirits.WEAKNESSES[n]['name'] for n in NEW}}
# What a fighter can't attack with any more. Traits are dealt without regard to each other, except that a fighter keeps one way to attack:
# without any, its match would say nothing about the others in it. The site's own rule is stricter (traitPairs.json).
ATTACKS = {'tilt', 'smash', 'air', 'special', 'grab'}
NO_USE = {10601: {'special'}, 10602: ATTACKS - {'special'}, 10604: {'air'}, 10607: {'air'}, 10608: {'smash'}, 10611: {'tilt'}, 10613: {'grab'}}
# One trait on the site, several for the game: a match holds the game's numbers, a deck and a page the site's.
SETS = {10011: (112, 94, 65), 11001: (448, 157, 295), 11002: (197, 102, 432), 11003: (118, 434, 626), 11004: (317, 473, 623), 11005: (85, 720, 777, 732)}
# Positive traits that are a set (Ryan, December 23, 2026). The game's own effects, so each part of an earlier match still counts for the whole.
BUNDLES = {11001: 'Walking Weather', 11002: 'Weatherproof', 11003: 'Weird Powers', 11004: 'Total Skeptic', 11005: 'Something Special'}
# Extra traits that went into a stronger one that same day. Not dealt any more. Matches that have them count, each as itself: another strength is another trait.
MERGED = (757, 755, 945, 154, 553, 424, 133, 491, 452, 465)
ONCE = {112: 'Flammable', 94: 'Afraid of Water', 65: 'Bad Wiring'}  # dealt one by one in rounds 6 to 8


# Traits about the Final Smash Meter, which do something only since the matches have it. The site doesn't offer them. A number is
# added here once a battle has shown that its effect works.
METER = (342, 573, 1360)  # December 23, 2026: jamming (main and extra) and the critical fast meter. 501 and 787, the plain fast one, didn't show


def offered():
    """The good traits in the matches: those the site offers, and METER."""
    return spirits.OFFERED | set(METER)


# The traits that are tested (Ryan, December 23, 2026: "Let's make them toggleable in the UI and default to a list curated by you. The ones we
# select will be the only ones tested"). The list to begin with is a file of its own, by kind and number. The first switch on the trait page
# writes the whole list to `traits-on.json` beside the rounds, in the same shape, and that one counts from then on.
ON_FILE = Path(__file__).resolve().parents[2] / 'apps/api/src/domain/traitsOn.json'
FEWEST = {'main': 20, 'other': 60}  # different effects that must stay on: no effect comes up twice in a match, and six fighters can have thirty extra and negative ones


def all_traits():
    """{kind: the numbers of every trait there is}."""
    good = {role: [n for n in sorted(offered()) if spirits.SPIRITS[n]['role'] == role] for role in ('primary', 'support')}
    return {'main': good['primary'], 'extra': good['support'] + sorted(BUNDLES), 'negative': sorted(NEGATIVE)}


def traits_on(root):
    """{kind: the numbers of the traits that are tested}."""
    try:
        kept = json.loads((Path(root) / 'traits-on.json').read_text(encoding='utf8'))
    except (OSError, ValueError):
        kept = json.loads(ON_FILE.read_text(encoding='utf8'))
    return {kind: [n for n in numbers if n in set(kept.get(kind, ()))] for kind, numbers in all_traits().items()}


def too_few(on):
    """Why a match can't be dealt with these traits, or None."""
    different = lambda kinds: len({effect_of(m) for kind in kinds for n in on[kind] for m in SETS.get(n, (n,))} - {None})  # noqa: E731
    for name, kinds, few in (('main', ('main',), FEWEST['main']), ('extra and negative', ('extra', 'negative'), FEWEST['other'])):
        if different(kinds) < few:
            return f'At least {few} {name} traits that do different things must stay on.'
    return None


# A trait whose numbers began again: the deck from which it counts (`deck` in a match's plan; 1 where there is none). Older matches
# keep counting for everything else in them. Bad With Elements: Ryan, December 23, 2026 ("set to 0"), after rounds that dealt its parts alone.
# The twelve of deck 3: since mod abf583f82574 (December 24, 2026) a computer no longer tries moves that its trait takes away, so they cost it less.
DECK = 3
AGAIN = {10011: 2, **dict.fromkeys((10104, 10402, 10601, 10602, 10603, 10604, 10606, 10607, 10608, 10610, 10611, 10613), 3)}


def as_dealt(supports):
    """A fighter's extra traits as they were dealt: a whole set is one trait."""
    out = list(supports)
    for number, whole in SETS.items():
        if set(whole) <= set(out):
            out = [number if n == whole[0] else n for n in out if n not in whole[1:]]
    return out


def needs():
    """Effect -> the items of which its team must have one. Not in it: effects that need nothing or something every match has, and traits that bring their item."""
    out = {}
    for number in sorted(offered() | set(NEGATIVE) & set(spirits.SPIRITS)):
        effect, need = effect_of(number), spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['needs']
        if effect and need == 'items':
            out[effect] = NAME_NEEDS.get(effect, BATTERING | SHOOTING | THROWN)
        elif effect and need in KIND_NEEDS:
            out[effect] = KIND_NEEDS[need]
    return out


def trait(number):
    """What Ryan sees for a spirit: its trait's name and ID, never the spirit character's name (Ryan, December 23, 2026)."""
    if number not in spirits.SPIRITS:  # from newer code than this
        return f'Unknown ({number})'
    return f"{spirits.SPIRITS[number].get('trait') or effect_of(number) or 'Attack and defense only'} ({number})"


def extra_trait(number):
    """The name of an extra trait. The spirit of a negative one can also be a main trait, with another name."""
    names = {**ONCE, **NEGATIVE, **BUNDLES}
    return f'{names[number]} ({number})' if number in names else trait(number)


ROUND = 500  # matches planned at a time. Each round is even by itself, and there is always a next one


def effect_of(number):
    """The name of a spirit's effect, or None if it has none or it can't do anything in our matches. A negative trait of our own mod
    has a number no spirit has: its effect is its name."""
    if number not in spirits.SPIRITS:
        return NEGATIVE.get(number) or BUNDLES.get(number)
    return spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['name'] if spirits.works(number, meter=True) else None


NEEDS = needs()  # until December 23, 2026, 14:50, a trait came only with the items it is about, and those in FITS mostly to such fighters: the check of a plan still has to know


def item_of(number):
    """The item a trait brings, or None."""
    return spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['needs'] if number in spirits.SPIRITS and spirits.brings(number) else None


class Least:
    """Deals like a shuffled deck: everything once, then everything again. What can't be used now stays in front for the next
    place that fits, because it is still what came up least. Ties are drawn at random, so who comes together is random.
    often: {option: how many of it the deck holds}, when that is not one."""

    def __init__(self, rng, often=None):
        self.rng, self.seen, self.often = rng, Counter(), often or {}

    def take(self, options):
        options = list(options)
        rounds = {o: self.seen[o] // self.often.get(o, 1) for o in options}
        low = min(rounds.values())
        chosen = self.rng.choice([o for o in options if rounds[o] == low])
        self.seen[chosen] += 1
        return chosen

    def pair(self, options):
        """Two different ones, the first for team 0."""
        first = self.take(options)
        both = [first, self.take([o for o in options if o != first])]
        self.rng.shuffle(both)
        return both


class Planner:
    """Every kind of thing has a deck of its own (Ryan, December 23, 2026: "We go through all of them once, then again"), and the
    counts go on from the matches in `history`. What stands in the way of an even count is in docs/spirit-testing.md."""

    def __init__(self, seed, without=None, extras=None, history=(), on=None):  # on: the traits to deal (traits_on), all of them without it
        self.rng = random.Random(seed)
        self.plain, self.extras = round(1 / (without or WITHOUT)), EXTRAS if extras is None else extras  # one fighter in so many has no traits
        self.even = {name: Least(self.rng) for name in ('fighter', 'stage', 'song', 'spirit level', 'cpu level', 'percent', 'plain', 'extras', 'main', 'extra', 'item', 'launched', 'fewer', *SUMMONS)}
        self.without = {kind: [] for kind in CONTROLS}  # the teams of the next matches that get none of it
        on = on or all_traits()
        self.main, self.extra = list(on['main']), [*on['extra'], *on['negative']]
        for match in history:
            self.count(match)

    def count(self, match):
        """Adds a match that was played to the decks."""
        seen = {name: deck.seen for name, deck in self.even.items()}
        some = lambda name, options: min(options, key=lambda o: seen[name][o])  # noqa: E731
        seen['stage'][match['stage']] += 1
        if match.get('song'):
            seen['song'][int(match['song'])] += 1
        for f in match['fighters']:
            seen['fighter'][f['character']] += 1
            seen['percent'][PERCENTS.index(f['start_percent']) if f['start_percent'] else some('percent', range(len(PERCENTS), 2 * len(PERCENTS)))] += 1
            if 'launched' in f:  # matches from before these three were dealt say nothing about them
                seen['cpu level'][f['level']] += 1
                seen['launched'][f['launched']] += 1
                seen['fewer'][match['stocks'] - f.get('stocks', match['stocks'])] += 1
            seen['plain'][some('plain', range(1, self.plain)) if f['spirit'] else 0] += 1
            if f['spirit']:
                if f['spirit'].get('no_main_effect') != 'then':  # those still need their full number of matches
                    seen['main'][f['spirit']['id']] += 1
                seen['spirit level'][f['spirit']['level']] += 1
                extras, out = as_dealt(f['spirit']['supports']), f['spirit'].get('left_out', ())
                seen['extras'][len(extras)] += 1
                seen['extra'].update(n for n in extras if n not in out and not set(SETS.get(n, ())) & set(out))
        seen['item'].update(int(i) for i in match['item_owners'])
        for kind in SUMMONS:
            seen[kind].update(n for numbers in match['summons'][kind].values() for n in numbers)

    def control(self, kind):
        """The team that gets none of it in this match, or None: in every ten matches once red and once blue, in which of them is drawn."""
        if not self.without[kind]:
            self.without[kind] = [0, 1] + [None] * (CONTROL_EVERY - 2)
            self.rng.shuffle(self.without[kind])
        return self.without[kind].pop()

    def traits(self, rows):
        """Deals the traits to one match's fighters. Any trait goes to any fighter, whatever its team has (Ryan, December 23, 2026: "traits
        should be completely independent from anything else"). No effect comes up twice in a match: on both teams it would cancel
        out. A trait that gives an item gives it on top of the team's own, and the item may be one that a team owns."""
        used, carried, gone = set(), Counter(), defaultdict(set)

        def works(number, i):
            return not used & effects(number) and not (item_of(number) is not None and carried[i] >= BROUGHT) and not ATTACKS <= gone[i] | NO_USE.get(number, set())

        def effects(number):
            return {effect_of(n) for n in SETS.get(number, (number,))} - {None}

        def deal(deck, options, i):
            number = self.even[deck].take([n for n in options if works(n, i)])
            used.update(effects(number))
            carried[i] += item_of(number) is not None
            gone[i] |= NO_USE.get(number, set())
            return number

        order = [i for i in self.rng.sample(range(len(rows)), len(rows)) if self.even['plain'].take(range(self.plain))]  # so neither side gets the first choice
        for i in order:
            rows[i]['spirit'] = {'id': deal('main', self.main, i), 'level': None, 'supports': []}
        wanted = {i: self.even['extras'].take(range(self.extras + 1)) for i in order}
        for turn in range(self.extras):
            for i in order:
                if turn < wanted[i]:
                    number = deal('extra', self.extra, i)
                    rows[i]['spirit']['supports'] += SETS.get(number, (number,))

    def match(self):
        fighters = []
        while len(fighters) < 2 * TEAM:
            fighters.append(self.even['fighter'].take([c for c in catalog.FIGHTERS if c not in fighters]))
        self.rng.shuffle(fighters)
        some = lambda: self.rng.sample(range(2 * TEAM), TEAM)  # noqa: E731 - half of the fighters
        launched, fewer, levels = {i: self.even['launched'].take(LAUNCHED) for i in some()}, {i: self.even['fewer'].take(FEWER) for i in some()}, {}
        for i in self.rng.sample(range(2 * TEAM), 2 * TEAM):  # so no team gets the low levels
            levels[i] = self.even['cpu level'].take([n for n in CPU_LEVELS if n >= LOW or sum(level < LOW for level in levels.values()) < LOWS])
        rows = []
        for i, character in enumerate(fighters):
            percent = self.even['percent'].take(range(2 * len(PERCENTS)))
            rows.append({'character': character, 'team': i // TEAM, 'level': levels[i], 'handicap': 5,
                         'start_percent': PERCENTS[percent] if percent < len(PERCENTS) else 0, 'spirit': None,
                         'launched': launched.get(i, 0)})
            if fewer.get(i):
                rows[-1]['stocks'] = STOCKS - fewer[i]
        self.traits(rows)
        for row in rows:
            if row['spirit']:
                row['spirit']['level'] = self.even['spirit level'].take(range(1, 100))
        # Dealt as an Ultimate season deals them (apps/api/src/services/season.ts): two items, one Pokémon and one Assist Trophy
        # character for each team, none shared. Everyone gets Poké Balls and Assist Trophies.
        owners, none = {}, {kind: self.control(kind) for kind in CONTROLS}
        for team in self.rng.sample((0, 1), 2):
            for _ in range(ITEMS_EACH - (team == none['item'])):
                owners[self.even['item'].take([i for i in POOL if i not in owners])] = team
        items = sorted([*owners, *ALWAYS])  # a trophy that leaves items comes only when they are all on this list
        summons = {kind: [n for n in numbers if catalog.can_come(n, items)] for kind, numbers in SUMMONS.items()}
        picks = {kind: self.even[kind].pair(numbers) if none[kind] is None else [NONE if team == none[kind] else self.even[kind].take(numbers) for team in (0, 1)] for kind, numbers in summons.items()}
        stage = self.even['stage'].take(dict(catalog.STAGES))
        return {'deck': DECK, 'fighters': rows, 'spirits': True, 'stage': stage, 'song': self.even['song'].take(song for song, _, _ in ultimate_songs.SONGS[stage]),
                'stocks': STOCKS, 'minutes': 8, 'team_attack': True, 'final_smash_meter': True, 'items': items, 'season_items': sorted([*POOL, *ALWAYS]),
                'item_owners': {str(i): owners[i] for i in sorted(owners)},
                'summons': {kind: {'0': [a] * (a != NONE), '1': [b] * (b != NONE)} for kind, (a, b) in picks.items()},
                'summons_spare': {kind: [n for n in numbers if n not in picks[kind]] for kind, numbers in summons.items()},
                'item_frequency': 'medium', 'seed': self.rng.getrandbits(32)}


def make_plan(matches, seed, **options):
    planner = Planner(seed, **options)
    return {'game': 'ultimate', 'seed': seed, 'matches': [{'id': i, 'match': planner.match()} for i in range(matches)]}


def rounds(root):
    """The folders of matches, oldest first."""
    return sorted(Path(root).glob('round-*'), key=lambda folder: int(folder.name[6:]))


def results(folder):
    return {r['id']: r for r in batch.read_results(Path(folder) / 'results.jsonl')}


def planned_with(folder):
    """The traits that a round was dealt from, or None for one from before there was a list."""
    return json.loads((Path(folder) / 'plan.json').read_text()).get('on')


def planned(folder):
    return json.loads((Path(folder) / 'plan.json').read_text())['matches']


def end_round(root, why):
    """The next match comes from a new round, planned from what was really played. The rest of this round is left out. A match
    being played now still counts for it."""
    folders = rounds(root)
    if folders and not (folders[-1] / 'ended.txt').exists():
        (folders[-1] / 'ended.txt').write_text(f'{time.strftime("%Y-%m-%d %H:%M:%S")} {why}\n', encoding='utf8')


def next_match(root, matches=ROUND, tries=5):
    """(folder, match) of the first planned match without a result. Plans the next round when there is none, and when the traits that
    are on have changed since the last one was planned."""
    folders, on = rounds(root), traits_on(root)
    if folders and planned_with(folders[-1]) != on:
        end_round(root, 'other traits are on')
    if folders and not (folders[-1] / 'ended.txt').exists():
        done = results(folders[-1])
        for game in planned(folders[-1]):
            if game['id'] not in done:
                return folders[-1], game
    number = len(folders) + 1
    folder = Path(root) / f'round-{number}'
    before = [as_played(match, result) for match, result in played(root)]
    import spirit_stats
    for turn in range(tries):  # a good plan fails the check now and then by chance: another draw, before the run stands still for it
        plan = make_plan(matches, number + 1000 * turn, history=before, on=on)
        wrong = spirit_stats.check_independence(before + [g['match'] for g in plan['matches']])
        if not wrong:
            break
    if wrong:
        raise ValueError(f'The next round is not random enough, so it was not started: {"; ".join(wrong[:3])}')
    draft = Path(root) / 'plan.tmp'
    draft.write_text(json.dumps({**plan, 'on': on}))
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


def fair(result):
    """Whether every fighter got the starting percent it was dealt. Before the mod gave it on the frame a battle begins, half of
    them went without on their first stock (found December 23, 2026). Those matches stay on the page but set no prices."""
    if (result.get('build') or {}).get('plugin') is None:  # not from the game: a test's
        return True
    return result.get('began') is not None and not result.get('began_wrong')


# Builds of our mod (the first 12 characters of the hash) proven in a battle to give main traits their `personal_` effects. Every
# build before wrote them where the game skips them (found December 23, 2026). One that isn't here counts as without them, so a
# new build has to be added when it is loaded.
PERSONAL_WORKS = ('0f9731e6979b', '5834587ec666', 'f1654df693ff', '1a9438abb072', 'abf583f82574')
NEVER_WORKS = ('personal_default_damage_up', 'personal_dark_slayer', 'personal_light_slayer')  # with any build (docs/ultimate-spirits.md)


def about_final_smashes(number):
    return number in spirits.SPIRITS and spirits.EFFECTS[spirits.SPIRITS[number]['effect']]['needs'] == 'smash-ball'


def main_effect_skipped(spirit, result, match):
    """Whether a fighter's main trait gave only its attack, defense and type in that match: 'never' if it can't do more in any,
    'then' if a build that works would have, or None. Traits about Final Smashes begin again with the meter, whose Final Smashes are
    weaker and come more often: with Smash Balls they count as 'then'."""
    if spirit and about_final_smashes(spirit['id']) and not match.get('final_smash_meter'):
        return 'then'
    effect = (spirits.SPIRITS[spirit['id']]['effect'] or '') if spirit else ''
    plugin = (result.get('build') or {}).get('plugin')  # none: not from the game, a test's
    if plugin is None or not effect.startswith('personal_'):
        return None
    return 'never' if effect in NEVER_WORKS else 'then' if plugin[:12] not in PERSONAL_WORKS else None


def as_played(match, result):
    """The match as the game played it: a main trait's effect that the mod's build left out is marked, for the statistics,
    and so are the extra traits about Final Smashes from when those came from Smash Balls, and those that began again (`left_out`)."""
    def marks(spirit):
        out = {'no_main_effect': why} if (why := main_effect_skipped(spirit, result, match)) else {}
        before = {n for number, deck in AGAIN.items() if match.get('deck', 1) < deck for n in (number, *SETS.get(number, ()))}
        if spirit and (old := [n for n in spirit['supports'] if n in before or about_final_smashes(n) and not match.get('final_smash_meter')]):
            out['left_out'] = old
        return out
    more = [marks(f.get('spirit')) for f in match['fighters']]
    if not any(more):
        return match
    return {**match, 'fighters': [{**f, 'spirit': {**f['spirit'], **new}} if new else f for f, new in zip(match['fighters'], more)]}


def play(adapter, match, folder):
    """Plays one match. Returns everything the runner read about it. Raises GameFailed if it can't be counted."""
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    adapter.setup_match(match, folder)
    recording = adapter.wait_for_end()
    stats, wrong = adapter.extract_stats(recording), adapter.verify(recording, match)
    # The check for items off the list is new (December 23, 2026): here such a match counts and is marked, which shows whether it is right.
    unlisted = [w for w in wrong if 'was not on the list' in w]
    # Wrong percents get this far only when the run was told to go on with them. from_trace keeps them, and fair() sees them.
    worse = [w for w in wrong if w not in unlisted and not w.startswith('as the battle began, ')]
    if worse:
        raise batch.GameFailed(f'Wrong settings: {worse}')
    left = [sum(line['stocks_remaining'] for line in stats['lines'] if line['teamId'] == team) for team in (0, 1)]
    return {**({'unlisted': unlisted} if unlisted else {}), 'winner': stats['winnerTeam'], 'stocksLeft': left, 'reason': stats['endReason'], 'frames': stats.get('durationFrames'),
            'lines': stats['lines'], 'events': stats.get('events', []), **spirit_data.from_trace(recording, stats.get('events', []))}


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
