"""The trait tests page: the match under way, the newest results and plain averages from the first match on (Ryan, December 23, 2026).

  .runner-venv/Scripts/pythonw.exe tools/control/trait_page.py               opens http://localhost:3471, starting the page if needed
  .runner-venv/Scripts/pythonw.exe tools/control/trait_page.py --no-browser  only starts it

For this PC only. It changes one thing: the switch, on or off. While the switch is on it also starts the worker again if that died.
"""

import ctypes
import datetime
import hashlib
import ipaddress
import json
import os
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser
from collections import Counter, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import spirit_tests as tests  # puts tools/runner on the path
import nightly
import spirit_data
import spirit_runs
import numpy as np
import spirit_finals
import spirit_points
import spirit_stats
import spirit_weeding
import trait_tips
import ultimate_catalog as catalog
import pythoncom
import win32com.client
import win32process

PORT = 3471
NEWEST = 25
ONE = {'Traits': 'Trait', 'Fighters': 'Fighter', 'Items': 'Item', 'Assist Trophies': 'Assist Trophy', 'Stages': 'Stage'}
STAGES = dict(catalog.STAGES)


def setup(match):
    """A planned match as the page shows it."""
    fighters = [{'name': catalog.FIGHTERS[f['character']], 'team': f['team'], 'cpu': f['level'], 'level': f['spirit'] and f['spirit']['level'], 'start': f['start_percent'],
                 'launched': f.get('launched', 0), 'stocks': f.get('stocks'),
                 'traits': [spirit_runs.trait(f['spirit']['id']), *map(spirit_runs.extra_trait, spirit_runs.as_dealt(f['spirit']['supports']))] if f['spirit'] else []} for f in match['fighters']]
    return {'stage': STAGES[match['stage']], 'fighters': fighters}


def sums():
    return dict.fromkeys(('could', 'count', 'won', 'dealt', 'taken', 'kos', 'falls', 'place', 'results', 'by', 'square', *EXTRA), 0)  # results: teams, by: the stocks they won by, square: the same squared


EXTRA = ('assists', 'sds', 'partner_kos', 'partner_damage', 'healed', 'spikes', 'item_kos', 'last', 'shutouts', 'comebacks', 'items', 'alive',
         'out_at', 'outs', 'takes_at', 'takes', 'side', 'top', 'bottom', 'first_ko', 'first_fall',
         'metered', 'finals', 'final_dealt', 'final_partners', 'final_kos', 'filled')
PAID = ('CPU level', 'Starting percent', 'Launched further', 'Stocks')
over = lambda a, b, digits=0, times=1: lambda r: round(times * r[a] / r[b], digits) if r[b] else None  # noqa: E731
OF_A_TEAM = ('Items', 'Pokémon', 'Assist Trophies')  # dealt to a team: everything in their rows is the team's
ONCE_A_TEAM = ('count', 'metered', 'filled', 'won', 'last', 'shutouts', 'comebacks', 'first_ko', 'first_fall')
each = lambda key, digits=2: over(key, 'count', digits)  # noqa: E731
percent = lambda key, of='count': over(key, of, 0, 100)  # noqa: E731
MORE = {'Damage a minute': over('dealt', 'alive', 0, 60), 'Seconds a stock': over('alive', 'falls'), 'Knockouts a fall': over('kos', 'falls', 2),
        'Falls at %': over('out_at', 'outs'), 'Knocks out at %': over('takes_at', 'takes'), 'Assists': each('assists'), 'First knockout %': percent('first_ko'),
        'First to fall %': percent('first_fall'), 'Self-destructs': each('sds'), 'Partners knocked out': each('partner_kos'), 'Damage to partners': each('partner_damage', 1),
        'Healed': each('healed', 1), 'Items taken': each('items', 1), 'Item knockouts': each('item_kos'), 'Spikes': each('spikes'), 'Falls at the sides %': percent('side', 'outs'),
        'Falls at the top %': percent('top', 'outs'), 'Falls at the bottom %': percent('bottom', 'outs'), 'Last standing %': percent('last'), 'Shutouts %': percent('shutouts'), 'Comebacks %': percent('comebacks'),
        # Only matches with the Final Smash Meter count here.
        'Final Smashes': over('finals', 'metered', 2), 'Damage a Final Smash': over('final_dealt', 'finals'), 'To partners': over('final_partners', 'finals'),
        'Knockouts a Final Smash': over('final_kos', 'finals', 2), 'Meter filled %': over('filled', 'metered', 0, 100)}


def extras(match, result):
    """What the further columns add up, for each fighter."""
    lines, events, length = result['lines'], result.get('events') or [], (result.get('frames') or 0) / 60
    healed, out = result.get('healed') or [0] * len(lines), []
    smashes = spirit_finals.each(match, result, result.get('smashes'))
    knocked = [e for e in events if e['killer'] is not None and not e['teamKill'] and not e['sd']]
    for i, line in enumerate(lines):
        fell, took = [e for e in events if e['victim'] == i], [e for e in knocked if e['killer'] == i]
        out.append({**{key: line.get(name) or 0 for key, name in (('assists', 'ko_assists'), ('sds', 'sds'), ('partner_kos', 'team_kills'), ('partner_damage', 'damage_to_partner'),
                    ('spikes', 'spike_kos'), ('item_kos', 'item_kos'), ('last', 'last_standing'), ('shutouts', 'shutout'), ('comebacks', 'comeback'))},
                    'healed': healed[i], 'items': sum(who == i for _, who, _ in result.get('pickups') or []),
                    # The short wait for a partner's stock counts as time in play.
                    'alive': fell[-1]['frame'] / 60 if fell and not line['stocks_remaining'] else length,
                    'out_at': sum(e['percent'] for e in fell), 'outs': len(fell), 'takes_at': sum(e['percent'] for e in took), 'takes': len(took),
                    'side': sum(e['blastZone'] in ('left', 'right', 'side') for e in fell), 'top': sum(e['blastZone'] in ('top', 'star') for e in fell), 'bottom': sum(e['blastZone'] == 'bottom' for e in fell),
                    'first_ko': bool(knocked) and knocked[0]['killer'] == i, 'first_fall': bool(events) and events[0]['victim'] == i,
                    'metered': bool(smashes), 'filled': bool(smashes) and smashes[i]['full'] is not None, **{key: smashes[i][key] if smashes else 0 for key in ('finals', 'final_dealt', 'final_partners', 'final_kos')}})
    return out


def places(lines, stocks):
    """Each fighter's place in the match, 1 to 6: by stocks taken from opponents less those it and its partners lost to it, then by stocks
    left of those it began with. Fighters who are even share their places: damage doesn't settle it (Ryan, December 23, 2026)."""
    key = [(line['kos'] - line['stocks_lost'] - (line.get('team_kills') or 0), line['stocks_remaining'] - had) for line, had in zip(lines, stocks)]
    return {i: 1 + sum(other > own for other in key) + (key.count(own) - 1) / 2 for i, own in enumerate(key)}


def works(number):
    """Whether a trait can do more in our matches than give attack and defense."""
    return number in spirit_runs.BUNDLES or number in spirit_runs.spirits.SPIRITS and bool(spirit_runs.effect_of(number)) and spirit_runs.spirits.SPIRITS[number]['effect'] not in spirit_runs.NEVER_WORKS


GONE = 'Not on offer now'


def deck(number):
    """Main and extra traits are dealt apart. A few early matches had traits that are no longer on offer."""
    if number in WITHOUT:
        return 'Control'
    return 'Extra' if number in spirit_runs.BUNDLES else GONE if number not in spirit_runs.offered() else 'Main' if spirit_runs.spirits.SPIRITS[number]['role'] == 'primary' else 'Extra'


TABLE = {'item': 'Items', 'pokemon': 'Pokémon', 'assist': 'Assist Trophies'}
# The controls of the traits were always dealt: one fighter in ten has no trait at all, and one in six of the others a main trait only.
WITHOUT = {'No main trait': 'No extra ones either', 'No extra trait': 'A main trait only'}
# The row that the others of its table are compared with: nothing given up, or the lowest level. More in Counts.base.
BASE = {'CPU level': min(spirit_runs.CPU_LEVELS), 'Starting percent': 0, 'Launched further': 0, 'Stocks': spirit_runs.STOCKS, 'Number of traits': 0, 'Trait level': '1 to 10'}
SOME = 3  # teams a row needs before others are compared with it


