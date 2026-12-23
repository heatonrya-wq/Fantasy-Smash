"""Start, stop and describe the programs that use the emulator: balance games and matches people watch."""

import datetime
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'runner'))

import pywintypes
import win32api
import win32con

import batch
import game_balance
import nightly
from nightly import created

FOLDER = ROOT / '.runner-local' / 'control'
WATCH = FOLDER / 'watch.json'
LEAGUE = FOLDER / 'league.json'
STOP_AFTER = FOLDER / 'stop-after-this-match'  # while this exists, league matches stop once no match is under way
TASK = 'Fantasy Smash nightly games'
ENDED = ('finished', 'failed', 'off')
NO_WINDOW = subprocess.CREATE_NO_WINDOW


def write_json(path, value):
    """Replace the file in one step, so nobody reads half of it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    draft = path.with_name(f'{path.name}.{os.getpid()}')
    draft.write_text(json.dumps(value))
    for _ in range(20):
        try:
            return os.replace(draft, path)
        except PermissionError:  # someone is reading it
            time.sleep(0.05)
    raise PermissionError(path)


def read_json(path):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError, PermissionError):
        return None


def alive(job):
    return bool(job and job.get('pid') and created(job['pid']) == job['created'])


def stop(job):
    """End the program. Windows closes its emulator with it."""
    try:
        handle = win32api.OpenProcess(win32con.PROCESS_TERMINATE | win32con.SYNCHRONIZE, False, job['pid'])
        win32api.TerminateProcess(handle, 1)
    except pywintypes.error:
        pass
    deadline = time.monotonic() + 10
    while alive(job) and time.monotonic() < deadline:
        time.sleep(0.1)


# The native app owns its league worker and all its descendants. Closing the
# app closes this job even after a crash, so a session never resumes at login.
league_process = None


def start(script, *arguments):
    global league_process
    if script.name == 'league.py' and os.environ.get('FS_DESKTOP'):
        from background import BackgroundProcess
        league_process = BackgroundProcess([Path(sys.executable).with_name('pythonw.exe'), '-B', '-s', '-E', script],
                                           window=True, folder=ROOT)
        return
    return subprocess.Popen([Path(sys.executable).with_name('pythonw.exe'), script, *arguments], cwd=ROOT, close_fds=True,
                     creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)


# Balance games

def balance():
    job = read_json(nightly.RUNNING)
    return job if alive(job) else None


def start_balance(until, game='melee', image=None):
    datetime.time.fromisoformat(until)
    options = ['--game', game, '--image', str(image)] if game != 'melee' else []
    start(ROOT / 'tools/runner/nightly.py', '--until', until, '--max-hours', '24', *options)


def balance_status(game='melee'):
    job = balance()
    active = job.get('game', 'melee') if job else None
    if game == 'melee':
        total = sum(len(batch.folder_results(folder)) for folder in nightly.report_folders())
        tonight = len(batch.folder_results(nightly.NIGHTS / job['folder'])) if active == game else 0
    else:
        files = game_balance.results(nightly.balance_root(game))
        total = len(files)
        tonight = sum(path.parent.parent.name == job['folder'] for path in files) if active == game else 0
    return {'running': bool(job), 'game': active, 'until': job and job['until'], 'thisRun': tonight, 'total': total}


def resume_balance(watch):
    """Carry on with balance games that were paused for a match, unless their time is up."""
    until = watch.get('resume')
    if until and not balance() and nightly.deadline(datetime.datetime.now(), datetime.time.fromisoformat(until), 24) < datetime.datetime.fromisoformat(watch['resumeBefore']):
        start_balance(until, watch.get('resumeGame', 'melee'), watch.get('resumeImage'))


# Matches to watch

def checked(job, problem):
    """The job as saved, or marked failed if its program has gone."""
    if job and job['state'] not in ENDED and not alive(job):
        if not job.get('pid') and time.time() - job['since'] < 15:
            return job  # still starting
        job.update(state='failed', error=problem)
    return job


def pause_balance():
    """Stop the balance games, if they are running. Returns what resume_balance needs."""
    paused = balance()
    if not paused:
        return {}
    end = nightly.deadline(datetime.datetime.now(), datetime.time.fromisoformat(paused['until']), 24)
    stop(paused)
    return {'resume': paused['until'], 'resumeGame': paused.get('game', 'melee'), 'resumeImage': paused.get('image'),
            'resumeBefore': (end + datetime.timedelta(minutes=1)).isoformat()}


def watching():
    return checked(read_json(WATCH), 'The match stopped unexpectedly')


def is_watching():
    watch = watching()
    return bool(watch and watch['state'] not in ENDED)


def start_watch(settings, fullscreen, record=False, game='melee', image=None):
    write_json(WATCH, {'state': 'starting', 'game': game, 'image': image and str(image), 'settings': settings, 'fullscreen': fullscreen, 'record': record,
                       **pause_balance(), 'since': time.time()})
    start(Path(__file__).with_name('play.py'))


def stop_watch():
    watch = watching()
    if alive(watch):
        stop(watch)
    watch.update(state='failed', error='Stopped', since=time.time())
    write_json(WATCH, watch)
    resume_balance(watch)


def history(count=10, game=None):
    path = FOLDER / 'history.jsonl'
    rows = []
    if path.exists():
        for line in reversed(path.read_text().splitlines()):
            row = json.loads(line)
            if game is None or row.get('game', 'melee') == game:
                rows.append(row)
                if len(rows) >= count:
                    break
    return rows


# League matches from the live site

def league():
    job = checked(read_json(LEAGUE), 'League matches stopped unexpectedly')
    return job and {**job, 'stopping': STOP_AFTER.exists()}


def league_on():
    job = league()
    return bool(job and job['state'] not in ENDED)


def start_league(screen, practice=None, stream=False, record=False, test_season=None, games_only=False, test_site=False):
    """Play league matches as they come up or, with a pair of team IDs, one practice match."""
    STOP_AFTER.unlink(missing_ok=True)
    write_json(LEAGUE, {'state': 'starting', 'screen': screen, 'practice': practice, 'testSeason': test_season, 'gamesOnly': games_only, 'testSite': test_site, 'stream': stream, 'record': record, **pause_balance(), 'since': time.time()})
    start(Path(__file__).with_name('league.py'))


def stop_league(now):
    if not now:
        return STOP_AFTER.touch()
    job = read_json(LEAGUE)
    if league_process and league_process.poll() is None:
        league_process.kill_all()
        league_process.wait()
    elif alive(job):
        stop(job)
    job.update(state='off', since=time.time())
    write_json(LEAGUE, job)
    STOP_AFTER.unlink(missing_ok=True)
    resume_balance(job)


# The nightly schedule

def nightly_on():
    found = subprocess.run(['schtasks', '/query', '/tn', TASK, '/xml'], capture_output=True, text=True, creationflags=NO_WINDOW)
    if found.returncode:
        return None
    settings = found.stdout.partition('<Settings>')[2]
    return '<Enabled>false</Enabled>' not in settings


def set_nightly(on):
    done = subprocess.run(['schtasks', '/change', '/tn', TASK, '/enable' if on else '/disable'], capture_output=True, text=True, creationflags=NO_WINDOW)
    if done.returncode:
        raise RuntimeError(done.stderr.strip() or 'Windows would not change the schedule')
