"""The runner service: claims sets from the API, plays them and uploads each game.

The API is the source of truth. The service asks for its job again before every game, so
after any crash it carries on from the last game the API accepted. A game that finished here but
was not sent yet is sent then, never played again.
"""

import argparse
import http.client
import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import ultimate_spirits
from adapter import GameFailed, build_adapter

HEARTBEAT_SECONDS = 30
MAX_FAILURES = 5  # in a row
LIVE_TIMEOUT_SECONDS = 3
CONNECTION_ERRORS = (OSError, http.client.HTTPException)


class ApiError(RuntimeError):
    def __init__(self, status, text):
        super().__init__(f'API {status}: {text}')
        self.status = status


class Api:
    def __init__(self, url, token):
        self.url, self.token = url.rstrip('/'), token

    def post(self, path, body=None, raw=None, headers=None, timeout=120):
        request = urllib.request.Request(self.url + path, method='POST', data=raw if raw is not None else json.dumps(body or {}).encode(), headers={
            'authorization': f'Bearer {self.token}',
            **({'x-match-session': os.environ['FS_MATCH_SESSION']} if os.environ.get('FS_MATCH_SESSION') else {}), 'content-type': 'application/json' if raw is None else 'application/octet-stream', **(headers or {})})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            raise ApiError(error.code, error.read().decode(errors='replace')[:500]) from error


def summons(job):
    """The teams' Pokémon and Assist Trophies as the adapters take them (see match_trace.wrong_summons), or nothing for a season without them."""
    teams, spare = {}, {}
    for one in job.get('summons') or []:
        if one.get('owner'):
            teams.setdefault(one['kind'], {'0': [], '1': []})['0' if one['owner'] == 'home' else '1'].append(one['internal_id'])
        else:
            spare.setdefault(one['kind'], []).append(one['internal_id'])
    return {'summons': teams, 'summons_spare': spare} if teams else {}


def game_settings(job, number):
    """Turn the API's locked set into one game's settings. Returns them with the stage's catalog ID."""
    stages = {stage['id']: stage for stage in job['stages']}
    stage = stages[secrets.choice(job['stagePoolByGame'][str(number)])]
    missing = [item['slug'] for item in job['items'] if item['internal_id'] is None]
    if missing:
        raise ValueError(f'Items without an internal ID: {missing}. Seed the catalog again')
    song = job.get('songsByGame', {}).get(str(number), {}).get(stage['id'])
    return {
        'fighters': [{'character': fighter['characterInternalId'], 'level': fighter['effectiveLevel'], 'handicap': fighter['handicap'],
                      'team': 0 if fighter['team'] == 'home' else 1,
                      **({'spirit': fighter['spirit']} if fighter.get('spirit') else {}),  # a manager season's (docs/manager-mode.md)
                      # what it gives up for points (its CPU level is lower already)
                      **({'start_percent': fighter['startPercent']} if fighter.get('startPercent') else {}),
                      **({'launched': fighter['launched']} if fighter.get('launched') else {}),
                      **({'stocks': fighter['stocks']} if fighter.get('stocks') else {})}
                     for _, fighter in sorted(job['ports'].items(), key=lambda entry: int(entry[0]))],
        'stage': stage['internal_id'], 'items': [item['internal_id'] for item in job['items']],
        'item_owners': {str(item['internal_id']): 0 if item['owner'] == 'home' else 1 for item in job['items'] if item.get('owner')},
        **summons(job),
        **({'spirits': True, 'season_items': job['seasonItems']} if 'seasonItems' in job else {}),
        'item_frequency': job['rules']['itemFrequency'], 'stocks': job['rules']['stocks'], 'minutes': job['rules']['timerMinutes'],
        'team_attack': job['rules']['teamAttack'], **({'final_smash_meter': True} if job['rules'].get('finalSmashMeter') else {}), 'delay_frames': job['rngDelayFrames'], 'seed': secrets.randbits(32),
        **({'song': song['internalId']} if song else {}),  # drawn from the fans' votes; without one the game picks
    }, stage['id']


def write_safely(path, text):
    """Replace a file so that a crash or power cut leaves either the old one or the new one."""
    draft = path.with_suffix('.draft')
    with draft.open('w') as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.replace(draft, path)