class Counts:
    """Plain averages for everything that was drawn. Nothing else about the match is taken out. One match is added at a time."""
    KINDS = ('Traits', 'Fighters', 'Items', 'Pokémon', 'Assist Trophies', *PAID, 'Number of traits', 'Trait level')

    def __init__(self):
        self.rows = {kind: {} for kind in self.KINDS}
        self.whole = {'Stages': {}}
        self.skipped = Counter()  # main traits in matches where their effect didn't work yet: those have no row
        # Everything there is to deal is on the page from the start, at 0.
        for kind, names in {'Traits': [*sorted(spirit_runs.offered()), *spirit_runs.BUNDLES, *((n, 'negative') for n in spirit_runs.NEGATIVE)], 'Fighters': catalog.FIGHTERS.values(), 'Items': [catalog.ITEMS[i] for i in spirit_runs.POOL],
                            'CPU level': spirit_runs.CPU_LEVELS, 'Starting percent': (0, *spirit_runs.PERCENTS),
                            'Launched further': (0, *spirit_runs.LAUNCHED), 'Stocks': sorted(spirit_runs.STOCKS - n for n in (0, *spirit_runs.FEWER)), 'Number of traits': range(spirit_runs.EXTRAS + 2),
                            'Trait level': [f'{low} to {min(99, low + 9)}' for low in range(1, 100, 10)],
                            **{title: [spirit_runs.SUMMON_NAMES[n]['name'] for n in spirit_runs.SUMMONS[kind]] for kind, title in (('pokemon', 'Pokémon'), ('assist', 'Assist Trophies'))}}.items():
            self.rows[kind] = {name: sums() for name in names}
        for kind, name in [*((TABLE[kind], name) for kind, name in spirit_runs.CONTROLS.items()), *(('Traits', name) for name in WITHOUT)]:
            self.rows[kind][name] = sums()
        self.whole['Stages'] = {name: self.none() for name in STAGES.values()}

    @staticmethod
    def none():
        return {'count': 0, 'won': 0, 'seconds': 0, 'falls': 0, 'clock': 0}

    def add(self, match, result):
        lines, own, match = result['lines'], {}, spirit_runs.as_played(match, result)
        more = extras(match, result)
        given = paid(match)
        place = places(lines, [own[3] for own in given])
        lead = spirit_stats.lead(result)
        for item, team in match['item_owners'].items():
            own.setdefault(team, []).append(('Items', catalog.ITEMS.get(int(item), item)))
        for kind, teams in spirit_runs.controls(match).items():
            for team in teams:
                own.setdefault(team, []).append((TABLE[kind], spirit_runs.CONTROLS[kind]))
        for kind, title in (('pokemon', 'Pokémon'), ('assist', 'Assist Trophies')):
            for team, numbers in match['summons'][kind].items():
                own.setdefault(int(team), []).extend((title, spirit_runs.SUMMON_NAMES[n]['name']) for n in numbers)
        mine = [{'count': 1, 'won': result['winner'] == f['team'], 'dealt': line['damage_dealt'], 'taken': line['damage_taken'], 'kos': line['kos'], 'falls': line['stocks_lost'], 'place': place[i], **more[i]} for i, (f, line) in enumerate(zip(match['fighters'], lines))]
        shared = defaultdict(set)
        for i, f in enumerate(match['fighters']):
            ids = [f['spirit']['id'], *spirit_runs.as_dealt(f['spirit']['supports'])] if f['spirit'] else []
            # An extra trait has a row of its own beside the main one with the same number. A part of a set is not the set.
            out = {*f['spirit'].get('left_out', ())} if f['spirit'] else ()
            traits = [(n, 'negative') if n in spirit_runs.NEGATIVE else n for n in ids[1:] if n not in out and not out & {*spirit_runs.SETS.get(n, ())}]
            low = (f['spirit']['level'] - 1) // 10 * 10 + 1 if f['spirit'] else None
            skipped = spirit_runs.main_effect_skipped(f['spirit'], result, match) == 'then'  # no row: it would not show what the trait does. The match and its report keep it
            self.skipped.update(ids[:1] if skipped else ())
            for kind, name in [('Fighters', catalog.FIGHTERS[f['character']]), *zip(PAID, given[i]), ('Number of traits', len(ids)),
                               *(('Traits', n) for n in [*([] if skipped else ids[:1]), *traits, *(['No main trait'] if not ids else ['No extra trait'] if len(ids) == 1 else [])]), *([('Trait level', f'{low} to {min(99, low + 9)}')] if low else [])]:
                row = self.rows[kind].setdefault(name, sums())
                shared[kind, name].add(f['team'])
                for key, value in mine[i].items():
                    row[key] += value
                row['could'] += kind == 'Traits' and not isinstance(name, str) and could(match, f, name[0] if isinstance(name, tuple) else name)
        for (kind, name), sides in shared.items():
            won_by(self.rows[kind][name], [lead if side == 0 else -lead for side in sides])
        for side, things in own.items():
            members = [mine[i] for i, f in enumerate(match['fighters']) if f['team'] == side]
            whole = {key: sum(m[key] for m in members) for key in members[0]}
            whole.update({key: max(m[key] for m in members) for key in ONCE_A_TEAM}, place=whole['place'] / len(members))
            for kind, name in things:
                row = self.rows[kind].setdefault(name, sums())
                for key, value in whole.items():
                    row[key] += value
                won_by(row, [lead if side == 0 else -lead])
        for kind, name in (('Stages', STAGES[match['stage']]),):
            row = self.whole[kind].setdefault(name, self.none())
            for key, value in (('count', 1), ('won', result['winner'] == 0), ('seconds', (result.get('frames') or 0) / 60), ('falls', sum(line['stocks_lost'] for line in lines)), ('clock', result['reason'] == 'time')):
                row[key] += value

    @staticmethod
    def share(row):
        alone = row.get('results') or row['count']  # teammates share one result, so they are one observation
        rate = spirit_runs.batch.wilson(row['won'] / row['count'] * alone, alone)
        return [round(rate[k]) for k in ('points', 'low', 'high')]

    def tables(self):
        """Each table: its columns, then its rows as plain values. A team's items, Pokémon and Assist Trophy count once for the team, with what its three fighters did together."""
        out = {}
        for kind, rows in self.rows.items():
            if kind == 'Traits':  # one that is no longer dealt has no row (Ryan, December 23, 2026: "delete not dealt ones"). Dealt again, its row is back with all it had
                rows = {n: r for n, r in rows.items() if isinstance(n, (tuple, str)) or deck(n) != GONE}
            named = [(n, 'Control') if n in WITHOUT else (spirit_runs.extra_trait(n[0]), 'Negative') if isinstance(n, tuple) and n[1] == 'negative'
                     else (spirit_runs.extra_trait(n) if n in spirit_runs.BUNDLES else spirit_runs.trait(n), deck(n))
                     for n in rows] if kind == 'Traits' else [(n,) for n in rows]
            bases = {n: self.base(kind, n, rows) for n in rows}
            out[kind] = {'columns': [ONE.get(kind, kind), trait_tips.GAINED, trait_tips.GAINED_RANGE, *(['Deck'] if kind == 'Traits' else []), 'Teams' if kind in OF_A_TEAM else 'Fighters', 'Won %', 'Could be', trait_tips.WON_BY, 'Damage a minute', 'Damage dealt', 'Damage taken', 'Knockouts', 'Falls', 'Place', *(name for name in MORE if name != 'Damage a minute')],
                         # Damage in all mostly says how long a fighter lived, so it is out of sight (Ryan, December 23, 2026). So are others, to stay a table on a computer.
                         'more': ['Damage dealt', 'Damage taken', *(['Knockouts', 'Falls', 'Place'] if kind == 'Traits' or kind in OF_A_TEAM else []), *(name for name in MORE if name != 'Damage a minute')],
                         'sort': 1, 'base': [against(f'{kind} {n}' if kind in BASE else n, rows[n]) for n in dict.fromkeys(bases.values()) if n is not None], **({'needs': needs(rows, self.skipped)} if kind == 'Traits' else {}),
                         'rows': [[name[0], *gained(r, rows.get(bases[n]), n == bases[n]), *name[1:], r['count'], *self.shown(r), round(r['by'] / r['results'], 2) if r['results'] else None, MORE['Damage a minute'](r), *(round(r[k] / r['count'], 1 if k in ('dealt', 'taken') else 2) if r['count'] else None for k in ('dealt', 'taken', 'kos', 'falls', 'place')),
                                   *(value(r) for name, value in MORE.items() if name != 'Damage a minute')]
                                  for name, (n, r) in zip(named, rows.items())]}
        for kind, rows in self.whole.items():
            out[kind] = {'columns': [ONE.get(kind, kind), 'Matches', 'Red won %', 'Could be', 'Seconds of play', 'Stocks lost', 'By the clock %'],
                         'rows': [[name, r['count'], *self.shown(r), *((round(r['seconds'] / r['count']), round(r['falls'] / r['count'], 1), round(100 * r['clock'] / r['count'])) if r['count'] else (None,) * 3)] for name, r in rows.items()]}
        return out

    @staticmethod
    def base(kind, name, rows):
        """The row that this one is compared with (Ryan, December 23, 2026: "ALWAYS just compare to the BASE CASE or the LOWEST VALUE IN THE
        SET"), or None until one came up in SOME matches."""
        if kind in OF_A_TEAM:
            found = spirit_runs.CONTROLS[next(k for k, title in TABLE.items() if title == kind)]
        elif kind == 'Traits':
            found = name if name in WITHOUT else 'No extra trait' if isinstance(name, tuple) or deck(name) == 'Extra' else 'No main trait'
        elif kind == 'Fighters':  # there is no fighter "without", so the one whose teams did worst
            found = min((n for n, r in rows.items() if r['results'] >= SOME), key=lambda n: rows[n]['by'] / rows[n]['results'], default=None)
        else:
            found = BASE[kind]
        return found if found is not None and rows[found]['results'] >= SOME else None

    def shown(self, row):
        if not row['count']:
            return None, None
        points, low, high = self.share(row)
        return points, f'{low} to {high}'


def paid(match):
    """What each fighter gave up, in the order of PAID."""
    return [(f['level'], f['start_percent'], f.get('launched', 0), f.get('stocks', match['stocks'])) for f in match['fighters']]


VALUES = ('Trait', trait_tips.GAINED, trait_tips.GAINED_RANGE, 'Points now', 'Could be', 'Won %', 'Last match', 'Since opened', 'Began at', 'How sure', 'Fighters')


