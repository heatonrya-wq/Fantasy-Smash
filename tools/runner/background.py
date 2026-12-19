"""Launch a Windows program without touching the user's screen, keyboard or mouse.

The program gets its own hidden desktop, so it cannot show a window or take focus. It
runs below normal priority, inside a job that closes it if the runner dies.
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


class BackgroundProcess:
    """The parts of subprocess.Popen that libmelee and the runner use."""

    def __init__(self, command):
        self._desktop = win32service.CreateDesktop(DESKTOP, 0, win32con.GENERIC_ALL, None)
        self._job = win32job.CreateJobObject(None, '')
        limits = win32job.QueryInformationJobObject(self._job, win32job.JobObjectExtendedLimitInformation)
        limits['BasicLimitInformation']['LimitFlags'] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(self._job, win32job.JobObjectExtendedLimitInformation, limits)
        startup = win32process.STARTUPINFO()
        startup.lpDesktop = DESKTOP
        flags = win32con.CREATE_SUSPENDED | win32process.BELOW_NORMAL_PRIORITY_CLASS
        self._handle, thread, self.pid, _ = win32process.CreateProcess(
            None, subprocess.list2cmdline([str(part) for part in command]), None, None, False, flags, None, None, startup)
        try:
            win32job.AssignProcessToJobObject(self._job, self._handle)
        except pywintypes.error:
            win32api.TerminateProcess(self._handle, 1)
            raise
        win32process.ResumeThread(thread)

    def poll(self):
        code = win32process.GetExitCodeProcess(self._handle)
        return None if code == win32con.STILL_ACTIVE else code

    def kill(self):
        if self.poll() is None:
            win32api.TerminateProcess(self._handle, 1)

    def wait(self):
        win32event.WaitForSingleObject(self._handle, win32event.INFINITE)
        return self.poll()


def launch(console, disc):
    """Start a libmelee console's Dolphin in the background. Replaces console.run()."""
    console._process = BackgroundProcess([console.exe_path, '-e', disc, '-u', console.dolphin_home_path])
