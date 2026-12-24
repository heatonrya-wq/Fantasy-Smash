"""Take turns on heavy work: one emulator test battle, build or full test set at a time across every agent, with room beside it for
one light job (Ryan, December 22, 2026).

  .runner-venv/Scripts/python.exe tools/runner/turn.py --who music-votes --minutes 5 -- python my_probe.py 14:1808
  .runner-venv/Scripts/python.exe tools/runner/turn.py --who game-parity --minutes 4 --light -- npx tsx --test test/live.e2e.test.ts
  .runner-venv/Scripts/python.exe tools/runner/turn.py --status

It waits for the turn, runs the command, passes its output and exit code through, and gives the turn back when the command ends,
fails or is stopped. Everything the command started is closed with it, except Docker containers: stop those yourself if a build is
cut short. Run it in the background and keep working while it waits. Any branch can use the main checkout's copy of this file.

--light is for website and API tests, Smash 64, Remix and 3DS battles. A light job takes whichever comes first: the heavy turn, or
the light lane once the processor has been under 70% for 10 seconds and 2 GB of memory is free.
Short jobs go first: the line is sorted by when a job joined plus its --minutes, so a long one is passed for a while but never forever.

One session coordinates the line (AGENTS.md says which). It sees process ids in --status and uses --go ID to let a job go next, and
--hold ID to keep one back until its --go. A job of more than 10 minutes waits for that go-ahead, or 30 minutes at most, so nothing
stops if no one coordinates. Split long test sets instead. A job also waits, 5 minutes at most, until enough memory is free.

--what "New Donk song, Ultimate" says in plain words what the job is, for the queue page Ryan watches (tools/control/queue_page.py).

League, Quick and practice matches and balance games never wait for it: they have their own lock (background.take_turn), and a
job only starts once no such run holds that one. Do not wrap those in this.
"""

import argparse
import ctypes
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import pywintypes
import win32api
import win32con
import win32event
import win32file
import win32job

import background

PROCESS_TERMINATE = 1
LOCK = 'FantasySmashHeavyWork'
TOOK = (win32event.WAIT_OBJECT_0, win32event.WAIT_ABANDONED)
TOO_LONG = 124
BUSY, FREE_GB, WATCHED = 70, 2, 10  # a light job starts beside a heavy one below this processor use, over this many seconds
LONG, LONG_WAIT = 10, 30 * 60  # a job of more minutes than this needs the coordinator's go-ahead, or this many seconds in line
MEMORY, LIGHT_MEMORY, MEMORY_WAIT = 3, 1, 5 * 60  # GB free before a heavy or a light job takes the heavy turn, and the longest wait for it


def close_with_me():
    """Everything started from here on ends when this program does, however it ends."""
    job = win32job.CreateJobObject(None, '')
    end_with_job(job, True)
    win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())
    return job


def end_with_job(job, on):
    limits = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
    limits['BasicLimitInformation']['LimitFlags'] = win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE if on else 0
    win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, limits)


def close_the_rest(job):
    """End everything else in the job, then leave it. Windows would otherwise end this program with it and lose the exit code."""
    until = time.monotonic() + 10
    while time.monotonic() < until:
        others = [pid for pid in win32job.QueryInformationJobObject(job, win32job.JobObjectBasicProcessIdList) if pid != os.getpid()]
        if not others:
            break
        for pid in others:
            try:
                win32api.TerminateProcess(win32api.OpenProcess(PROCESS_TERMINATE, False, pid), 1)
            except pywintypes.error:
                pass  # it ended by itself
        time.sleep(0.05)
    end_with_job(job, False)


def note(lock):
    """Where the one with the turn says who it is, for the ones waiting."""
    return Path(tempfile.gettempdir()) / f'{lock}.txt'


def holder(lock):
    try:
        return note(lock).read_text(encoding='utf8')
    except OSError:
        return 'another agent'


def line_of(lock):
    return Path(tempfile.gettempdir()) / f'{lock}.line'


def join(lock, who, minutes, what=''):
    """A place in line: a file Windows removes when this program ends, however it ends. Its name sorts by when it joined plus how
    long it may run. Inside it, what the job is."""
    line_of(lock).mkdir(exist_ok=True)
    name = f'{time.time() + minutes * 60:014.2f} {os.getpid()} {re.sub("[^A-Za-z0-9._-]", "-", who)} {minutes:g} min'
    place = win32file.CreateFile(str(line_of(lock) / name), win32con.GENERIC_WRITE, win32con.FILE_SHARE_READ | win32con.FILE_SHARE_DELETE,
                                 None, win32con.CREATE_NEW, win32con.FILE_FLAG_DELETE_ON_CLOSE, None)
    if what:
        win32file.WriteFile(place, what.encode('utf8'))
    return name, place