def about():
    """{tab: {a row's name: what the site says about it}}. The tabs Values and Downsides have the names of Traits. Controls and payments are in trait_tips.WORDS."""
    kinds = {'Items': ('item', catalog.ITEMS.values()), 'Stages': ('stage', STAGES.values()),
             **{TABLE[kind]: (kind, [spirit_runs.SUMMON_NAMES[n]['name'] for n in spirit_runs.SUMMONS[kind]]) for kind in spirit_runs.SUMMONS}}
    out = {tab: {name: trait_tips.thing(kind, name) for name in names} for tab, (kind, names) in kinds.items()}
    same = defaultdict(list)
    for n in sorted(spirit_runs.offered()):
        if spirit_runs.spirits.SPIRITS[n]['role'] == 'support':
            same[spirit_runs.effect_of(n)].append(spirit_runs.spirits.SPIRITS[n]['trait'])

    def tip(n, plain, ours=False):  # ours: a negative trait or a bundle
        spirit, parts = spirit_runs.spirits.SPIRITS.get(n), spirit_stats.GAME_HAS.get(n, (n,)) if ours else (n,)
        return trait_tips.trait(spirit_points.ON_SITE.get(n, n) if ours else n, None if ours or not spirit else spirit['effect'], plain, [e for e in map(spirit_runs.effect_of, parts) if e],
                                [(spirit_runs.spirits.SPIRITS[p]['trait'], spirit_runs.spirits.SPIRITS[p]['effect']) for p in parts] if n in spirit_runs.BUNDLES else (),
                                spirit_runs.spirits.stats(n, spirit_stats.MIDDLE) if spirit and spirit['role'] == 'primary' and not ours else None, same)

    out['Traits'] = {spirit_runs.trait(n): tip(n, spirit['trait']) for n, spirit in spirit_runs.spirits.SPIRITS.items() if 'trait' in spirit}
    out['Traits'].update({spirit_runs.extra_trait(n): tip(n, name, True) for n, name in (*spirit_runs.NEGATIVE.items(), *spirit_runs.BUNDLES.items())})
    # The page's own rows name a negative trait without its number in the tab Downsides.
    out['Traits'].update({name: tip(n, name, True) for n, name in spirit_runs.NEGATIVE.items()})
    return {tab: {name: tip for name, tip in names.items() if tip} for tab, names in out.items()}


ABOUT = about()
PICTURES = {tip['art'] for names in ABOUT.values() for tip in names.values() if 'art' in tip}


def in_words(low, high):
    """A range of points as an owner meets them: what a trait costs (above 0, it helps its fighter) or gives (below 0, it hurts)."""
    low, high = round(low, 1) + 0.0, round(high, 1) + 0.0
    return f'Gives {-high + 0.0} to {-low + 0.0}' if high <= 0 else f'Costs {low} to {high}' if low >= 0 else f'Gives {-low} to costs {high}'


def values(points, before, times, won=None, raw=None):
    """The table of what every trait and payment is worth (Ryan, December 23, 2026). Every number of points is above 0 where it helps the
    fighter and so costs, below 0 where it hurts and so gives; the page puts the word to it. A value may cross 0. Once the whole of what it
    could be lies beyond 0, the trait changes sides; a payment never costs. before: the points without the newest match, times: {key: fighters
    who had it}, won: {key: % of them who won}, raw: {a name: [stocks gained, their range]} from the other tabs. The points come from a
    calculation that takes the other things in a match into account, so the two differ."""
    rows, negative = [], []
    for key, row in points.items():
        gives = row['kind'] in ('negative', 'payment')
        helps = lambda v: min(-v, 0) if row['kind'] == 'payment' else -v if gives else v  # noqa: B023, E731
        now, began, was = (helps(v) for v in (row['exact'], row['start'], (before or {}).get(key, row)['exact']))
        name = key if isinstance(key, str) else spirit_runs.extra_trait(OUR_NUMBER.get(key, key)) if key in OUR_NUMBER or key in spirit_runs.BUNDLES else spirit_runs.trait(key)
        text = ', changed sides' if row['turned'] else '' if round(row['exact'], 1) >= 0 else ', may help' if gives else ', may hurt'
        ends = sorted(helps(row['exact'] + k * 1.96 * row['error']) for k in (-1, 1))
        if gives != row['turned']:
            negative.append(name)
        rows.append([name, *(raw or {}).get(name, (None, None)), round(now, 1) + 0.0, in_words(*ends), (won or {}).get(key), round(now - was, 2) + 0.0, None, round(began, 1) + 0.0, f"{row['known']:.0%} measured{text}", times.get(key, 0)])
    return {'columns': list(VALUES), 'negative': negative, 'words': ['Points now', 'Began at'], 'moves': ['Last match', 'Since opened'], 'sort': 1, 'rows': rows}


OUR_NUMBER = {spirit_points.ON_SITE.get(n, n): n for n in spirit_runs.NEGATIVE}  # a negative trait's number on the site -> in the matches


def switches():
    """{a row's name: (kind, number)} of every trait. The tab Downsides has a negative trait without its number."""
    traits = spirit_runs.all_traits()
    out = {**{spirit_runs.trait(n): ('main', n) for n in traits['main']}, **{(spirit_runs.extra_trait if n in spirit_runs.BUNDLES else spirit_runs.trait)(n): ('extra', n) for n in traits['extra']}}
    return {**out, **{name: ('negative', n) for n in traits['negative'] for name in (spirit_runs.extra_trait(n), spirit_runs.NEGATIVE[n])}}


SWITCHES = switches()
NAMES = {(kind, number): name for name, (kind, number) in SWITCHES.items()}


def balance_text(found):
    """The one line about whether the points balance."""
    line = f'{spirit_points.A_STOCK} points are one stock at the end of a match. A trait that costs points helps its fighter, one that gives points hurts it. A main trait at 0 is worth as much as the one that began weakest.'
    return line if not found else line + ' Teams that the points put one stock ahead ended {:.1f} ahead ({:.1f} to {:.1f}). 1 means the points balance.'.format(*found)


PLAIN = ('Won %', 'Damage dealt', 'Damage taken', 'Falls')


def only_main(f):
    return bool(f.get('spirit')) and not f['spirit']['supports']


def with_and_without(games):
    """name of a downside -> (the averages of PLAIN, each for fighters with it and then for its base case, the row of teams with it, the one
    of the base case). The base case has none of it: nothing given up, which is level 9 for a CPU level, and for a negative trait a main trait only."""
    out = {}
    for name, has in spirit_stats.gives_up().items():
        negative, sums, teams = name in spirit_runs.NEGATIVE.values(), np.zeros((2, 1 + len(PLAIN))), (sums_of_teams(), sums_of_teams())
        for match, result in games:
            sides, lead = (set(), set()), spirit_stats.lead(result)
            for f, line in zip(match['fighters'], result['lines']):
                given = has(f)
                if given is None or not given and negative and not only_main(f):
                    continue
                sums[int(not given)] += (1, 100 * (result['winner'] == f['team']), line['damage_dealt'], line['damage_taken'], line['stocks_lost'])
                sides[int(not given)].add(f['team'])
            for row, own in zip(teams, sides):
                won_by(row, [lead if side == 0 else -lead for side in own])
        out[name] = [round(float(s[k + 1] / s[0]), 2 if k == 3 else 0) if s[0] else None for k in range(len(PLAIN)) for s in sums], *teams
    return out


def sums_of_teams():
    return {'results': 0, 'by': 0, 'square': 0}


def won_by(row, leads):
    """Adds teams to a row: the stocks each won by, below 0 if it lost."""
    row['results'] += len(leads)
    row['by'] += sum(leads)
    row['square'] += sum(lead ** 2 for lead in leads)


def gained(row, base, same=False):
    """(stocks its teams won by, less the same of its base case, 'low to high'). Nothing else is taken out (Ryan, December 23, 2026: "just using
    the raw value. they'll even out eventually"). The range is there once both have SOME teams."""
    if not row['results'] or not base or base['results'] < SOME:
        return None, None
    if same:
        return 0.0, None
    n, value = (row['results'], base['results']), row['by'] / row['results'] - base['by'] / base['results']
    if min(n) < SOME:
        return round(value, 2) + 0.0, None
    error = sum(max(0, r['square'] / k - (r['by'] / k) ** 2) / (k - 1) for r, k in zip((row, base), n)) ** 0.5
    low, high = (round(value + k * 1.96 * error, 1) + 0.0 for k in (-1, 1))
    return round(value, 2) + 0.0, f'{low} to {high}'


def against(name, row):
    """What others are compared with, in words, with its own average."""
    value = round(row['by'] / row['results'], 1) + 0.0
    return f"Compared with {name}: {'won' if value > 0 else 'lost' if value < 0 else 'came out even'}{f' by {abs(value)}' if value else ''}."


def needs(rows, skipped=None):
    """{a trait's name on the page: how often it had what it needs to do anything, and how many of its fighters aren't counted}."""
    out = {}
    for n, r in rows.items():
        if (n[0] if isinstance(n, tuple) else n) in NEEDED and r['count']:
            out[spirit_runs.extra_trait(n[0]) if isinstance(n, tuple) else spirit_runs.extra_trait(n) if n in spirit_runs.BUNDLES else spirit_runs.trait(n)] = f"It could work for {100 * r['could'] / r['count']:.0f}% of the {r['count']} fighters who had it."
    for n, times in (skipped or {}).items():
        name = spirit_runs.trait(n)
        out[name] = ' '.join(filter(None, (out.get(name), f"{times} earlier {'fighter isn’t' if times == 1 else 'fighters aren’t'} counted here, because what it does didn’t work in our matches yet.")))
    return out