class LiveFeed:
    """Sends where the game stands to the site while it is played. It only ever skips ahead or goes quiet: it never holds up a game or fails one."""

    def __init__(self, api, adapter, path, number, folder, also=lambda number, state: None):
        self.api, self.path, self.number, self.also = api, path, number, also
        self.changed, self.latest, self.over = threading.Condition(), None, False
        threading.Thread(target=self.read, args=(adapter, folder), daemon=True).start()
        self.sender = threading.Thread(target=self.send, daemon=True)
        self.sender.start()

    def read(self, adapter, folder):
        try:
            for state in adapter.follow(folder):
                self.tell(state)
                self.also(self.number, state)
        except Exception as error:  # noqa: BLE001 - whatever went wrong, the match goes on
            print(f'Live stats stopped: {type(error).__name__}: {error}', flush=True)
        finally:
            self.tell(None)

    def tell(self, state):
        with self.changed:
            self.latest, self.over = state or self.latest, state is None
            self.changed.notify()

    def send(self):
        sent = None
        while True:
            with self.changed:
                self.changed.wait_for(lambda: self.over or self.latest is not sent)
                state, over = self.latest, self.over
            if state is not sent:
                try:
                    self.api.post(f'{self.path}/live', {'game': self.number, **state}, timeout=LIVE_TIMEOUT_SECONDS)
                except ApiError as error:
                    if error.status < 500:
                        return print(f'The site does not take live stats: {error}', flush=True)
                except CONNECTION_ERRORS:
                    time.sleep(1)  # the next one carries everything so far
                sent = state
            elif over:
                return


