"""Take turns on heavy work: one emulator test battle, build or full test set at a time across every agent (Ryan, December 22, 2026).

  .runner-venv/Scripts/python.exe tools/runner/turn.py --who music-votes -- python my_probe.py 14:1808
  .runner-venv/Scripts/python.exe tools/runner/turn.py --status

It waits for the turn, runs the command, passes its output and exit code through, and gives the turn back when the command ends,
fails or is stopped. Everything the command started is closed with it, except Docker containers: stop those yourself if a build is
cut short. Run it in the background and keep working while it waits. Any branch can use the main checkout's copy of this file.
League, Quick and practice matches and balance games never wait for it: they have their own lock (background.take_turn), and a
heavy job only starts once no such run holds that one. Do not wrap those in this.
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import pywintypes
import win32api
import win32event
import win32job

import background

PROCESS_TERMINATE = 1
LOCK = 'FantasySmashHeavyWork'
TOOK = (win32event.WAIT_OBJECT_0, win32event.WAIT_ABANDONED)
TOO_LONG = 124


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


def status(lock=LOCK):
    handle = win32event.CreateMutex(None, False, lock)
    if win32event.WaitForSingleObject(handle, 0) in TOOK:
        win32event.ReleaseMutex(handle)
        return 'free'
    return f'taken by {holder(lock)}'


def wait_for_match():
    """Until no match or balance game is running. Its lock is given straight back, so a match can start at any time."""
    turn = background.take_turn(0)
    if turn is None:
        print('turn: waiting for a match to finish', flush=True)
        while turn is None:
            turn = background.take_turn(3600)
    win32event.ReleaseMutex(turn)


def run(command, who, minutes, lock, job):
    handle, started = win32event.CreateMutex(None, False, lock), time.monotonic()
    if win32event.WaitForSingleObject(handle, 0) not in TOOK:
        print(f'turn: waiting for {holder(lock)}\nturn: meanwhile, work on something that needs no run', flush=True)
        while win32event.WaitForSingleObject(handle, win32event.INFINITE) not in TOOK:  # one long wait keeps its place in line
            pass
    try:
        note(lock).write_text(f'{who}, waiting for a match to finish', encoding='utf8')
        wait_for_match()
        note(lock).write_text(f'{who} since {time.strftime("%H:%M:%S")}: {" ".join(command)[:200]}', encoding='utf8')
        print(f'turn: {who} starts after {time.monotonic() - started:.0f} s', flush=True)
        process = subprocess.Popen([shutil.which(command[0]) or command[0], *command[1:]], creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS)
        try:
            return process.wait(minutes * 60)
        except subprocess.TimeoutExpired:
            print(f'turn: stopped after {minutes:g} minutes, so others get theirs (--minutes)', flush=True)
            return TOO_LONG
    finally:
        close_the_rest(job)  # before the turn is given back
        note(lock).unlink(missing_ok=True)
        win32event.ReleaseMutex(handle)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--who', default='an agent', help='your branch, shown to the ones waiting')
    parser.add_argument('--minutes', type=float, default=20, help='longest the command may run')
    parser.add_argument('--status', action='store_true', help='say who has the turn')
    parser.add_argument('--lock', default=LOCK, help=argparse.SUPPRESS)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.status:
        print(status(args.lock))
        return 0
    command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not command:
        parser.error('no command to run')
    job = close_with_me()
    try:
        return run(command, args.who, args.minutes, args.lock, job)
    except OSError as error:
        print(f'turn: could not start {command[0]}: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
