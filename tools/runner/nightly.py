"""Play balance games overnight, then write a stats report. Windows Task Scheduler starts this; see docs/balance-testing.md.

One hidden emulator on two CPU cores at low priority. No new game starts within a few minutes of --until, and games wait
while the PC is short of memory. Each night gets its own folder in .runner-local/nightly and its own random plan.
"""

import argparse
import ctypes
import datetime
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pywintypes
import win32api
import win32con
import win32process

import batch
import games
import game_balance
from background import take_turn

ROOT = Path(__file__).resolve().parents[2]
NIGHTS = ROOT / '.runner-local' / 'nightly'
EARLIER = [ROOT / '.runner-local' / 'batches' / name for name in ('first', 'home-step', 'home-quarter')]
EXPERIMENTS = [name for step in batch.HOME_STEPS for name in ('random', f'handicap:{step}')]  # half mixed levels, half home boosts
RUNNING = NIGHTS / 'running.json'  # the program playing balance games now, for the command center
LAST_START_MINUTES = 5  # the longest games take about this long
LOW_MEMORY_MB = 700
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def balance_root(game):
    return NIGHTS if game == 'melee' else NIGHTS / games.get(game).id


def folder_name(end):
    """The day's folder. If the mix of experiments changed since its games were planned, the day gets another one."""
    day = f'{end:%Y-%m-%d}'
    for number in range(1, 100):
        name = day if number == 1 else f'{day}-{number}'
        plan = NIGHTS / name / 'plan.json'
        if not plan.exists() or [game['experiment'] for game in json.loads(plan.read_text())['games'] if game['block'] == 0][::2] == EXPERIMENTS:
            return name
    raise RuntimeError(f'Too many folders for {day}')


def created(pid):
    """When a process started, or None if it has ended. Windows reuses process numbers, so a number alone is not enough."""
    try:
        handle = win32api.OpenProcess(win32con.PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    except pywintypes.error:
        return None
    if win32process.GetExitCodeProcess(handle) != win32con.STILL_ACTIVE:
        return None
    return win32process.GetProcessTimes(handle)['CreationTime'].isoformat()


def deadline(now, until, max_hours):
    """When to stop, or None if the window has passed (for example, if the PC was off and the task started late)."""
    end = datetime.datetime.combine(now.date(), until)
    if end <= now:
        end += datetime.timedelta(days=1)
    return end if end - now <= datetime.timedelta(hours=max_hours) else None


def free_memory_mb():
    class Status(ctypes.Structure):
        _fields_ = [('length', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(name, ctypes.c_ulonglong) for name in (
            'total', 'available', 'page_total', 'page_available', 'virtual_total', 'virtual_available', 'extended')]
    status = Status(length=ctypes.sizeof(Status))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
    return status.available // 2 ** 20


def may_start(end, now=datetime.datetime.now, memory=free_memory_mb, sleep=time.sleep):
    """True when the next game may start. Waits while memory is low, and returns False near the end of the night."""
    waited = False
    while now() < end - datetime.timedelta(minutes=LAST_START_MINUTES):
        if memory() >= LOW_MEMORY_MB:
            return True
        if not waited:
            print(f'{now():%H:%M} waiting: only {memory()} MB of memory free', flush=True)
            waited = True
        sleep(60)
    return False


def stay_out_of_the_way():
    """Two cores at low priority for this program and the emulators it starts, and no sleep until it ends."""
    process = win32api.GetCurrentProcess()
    cores = win32process.GetProcessAffinityMask(process)[1].bit_length()
    win32process.SetProcessAffinityMask(process, 0b11 << max(0, cores - 2))  # the emulator inherits this
    win32process.SetPriorityClass(process, win32process.BELOW_NORMAL_PRIORITY_CLASS)
    ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)  # stay awake until this program ends


def report_folders():
    """Every batch with results so far."""
    nights = sorted(NIGHTS.iterdir()) if NIGHTS.exists() else []
    return [folder for folder in [*EARLIER, *nights] if (folder / 'plan.json').exists() and batch.folder_results(folder)]


def write_report():
    folders = [str(folder) for folder in report_folders()]
    if not folders:
        return
    text = ''
    for command in ('report', 'stats'):
        result = subprocess.run([sys.executable, str(Path(__file__).with_name('batch.py')), command, *folders], capture_output=True, text=True,
                                encoding='utf8', errors='replace', creationflags=NO_WINDOW)
        text += result.stdout + (f'\n{command} failed:\n{result.stderr}' if result.returncode else '') + '\n'
    (NIGHTS / 'report.txt').write_text(text, encoding='utf8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--until', type=datetime.time.fromisoformat, default=datetime.time(8), help='Stop time, such as 08:00')
    parser.add_argument('--max-hours', type=float, default=8.25, help='Do nothing if the stop time is further away than this')
    parser.add_argument('--games', type=int, default=600, help='Most games in one night')
    parser.add_argument('--game', default='melee')
    parser.add_argument('--image', type=Path)
    args = parser.parse_args()
    os.chdir(ROOT)
    NIGHTS.mkdir(parents=True, exist_ok=True)
    sys.stdout = sys.stderr = (NIGHTS / 'nightly.log').open('a', encoding='utf8', buffering=1)  # pythonw has no console
    started = datetime.datetime.now()
    end = deadline(started, args.until, args.max_hours)
    if end is None:
        return print(f'{started:%Y-%m-%d %H:%M} skipped: outside the nightly window')
    turn = take_turn((end - started).total_seconds() - 60 * LAST_START_MINUTES)  # wait for a match someone is watching
    if turn is None:
        return print(f'{started:%Y-%m-%d %H:%M} skipped: another run was using the emulator')
    name = folder_name(end) if args.game == 'melee' else f'{end:%Y-%m-%d}'
    RUNNING.write_text(json.dumps({'pid': os.getpid(), 'created': created(os.getpid()), 'until': f'{end:%H:%M}', 'folder': name,
                                   'game': args.game, 'image': str(args.image) if args.image else None}))
    stay_out_of_the_way()
    folder = balance_root(args.game) / name
    if args.game != 'melee':
        game = games.get(args.game)
        game.check_image(args.image)
        print(f'{started} starting {game.name} until {end:%H:%M}')
        game_balance.run(game, args.image, folder, args.games, lambda: may_start(end))
        print(f'{datetime.datetime.now()} finished {game.name}')
        return
    plan = folder / 'plan.json'
    if not plan.exists():
        folder.mkdir(exist_ok=True)
        played = [game for night in report_folders() for game in batch.finished_games(night)]
        planned = batch.make_plan(EXPERIMENTS, args.games // (2 * len(EXPERIMENTS)), int(f'{end:%Y%m%d}'), played)
        plan.write_text(json.dumps(planned))
    settings = argparse.Namespace(game='melee', emulator=ROOT / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe', image=Path(os.environ['FS_LOCAL_DISC']) if 'FS_LOCAL_DISC' in os.environ else next(ROOT.glob('*v1.02).iso')),
                                  speed=0, no_graphics=True, plan=plan, folder=folder, keep_replays=False, limit=None, workers=1)
    print(f'{started:%Y-%m-%d %H:%M} started, until {end:%H:%M}')
    for _ in range(5):  # a few repeated failures should not cost the whole night
        problem = batch.run_worker(settings, 0, before_game=lambda: may_start(end))
        if not problem:
            break
        print(f'{datetime.datetime.now():%H:%M} {problem}')
    write_report()
    print(f'{datetime.datetime.now():%Y-%m-%d %H:%M} finished: {len(batch.folder_results(folder))} games tonight')


if __name__ == '__main__':
    main()
