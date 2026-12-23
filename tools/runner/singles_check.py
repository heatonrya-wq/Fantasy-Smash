"""One short battle, in a window with sound, with other sides than two: the proof a game needs before a season can offer one against one, or three or four a side.

Usage: singles_check.py [--hidden] [--payments] [--a-side <1, 3 or 4>] <folder> <game> <image> [<game> <image> ...]
Each side owns an item and has its own handicap, and each fighter two stocks. With --payments (Ultimate, --a-side 2)
the first fighter plays what an owner can give up for points: a lower level, a starting percent, launched further, a stock fewer.
The first of the other side keeps both stocks with 60% and launched 60% further, so its percent is also seen after a lost stock. Exits with 1 if anything asked for isn't what was played.
A game that passes can go in SINGLES_GAMES (apps/api/src/domain/singles.ts), or TOGETHER (teamSize.ts) for bigger sides.
"""

import json
import sys
import time
from pathlib import Path

import games

# The fighters by side in turn (two for one against one), a stage, an item for each side, and Pokémon for each side where a game has them for teams.
BATTLES = {
    'melee': {'fighters': (2, 9), 'stage': 31, 'items': [11, 12, 34], 'owners': {'11': 0, '12': 1}, 'summons': {'pokemon': {'0': [161, 163], '1': [184, 187]}}},
    'ssb64': {'fighters': (1, 5), 'stage': 6, 'items': [7, 8, 19], 'owners': {'7': 0, '8': 1}, 'summons': {'pokemon': {'0': [32, 34], '1': [33, 35]}}},
    'brawl': {'fighters': (0x13, 0x0F), 'stage': 2, 'items': [35, 43, 61, 62], 'owners': {'35': 0, '43': 1},
              'summons': {'pokemon': {'0': [104, 123], '1': [106, 129]}, 'assist': {'0': [171, 142], '1': [175, 148]}}},
    'smash4': {'fighters': (3, 7), 'stage': 20, 'items': [1, 7, 37, 48], 'owners': {'37': 0, '48': 1},
               'summons': {'pokemon': {'0': [230, 241], '1': [237, 252]}, 'assist': {'0': [164, 169], '1': [205, 195]}}},
    'ultimate': {'fighters': (0x00, 0x07, 0x09, 0x2F, 0x08, 0x3E, 0x24, 0x47), 'stage': 0, 'items': [0, 6, 50, 54, 66], 'owners': {'54': 0, '66': 1},
                 'summons': {'pokemon': {'0': [287], '1': [293, 288]}, 'assist': {'0': [180], '1': [200]}}},
    'smash-remix': {'fighters': (1, 5), 'stage': 6, 'items': [7, 8, 19], 'owners': {'7': 0, '8': 1}, 'summons': {'pokemon': {'0': [32, 34], '1': [33, 35]}}},
}


def paid_wrong(records, fighters):
    """What a trace shows that isn't what the fighters gave up: the stocks and percents as the battle begins, and the percent after each lost stock."""
    samples, end = [r['fighters'] for r in records if r['kind'] == 'sample'], records[-1]
    wrong, back = [], 0
    for i, fighter in enumerate(fighters):
        rows, start = [sample[i] for sample in samples], fighter.get('start_percent') or 0
        if rows[0]['stocks'] != fighter.get('stocks', 2):
            wrong.append(f"fighter {i + 1} begins with {rows[0]['stocks']} stocks, asked {fighter.get('stocks', 2)}")
        began = (end.get('began') or [None] * len(fighters))[i]
        if began is None or abs(began - start) > 0.2:
            wrong.append(f'fighter {i + 1} begins at {began}%, asked {start}%')
        for n in range(1, len(rows)):
            if start and 0 < rows[n]['stocks'] < rows[n - 1]['stocks']:
                percents = [row['percent'] for row in rows[n:]]
                later = next((p for p in percents if p not in (0, percents[0])), None) if percents[0] != start else start
                if later is not None:  # the battle can end before it is back
                    back += 1
                    if abs(later - start) > 0.2:
                        wrong.append(f'fighter {i + 1} comes back at {later}%, asked {start}%')
    print(f'  percents as it began: {end.get("began")}, seen again after {back} lost stock(s)', '' if back else '- NOT SHOWN in this battle')
    return wrong