def needed():
    """{a trait's number in the matches: its effects}, for those that can do nothing in some matches."""
    out = {}
    for number in {*spirit_runs.offered(), *spirit_runs.BUNDLES, *spirit_runs.NEGATIVE}:
        effects = [spirit_stats.effect_of(n) for n in spirit_stats.GAME_HAS.get(number, (number,))]
        if effects and all(map(trait_tips.needs, effects)):
            out[number] = effects
    return out


NEEDED = needed()


def could(match, f, number):
    """Whether a trait had what it needs in this match."""
    team = {int(i) for i, team in match['item_owners'].items() if team == f['team']}
    return number not in NEEDED or any(spirit_stats.matters(match, f, e) > 0 and (e not in spirit_runs.NEEDS or bool(spirit_runs.NEEDS[e] & team))
                                       and (e not in spirit_runs.FITS or catalog.FIGHTERS[f['character']] in spirit_runs.FITS[e]) for e in NEEDED[number])


def downsides(games):
    """The table of what a fighter can give up: priced before anything else (Ryan, December 23, 2026). It shows whatever there is from
    the first match on, and says when that is very rough (Ryan, the same day: "show data even with just one test")."""
    games = [(spirit_runs.as_played(m, x), x) for m, x in games if spirit_runs.fair(x)]
    plain, text = with_and_without(games), lambda low, high, digits: f'{low:.{digits}f} to {high:.{digits}f}'  # noqa: E731
    rows, found = [], spirit_stats.given_up(games, rough=True)[0]
    if not any(r['name'].startswith('CPU level') for r in found):  # no price yet: the steps have a row and plain numbers all the same
        found += [{'name': name, 'count': sum(f['level'] == int(name[-1]) for m, _ in games for f in m['fighters']), 'could': None, 'win': None, 'stocks': None, 'levels': None, 'group': None}
                  for name in plain if name.startswith('CPU level')]
    for r in found:
        win = r['win']
        name, sure = r['group'] or (None, 0)
        rough = win and (len(games) < spirit_stats.GIVE_UP_AT or r['count'] < spirit_stats.THIN)
        averages, own, base = plain[r['name']]
        won, damage, taken, falls = (averages[k:k + 2] for k in range(0, 2 * len(PLAIN), 2))
        by = [round(row['by'] / row['results'], 2) + 0.0 if row['results'] else None for row in (own, base)]
        rows.append([r['name'], *gained(own, base), r['count'], *won, *by,
                     'no price yet' if not win else 'very rough' if rough else name and (f'{name}, {sure:.0%} sure' if sure >= spirit_stats.SURE else 'not clear yet'),
                     *((round(win[0], 1), text(win[1], win[2], 1)) if win else (None, None)), *damage, *taken, *falls, r['could']])
    # The payments, then the steps from level 9 down, then the negative traits by name.
    steps, traits = [r for r in rows if r[0].startswith('CPU level')], sorted((r for r in rows if r[0] in spirit_runs.NEGATIVE.values()), key=lambda r: r[0])
    rows = [r for r in rows if r not in steps and r not in traits] + steps + traits
    columns = ['Given up', trait_tips.GAINED, trait_tips.GAINED_RANGE, 'Fighters', 'Won %', 'without it', trait_tips.WON_BY, 'without it',
               'Price group', 'Win % it changes', 'Could be', 'Damage dealt', 'without it', 'Damage taken', 'without it', 'Falls', 'without it', 'When it could matter']
    return {'columns': columns, 'more': list(range(8, len(columns))), 'sort': 1, 'rows': rows}


class Page:
    def __init__(self, root=None):
        self.root, self.lock, self.network = Path(root or tests.ROOT), threading.Lock(), None
        self.busy = 0  # requests being answered
        self.games, self.counts, self.tables, self.places, self.plans, self.report, self.reported, self.priced, self.costs = {}, Counts(), {}, {}, {}, None, 0, -9, None
        self.keep_points = True
        self.judged = -9  # how many matches there were when the balance was last worked out
        self.dealt = {}  # round -> the traits it was dealt from
        self.unread = set()  # matches this code can't read
        self.known, self.points, self.before, self.balance = {}, None, None, None  # each match as the model sees it: (its row, the lead, itself, what partners did apart)

    def log(self, text):
        with (self.root / 'page.log').open('a', encoding='utf8') as log:
            log.write(f'{time.strftime("%d %H:%M:%S")} {text}\n')

    def load(self):
        """Adds the matches that ended since the last look. Everything is worked out here, once a match."""
        new = False
        for folder in spirit_runs.rounds(self.root):
            path = folder / 'results.jsonl'
            size = path.stat().st_size if path.exists() else 0
            if size == self.places.get(folder.name, 0):
                continue
            self.places[folder.name] = size
            for number, result in sorted(spirit_runs.results(folder).items()):
                if result.get('winner') in (0, 1) and (folder.name, number) not in self.games and (folder.name, number) not in self.unread:
                    match = self.plan(folder.name)[number]
                    result['smashes'] = spirit_finals.of(folder, number, result)
                    self.games[folder.name, number] = (match, result)
                    try:
                        self.counts.add(match, result)
                    except Exception as error:  # noqa: BLE001 - one match must not take the page away
                        self.unread.add((folder.name, number))
                        self.log(f'{folder.name}/{number}: {error!r}')
                        del self.games[folder.name, number]
                    new = True
        if new:
            count = len(self.games)
            if count - self.priced >= (1 if count < 500 else 5):
                self.weigh()
                self.costs, self.priced = downsides(list(self.games.values())), count
            counted = self.counts.tables()
            self.tables = {**self.worths(counted['Traits']), 'Downsides': self.costs, **counted}
            for kind, table in self.tables.items():
                table['tips'] = trait_tips.of(kind, table['columns'])
            if sum(spirit_runs.fair(r) for _, r in self.games.values()) >= spirit_stats.ENOUGH and count - self.reported >= 25:  # the whole model takes a moment
                self.report, self.reported = spirit_stats.report(list(self.games.values()), spirit_runs.traits_on(self.root)), count

    def weigh(self):
        """Balances the points again and writes them to points.json, in the shape of the site's own file. The site doesn't read it."""
        for key, (match, result) in self.games.items():
            if key not in self.known and spirit_runs.fair(result):
                played = spirit_runs.as_played(match, result)
                self.known[key] = spirit_points.row(played, result), spirit_stats.lead(result), played, spirit_points.inside(played, {**result, 'falls': spirit_data.falls(self.root / key[0], key[1], result)})
        if not self.known:
            return
        x, margin = (np.array([row[k] for row in self.known.values()], float) for k in (0, 1))
        often, fine = spirit_points.often_matters([(row[2], None) for row in self.known.values()]), [row[3] for row in self.known.values()]
        # What the newest match changed is seen against the points without it. After a start of the page those have to be worked out.
        self.before = self.points if self.points and self.weighed == len(margin) - 1 else spirit_points.points(x[:-1], margin[:-1], often, fine=fine[:-1])
        found = spirit_points.Balance(x, margin, None, often, fine)
        self.points, self.weighed = spirit_points.points(x, margin, often, fine=fine, found=found), len(margin)
        if len(margin) - self.judged >= 10:  # two thirds of the work after a match, and one match hardly moves it (Ryan's PC was slow, December 24, 2026)
            self.balance, self.judged = spirit_points.balance(x, margin, often, fine=fine), len(margin)
        if self.keep_points:
            tests.jobs.write_json(self.root / 'points.json', spirit_points.as_file(self.points, len(margin)))

    def worths(self, traits):
        """The table Values."""
        if not self.points:
            return {}
        columns = self.costs['columns']
        given, won_by = ({r[0]: r[columns.index(c)] for r in self.costs['rows']} for c in ('Fighters', 'Won %'))
        times = {spirit_points.ON_SITE.get(n[0], n[0]) if isinstance(n, tuple) else n: r['count'] for n, r in self.counts.rows['Traits'].items()}
        won = {spirit_points.ON_SITE.get(n[0], n[0]) if isinstance(n, tuple) else n: round(100 * r['won'] / r['count']) for n, r in self.counts.rows['Traits'].items() if r['count']}
        return {'Values': values(self.points, self.before, {**times, **given}, {**won, **won_by}, {r[0]: r[1:3] for r in [*self.costs['rows'], *traits['rows']]})}

    def switches(self):
        """What the page needs to know about the traits that are tested: the rows of the others, and whether the next match begins a round for them."""
        on, folders = spirit_runs.traits_on(self.root), spirit_runs.rounds(self.root)
        if folders and folders[-1].name not in self.dealt:
            self.dealt[folders[-1].name] = spirit_runs.planned_with(folders[-1])
        return {'off': sorted(name for name, (kind, number) in SWITCHES.items() if number not in on[kind]), 'tested': sum(map(len, on.values())), 'traits': sum(map(len, spirit_runs.all_traits().values())),
                'later': bool(folders) and self.dealt[folders[-1].name] != on,
                'removed': [[NAMES[r['kind'], r['number']], f"{r['gained']:+.2f}", r['fighters'], r['at'][:10]] for r in reversed(spirit_weeding.record(self.root)['removed'])
                            if (r['kind'], r['number']) in NAMES and r['number'] not in on[r['kind']]]}

    def choose(self, kind, number, on):
        with self.lock:
            return tests.choose(self.root, kind, number, on)

    def plan(self, name):
        if name not in self.plans:
            self.plans[name] = {g['id']: g['match'] for g in spirit_runs.planned(self.root / name)}
        return self.plans[name]

    def get(self, seen=-1):
        """The page's data. seen: how many matches it already shows; the tables and the list come only when there are more."""
        with self.lock:
            self.load()
            switch, state, count = tests.switch(), tests.state(), len(self.games)
            playing = switch['on'] and state.get('doing') == 'Playing' and state.get('game')
            now = {**setup(self.plan(playing[0])[playing[1]]), 'since': state.get('since')} if playing else None
            thrown = self.root / 'thrown-away.jsonl'
            lost = [json.loads(line) for line in thrown.read_text(encoding='utf8').splitlines() if line.strip()] if thrown.exists() else []
            data = {**self.switches(), 'version': VERSION, 'unread': len(self.unread), 'clock': time.time(), 'on': switch['on'], 'lost': len(lost), 'reasons': [{'at': row.get('at'), 'why': row.get('why')} for row in lost[:-11:-1]], 'error': switch.get('error'), 'doing': state.get('doing') if switch['on'] else 'Off', 'count': count, 'unpriced': sum(not spirit_runs.fair(r) for _, r in self.games.values()), 'reversed': sum(spirit_runs.spirits.types_turned(m, r.get('read')) for m, r in self.games.values()), 'rate': state.get('rate'), 'now': now,
                    'today': sum(time.time() - (r.get('at') or 0) < 24 * 3600 for _, r in self.games.values())}
            if seen != count:
                newest = [{**setup(m), 'id': f'{folder}/{number}', 'winner': r['winner'], 'left': r['stocksLeft'], 'play': round((r.get('frames') or 0) / 60), 'clock': r['reason'] == 'time', 'odd': r.get('unlisted'), 'at': r.get('at')}
                          for (folder, number), (m, r) in list(self.games.items())[:-NEWEST - 1:-1]]
                data |= {'newest': newest, 'tables': self.tables, 'switches': SWITCHES, 'report': self.report, 'balance': balance_text(self.balance)}
            return data

    def match(self, name):
        """Everything kept about one match, as in the spreadsheets."""
        folder, _, number = name.partition('/')
        match, result = self.games[folder, int(number)]
        return spirit_data.tables(self.root / folder, match, result)


