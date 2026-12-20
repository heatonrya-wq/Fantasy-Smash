"""Opt-in midnight balance games. Independent of opening the app at sign-in."""
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/control'))
import jobs
import nightly

TASK = 'Fantasy Smash Local nightly games'


def schedule(on=None):
    import win32com.client
    service = win32com.client.Dispatch('Schedule.Service')
    service.Connect()
    folder = service.GetFolder('\\')
    existing = next((t for t in folder.GetTasks(0) if t.Name == TASK), None)
    if on is None:
        return bool(existing and existing.Enabled)
    if existing:
        existing.Enabled = on
    elif on:
        definition = service.NewTask(0)
        definition.RegistrationInfo.Description = 'Play local balance games from midnight until 8 AM while signed in.'
        daily = definition.Triggers.Create(2)
        daily.StartBoundary = '2026-01-01T00:00:00'
        daily.DaysInterval = 1
        action = definition.Actions.Create(0)
        action.Path = str(Path(sys.executable).with_name('pythonw.exe'))
        action.WorkingDirectory = str(ROOT)
        action.Arguments = subprocess.list2cmdline(['-B', '-s', '-E', str(Path(__file__).resolve())])
        definition.Settings.WakeToRun = True
        definition.Settings.ExecutionTimeLimit = 'PT9H'
        definition.Principal.LogonType = 3
        folder.RegisterTaskDefinition(TASK, definition, 2, '', '', 3)


if __name__ == '__main__':
    disc = (jobs.read_json(jobs.FOLDER / 'disc.json') or {}).get('path')
    if disc and Path(disc).is_file() and not jobs.balance():
        os.environ['FS_LOCAL_DISC'] = disc
        nightly.main()
