"""Everything kept from the spirit tests, on D: beside the plans (docs/spirit-testing.md, "The data").

round-N/results.jsonl   one line for each match: how it ended, every fighter's stats, every knockout, what the battle had
round-N/raw/ID.jsonl.gz the plugin's own log of the match: every change of every fighter's stocks and damage, hits, items
round-N/raw/ID.trace.gz the same as a match trace, which the runner's tools read
round-N/raw/ID.falls.json who did the damage to each stock that was lost, where the result doesn't say (matches before December 23, 2026, 20:30)
round-N/raw/ID.finals.json what its Final Smashes did, worked out from those two (spirit_finals.py)
thrown-away.jsonl       matches that failed or were closed, and why
matches.csv, fighters.csv, knockouts.csv   the results as tables for a spreadsheet
"""
import csv
import gzip
import json
import os
import shutil
import time
from pathlib import Path

import spirit_finals
import ultimate_catalog as catalog
import ultimate_spirits as spirits

TYPES = ('neutral', 'attack', 'shield', 'grab')


def from_trace(path, events=()):
    """What the stats leave out: what the battle really had, items taken, who came out of the balls, healing, and who hurt whom."""
    path = Path(path) if path else None
    if not path or not path.is_file():
        return {}
    with path.open(encoding='utf8') as file:
        return from_lines(file, events)


def from_lines(file, events=()):
    """events: the knockouts. A stock can also go to a partner who has none left, and that is no fall."""
    read, end, before, healed, hurt, out = {}, {}, None, None, None, set()  # out: knocked out, and the percent has yet to start again
    falls, stock, coming = [], None, sorted(events, key=lambda e: e['frame'])  # stock: the damage each fighter took in the stock it has now, by who did it
    for line in filter(str.strip, file):
        record = json.loads(line)
        if record['kind'] == 'start':
            read = record.get('read') or {}
        elif record['kind'] == 'end':
            end = record
        else:
            now = record['fighters']
            healed = healed or [0.0] * len(now)
            hurt = hurt or [[0.0] * len(now) for _ in now]
            stock = stock or [[0.0] * len(now) for _ in now]
            for i, (new, old) in enumerate(zip(now, before or now)):
                change = new['percent'] - old['percent']
                if new['stocks'] != old['stocks']:
                    (out.discard if change < 0 else out.add)(i)
                else:
                    if change < 0 and i in out:
                        out.discard(i)
                    elif change < 0:
                        healed[i] -= change
                    elif change and new.get('hitBy') is not None:
                        hurt[new['hitBy']][i] += change
                        stock[i][new['hitBy']] += change
            while coming and coming[0]['frame'] <= record['frame']:
                fell = coming.pop(0)['victim']
                falls.append([fell, [round(d, 1) for d in stock[fell]]])
                stock[fell] = [0.0] * len(now)
            before = now
    falls += [[e['victim'], [round(d, 1) for d in stock[e['victim']]]] for e in coming if stock]  # the last one can be after the last sample
    return {'read': read, 'healed': [round(h, 1) for h in healed or []], 'hurt': [[round(d, 1) for d in row] for row in hurt or []], 'falls': falls,
            **{key: end[key] for key in ('pickups', 'refused', 'summons', 'song', 'began', 'began_wrong', 'numbers', 'weak', 'meters', 'finals') if end.get(key) is not None}}


def falls(folder, number, result):
    """[[who fell, [the damage each fighter had done to it in that stock]], ..] in the order they fell. From the result, or for older ones
    from the recording, kept beside it. None without either."""
    if 'falls' in result:
        return result['falls']
    kept = Path(folder) / 'raw' / f'{number:04}.falls.json'
    try:
        return json.loads(kept.read_text(encoding='utf8'))
    except (OSError, ValueError):
        pass
    try:
        with gzip.open(kept.with_name(f'{number:04}.trace.gz'), 'rt', encoding='utf8') as file:
            found = from_lines(file, result['events'])['falls']
    except (OSError, ValueError, EOFError, KeyError):
        return None
    writing = kept.with_suffix(f'.{os.getpid()}')
    try:
        writing.write_text(json.dumps(found), encoding='utf8')
        os.replace(writing, kept)
    except OSError:
        writing.unlink(missing_ok=True)
    return found