def what_of(lock, entry):
    """What a waiting job said it is. Opened so that its owner can still remove it."""
    try:
        file = win32file.CreateFile(str(line_of(lock) / entry), win32con.GENERIC_READ, win32con.FILE_SHARE_READ | win32con.FILE_SHARE_WRITE | win32con.FILE_SHARE_DELETE,
                                    None, win32con.OPEN_EXISTING, 0, None)
    except pywintypes.error:
        return ''
    try:
        return win32file.ReadFile(file, 1000)[1].decode('utf8', 'replace')
    finally:
        file.Close()


def waiting(lock):
    try:
        return sorted(os.listdir(line_of(lock)))
    except OSError:
        return []


def order(lock):
    """What the coordinator said: 'go' or 'hold' for a waiting job's process id."""
    for _ in range(50):  # the list can't be read while it is swapped. An empty answer then let a held Project M job start (December 24, 2026)
        try:
            return json.loads(line_of(lock).with_suffix('.order').read_text(encoding='utf8'))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError):
            time.sleep(0.05)
    return {}


def tell(lock, pid, word):
    here = {entry.split()[1] for entry in waiting(lock)}
    if pid not in here:
        raise ValueError(f'{pid} is not waiting')
    words = {**{p: w for p, w in order(lock).items() if p in here and p != pid}, pid: word}
    target = line_of(lock).with_suffix('.order')
    fresh = target.with_suffix('.new')
    fresh.write_text(json.dumps(words), encoding='utf8')
    os.replace(fresh, target)


def minutes_of(entry):
    return float(entry.split()[-2])


def needs_go(entry, words):
    """A long job without a go-ahead that has not waited long enough to start by itself."""
    joined = float(entry.split()[0]) - minutes_of(entry) * 60
    return minutes_of(entry) > LONG and words.get(entry.split()[1]) != 'go' and time.time() - joined < LONG_WAIT


def ready(lock, main):
    """The ones that may start, in order: those with a go-ahead first. `main` is the lock the coordinator's words belong to."""
    words = order(main)
    line = [entry for entry in waiting(lock) if words.get(entry.split()[1]) != 'hold' and not needs_go(entry, words)]
    return sorted(line, key=lambda entry: words.get(entry.split()[1]) != 'go')


def free_gb():
    return win32api.GlobalMemoryStatusEx()['AvailPhys'] / 2 ** 30


def status(lock=LOCK):
    lines = []
    for lane, name in (('heavy', lock), ('light', lock + 'Light')):
        handle = win32event.CreateMutex(None, False, name)
        if win32event.WaitForSingleObject(handle, 0) in TOOK:
            win32event.ReleaseMutex(handle)
            lines.append(f'{lane}: free')
        else:
            lines.append(f'{lane}: taken by {holder(name)}')
    light = {entry.split()[1] for entry in waiting(lock + 'Light')}
    words = order(lock)
    line = ready(lock, lock)
    for entry in line + [e for e in waiting(lock) if e not in line]:
        _, pid, who = entry.split(' ', 2)
        why = ', held' if words.get(pid) == 'hold' else ', needs a go-ahead' if needs_go(entry, words) else ''
        lines.append(f'waiting: {who}{", light" if pid in light else ""}{why} (id {pid})')
    lines.append(f'memory: {free_gb():.1f} GB free')
    return '\n'.join(lines)


def running(lock):
    """The job that has this lane, or None. The lane itself is touched only if a note was left behind."""
    try:
        text, since = note(lock).read_text(encoding='utf8'), note(lock).stat().st_mtime
    except OSError:
        return None
    handle = win32event.CreateMutex(None, False, lock)
    if win32event.WaitForSingleObject(handle, 0) in TOOK:
        win32event.ReleaseMutex(handle)
        return None
    try:
        more = json.loads(note(lock).with_suffix('.json').read_text(encoding='utf8'))
    except (OSError, ValueError):
        more = {}
    if more.pop('note', None) != text:  # left by another job
        more = {}
    who, _, command = text.partition(': ')
    return {'who': re.split(' since |, waiting', who)[0], 'what': '', 'minutes': None, **more, 'command': command, 'since': since, 'match': 'waiting for a match' in text}


def snapshot(lock=LOCK):
    """What --status says, as data."""
    words, line, light = order(lock), ready(lock, lock), {entry.split()[1] for entry in waiting(lock + 'Light')}
    rows = []
    for entry in line + [e for e in waiting(lock) if e not in line]:
        _, pid, who, minutes, _ = entry.split(' ')
        rows.append({'id': pid, 'who': who, 'what': what_of(lock, entry), 'minutes': float(minutes), 'joined': float(entry.split()[0]) - float(minutes) * 60,
                     'light': pid in light, 'why': 'hold' if words.get(pid) == 'hold' else 'go' if needs_go(entry, words) else ''})
    return {'heavy': running(lock), 'light': running(lock + 'Light'), 'waiting': rows}


