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
import nightly
from nightly import created

FOLDER = ROOT / '.runner-local' / 'control'
WATCH = FOLDER / 'watch.json'
TASK = 'Fantasy Smash nightly games'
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


def start(script, *arguments):
    subprocess.Popen([Path(sys.executable).with_name('pythonw.exe'), script, *arguments], cwd=ROOT, close_fds=True,
                     creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)


# Balance games

def balance():
    job = read_json(nightly.RUNNING)
    return job if alive(job) else None


def start_balance(until):
    datetime.time.fromisoformat(until)
    start(ROOT / 'tools/runner/nightly.py', '--until', until, '--max-hours', '24')


def balance_status():
    job = balance()
    tonight = len(batch.folder_results(nightly.NIGHTS / job['folder'])) if job else 0
    games = [len(batch.folder_results(folder)) for folder in nightly.report_folders()]
    return {'running': bool(job), 'until': job and job['until'], 'thisRun': tonight, 'total': sum(games)}


def resume_balance(watch):
    """Carry on with balance games that were paused for a match, unless their time is up."""
    until = watch.get('resume')
    if until and not balance() and nightly.deadline(datetime.datetime.now(), datetime.time.fromisoformat(until), 24) < datetime.datetime.fromisoformat(watch['resumeBefore']):
        start_balance(until)


# Matches to watch

def watching():
    watch = read_json(WATCH)
    if watch and watch['state'] in ('starting', 'playing') and not alive(watch):
        if watch['state'] == 'starting' and not watch.get('pid') and time.time() - watch['since'] < 15:
            return watch
        watch.update(state='failed', error='The match stopped unexpectedly')
    return watch


def is_watching():
    watch = watching()
    return bool(watch and watch['state'] in ('starting', 'playing'))


def start_watch(settings, fullscreen):
    paused = balance()
    watch = {'state': 'starting', 'since': time.time(), 'settings': settings, 'fullscreen': fullscreen}
    if paused:
        end = nightly.deadline(datetime.datetime.now(), datetime.time.fromisoformat(paused['until']), 24)
        watch.update(resume=paused['until'], resumeBefore=(end + datetime.timedelta(minutes=1)).isoformat())
        stop(paused)
    write_json(WATCH, watch)
    start(Path(__file__).with_name('play.py'))


def stop_watch():
    watch = watching()
    if alive(watch):
        stop(watch)
    watch.update(state='failed', error='Stopped', since=time.time())
    write_json(WATCH, watch)
    resume_balance(watch)


def history(count=10):
    path = FOLDER / 'history.jsonl'
    return [json.loads(line) for line in path.read_text().splitlines()[-count:]][::-1] if path.exists() else []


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
