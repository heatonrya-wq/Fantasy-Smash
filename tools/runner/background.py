"""Launch a Windows program, normally without touching the user's screen, keyboard or mouse.

The program gets its own hidden desktop, so it cannot show a window or take focus. It
runs below normal priority, inside a job that closes it if the runner dies. Only a match someone
asked to watch gets a normal window (window=True), at normal priority unless `low` says otherwise.
"""

import subprocess

import pywintypes
import win32api
import win32con
import win32event
import win32job
import win32process
import win32service

DESKTOP = 'FantasySmashRunner'
LOCK = 'FantasySmashOneEmulator'


def take_turn(seconds):
    """Wait until no other run is using the emulator. Returns a handle to keep for as long as this program runs, or None if time ran out."""
    handle = win32event.CreateMutex(None, False, LOCK)
    if win32event.WaitForSingleObject(handle, max(0, int(seconds * 1000))) in (win32event.WAIT_OBJECT_0, win32event.WAIT_ABANDONED):
        return handle
    return None


class BackgroundProcess:
    """The parts of subprocess.Popen that libmelee and the runner use."""

    def __init__(self, command, window=False, folder=None, low=False):
        self._desktop = None if window else win32service.CreateDesktop(DESKTOP, 0, win32con.GENERIC_ALL, None)
        self._job = win32job.CreateJobObject(None, '')
        limits = win32job.QueryInformationJobObject(self._job, win32job.JobObjectExtendedLimitInformation)
        limits['BasicLimitInformation']['LimitFlags'] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(self._job, win32job.JobObjectExtendedLimitInformation, limits)
        startup = win32process.STARTUPINFO()
        if not window:
            startup.lpDesktop = DESKTOP
        flags = win32con.CREATE_SUSPENDED | (win32con.NORMAL_PRIORITY_CLASS if window and not low else win32process.BELOW_NORMAL_PRIORITY_CLASS)
        self._handle, thread, self.pid, _ = win32process.CreateProcess(
            None, subprocess.list2cmdline([str(part) for part in command]), None, None, False, flags, None, folder and str(folder), startup)
        try:
            win32job.AssignProcessToJobObject(self._job, self._handle)
        except pywintypes.error:
            win32api.TerminateProcess(self._handle, 1)
            raise
        win32process.ResumeThread(thread)

    def pids(self):
        """This program and everything it started. Edge often hands its window to a second copy of itself."""
        return win32job.QueryInformationJobObject(self._job, win32job.JobObjectBasicProcessIdList)

    def poll(self):
        code = win32process.GetExitCodeProcess(self._handle)
        return None if code == win32con.STILL_ACTIVE else code

    def kill(self):
        if self.poll() is None:
            win32api.TerminateProcess(self._handle, 1)

    def kill_all(self):
        """End this program and everything it started."""
        win32job.TerminateJobObject(self._job, 1)

    def wait(self):
        win32event.WaitForSingleObject(self._handle, win32event.INFINITE)
        return self.poll()


def launch(console, disc, window=False):
    """Start a libmelee console's Dolphin in the background. Replaces console.run()."""
    # -b shows only the game, without Dolphin's own menus.
    console._process = BackgroundProcess([console.exe_path, *(['-b'] if window else []), '-e', disc, '-u', console.dolphin_home_path], window)
