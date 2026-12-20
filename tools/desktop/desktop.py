"""Native Windows command center with explicit, session-only league enablement."""
import ctypes
import datetime
import os
from pathlib import Path
import random
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import winreg

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/control'))
if sys.stderr is None:
    sys.stderr = sys.stdout = (ROOT / 'startup.log').open('a', encoding='utf8', buffering=1)

import win32api
import win32event
import jobs
import batch
import nightly
import library
import overnight
import matchnight
import play
import stream
from match_codes import ITEM_FREQUENCY, Match
from melee_adapter import DISC_SHA256, sha256, node_command

DISC = jobs.FOLDER / 'disc.json'
RUN = r'Software\Microsoft\Windows\CurrentVersion\Run'
APP = 'FantasySmashLocal'
BG, PANEL, TEXT, GOLD = '#080e20', '#151f39', '#eef3ff', '#ffda69'


def set_startup(on):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN) as key:
        if on:
            winreg.SetValueEx(key, APP, 0, winreg.REG_SZ, f'"{ROOT / "FantasySmash.exe"}"')
        else:
            try:
                winreg.DeleteValue(key, APP)
            except FileNotFoundError:
                pass


def startup():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN) as key:
            return bool(winreg.QueryValueEx(key, APP)[0])
    except FileNotFoundError:
        return False


def verify(path):
    if path.suffix.lower() != '.iso' or not path.is_file() or sha256(path) != DISC_SHA256:
        raise ValueError('Choose an unmodified Melee NTSC 1.02 ISO.')


