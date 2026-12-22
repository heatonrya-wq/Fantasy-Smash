"""One short, hidden one-against-one battle per game: the proof a game needs before a season can offer it.

Usage: singles_check.py <folder> <game> <image> [<game> <image> ...]
Each side owns an item, has its own handicap, and two stocks. Exits with 1 if anything asked for isn't what was played.
A game that passes can go in SINGLES_GAMES (apps/api/src/domain/singles.ts).
"""

import json
import sys
import time
from pathlib import Path

import games

# Two fighters, a stage, an item for each side, and Pokémon for each side where a game has them for teams.
BATTLES = {
    'melee': {'fighters': (2, 9), 'stage': 31, 'items': [11, 12, 34], 'owners': {'11': 0, '12': 1}, 'summons': {'pokemon': {'0': [161, 163], '1': [184, 187]}}},
    'ssb64': {'fighters': (1, 5), 'stage': 6, 'items': [7, 8, 19], 'owners': {'7': 0, '8': 1}, 'summons': {'pokemon': {'0': [32, 34], '1': [33, 35]}}},
    'brawl': {'fighters': (0x13, 0x0F), 'stage': 2, 'items': [35, 43, 61, 62], 'owners': {'35': 0, '43': 1},
              'summons': {'pokemon': {'0': [104, 123], '1': [106, 129]}, 'assist': {'0': [171, 142], '1': [175, 148]}}},
    'smash4': {'fighters': (3, 7), 'stage': 20, 'items': [1, 7, 37, 48], 'owners': {'37': 0, '48': 1},
               'summons': {'pokemon': {'0': [230, 241], '1': [237, 252]}, 'assist': {'0': [164, 169], '1': [205, 195]}}},
    'smash-remix': {'fighters': (1, 5), 'stage': 6, 'items': [7, 8, 19], 'owners': {'7': 0, '8': 1}, 'summons': {'pokemon': {'0': [32, 34], '1': [33, 35]}}},
}


def check(game_id, image, folder):
    battle, game = BATTLES[game_id], games.get(game_id)
    settings = {'fighters': [{'character': c, 'level': level, 'team': i, 'handicap': handicap} for i, (c, level, handicap) in enumerate(zip(battle['fighters'], (9, 7), (5.25, 5)))],
                'stage': battle['stage'], 'items': battle['items'], 'item_owners': battle['owners'], 'summons': battle['summons'],
                'item_frequency': 'high', 'stocks': 2, 'minutes': 8, 'team_attack': True}
    adapter, began = game.adapter(image, speed=0, graphics=False, window=False), time.time()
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
    lines = stats.get('lines') or []
    if stats.get('winnerTeam') not in (0, 1):
        wrong.append(f"no winner: {stats.get('winnerTeam')}")
    if len(lines) != 2:
        wrong.append(f'{len(lines)} stat lines instead of 2')
    for line in lines:
        partner = {key: line[key] for key in ('ko_assists', 'team_kills', 'damage_to_partner', 'last_standing') if line.get(key)}
        if partner:
            wrong.append(f'points that need a partner: {partner}')
    print(game_id, 'FAILED' if wrong else 'passed', f'in {time.time() - began:.0f} s')
    for problem in wrong:
        print('  -', problem)
    print('  ', json.dumps(lines)[:1200], flush=True)
    return not wrong


def main():
    folder, chosen, passed = Path(sys.argv[1]), sys.argv[2:], True
    for game_id, image in zip(chosen[::2], chosen[1::2]):
        try:
            passed &= check(game_id, image, folder / f'{game_id}-{time.strftime("%H%M%S")}')
        except Exception as error:  # the next game is still worth checking
            print(game_id, 'FAILED', type(error).__name__, error, flush=True)
            passed = False
    sys.exit(not passed)


if __name__ == '__main__':
    main()