def keep_raw(folder, number, sources):
    """Compresses {ending: file} beside the results. Returns the bytes kept."""
    raw, size = Path(folder) / 'raw', 0
    raw.mkdir(exist_ok=True)
    for ending, source in sources.items():
        if source and Path(source).is_file():
            target = raw / f'{number:04}.{ending}.gz'
            with open(source, 'rb') as plain, gzip.open(target, 'wb', compresslevel=6) as packed:
                shutil.copyfileobj(plain, packed)
            size += target.stat().st_size
    return size


def throw_away(root, folder, number, why, evidence=None):
    """Notes a match that does not count. evidence: a folder with what is left of it, kept beside the note."""
    if evidence and Path(evidence).is_dir():
        kept = Path(root) / 'thrown-away' / f'{time.strftime("%Y-%m-%d %H.%M.%S")} {Path(folder).name} match {number}'
        kept.mkdir(parents=True, exist_ok=True)
        for path in Path(evidence).iterdir():
            if path.is_file():
                with open(path, 'rb') as plain, gzip.open(kept / f'{path.name}.gz', 'wb', compresslevel=6) as packed:
                    shutil.copyfileobj(plain, packed)
    with (Path(root) / 'thrown-away.jsonl').open('a', encoding='utf8') as log:
        log.write(json.dumps({'at': time.strftime('%Y-%m-%d %H:%M:%S'), 'round': Path(folder).name, 'id': number, 'why': why}) + '\n')


# The tables

LINE = ('kos', 'ko_assists', 'stocks_lost', 'sds', 'team_kills', 'stocks_remaining', 'damage_dealt', 'damage_to_partner', 'damage_taken', 'spike_kos',
        'item_kos', 'last_standing', 'shutout', 'comeback')
COLUMNS = {
    'matches': ['round', 'match', 'date', 'winner', 'stocks left red', 'stocks left blue', 'ended by', 'seconds of play', 'stage', 'song',
                'red fighters', 'blue fighters', 'red items', 'blue items', 'red Pokémon', 'blue Pokémon', 'red Assist Trophy', 'blue Assist Trophy',
                'came out', 'stocks', 'minutes', 'item frequency', 'Final Smashes from', 'plan seed', 'plugin', 'emulator', 'plan code', 'seconds to play it', 'bytes kept', 'fight of its launch', 'seconds to the battle', 'emulator GB', 'counts toward prices', 'type advantages',
                *(f'{team} {what}' for team in ('red', 'blue') for what in ('Final Smashes', 'Final Smash damage', 'Final Smash knockouts'))],
    'fighters': ['round', 'match', 'date', 'player', 'team', 'fighter', 'partners', 'opponents', 'won', 'costume', 'CPU level', 'CPU strength', 'starts at %', 'began at %', 'launched further %', 'stocks', 'main trait',
                 "main trait's effect", 'type', 'trait level', 'attack', 'defense', *(f'extra trait {n + 1}' for n in range(spirits.MAX_SUPPORTS)), 'effects', 'stage', 'team items', *LINE,
                 'healed', 'items taken', "kept from the other team's items", 'Final Smashes', 'Final Smash damage', 'Final Smash damage to partners', 'Final Smash hit', 'Final Smash knockouts', 'partners knocked out by it', 'meter full at second', 'seconds until used', 'full meters lost with a stock', 'damage to each player'],
    'knockouts': ['round', 'match', 'date', 'second', 'who fell', 'their stock', 'at %', 'by', 'own team', 'self-destruct', 'helped by', 'side', 'edge', 'by an item', 'spike', 'by a Final Smash']}
TEAMS = ('red', 'blue')