class Room:
    """Whether the PC has room for a light job beside a heavy one."""

    def __init__(self, busy, free, watched):
        self.busy, self.free, self.watched, self.seen = busy, free, watched, []

    @staticmethod
    def times():
        idle, kernel, user = (ctypes.c_ulonglong() for _ in range(3))
        ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
        return idle.value, kernel.value + user.value  # kernel time includes idle time

    def there(self):
        now, (idle, total) = time.monotonic(), self.times()
        self.seen.append((now, idle, total))
        while len(self.seen) > 1 and now - self.seen[1][0] >= self.watched:
            self.seen.pop(0)
        since, idle_then, total_then = self.seen[0]
        if now - since < self.watched or total == total_then:
            return False
        used = 100 * (1 - (idle - idle_then) / (total - total_then))
        return used < self.busy and free_gb() >= self.free


def take(lock, who, minutes, light, room, memory, what=''):
    """Wait in line. Returns the lane taken, as its name and its handle."""
    lanes = [lock, lock + 'Light'] if light else [lock]
    handles = {name: win32event.CreateMutex(None, False, name) for name in lanes}
    places = {name: join(name, who, minutes, what) for name in lanes}
    told, short_since = False, None
    try:
        while True:
            for name in lanes:
                first = ready(name, lock)[:1] == [places[name][0]]
                if first and name == lock and free_gb() < memory:
                    short_since = short_since or time.monotonic()
                    if time.monotonic() - short_since < MEMORY_WAIT:
                        continue
                if first and (name == lock or room.there()) and win32event.WaitForSingleObject(handles[name], 0) in TOOK:
                    return name, handles[name]
            if not told:
                told = True
                print(f'turn: waiting for {holder(lock)}\nturn: meanwhile, work on something that needs no run', flush=True)
            time.sleep(0.5)
    finally:
        for _, place in places.values():
            place.Close()


def wait_for_match():
    """Until no match or balance game is running. Its lock is given straight back, so a match can start at any time."""
    turn = background.take_turn(0)
    if turn is None:
        print('turn: waiting for a match to finish', flush=True)
        while turn is None:
            turn = background.take_turn(3600)
    win32event.ReleaseMutex(turn)


def run(command, who, minutes, lock, job, light, room, memory, what=''):
    started = time.monotonic()
    lock, handle = take(lock, who, minutes, light, room, memory, what)
    try:
        note(lock).write_text(f'{who}, waiting for a match to finish', encoding='utf8')
        wait_for_match()
        text = f'{who} since {time.strftime("%H:%M:%S")}: {" ".join(command)[:200]}'
        note(lock).with_suffix('.json').write_text(json.dumps({'note': text, 'who': who, 'what': what, 'minutes': minutes}), encoding='utf8')
        note(lock).write_text(text, encoding='utf8')
        print(f'turn: {who} starts{" in the light lane" if lock.endswith("Light") else ""} after {time.monotonic() - started:.0f} s', flush=True)
        process = subprocess.Popen([shutil.which(command[0]) or command[0], *command[1:]], creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS)
        try:
            return process.wait(minutes * 60)
        except subprocess.TimeoutExpired:
            print(f'turn: stopped after {minutes:g} minutes, so others get theirs (--minutes)', flush=True)
            return TOO_LONG
    finally:
        close_the_rest(job)  # before the turn is given back
        note(lock).unlink(missing_ok=True)
        note(lock).with_suffix('.json').unlink(missing_ok=True)
        win32event.ReleaseMutex(handle)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--who', default='an agent', help='your branch, shown to the ones waiting')
    parser.add_argument('--what', default='', help='what the job is, in a few plain words, for the queue page')
    parser.add_argument('--minutes', type=float, default=10, help='longest the command may run. Shorter goes sooner')
    parser.add_argument('--light', action='store_true', help='website and API tests, Smash 64, Remix, 3DS: may run beside a heavy job')
    parser.add_argument('--status', action='store_true', help='say who has the turn and who waits')
    parser.add_argument('--go', metavar='ID', help='coordinator: let this waiting job go next')
    parser.add_argument('--hold', metavar='ID', help='coordinator: keep this waiting job back until its --go')
    parser.add_argument('--memory', type=float, help=argparse.SUPPRESS)
    parser.add_argument('--lock', default=LOCK, help=argparse.SUPPRESS)
    parser.add_argument('--room', type=float, nargs=3, default=(BUSY, FREE_GB, WATCHED), help=argparse.SUPPRESS)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.status:
        print(status(args.lock))
        return 0
    if args.go or args.hold:
        try:
            tell(args.lock, args.go or args.hold, 'go' if args.go else 'hold')
        except ValueError as error:
            parser.error(str(error))
        print(status(args.lock))
        return 0
    command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not command:
        parser.error('no command to run')
    job = close_with_me()
    try:
        return run(command, args.who, args.minutes, args.lock, job, args.light, Room(*args.room),
                   (LIGHT_MEMORY if args.light else MEMORY) if args.memory is None else args.memory, args.what)
    except OSError as error:
        print(f'turn: could not start {command[0]}: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