def check(game_id, image, folder, a_side=1, hidden=False, payments=False):
    battle, game = BATTLES[game_id], games.get(game_id)
    playing = battle['fighters'][:2 * a_side]
    if len(playing) < 2 * a_side:
        raise ValueError(f'{game_id} has no {a_side} a side')
    settings = {'fighters': [{'character': c, 'level': (9, 7)[team], 'team': team, 'handicap': (5.25, 5)[team]} for team in (0, 1) for c in playing[team::2]],
                'stage': battle['stage'], 'items': battle['items'], 'item_owners': battle['owners'], 'summons': battle['summons'],
                'item_frequency': 'high', 'stocks': 2, 'minutes': 8 if hidden else 5, 'team_attack': True}
    if payments:
        settings['fighters'][0].update({'level': 6, 'start_percent': 30, 'launched': 50, 'stocks': 1})
        settings['fighters'][a_side].update({'start_percent': 60, 'launched': 60})
    adapter, began = game.adapter(image, speed=0 if hidden else 1, graphics=not hidden, window=not hidden), time.time()
    try:
        adapter.launch()
        adapter.setup_match(settings, folder)
        recording = adapter.wait_for_end()
        wrong, stats = adapter.verify(recording, settings), adapter.extract_stats(recording)
    finally:
        adapter.close()
    if game_id == 'ssb64':
        from audit_ssb64 import audit
        print('  independent check:', audit(Path(folder)))
    if payments:
        records = [json.loads(line) for line in Path(recording).read_text(encoding='utf8').splitlines() if line.strip()]
        wrong += paid_wrong(records, settings['fighters'])
        print('  knockback taken:', [f.get('knockback') for f in records[0]['read']['fighters']])
    lines = stats.get('lines') or []
    if stats.get('winnerTeam') not in (0, 1):
        wrong.append(f"no winner: {stats.get('winnerTeam')}")
    if len(lines) != len(playing):
        wrong.append(f'{len(lines)} stat lines instead of {len(playing)}')
    if sum(line['kos'] + line['team_kills'] + line['sds'] for line in lines) != sum(line['stocks_lost'] for line in lines):
        wrong.append('knockouts, team kills and self-destructs do not add up to the stocks lost')
    if any(not line['damage_taken'] for line in lines):
        wrong.append('a fighter took no damage')
    for line in lines if a_side == 1 else []:
        partner = {key: line[key] for key in ('ko_assists', 'team_kills', 'damage_to_partner', 'last_standing') if line.get(key)}
        if partner:
            wrong.append(f'points that need a partner: {partner}')
    print(game_id, 'FAILED' if wrong else 'passed', f'in {time.time() - began:.0f} s')
    for problem in wrong:
        print('  -', problem)
    print('  ', json.dumps([{key: value for key, value in line.items() if value} for line in lines])[:4000], flush=True)
    return not wrong


def main():
    args = [a for a in sys.argv[1:] if a not in ('--hidden', '--payments')]
    a_side = int(args[1]) if args[0] == '--a-side' else 1
    folder, *chosen = args[2:] if args[0] == '--a-side' else args
    folder, passed = Path(folder), True
    for game_id, image in zip(chosen[::2], chosen[1::2]):
        try:
            passed &= check(game_id, image, folder / f'{game_id}-{a_side}v{a_side}-{time.strftime("%H%M%S")}', a_side, '--hidden' in sys.argv, '--payments' in sys.argv)
        except Exception as error:  # the next game is still worth checking
            print(game_id, 'FAILED', type(error).__name__, error, flush=True)
            passed = False
    sys.exit(not passed)


if __name__ == '__main__':
    main()