def smashes(row, who):
    """One fighter's Final Smashes for the table. Nothing where it had none, except for its meter."""
    second = lambda frames: round(frames / 60)
    used = {'Final Smash damage': row['final_dealt'], 'Final Smash damage to partners': row['final_partners'], 'Final Smash hit': ', '.join(map(who, row['final_hit'])) or 'nobody',
            'Final Smash knockouts': row['final_kos'], 'partners knocked out by it': row['final_partner_kos'], 'seconds until used': ', '.join(str(second(w)) for w in row['waited'])} if row['finals'] else {}
    return {**used, 'meter full at second': second(row['full']) if row['full'] is not None else None, 'full meters lost with a stock': row['lost'] if row['full'] is not None else None}


def tables(folder, match, result):
    """One match as rows of the three tables."""
    import spirit_runs
    name = lambda f: catalog.FIGHTERS[f['character']]
    item = lambda n: catalog.ITEMS.get(n, str(n))
    fighters, lines = match['fighters'], result.get('lines') or [{} for _ in match['fighters']]
    side = lambda team: ', '.join(name(f) for f in fighters if f['team'] == team)
    none = lambda kind, team: [spirit_runs.CONTROLS[kind]] * (team in spirit_runs.controls(match)[kind])
    owned = lambda team: ', '.join([item(int(i)) for i, owner in match['item_owners'].items() if owner == team] + none('item', team))
    pick = lambda kind, team: ', '.join([spirit_runs.SUMMON_NAMES[n]['name'] for n in match['summons'][kind][str(team)]] + none(kind, team))
    date = time.strftime('%Y-%m-%d %H:%M', time.localtime(result['at'])) if result.get('at') else ''
    key = {'round': int(Path(folder).name[6:]), 'match': result['id'], 'date': date}
    left, build = result['stocksLeft'], result.get('build') or {}
    found = spirit_finals.of(folder, result['id'], result)
    finals = spirit_finals.each(match, result, found)
    total = lambda team, key: round(sum(r[key] for r, f in zip(finals, fighters) if f['team'] == team), 1) if finals else None
    stage = dict(catalog.STAGES)[match['stage']]
    out = [f"{TEAMS[fighters[who]['team']] if who is not None else 'nobody'}: {spirit_runs.SUMMON_NAMES.get(number, {}).get('name', number)}"
           for _, who, _, number in result.get('summons', [])]
    whole = {**key, 'winner': TEAMS[result['winner']], 'stocks left red': left[0], 'stocks left blue': left[1], 'ended by': result['reason'],
             'seconds of play': round((result.get('frames') or 0) / 60), 'stage': stage, 'song': result.get('song'),
             **{f'{TEAMS[t]} {what}': value(t) for t in (0, 1) for what, value in (('fighters', side), ('items', owned),
                ('Pokémon', lambda t: pick('pokemon', t)), ('Assist Trophy', lambda t: pick('assist', t)))},
             'came out': ', '.join(out), 'stocks': match['stocks'], 'minutes': match['minutes'], 'item frequency': match['item_frequency'], 'Final Smashes from': 'the meter' if match.get('final_smash_meter') else 'Smash Balls', 'plan seed': match['seed'],
             'plugin': build.get('plugin'), 'emulator': build.get('emulator'), 'plan code': build.get('plan'), 'seconds to play it': result.get('seconds'), 'bytes kept': result.get('bytes'),
             'fight of its launch': result.get('fight'), 'seconds to the battle': result.get('start'), 'emulator GB': result.get('emulator_gb'), 'counts toward prices': 'yes' if spirit_runs.fair(result) else 'no: starting percents were wrong',
             'type advantages': 'the wrong way round' if spirits.types_turned(match, result.get('read')) else 'right',
             **{f'{TEAMS[t]} {what}': total(t, key) for t in (0, 1) for what, key in (('Final Smashes', 'finals'), ('Final Smash damage', 'final_dealt'), ('Final Smash knockouts', 'final_kos'))}}
    each = []
    for i, (f, line) in enumerate(zip(fighters, lines)):
        spirit, more = f['spirit'], {}
        if spirit:
            attack, defense = spirits.stats(spirit['id'], spirit['level'])
            more = {'main trait': spirit_runs.trait(spirit['id']), "main trait's effect": {'then': 'skipped by the mod', 'never': 'does nothing in our matches'}.get(spirit_runs.main_effect_skipped(spirit, result, match), 'worked'), 'type': TYPES[spirits.SPIRITS[spirit['id']]['type']],
                    'attack': attack, 'defense': defense, 'effects': ', '.join(filter(None, map(spirit_runs.effect_of, [spirit['id'], *spirit['supports']]))),
                    **{f'extra trait {n + 1}': spirit_runs.extra_trait(s) for n, s in enumerate(spirit_runs.as_dealt(spirit['supports']))}}
        took = lambda what, mine=i: ', '.join(f'{item(kind)} at {frame // 60} s' for frame, who, kind in result.get(what, []) if who == mine)
        read = (result.get('read') or {}).get('fighters') or []
        each.append({**key, 'player': i + 1, 'team': TEAMS[f['team']], 'fighter': name(f), 'partners': ', '.join(name(o) for o in fighters if o['team'] == f['team'] and o is not f),
                     'opponents': side(1 - f['team']), 'won': int(result['winner'] == f['team']), 'costume': read[i].get('costume') if i < len(read) else None,
                     'CPU level': f['level'], 'CPU strength': read[i].get('strength') if i < len(read) else None, 'starts at %': f['start_percent'], 'began at %': (result.get('began') or [None] * 6)[i], 'launched further %': f.get('launched', 0), 'stocks': f.get('stocks', match['stocks']), 'trait level': spirit['level'] if spirit else None, **more, 'stage': stage,
                     'team items': owned(f['team']), **{k: line.get(k) for k in LINE}, 'healed': (result.get('healed') or [None] * 6)[i],
                     'Final Smashes': result['meters'].get(str(i), [0, 0])[1] if 'meters' in result else None,
                     'items taken': took('pickups'), "kept from the other team's items": took('refused'),
                     **(smashes(finals[i], lambda j: f'{j + 1} {name(fighters[j])}') if finals else {}),
                     'damage to each player': ' / '.join(map(str, result['hurt'][i])) if result.get('hurt') else None})
    who = lambda n: None if n is None else f'{n + 1} {name(fighters[n])}'
    fell = [{**key, 'second': round(e['frame'] / 60, 1), 'who fell': who(e['victim']), 'their stock': e['stockNumber'], 'at %': e['percent'], 'by': who(e['killer']),
             'own team': int(e['teamKill']), 'self-destruct': int(e['sd']), 'helped by': ', '.join(who(a) for a in e['assists']), 'side': e['blastZone'],
             'edge': e['edge'], 'by an item': int(e['itemKo']), 'spike': int(e['spike']),
             'by a Final Smash': int(spirit_finals.caused(found, e)) if found else None} for e in result.get('events', [])]
    return {'matches': [whole], 'fighters': each, 'knockouts': fell}


class Tables:
    """Keeps the three spreadsheets up to date. One that is open in Excel can't be written: its rows wait for the next match."""

    def __init__(self, root, games):
        """games: (folder, match, result) of everything played. The files are written anew, so they are right after any crash."""
        self.root, self.waiting = Path(root), {kind: [] for kind in COLUMNS}
        self.fresh = dict.fromkeys(COLUMNS, True)
        for game in games:
            self.add(*game, write=False)
        self.write()

    def add(self, folder, match, result, write=True):
        for kind, rows in tables(folder, match, result).items():
            self.waiting[kind] += rows
        if write:
            self.write()

    def write(self):
        for kind, rows in self.waiting.items():
            try:
                with (self.root / f'{kind}.csv').open('w' if self.fresh[kind] else 'a', encoding='utf-8-sig' if self.fresh[kind] else 'utf8', newline='') as file:
                    sheet = csv.DictWriter(file, COLUMNS[kind])
                    if self.fresh[kind]:
                        sheet.writeheader()
                    sheet.writerows(rows)
            except PermissionError:
                continue
            self.waiting[kind], self.fresh[kind] = [], False