HTML = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Trait tests</title><link rel="icon" href="/icon.ico">
<style>
:root{color-scheme:dark;--line:#2a3040;--soft:#98a2b6;--go:#5ad19a;--wait:#f0b757;--red:#ff8d8d;--blue:#8db8ff}
*{box-sizing:border-box}body{margin:0;background:#10131a;color:#eef1f7;font:15px/1.45 "Segoe UI",system-ui,sans-serif}
main{max-width:1240px;margin:auto;padding:24px}h1{font-size:22px;margin:0}h2{font-size:17px;font-weight:600;margin:32px 0 10px}h3{font-size:14px;color:var(--soft);margin:14px 0 4px}p{margin:10px 0}
header{display:flex;gap:24px;align-items:center;flex-wrap:wrap}header span{color:var(--soft)}header b{color:#eef1f7;font-variant-numeric:tabular-nums}
button{font:inherit;cursor:pointer}button:focus-visible,summary:focus-visible{outline:2px solid #fff;outline-offset:2px}
#switch{font-weight:600;color:#10131a;background:var(--wait);border:0;border-radius:8px;padding:8px 16px;margin-left:auto}#switch.start{background:var(--go)}#switch:disabled{opacity:.6;cursor:default}
.card,details{background:#181d28;border:1px solid var(--line);border-radius:10px;padding:12px 16px}details{margin-bottom:8px}summary{cursor:pointer}
.teams{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}@media(max-width:700px){.teams{grid-template-columns:1fr}main{padding:16px 12px}header{gap:6px 18px}h1{width:100%}#switch{margin-left:0}#tabs button,.pick button{padding:9px 12px}}
.f{margin-bottom:8px}small,.soft{color:var(--soft);font-size:13px}.red{color:var(--red)}.blue{color:var(--blue)}.warn{color:var(--wait)}.up{color:var(--go)}.down{color:var(--red)}.fresh{animation:fresh 8s}@keyframes fresh{0%,60%{background:#2d3a52}}
#tabs,.pick{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}#tabs button,.pick button{background:none;color:var(--soft);border:1px solid var(--line);border-radius:8px;padding:5px 12px}#tabs button[aria-pressed=true],.pick button[aria-pressed=true]{color:#eef1f7;background:#262d3d}
.tall th{position:sticky;top:0;background:#10131a}.tall td:not(.text){white-space:nowrap}.tall td.text{min-width:9em}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:13px;color:var(--soft);font-weight:600;padding:4px 14px 6px 0;white-space:nowrap}th button{background:none;border:0;padding:0;color:inherit;font-weight:600}th[aria-sort] button{color:#eef1f7}
td{padding:7px 14px 7px 0;border-top:1px solid var(--line);vertical-align:top;font-variant-numeric:tabular-nums}pre{white-space:pre-wrap;font-size:13px}
.cards table,.cards tbody{display:block}.cards tr{display:flex;flex-wrap:wrap;gap:0 18px;padding:7px 0;border-top:1px solid var(--line)}.cards thead tr{border:0}.cards th{position:static;padding:4px 0}.cards thead tr::before{content:"Sort by";font-size:13px;color:var(--soft);padding:4px 0}.cards th.again{display:none}.cards td{border:0;padding:1px 0;white-space:normal!important}
.cards td:first-child{width:100%;font-weight:600}.sheet.cards td:not(:first-child)::before{content:attr(data-name) " ";color:var(--soft);font-size:13px}.sheet.cards thead{display:none}
[data-tip]{text-decoration:underline dotted #6b7690;text-underline-offset:4px}span[data-tip]{cursor:help}span[data-tip]:focus-visible{outline:2px solid #fff;outline-offset:2px}
#tip{position:fixed;z-index:9;width:max-content;max-width:min(320px,calc(100vw - 24px));background:#262d3d;border:1px solid #4a5468;border-radius:8px;padding:9px 12px;font-size:14px;box-shadow:0 6px 24px #0008}#tip p{margin:0;overflow-wrap:anywhere}#tip p+p{margin-top:5px}#tip img{float:left;height:56px;margin:0 10px 0 0;object-fit:contain}#tip button{display:block;margin-top:8px;color:#eef1f7;background:#10131a;border:1px solid #4a5468;border-radius:8px;padding:9px 12px}
.sw{position:relative;width:34px;height:20px;margin:0 10px 0 0;padding:0;border:1px solid #6b7690;border-radius:10px;background:#10131a;vertical-align:-5px}.sw::before{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#98a2b6}.sw::after{content:"";position:absolute;inset:-9px -6px}.sw[aria-checked=true]{background:#2c7a56;border-color:var(--go)}.sw[aria-checked=true]::before{left:16px;background:#fff}.sw:disabled{opacity:.5}tr.off td{color:var(--soft)}
.n{display:none}.cards .n{display:inline;color:var(--soft);font-size:13px;font-weight:400}.cards td:first-child .n{display:none}
</style><main><header><h1>Trait tests</h1><span id="doing" role="status"></span><span><span data-tip="@Matches" tabindex="0">Matches</span> <b id="count"></b></span><span><span data-tip="@Last 24 hours" tabindex="0">Last 24 hours</span> <b id="today"></b></span><span><span data-tip="@An hour" tabindex="0">An hour</span> <b id="rate"></b></span><span><span data-tip="@Not counted" tabindex="0">Not counted</span> <b id="lost"></b></span><button id="switch" hidden></button></header><p id="network" class="soft"></p>
<p id="error" class="warn"></p><p id="unpriced" class="soft"></p><p id="reversed" class="soft"></p><h2>Playing now</h2><div class="card" id="now"></div>
<h2>Findings</h2><div id="tabs"></div><div class="pick" id="sides"></div><div class="pick"><button id="more" data-tip="@More columns" hidden>More columns</button><button id="offs" data-tip="@Switched-off traits" hidden></button></div><p id="chosen" class="soft" role="status"></p><details id="gone" hidden><summary></summary><ul></ul></details><p id="balance" class="soft"></p><p id="even" class="soft"></p><div class="tall" id="found"><table><thead id="head"></thead><tbody id="rows"></tbody></table></div><div class="pick"><button id="all" hidden></button></div><pre id="report"></pre>
<h2>Newest matches</h2><div id="newest"></div><h2>Matches that did not count</h2><table><tbody id="reasons"></tbody></table></main><div id="tip" role="tooltip" hidden></div>
<script>
const GAINED='Stocks gained',WON_BY='Stocks won by',TIPS=/*TIPS*/{},ABOUT=/*ABOUT*/{}
const $=id=>document.getElementById(id),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e},put=(id,rows)=>$(id).replaceChildren(...rows)
const time=s=>s<60?Math.round(s)+' s':Math.floor(s/60)+' min '+Math.round(s%60)+' s',tr=(...c)=>{const r=el('tr');r.append(...c);return r}
// Tips: an element with data-tip has a dotted line and says more when pointed at, reached by keyboard or tapped. "@name" is a text of TIPS.
const tipped=(e,text,stop)=>{e.dataset.tip=text;if(stop)e.tabIndex=0;return e},word=(w,shown,stop)=>TIPS[w]?tipped(el('span','',shown??w),'@'+w,stop):document.createTextNode(shown??w)
let owner=null,touched=false,passing=false
const hide=()=>{if(owner){owner.removeAttribute('aria-describedby');owner=null;$('tip').hidden=true}},has=e=>e.target.closest?.('[data-tip]')
function place(){const box=$('tip'),b=owner.getBoundingClientRect(),h=box.offsetHeight;box.style.left=Math.max(12,Math.min(b.left,document.documentElement.clientWidth-box.offsetWidth-12))+'px';box.style.top=Math.max(8,b.bottom+8+h>innerHeight-8?b.top-h-8:b.bottom+8)+'px'}
function tell(e,sorts){if(owner==e)return;hide();owner=e;const box=$('tip'),text=e.dataset.tip;box.replaceChildren(el('p','',text[0]=='@'?TIPS[text.slice(1)]:text));const said=e.about?.says||[],needs=tables.Traits?.needs?.[e.textContent];for(const more of [...said.slice(1),...(needs?[needs]:[])])box.append(el('p','soft',more))
 if(e.about?.art){const i=el('img');i.alt='';i.width=e.about.art.startsWith('stages')?112:56;i.height=56;i.onerror=()=>{i.remove();if(owner==e)place()};i.src='/art/'+e.about.art;box.prepend(i)}
 if(e.dataset.example)box.append(el('p','soft',e.dataset.example))
 if(sorts){const go=el('button','','Sort by this');go.onclick=()=>{hide();passing=true;e.click();passing=false};box.append(go)}
 e.setAttribute('aria-describedby','tip');box.style.left=box.style.top='0';box.hidden=false;place()}
addEventListener('pointerover',e=>{if(e.pointerType!='mouse')return;const t=has(e);if(t)tell(t);else if(!owner?.matches(':focus-visible'))hide()})
addEventListener('pointerdown',e=>{touched=e.pointerType!='mouse'},true)
addEventListener('focusin',e=>{const t=has(e);if(t&&!touched&&t.matches(':focus-visible'))tell(t)});addEventListener('focusout',e=>{if(e.target==owner&&!touched)hide()})
addEventListener('keydown',e=>{touched=false;if(e.key=='Escape')hide()});addEventListener('scroll',()=>{if(owner?.matches(':focus-visible')&&!touched)place();else hide()},{passive:true})
// A tap on a phone shows the tip and sorts nothing: the tip has a button for that. A tab opens first, and says what it is when tapped again.
addEventListener('click',e=>{if(!touched||passing||e.target.closest?.('#tip'))return;const t=has(e),sorts=!!t?.closest('thead');if(!t||t.id=='more'||t.matches('button')&&!sorts&&t.getAttribute('aria-pressed')!='true')return hide()
 e.preventDefault();e.stopPropagation();if(t==owner)hide();else tell(t,sorts)},true)
const team=(m,t)=>{const d=el('div');for(const f of m.fighters.filter(f=>f.team==t)){const b=el('div','f');const s=el('small');s.append(f.traits.join(', ')||'No traits',...(f.level?[' · ',word('trait level'),' '+f.level]:[]),' · CPU '+f.cpu+(f.start?' · starts at '+f.start+'%':'')+(f.launched?' · launched '+f.launched+'% further':'')+(f.stocks?' · '+f.stocks+(f.stocks==1?' stock':' stocks'):''));b.append(el('div',t?'blue':'red',f.name),s);d.append(b)}return d}
const teams=m=>{const t=el('div','teams');t.append(team(m,0),team(m,1));return t}
let on=null,seen=-1,tables={},{kind='Values',sorted:sorts={},columns:were={},y=0,side='All',first={},offs=false}=JSON.parse(sessionStorage.kept||'{}'),more=localStorage.more=='1',cards=new Map(),version=null,whole={},fresh=false,off=new Set(),switches={},mine=false,refused=''
const FEW=40,fit=w=>{w.classList.remove('cards');if(w.scrollWidth>w.clientWidth+1)w.classList.add('cards')} // no scroll bars in the page: a table that is too wide becomes a list
const PHONE=600,ARROW=20,LONG=20,wraps=(t,i)=>i==0||Math.max(...t.rows.map(r=>show(t,r,i).length))>LONG
const costs=(t,r,x)=>x>0||!x&&!t.negative.includes(r[0]) // whether it helps the fighter, so an owner pays for it
function show(t,r,i){const x=r[i],c=t.columns[i];if(x==null)return '–';if(t.words?.includes(c))return (costs(t,r,x)?'Costs ':'Gives ')+Math.abs(x).toFixed(1)
 if(moves(t,i)){const by=t.negative&&!costs(t,r,r[t.columns.indexOf('Points now')])?-x:x;return (by>0?'+':'')+(by||0)}if(c==GAINED||c==WON_BY)return (x>0?'+':'')+x.toFixed(2);return t.negative&&c=='Won %'?x+'%':String(x)} // a move is that of the points shown
function look(t,r,i){const x=r[i];return t.columns[i]==GAINED?(x>0?'up':x<0?'down':''):moves(t,i)&&x?(x>0?'up':'down')+(fresh?' fresh':''):''}
// Table or list, by the window and the columns alone: measured with every column's three longest texts, whatever rows are shown and however they are sorted.
function layout(t,shows){const w=$('found');w.classList.remove('cards');let list=document.documentElement.clientWidth<=PHONE;if(!list){const top=t.columns.map((_,i)=>t.rows.map(r=>show(t,r,i)).sort((a,b)=>b.length-a.length))
 put('head',[tr(...t.columns.map((c,i)=>{if(!shows(i))return '';const h=el('th');h.append(el('button','',c));return h}))]);put('rows',[0,1,2].map(k=>tr(...t.columns.map((_,i)=>shows(i)?el('td',wraps(t,i)?'text':'',top[i][k]??''):''))));if(mine&&t.rows.some(r=>switches[r[0]]))for(const d of document.querySelectorAll('#rows td:first-child'))d.prepend(el('button','sw'))
 w.style.width=w.clientWidth-ARROW+'px';list=w.scrollWidth>w.clientWidth+1;w.style.width=''}w.classList.toggle('cards',list)}
const moves=(t,i)=>!!t.moves?.includes(t.columns[i])
delete sessionStorage.kept
function table(){const t=tables[kind],focused=document.activeElement?.dataset.at;put('tabs',Object.keys(tables).map(k=>{const b=tipped(el('button','',k),'@tab '+k);b.dataset.at='t'+k;b.setAttribute('aria-pressed',k==kind);b.onclick=()=>{kind=k;table()};return b}))
 const m=$('more');m.hidden=!t?.more;m.setAttribute('aria-pressed',more);const shows=i=>more||!t.more?.some(m=>m===i||m===t.columns[i])
 if(!t)return
 put('sides',t.negative?['All','Positive','Negative'].map(k=>{const b=tipped(el('button','',k),'@side '+k);b.dataset.at='s'+k;b.setAttribute('aria-pressed',k==side);b.onclick=()=>{side=k;table()};return b}):[])
 const times=t.columns.findIndex(c=>c=='Fighters'||c=='Matches'||c=='Teams'),s=sorts[kind]??=t.ordered?[-1,1]:[t.sort??times,-1]
 layout(t,shows)
 if(s[0]>=0&&!shows(s[0])){s[0]=t.ordered?-1:times;s[1]=-1}
 const shown=offs?t.rows:t.rows.filter(r=>!off.has(r[0])),away=t.rows.filter(r=>off.has(r[0])).length,o=$('offs');o.hidden=!away;o.textContent=(offs?'Hide':'Show')+' switched-off traits ('+away+')'
 const by=(a,b)=>a==null||b==null?0:typeof a=='number'?a-b:String(a).localeCompare(String(b),'en',{numeric:true})
 const range=(rows)=>{const c=rows.map(r=>r[times]),a=Math.min(...c),b=Math.max(...c);return rows.length?(a==b?a:a+' to '+b)+' times':'never'}
 $('balance').hidden=!t.columns.includes('Points now');$('even').textContent=t.negative?'':kind=='Traits'?'Each main trait came up '+range(shown.filter(r=>r.includes('Main')))+', each extra one '+range(shown.filter(r=>r.includes('Extra')))+'.':'Each came up '+range(shown)+'.'
 const mine=t.negative&&side!='All'?shown.filter(r=>t.negative.includes(r[0])==(side=='Negative')):shown,at=/ould be$/.test(t.columns[s[0]])?s[0]-1:s[0],size=x=>moves(t,s[0])&&x!=null?Math.abs(x):x // the biggest move first, up or down
 const sorted=s[0]<0?mine:[...mine].sort((a,b)=>(a[at]==null)-(b[at]==null)||s[1]*by(size(a[at]),size(b[at]))||by(a[0],b[0]))
 put('head',[tr(...t.columns.map((c,i)=>{if(!shows(i))return '';const h=el('th',t.columns.indexOf(c)<i?'again':''),b=tipped(el('button','',c+(s[0]==i?s[1]>0?' ▲':' ▼':'')),t.tips[i]),one=i&&sorted.find(r=>r[i]!=null);b.dataset.at='h'+i;const eg=[...(c==GAINED&&t.base||[]),...(one?['For example, '+one[0]+': '+show(t,one,i)+(c==WON_BY&&one[i]<0?', so its teams lost by '+Math.abs(one[i])+' on average':'')+'.']:[])].join(' ');if(eg)b.dataset.example=eg;b.onclick=()=>{sorts[kind]=[i,s[0]==i?-s[1]:['Place','Falls'].includes(c)||!t.rows.some(r=>typeof r[i]=='number')?1:-1];table()};if(s[0]==i)h.setAttribute('aria-sort',s[1]>0?'ascending':'descending');h.append(b);return h}))])
 const named=x=>{const a=(ABOUT[kind]||ABOUT.Traits)[x];if(!a)return x;const e=tipped(el('span','',x),a.says[0],true);e.about=a;return e}
 const met=new Set(),once=w=>!met.has(w)&&!!met.add(w) // the keyboard stops at each word once
 const said=(t,r,i)=>{const x=show(t,r,i),c=t.columns[i];if(r[i]!=null&&t.words?.includes(c)){const[w,n]=x.split(' ');return [word(w,w,once(w)),' '+n]}return [(i==0||c=='Deck'||c=='Price group')&&TIPS[x]?word(x,x,once(x)):i==0?named(x):x]}
 const wide=t.columns.map((_,i)=>wraps(t,i)),a=$('all');a.hidden=sorted.length<=FEW;a.textContent=whole[kind]?'Show fewer':'Show all '+sorted.length
 put('rows',(whole[kind]?sorted:sorted.slice(0,FEW)).map(r=>{const row=tr(...r.map((x,i)=>{if(!shows(i))return '';const d=el('td',(wide[i]?'text ':'')+look(t,r,i));if(i==0&&mine&&switches[r[0]])d.append(flip(r[0]));d.append(tipped(el('span','n',t.columns[i]),t.tips[i]),el('span','n',' '),...said(t,r,i));return d}));if(off.has(r[0]))row.className='off';return row}))
 if(focused&&!document.activeElement?.dataset.at)document.querySelector('[data-at="'+focused+'"]')?.focus();if(owner&&!owner.isConnected)hide()}
function flip(name){const b=el('button','sw'),is=!off.has(name);b.setAttribute('role','switch');b.setAttribute('aria-checked',is);b.setAttribute('aria-label','Test '+name);b.dataset.at='w'+name
 b.onclick=async()=>{b.disabled=true;const[kind,number]=switches[name],r=await fetch('/trait',{method:'POST',headers:{'Content-Type':'application/json','X-Trait-Tests':'1'},body:JSON.stringify({kind,number,on:!is})}).then(r=>r.ok?r.json():{why:'That did not work.'}).catch(()=>({why:'That did not work.'}));refused=r.why||'';await load();b.disabled=false};return b}
const sheet=(title,rows)=>{const d=el('div');if(!rows.length)return d;const keys=Object.keys(rows[0]).filter(k=>!['round','match','date'].includes(k)&&rows.some(r=>r[k]!=null&&r[k]!=='')),t=el('table'),h=el('thead'),b=el('tbody'),w=el('div','sheet');h.append(tr(...keys.map(k=>{const c=el('th');c.append(word(k=='trait level'?k:'',k));return c})));b.append(...rows.map(r=>tr(...keys.map(k=>{const c=el('td');c.append(k=='type'&&r[k]?word(r[k]):r[k]??'');c.dataset.name=k;return c}))));t.append(h,b);w.append(t);d.append(el('h3','',title),w);return d}
const facts=m=>{const d=el('div'),t=el('table'),b=el('tbody');for(const[k,v]of Object.entries(m))if(!['round','match','date'].includes(k)&&v!=null&&v!=='')b.append(tr(el('td','soft',k),el('td','',v)));t.append(b);d.append(el('h3','','The match'),t);return d}
function card(m){const d=el('details'),s=el('summary'),box=el('div'),names=t=>m.fighters.filter(f=>f.team==t).map(f=>f.name).join(', ')
 s.append(el('span','red',names(0)),' against ',el('span','blue',names(1)),el('div','soft',(m.winner?'Blue':'Red')+' won, '+m.left[m.winner]+' to '+m.left[1-m.winner]+' stocks left'+(m.clock?', by the clock':'')+(m.odd?' · '+m.odd.join(', '):'')+' · '+m.stage+' · '+time(m.play)+' of play'+(m.at?' · '+new Date(m.at*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'')))
 d.append(s,teams(m),box);d.ontoggle=async()=>{if(!d.open||box.childElementCount)return;const r=await fetch('/match?'+m.id).catch(()=>0);if(!r.ok){box.textContent='Could not read this match';return}const x=await r.json();box.replaceChildren(facts(x.matches[0]),sheet('Fighters',x.fighters),sheet('Knockouts',x.knockouts));box.querySelectorAll('.sheet').forEach(fit)};return d}
async function load(){try{const r=await fetch('/data?'+seen,{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw await r.json().catch(()=>0);const d=await r.json(),now=Date.now()/1000;on=d.on
 if(version&&version!=d.version){sessionStorage.kept=JSON.stringify({kind,sorted:sorts,columns:Object.fromEntries(Object.entries(tables).map(([k,t])=>[k,t.columns])),y:scrollY,side,first,offs});return location.reload()}version=d.version
 $('doing').textContent=d.doing||'';$('count').textContent=d.count.toLocaleString('en');$('today').textContent=d.today;$('rate').textContent=d.rate??'–';$('lost').textContent=d.lost;put('reasons',d.reasons.length?d.reasons.map(r=>tr(el('td','soft',typeof r.at=='number'?new Date(r.at*1000).toLocaleString():r.at),el('td','',r.why))):[tr(el('td','soft','None'))]);$('error').textContent=d.unread?d.unread+(d.unread==1?' match is':' matches are')+' missing here, because this page could not read '+(d.unread==1?'it':'them')+'.':d.on?'':d.error||''
 $('unpriced').textContent=d.unpriced?d.unpriced+(d.unpriced==1?' match does':' matches do')+' not count toward prices, because some fighters began at the wrong percent.':''
 $('reversed').textContent=d.reversed?(d.reversed==1?'1 match was':d.reversed+' matches were')+' played with type advantages the wrong way round. The report counts them the way they were played.':''
 const b=$('switch');b.hidden=!d.mine;b.disabled=false;$('network').textContent=d.network?'On your phone: '+d.network:'';b.textContent=on?'Stop the tests':'Start the tests';b.className=on?'':'start'
 if(d.now)put('now',[el('div','',d.now.stage+' · '+time(Math.max(0,(d.clock??now)-d.now.since))+' since it started loading'),teams(d.now)]);else put('now',[el('span','soft',d.doing||'Nothing')])
 const was=[...off].join()+mine;off=new Set(d.off);mine=d.mine;$('chosen').textContent=refused||(d.later?'Changes count from the next match. ':'')+d.tested+' of '+d.traits+' traits are tested.';$('chosen').className=refused?'warn':'soft'
 const gone=$('gone');gone.hidden=!d.removed.length;gone.firstChild.textContent='Removed for losing stocks ('+d.removed.length+')';gone.lastChild.replaceChildren(...d.removed.map(r=>el('li','',r[0]+': '+r[1]+' stocks, '+r[2]+' fighters, '+new Date(r[3]+'T12:00').toLocaleDateString('en-US',{month:'long',day:'numeric'}))))
 if(d.switches)switches=d.switches;if(!d.newest&&tables[kind]&&was!=[...off].join()+mine)table()
 if(d.newest){const end='1 means the points balance.',line=d.balance.endsWith(end)?[d.balance.slice(0,-end.length),word('balance',end,true)]:[d.balance];$('balance').replaceChildren(...line);fresh=seen>=0&&seen!=d.count;const v=d.tables.Values;if(v)for(const r of v.rows){const p=v.columns.indexOf('Points now');first[r[0]]??=r[p];r[v.columns.indexOf('Since opened')]=Math.round(10*(r[p]-first[r[0]]))/10}seen=d.count;tables=d.tables;for(const k in were)if(String(were[k])!=String(tables[k]?.columns))delete sorts[k];were={};if(!tables[kind])kind=Object.keys(tables)[0];table();fresh=false;$('report').textContent=d.report||'';const old=cards;cards=new Map(d.newest.map(m=>[m.id,old.get(m.id)||card(m)]));for(const[k,v]of old)if(!cards.has(k))v.remove();let at=$('newest').firstChild;for(const c of cards.values()){if(c!==at)$('newest').insertBefore(c,at);else at=at.nextSibling}if(y){scrollTo(0,y);y=0}}
}catch(e){const f=e&&e.failed;$('doing').textContent=f?e.doing||'':e===0?'':'This page is not running now';$('error').textContent=f||e===0?'The numbers below are standing still: this page has an error'+(f?' ('+f+')':'')+'. The trait matches go on without it.':'This page will be back when it runs again. The trait matches go on without it.'}}
$('switch').onclick=async()=>{const b=$('switch');b.disabled=true;b.textContent=on?'Stopping':'Starting';await fetch('/switch',{method:'POST',headers:{'Content-Type':'application/json','X-Trait-Tests':'1'},body:JSON.stringify({on:!on})}).catch(()=>0);load()}
$('offs').onclick=()=>{offs=!offs;table()}
$('all').onclick=()=>{whole[kind]=!whole[kind];table()}
let width=innerWidth;addEventListener('resize',()=>{if(innerWidth==width)return;width=innerWidth;table();document.querySelectorAll('.sheet').forEach(fit)})
$('more').onclick=()=>{more=!more;localStorage.more=more?'1':'0';table()}
load();setInterval(load,4000)
</script></html>'''.replace('/*TIPS*/{}', json.dumps(trait_tips.ALL, ensure_ascii=False)).replace('/*ABOUT*/{}', json.dumps(ABOUT, ensure_ascii=False, separators=(',', ':'))).encode()


VERSION = hashlib.sha256(HTML).hexdigest()[:12]  # an open page loads itself again when this changes


HERE = Path(__file__).resolve()
ROOT = HERE.parents[2]
READS = ('tools/control/trait_page.py', 'tools/control/trait_tips.py', 'tools/control/trait_facts.py', 'tools/control/site_tips.json', 'tools/control/spirit_tests.py', 'tools/control/jobs.py', 'tools/runner/spirit_*.py', 'tools/runner/ultimate_*.py', 'tools/runner/ultimate_*.json', 'tools/runner/batch.py', 'apps/api/src/domain/traitPoints.json', 'apps/api/src/domain/traitsOn.json')


def made_of(root=ROOT):
    """The size and time of every file the page is made of."""
    return {str(path): (stat.st_size, stat.st_mtime_ns) for pattern in READS for path in sorted(Path(root).glob(pattern)) for stat in [path.stat()]}


MADE_OF = made_of()
VERSION += hashlib.sha256(repr(sorted(MADE_OF.items())).encode()).hexdigest()[:6]


class Renewal:
    """Starts the page again by itself when its files change (December 23, 2026: it once ran old code, met a trait it didn't know and
    showed nothing). The new code is tried first, away from the port. If that fails, this page stays as it is."""

    def __init__(self, page, stop, again, made=None):
        self.page, self.stop, self.again, self.now, self.tried = page, stop, again, MADE_OF if made is None else made, None  # stop: closes the port, again: opens it

    def look(self):
        """Whether the new page has taken over."""
        try:
            found = made_of()
            time.sleep(SETTLES)
            if found in (self.now, self.tried) or made_of() != found:  # nothing new, or files are still being written
                return False
            self.tried = found
            wrong = self.trial()
        except (OSError, subprocess.SubprocessError) as error:
            wrong = repr(error)
        if wrong:
            self.page.log(f'new code was not taken: {wrong}')
            return False
        while self.page.busy:
            time.sleep(0.05)
        self.stop()
        child = tests.jobs.start(HERE, '--no-browser')
        for _ in range(60):
            time.sleep(1)
            if answers():
                return True
        self.page.log('the new page did not answer, so the old one goes on')
        if child:
            child.kill()
        self.again()
        return False

    @staticmethod
    def trial():
        """Why the new code can't show the page, or None."""
        done = subprocess.run([Path(sys.executable).with_name('python.exe'), HERE, '--try'], capture_output=True, text=True, timeout=300, creationflags=subprocess.CREATE_NO_WINDOW)
        return None if done.returncode == 0 else (done.stderr or 'no reason given').strip()[-600:]

    def keep(self):
        while not self.look():
            time.sleep(15)
        os._exit(0)  # the new page has the port


SETTLES = 5  # seconds the files must stay the same


def answers():
    try:
        with urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=3) as reply:
            return b'<title>Trait tests</title>' in reply.read()
    except OSError:
        return False


def serve(page, port=PORT, home=None):
    """home: this PC's address on a home network, with the network's size (ipaddress.ip_interface). Other devices on that
    network may look at the page there. The switch works only on this PC, through localhost."""
    names = ('localhost', '127.0.0.1') if home is None else (str(home.ip), socket.gethostname().lower(), socket.gethostname().lower() + '.local')

    class Handler(BaseHTTPRequestHandler):
        timeout = 30  # a device that leaves in the middle of a request doesn't hold on to it

        def here(self):
            """No other site may use the page, through a name of its own or from a page of its own, and nobody from outside the network."""
            client = ipaddress.ip_address(self.client_address[0])
            hosts = [f'{name}:{self.server.server_port}' for name in names]
            return (client.is_loopback if home is None else client in home.network) and (self.headers.get('Host') or '').lower() in hosts \
                and (self.headers.get('Origin') or f'http://{hosts[0]}').lower() in [f'http://{host}' for host in hosts]

        def do_GET(self):
            if not self.here():
                return self.send_error(403)
            path, _, what = self.path.partition('?')
            if path == '/data':
                more = {'mine': True, 'network': page.network} if home is None else {'mine': False}
                try:
                    return self.reply(json.dumps({**page.get(int(what or -1)), **more}).encode(), 'application/json')
                except ConnectionError:
                    raise
                except Exception as error:  # noqa: BLE001 - the page says so, instead of standing still
                    page.log(traceback.format_exc())
                    return self.reply(json.dumps({'failed': f'{type(error).__name__}: {error}', 'doing': tests.state().get('doing')}).encode(), 'application/json', 500)
            if path == '/match':
                return self.reply(json.dumps(page.match(what)).encode(), 'application/json')
            if self.path.startswith('/art/') and self.path[5:] in PICTURES and (trait_tips.ART / self.path[5:]).is_file():
                return self.reply((trait_tips.ART / self.path[5:]).read_bytes(), 'image/webp')
            if self.path == '/icon.ico':
                return self.reply(Path(__file__).with_name('icon.ico').read_bytes(), 'image/x-icon')
            return self.reply(HTML, 'text/html; charset=utf-8') if self.path == '/' else self.send_error(404)

        def do_POST(self):
            sent = self.rfile.read(min(100, int(self.headers.get('Content-Length', 0))))  # always read: Windows cuts the connection over what is left
            if home is not None or not self.here() or self.headers.get('X-Trait-Tests') != '1' or self.path not in ('/switch', '/trait'):
                return self.send_error(403)
            if self.path == '/trait':
                asked = json.loads(sent)
                return self.reply(json.dumps({'why': page.choose(asked['kind'], asked['number'], asked['on'])}).encode(), 'application/json')
            wanted = json.loads(sent)['on']
            if wanted is False:
                tests.turn_off()
            elif wanted is True and tests.switch().get('image'):
                tests.turn_on(tests.switch()['image'])
            self.reply(b'{}', 'application/json')

        def reply(self, body, kind, code=200):
            self.send_response(code)
            for name, value in (('Content-Type', kind), ('Content-Length', len(body)), ('Cache-Control', 'no-store'), ('X-Frame-Options', 'DENY')):
                self.send_header(name, str(value))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    class Server(ThreadingHTTPServer):
        allow_reuse_address = False  # on Windows it would let a second copy listen too

        def process_request_thread(self, request, address):
            page.busy += 1  # near enough: it only keeps a new page from starting in the middle of an answer
            try:
                super().process_request_thread(request, address)
            finally:
                page.busy -= 1

        def handle_error(self, request, address):
            if not isinstance(sys.exc_info()[1], ConnectionError):  # a closed tab is no error
                page.log(traceback.format_exc())

    return Server(('127.0.0.1' if home is None else str(home.ip), port), Handler)


def home_address():
    """This PC's address on a network that Windows calls Private, or None. Read each time: the router may give another."""
    pythoncom.CoInitialize()
    try:
        return private_address()
    finally:
        pythoncom.CoUninitialize()


def private_address():  # on its own, so that Windows' objects are let go before CoUninitialize
    windows = win32com.client.GetObject('winmgmts:root/StandardCimv2')
    private = [row.InterfaceIndex for row in windows.ExecQuery('SELECT * FROM MSFT_NetConnectionProfile') if row.NetworkCategory == 1]
    for row in windows.ExecQuery('SELECT * FROM MSFT_NetIPAddress WHERE AddressFamily = 2'):
        address = ipaddress.ip_interface(f'{row.IPAddress}/{row.PrefixLength}')
        if row.InterfaceIndex in private and any(address.ip in ipaddress.ip_network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')):
            return address
    return None


class Network:
    """The page on the home network: opened when the network is there, closed when it goes or is no longer Private."""

    def __init__(self, page, port=PORT):
        self.page, self.port, self.home, self.server, self.closed = page, port, None, None, False

    def look(self):
        try:
            home = home_address() if tests.switch().get('network') and not self.closed else None  # off until it is turned on in switch.json
        except Exception:  # noqa: BLE001 - not known to be private counts as not private
            home = None
        if home == self.home and (self.server or not home):
            return
        if self.server:
            self.server.shutdown()
            self.server.server_close()
        self.home, self.server, self.page.network = home, None, None
        if home:
            try:
                self.server = serve(self.page, self.port, home)
            except OSError:
                return  # the address isn't ready yet: the next look tries again
            threading.Thread(target=self.server.serve_forever, daemon=True).start()
            self.page.network = f'http://{home.ip}:{self.server.server_port}'

    def keep(self):
        while True:
            self.look()
            time.sleep(15)


SETTLED = 180  # seconds after someone signs in to Windows before a match may start: everything else starts then too


def signed_in():
    """Seconds since the desktop came up, 0 if it is not there yet. Windows' own uptime goes on through a normal shutdown."""
    window = ctypes.windll.user32.GetShellWindow()
    began = nightly.created(win32process.GetWindowThreadProcessId(window)[1]) if window else None
    return time.time() - datetime.datetime.fromisoformat(began).timestamp() if began else 0


def keep_running():
    while signed_in() < SETTLED:
        time.sleep(5)
    while True:
        try:
            tests.tend()
        except Exception:  # noqa: BLE001 - the drive may be away for a moment; it tries again
            pass
        time.sleep(20)


def main():
    win32process.SetPriorityClass(win32process.GetCurrentProcess(), win32process.BELOW_NORMAL_PRIORITY_CLASS)  # Ryan's own programs go first
    address = f'http://localhost:{PORT}/'
    if '--try' in sys.argv:  # new code on the real matches, without the port or the file of points
        page = Page()
        page.keep_points = False
        return json.dumps(page.get())
    page = Page()
    try:
        server = serve(page)
    except OSError:
        server = None  # it already runs
        with urllib.request.urlopen(address, timeout=10) as reply:
            if b'<title>Trait tests</title>' not in reply.read():
                raise
    if '--no-browser' not in sys.argv:
        webbrowser.open(address)
    if server:
        network, open_now = Network(page), [server]

        def stop():
            network.closed = True
            network.look()
            open_now[0].shutdown()
            open_now[0].server_close()

        def again():
            network.closed, open_now[0] = False, serve(page)
            threading.Thread(target=open_now[0].serve_forever, daemon=True).start()

        threading.Thread(target=keep_running, daemon=True).start()
        threading.Thread(target=network.keep, daemon=True).start()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        Renewal(page, stop, again).keep()


if __name__ == '__main__':
    main()