class Runner:
    def __init__(self, api, adapter, folder, games=None):
        self.api, self.adapter, self.folder = api, adapter, Path(folder)
        # The games this runner can play. The site offers it nothing else.
        self.games = list(games or [adapter.game_id])
        self.folder.mkdir(parents=True, exist_ok=True)
        self.failures = 0
        self.unsent = self.folder / 'unsent.json'

    def record(self, **entry):
        with (self.folder / 'games.jsonl').open('a') as log:
            log.write(json.dumps(entry) + '\n')
            log.flush()
            os.fsync(log.fileno())
        print(json.dumps(entry), flush=True)

    def post(self, path, **options):
        """Post to the API, waiting out a lost connection or a server restart. Returns the reply and whether it took more than one try."""
        tries = 0
        while True:
            try:
                return self.api.post(path, **options), tries > 0
            except (ApiError, *CONNECTION_ERRORS) as error:
                if isinstance(error, ApiError) and error.status < 500:
                    error.retried = tries > 0
                    raise
                tries += 1
                print(f'The API did not answer ({error}). Trying again', flush=True)
                time.sleep(min(30, 2 ** min(tries, 5)))

    def report(self, path, type, **data):
        """Tell the site about a problem, so admins can see it. Playing on matters more, so this never waits or fails."""
        try:
            self.api.post(f'{path}/events', {'type': type, 'data': data})
        except (ApiError, *CONNECTION_ERRORS) as error:
            print(f'Could not report a problem: {error}', flush=True)

    def upload(self, job, number, stage_id, recording, song=None):
        """Upload a finished game. It is never played again just because the connection failed."""
        if recording.name.endswith('.trace.jsonl'):  # read from emulator memory: send the trace's stats
            path = f'/runner/jobs/{job["job"]["id"]}/games/{number}/trace'
            options = {'body': {'stageId': stage_id, 'stats': self.adapter.extract_stats(recording), **({'songId': song} if song else {})}}
        else:
            path = f'/runner/jobs/{job["job"]["id"]}/games/{number}/replay'
            options = {'raw': recording.read_bytes(), 'headers': {'x-stage-id': stage_id, **({'x-song-id': song} if song else {})}}
        for last_try in (False, True):
            try:
                return self.post(path, **options)[0]['score']
            except ApiError as error:
                if error.status == 409 and error.retried:
                    return None  # an earlier try was recorded, but its reply was lost
                if error.status != 403 or last_try:
                    raise
            # After a long silence the API puts the job back in the queue. Take it back, unless another runner has it.
            again, _ = self.claim()
            if again.get('job', {}).get('id') != job['job']['id'] or number in again['set']['gamesPlayed']:
                raise GameFailed('Another runner took over this set')

    def claim(self):
        return self.post('/runner/jobs/claim', body={'games': self.games, **({'traits': ultimate_spirits.NEGATIVES, 'finalSmashMeter': True} if 'ultimate' in self.games else {})})

    def use_game(self, game):
        """Called with each claimed job's game, before anything is played. A runner for one game only checks it."""
        if game != self.adapter.game_id:
            raise GameFailed(f'This runner plays {self.adapter.game_id}, not {game}')

    def before_game(self, job, number):
        """Called before each game. Return False to leave it for later."""
        return True

    def watching(self, number, state):
        """Called with everything known about the game being played, each time something changes."""

    def saved_game(self, job_id, number):
        """A game that finished on this PC but may not have been sent, because the runner or the PC died first."""
        try:
            saved = json.loads(self.unsent.read_text())
        except (OSError, ValueError):
            return None
        if (saved['job'], saved['game']) != (job_id, number):
            return None
        recording = self.adapter.finished_recording(self.folder / saved['folder'])
        return recording and (saved, recording)

    def song_played(self, job, number, stage_id, settings, recording):
        """The catalog ID of the song this game was set to play, for the site's history."""
        song = job.get('songsByGame', {}).get(str(number), {}).get(stage_id)
        return song['id'] if song and self.adapter.played_song(recording, settings) == song['internalId'] else None

    def play(self, settings, folder, path, number):
        """Play one game and return its recording, safely on disk."""
        self.adapter.setup_match(settings, folder)
        self.ready()  # for a game that didn't say so itself
        LiveFeed(self.api, self.adapter, path, number, folder, self.watching)
        recording = self.adapter.wait_for_end()
        with recording.open('rb+') as file:
            os.fsync(file.fileno())
        return recording

    def starting(self, announce):
        """A game is about to be launched. announce tells the site it has started."""
        announce()

    def ready(self):
        """The game is about to leave its menus, or already did."""

    def play_next(self):
        """Play one game of the current job. Returns False when there is nothing to play."""
        job, _ = self.claim()
        if job['kind'] == 'idle':
            return False
        if job.get('game'):  # sites from before Smash 64 and Remix don't say: those jobs are Melee
            self.use_game(job['game'])
        path, number = f'/runner/jobs/{job["job"]["id"]}', len(job['set']['gamesPlayed']) + 1
        saved = self.saved_game(job['job']['id'], number)
        if saved:
            game, recording = saved
        else:
            if not self.before_game(job, number):
                return False
            settings, stage_id = game_settings(job, number)
            folder = self.folder / job['set']['id'] / f'game-{number}-{secrets.token_hex(3)}'
            folder.mkdir(parents=True)
            game = {'job': job['job']['id'], 'game': number, 'settings': settings, 'stage': stage_id, 'folder': str(folder.relative_to(self.folder))}
            write_safely(self.unsent, json.dumps(game))
        settings, stage_id = game['settings'], game['stage']
        entry = {'set': job['set']['id'], 'game': number, 'settings': settings}
        started = time.monotonic()
        try:
            if saved:
                entry['recovered'] = True
            else:
                self.starting(lambda: self.post(f'{path}/events', body={'type': 'game_started', 'data': {'game': number, 'stageId': stage_id}}))
                recording = self.play(settings, folder, path, number)
            entry.update(seconds=round(time.monotonic() - started), replay=str(recording.relative_to(self.folder)))
            entry['mismatches'] = self.adapter.verify(recording, settings)
            if entry['mismatches']:
                self.report(path, 'wrong_settings', game=number, error='; '.join(entry['mismatches'])[:500])
            score = self.upload(job, number, stage_id, recording, self.song_played(job, number, stage_id, settings, recording))
        except (GameFailed, ApiError, OSError) as error:
            # 422 means the game had no winner. Anything that failed is played again.
            self.unsent.unlink(missing_ok=True)
            self.failures += 1
            self.record(**entry, error=str(error) or type(error).__name__)
            self.report(path, 'game_failed', game=number, error=(str(error) or type(error).__name__)[:500])
            if self.failures >= MAX_FAILURES:
                raise
            time.sleep(min(30, 2 ** self.failures))
            return True
        self.unsent.unlink(missing_ok=True)
        self.failures = 0
        self.record(**entry, score=score)
        self.after_game(job, score)
        return True

    def after_game(self, job, score):
        """Called once a game is recorded. The score is None if only its reply was lost."""

    def run(self, poll_seconds=10, stop=None):
        stop = stop or threading.Event()

        def beat():
            while not stop.wait(HEARTBEAT_SECONDS):
                try:
                    self.api.post('/runner/heartbeat', {'status': 'online'})
                except (ApiError, *CONNECTION_ERRORS) as error:
                    print(f'Heartbeat failed: {error}', flush=True)
        self.post('/runner/heartbeat', body={'status': 'online'})
        threading.Thread(target=beat, daemon=True).start()
        try:
            while not stop.is_set():
                if not self.play_next():
                    stop.wait(poll_seconds)
        finally:
            stop.set()
            if self.adapter is not None:  # opening another game failed, and the last one was already closed
                self.adapter.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--game', default='melee')
    parser.add_argument('--api', default='http://127.0.0.1:3000')
    parser.add_argument('--emulator', required=True, type=Path)
    parser.add_argument('--image', required=True, type=Path)
    parser.add_argument('--folder', required=True, type=Path, help='Where recordings and the game log are kept')
    parser.add_argument('--poll', type=float, default=10, help='Seconds between checks for work')
    parser.add_argument('--speed', type=float, default=1)
    parser.add_argument('--no-graphics', action='store_true')
    parser.add_argument('--worker', type=int, default=0, help='Use a different number for each runner or batch on the same PC')
    args = parser.parse_args()
    token = os.environ.get('RUNNER_TOKEN')
    if not token:
        parser.error('Set RUNNER_TOKEN')
    adapter = build_adapter(args, args.worker)
    print(json.dumps(adapter.launch()), flush=True)
    Runner(Api(args.api, token), adapter, args.folder.resolve()).run(args.poll)


if __name__ == '__main__':
    main()