def settings(fighters, stage, stocks, home, items, frequency):
    owners = {str(item): index // 2 for index, item in enumerate(items) if item is not None}
    if len(owners) != sum(item is not None for item in items):
        raise ValueError('Choose each item only once.')
    data = dict(fighters=[dict(character=c, level=l, team=i // 2, costume=0,
                               handicap=5.1875 if home == i // 2 else 5)
                          for i, (c, l) in enumerate(fighters)],
                stage=stage, stocks=stocks, minutes=8, team_attack=True,
                items=list(map(int, owners)), item_owners=owners,
                item_frequency=frequency if owners else 'off')
    Match.from_dict(data)
    return data


def accept_files(window, receive):
    # Use Tk's event dispatch. Calling Tk from a Win32 window procedure can
    # re-enter Tcl while it has released the Python interpreter lock.
    from tkinterdnd2 import DND_FILES, COPY, REFUSE_DROP

    def dropped(event):
        paths = window.tk.splitlist(event.data)
        if len(paths) != 1:
            return REFUSE_DROP
        window.after_idle(receive, paths[0])
        return COPY

    window.drop_target_register(DND_FILES)
    window.dnd_bind('<<Drop>>', dropped)


class Center:
    def __init__(self, window, check=False):
        self.window = window
        window.title('Fantasy Smash   /   Local Command Center')
        window.iconbitmap(str(ROOT / 'tools/control/icon.ico'))
        window.configure(bg=BG)
        window.minsize(840, 600)
        window.option_add('*Font', '{Segoe UI} 10')
        style = ttk.Style()
        style.theme_use('clam')
        style.configure('TCombobox', padding=5)
        style.map('TCombobox', fieldbackground=[('readonly', '#f2f5ff')], foreground=[('readonly', BG)])
        self.ready = False
        self.busy = False
        self.result = None
        self.fighters, self.items = [], []
        self.stages = sorted(batch.STAGES, key=batch.STAGE_NAMES.get)
        self.item_ids = [None] + sorted(batch.ITEMS, key=batch.ITEM_NAMES.get)

        def row(parent=window, color=BG):
            frame = tk.Frame(parent, bg=color)
            frame.pack(fill='x', padx=22, pady=6)
            return frame

        def label(parent, text, color=TEXT, size=10):
            obj = tk.Label(parent, text=text, bg=parent['bg'], fg=color,
                           font=('Segoe UI', size, 'bold'), anchor='w')
            obj.pack(side='left', padx=6, pady=4)
            return obj

        def button(parent, text, command, primary=False):
            obj = tk.Button(parent, text=text, bg=GOLD if primary else '#304366',
                            fg=BG if primary else TEXT, relief='flat', cursor='hand2',
                            padx=13, pady=6, command=lambda: self.guard(command))
            obj.pack(side='left', padx=5)
            return obj

        def toggle(parent, text, value=False, command=None):
            var = tk.BooleanVar(value=value)
            tk.Checkbutton(parent, text=text, variable=var, bg=BG, fg=TEXT, selectcolor=PANEL,
                           activebackground=BG, activeforeground=GOLD, command=command).pack(side='left', padx=8)
            return var

        def choice(parent, values, index=0, width=16):
            box = ttk.Combobox(parent, values=values, width=width, state='readonly')
            box.current(index)
            box.pack(side='left', padx=5, pady=3)
            return box

        header = row()
        label(header, 'FANTASY SMASH', GOLD, 18)
        label(header, 'LOCAL COMMAND CENTER', '#a4bae4')
        self.league = matchnight.Panel(self)
        button(header, 'League matches', self.league.show, True)
        self.auto = toggle(header, 'Open at sign-in', startup(), lambda: self.guard(lambda: set_startup(self.auto.get())))
        disc = row()
        button(disc, 'Choose ISO', lambda: self.choose(filedialog.askopenfilename(filetypes=[('Melee disc', '*.iso')])))
        self.disc = label(disc, 'Drop your Melee NTSC 1.02 ISO anywhere in this window.', '#b6caf0')
        teams = row()
        for side, name, color in [(0, 'RED TEAM', '#ff909a'), (1, 'BLUE TEAM', '#86bbff')]:
            panel = tk.Frame(teams, bg=PANEL)
            panel.pack(side='left', fill='both', expand=True, padx=4)
            label(row(panel, PANEL), name, color, 12)
            for _ in range(2):
                line = row(panel, PANEL)
                self.fighters.append((choice(line, batch.CHARACTER_NAMES, width=20),
                                      choice(line, [f'Lv. {n}' for n in range(1, 10)], 8, 7)))
            line = row(panel, PANEL)
            for _ in range(2):
                self.items.append(choice(line, ['No item'] + [batch.ITEM_NAMES[i] for i in self.item_ids[1:]], width=13))
        rules = row()
        self.stage = choice(rules, [batch.STAGE_NAMES[i] for i in self.stages], width=23)
        self.stocks = choice(rules, [f'{n} stocks' for n in range(1, 100)], 3, 9)
        self.home = choice(rules, ['Red home', 'Blue home', 'Neutral'], 2, 11)
        self.frequency = choice(rules, [f'Items: {f.replace("_", " ")}' for f in ITEM_FREQUENCY], 3, 16)
        self.shuffle()
        actions = row()
        self.play = button(actions, 'Play match', self.start, True)
        button(actions, 'Shuffle', self.shuffle)
        self.full = toggle(actions, 'Full screen')
        self.record = toggle(actions, 'Save video')
        button(actions, 'Stop match', self.stop)
        self.status = label(row(), 'Ready', GOLD)
        balance = row()
        label(balance, 'BALANCE  /  until')
        self.until = ttk.Entry(balance, width=6)
        self.until.insert(0, '08:00')
        self.until.pack(side='left', padx=4)
        self.run = button(balance, 'Start', self.simulate)
        button(balance, 'Stop', self.stop_balance)
        self.count = label(balance, '', '#b6caf0')
        views = row()
        button(views, 'Recent matches', lambda: library.show(window, 'Recent matches'))
        button(views, 'Results', lambda: library.show(window, 'Fighters'))
        button(views, 'Nightly schedule', self.schedule)
        self.memory = label(views, '', '#b6caf0')
        files = row()
        for name, path in [('Replays', jobs.FOLDER / 'matches'), ('Videos', stream.RECORDINGS),
                           ('Balance results', nightly.NIGHTS), ('Logs', jobs.FOLDER)]:
            button(files, name, lambda folder=path: self.open_folder(folder))
        accept_files(window, self.choose)
        if not check:
            self.choose((jobs.read_json(DISC) or {}).get('path'))
            self.refresh()

    def guard(self, command):
        try:
            command()
        except Exception as error:
            messagebox.showerror('Fantasy Smash', str(error))

    def open_folder(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        os.startfile(folder)

    def choose(self, raw):
        if not raw or self.busy:
            return
        path = Path(raw)
        self.ready, self.busy = False, True
        self.disc.config(text='Checking disc image…')
        def check_disc():
            try:
                verify(path)
                jobs.write_json(DISC, {'path': str(path)})
                self.result = (path, None)
            except (OSError, ValueError) as error:
                self.result = (None, str(error))
        threading.Thread(target=check_disc, daemon=True).start()

    def shuffle(self):
        for (fighter, _), index in zip(self.fighters, random.sample(range(26), 4)):
            fighter.current(index)
        self.stage.current(random.randrange(len(self.stages)))

    def start(self):
        if not self.ready or jobs.is_watching() or jobs.league_on():
            return
        match = settings([(f.current(), l.current()+1) for f,l in self.fighters],
                         self.stages[self.stage.current()], self.stocks.current()+1, self.home.current(),
                         [self.item_ids[i.current()] for i in self.items], list(ITEM_FREQUENCY)[self.frequency.current()])
        if self.record.get() and (not stream.PROGRAM.exists() or not stream.room()):
            raise ValueError('Recording needs OBS and at least 5 GB free.')
        jobs.start_watch(match, self.full.get(), self.record.get())

    def stop(self):
        if jobs.is_watching() and jobs.watching().get('pid'):
            jobs.stop_watch()

    def simulate(self):
        if self.ready and not jobs.is_watching() and not jobs.league_on() and not jobs.balance():
            datetime.time.fromisoformat(self.until.get())
            jobs.start_balance(self.until.get())
            self.run.config(state='disabled')

    def schedule(self):
        enabled = overnight.schedule()
        if not enabled and not self.ready:
            raise ValueError('Verify an ISO before scheduling games.')
        question = ('Turn off nightly balance games?' if enabled else
                    'Play hidden balance games every night from midnight to 8 AM? Windows can wake this PC while you are signed in.')
        if messagebox.askyesno('Nightly balance games', question):
            overnight.schedule(not enabled)
            messagebox.showinfo('Nightly balance games', 'Schedule off.' if enabled else 'Schedule on.')

    def stop_balance(self):
        current = jobs.balance()
        if current:
            jobs.stop(current)
            threading.Thread(target=nightly.write_report, daemon=True).start()

    def refresh(self):
        if self.result:
            path, error = self.result
            self.result, self.busy, self.ready = None, False, bool(path)
            if path:
                os.environ['FS_LOCAL_DISC'] = str(path)
            self.disc.config(text=f'Verified   /   {path.name[:56]}' if path else error[:75])
        try:
            game = jobs.watching() or {}
            playing = jobs.is_watching() or jobs.league_on()
            info = jobs.balance_status()
            self.play.config(state='normal' if self.ready and not playing else 'disabled')
            self.run.config(state='normal' if self.ready and not playing and not info['running'] else 'disabled')
            self.memory.config(text=f'{nightly.free_memory_mb():,} MB free')
            progress = f"{info['thisRun']} this run to {info['until']} / " if info['running'] else ''
            self.count.config(text=progress + f"{info['total']} games")
            title = game.get('error') or game.get('state', 'No match yet').capitalize()
            if game.get('state') == 'finished':
                title = {0:'Red won', 1:'Blue won'}.get(game.get('winner'), 'No winner')
                title += '   /   Check replay settings' if game.get('wrong') else '   /   Replay verified'
            if self.league.enabled() or jobs.league_on():
                title = 'League matches  /  ' + self.league.status.get()
            self.status.config(text=(title + '  ' + game.get('video',''))[:92])
        finally:
            self.window.after(1200, self.refresh)


def main():
    os.environ['FS_DESKTOP'] = '1'
    check = '--check' in sys.argv
    lock = win32event.CreateMutex(None, False, APP)
    if win32api.GetLastError() == 183 and not check:
        return
    ctypes.windll.user32.SetProcessDPIAware()
    from tkinterdnd2 import Tk
    window = Tk()
    window.withdraw()
    center = Center(window, check)
    if check:
        import league
        center.league.show()
        center.league.win.withdraw()
        for file in (stream.PROGRAM, stream.GUARD, ROOT / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe'):
            if not file.is_file():
                raise FileNotFoundError(file)
        for script in ('extract-stats.ts','verify-replay.ts','live-stats.ts'):
            subprocess.run([node_command(script)[0], '--check', node_command(script)[1]],
                           creationflags=subprocess.CREATE_NO_WINDOW, check=True)
        window.destroy()
        return
    window.deiconify()
    window.mainloop()


if __name__ == '__main__':
    main()
