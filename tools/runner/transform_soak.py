"""Play many fast Zelda and Sheik matches and confirm that no CPU transforms.

Each result is saved to results.jsonl in the output folder. Stop it whenever you like:
the same command carries on towards the target. Needs the mainline Slippi build.
"""

import argparse
import json
import secrets
import subprocess
import time
from pathlib import Path

from melee.slippstream import EnetDisconnected

from match import MatchFailed, play
from match_codes import SHEIK, ZELDA, Match

ROOT = Path(__file__).resolve().parents[2]
STAGES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24, 25, 27, 28, 29, 30, 31, 32]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dolphin', required=True, type=Path)
    parser.add_argument('--disc', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--games', type=int, default=200, help='Total games wanted, including earlier runs')
    parser.add_argument('--stocks', type=int, default=4)
    args = parser.parse_args()
    folder = args.output.resolve()
    folder.mkdir(parents=True, exist_ok=True)
    results = folder / 'results.jsonl'
    done = [json.loads(line) for line in results.read_text().splitlines()] if results.exists() else []
    errors = 0
    while len(done) < args.games:
        # Both characters on both teams, at random levels, working through every stage.
        description = {
            'fighters': [{'character': character, 'team': team, 'level': 5 + secrets.randbelow(5), 'costume': team}
                         for team in (0, 1) for character in (ZELDA, SHEIK)],
            'stage': STAGES[len(done) % len(STAGES)], 'stocks': args.stocks, 'seed': secrets.randbits(32),
        }
        game = folder / f'game-{len(done) + 1}-{secrets.token_hex(3)}'
        game.mkdir()
        (game / 'match.json').write_text(json.dumps(description))
        started = time.monotonic()
        try:
            replay = play(Match.from_dict(description), args.dolphin.resolve(), args.disc.resolve(), game, speed=0, graphics=False,
                          log=lambda message: None)
        except (MatchFailed, EnetDisconnected) as error:
            errors += 1
            print(f'Stage {description["stage"]} failed: {error or type(error).__name__}', flush=True)
            if errors >= 5:
                parser.exit(1, 'Stopped after 5 failed games\n')
            continue
        check = subprocess.run(['node', '--import', 'tsx', 'tools/runner/verify-replay.ts', str(game / 'match.json'), str(replay)], cwd=ROOT,
                               capture_output=True, text=True, encoding='utf8', creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        result = {'stage': description['stage'], 'passed': check.returncode == 0, 'seconds': round(time.monotonic() - started), 'replay': str(replay)}
        if not result['passed']:
            result['error'] = check.stderr[-500:]
        with results.open('a') as file:
            file.write(json.dumps(result) + '\n')
        done.append(result)
        print(f'{len(done)}/{args.games} stage {result["stage"]} {"pass" if result["passed"] else "FAIL"} in {result["seconds"]}s', flush=True)
    failed = [result for result in done if not result['passed']]
    print(f'{len(done)} games, {len(failed)} failed')
    parser.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
