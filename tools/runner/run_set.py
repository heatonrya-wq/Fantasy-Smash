"""Play a best-of-N set, recovering from emulator crashes without losing finished games.

Progress is appended to set.jsonl in the set's folder. Run the same command again to
resume after the runner itself stops: finished games are kept and the next one starts.
"""

import argparse
import json
import os
import secrets
from pathlib import Path

from adapter import GameFailed
from service import build_adapter

MAX_ATTEMPTS = 3  # per game, each time the set is run


class SetLog:
    def __init__(self, folder):
        self.path = folder / 'set.jsonl'
        self.games = []
        if self.path.exists():
            lines = self.path.read_text().splitlines()
            for number, line in enumerate(lines):
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    if number == len(lines) - 1:
                        break  # the runner stopped while writing this line
                    raise
                if event['type'] == 'game_complete':
                    self.games.append(event)
            if lines and not self.path.read_text().endswith('\n'):
                with self.path.open('a') as log:
                    log.write('\n')

    def write(self, type, **data):
        event = {'type': type, **data}
        with self.path.open('a') as log:
            log.write(json.dumps(event) + '\n')
            log.flush()
            os.fsync(log.fileno())
        if type == 'game_complete':
            self.games.append(event)
        print(json.dumps(event), flush=True)


def run_set(description, folder, adapter):
    folder.mkdir(parents=True, exist_ok=True)
    saved = folder / 'set.json'
    if saved.exists() and json.loads(saved.read_text()) != description:
        raise ValueError(f'{folder} already holds a different set')
    saved.write_text(json.dumps(description, indent=1))
    best_of, stages = description['best_of'], description['stages']
    if best_of % 2 == 0 or len(stages) < best_of:
        raise ValueError('A set needs an odd number of games and a stage for each')
    log = SetLog(folder)
    needed = best_of // 2 + 1
    while True:
        wins = [game['winner'] for game in log.games]
        champion = next((team for team in set(wins) if wins.count(team) >= needed), None)
        if champion is not None:
            log.write('set_complete', winner=champion, games=len(wins))
            return champion
        number = len(wins) + 1
        for attempt in range(1, MAX_ATTEMPTS + 1):
            # A fresh secret delay and seed each time, so no game can be predicted or repeated.
            settings = {**description['match'], 'stage': stages[number - 1], 'delay_frames': secrets.randbelow(180), 'seed': secrets.randbits(32)}
            replay_dir = folder / f'game-{number}-{secrets.token_hex(4)}'
            replay_dir.mkdir()
            log.write('game_started', game=number, attempt=attempt)
            try:
                adapter.setup_match(settings, replay_dir)
                replay = adapter.wait_for_end()
                team = adapter.extract_stats(replay)['winnerTeam']
                if team is None:
                    raise GameFailed('The game had no winner')
            except (GameFailed, OSError) as error:
                log.write('game_failed', game=number, attempt=attempt, error=str(error) or type(error).__name__)
                continue
            log.write('game_complete', game=number, winner=team, replay=str(replay.relative_to(folder)))
            break
        else:
            raise GameFailed(f'Game {number} failed {MAX_ATTEMPTS} times')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--game', default='melee')
    parser.add_argument('--emulator', required=True, type=Path)
    parser.add_argument('--image', required=True, type=Path)
    parser.add_argument('--set', required=True, type=Path, help='Set description (JSON)')
    parser.add_argument('--folder', required=True, type=Path, help="The set's folder. Reuse it to resume")
    parser.add_argument('--speed', type=float, default=1, help='Emulation speed, 0 for unlimited (mainline build only)')
    parser.add_argument('--no-graphics', action='store_true', help='Skip drawing the game (mainline build only)')
    args = parser.parse_args()
    adapter = build_adapter(args)
    adapter.launch()
    try:
        run_set(json.loads(args.set.read_text()), args.folder.resolve(), adapter)
    except (GameFailed, ValueError) as error:
        parser.exit(1, f'Set stopped: {error}\n')
    finally:
        adapter.close()


if __name__ == '__main__':
    main()
