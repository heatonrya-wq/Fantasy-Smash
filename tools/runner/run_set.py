"""Play a best-of-N set, recovering from emulator crashes without losing finished games.

Progress is appended to set.jsonl in the set's folder. Run the same command again to
resume after the runner itself stops: finished games are kept and the next one starts.
"""

import argparse
import functools
import json
import os
import secrets
import subprocess
from pathlib import Path

from melee.slippstream import EnetDisconnected

from match import MatchFailed, play
from match_codes import Match

ROOT = Path(__file__).resolve().parents[2]
MAX_ATTEMPTS = 3  # per game, each time the set is run


def winner(replay):
    """Winning team, using the same parser as the API. None means the game must be replayed."""
    script = Path(__file__).with_name('replay-winner.ts')
    result = subprocess.run(['node', '--import', 'tsx', str(script), str(replay)], cwd=ROOT, capture_output=True, text=True,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if result.returncode:
        raise MatchFailed(f'Could not read the replay: {result.stderr.strip()[-300:]}')
    return json.loads(result.stdout)['winnerTeam']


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


def run_set(description, folder, dolphin, disc, port=51443, player=play):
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
            match = Match.from_dict({**description['match'], 'stage': stages[number - 1],
                                     'delay_frames': secrets.randbelow(180), 'seed': secrets.randbits(32)})
            replay_dir = folder / f'game-{number}-{secrets.token_hex(4)}'
            replay_dir.mkdir()
            log.write('game_started', game=number, attempt=attempt)
            try:
                replay = player(match, dolphin, disc, replay_dir, port, log=lambda message: None)
                team = winner(replay)
                if team is None:
                    raise MatchFailed('The game had no winner')
            except (MatchFailed, EnetDisconnected, OSError) as error:
                log.write('game_failed', game=number, attempt=attempt, error=str(error) or type(error).__name__)
                continue
            log.write('game_complete', game=number, winner=team, replay=str(replay.relative_to(folder)))
            break
        else:
            raise MatchFailed(f'Game {number} failed {MAX_ATTEMPTS} times')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dolphin', required=True, type=Path)
    parser.add_argument('--disc', required=True, type=Path)
    parser.add_argument('--set', required=True, type=Path, help='Set description (JSON)')
    parser.add_argument('--folder', required=True, type=Path, help="The set's folder. Reuse it to resume")
    parser.add_argument('--port', type=int, default=51443)
    parser.add_argument('--speed', type=float, default=1, help='Emulation speed, 0 for unlimited (mainline build only)')
    parser.add_argument('--no-graphics', action='store_true', help='Skip drawing the game (mainline build only)')
    args = parser.parse_args()
    player = functools.partial(play, speed=args.speed, graphics=not args.no_graphics)
    try:
        run_set(json.loads(args.set.read_text()), args.folder.resolve(), args.dolphin.resolve(), args.disc.resolve(), args.port, player)
    except (MatchFailed, ValueError) as error:
        parser.exit(1, f'Set stopped: {error}\n')


if __name__ == '__main__':
    main()
