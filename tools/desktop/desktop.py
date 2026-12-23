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
import spirit_tests
import stream
import games
import ultimate_eden
import ultimate_pc
from match_codes import Match
from melee_adapter import node_command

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


def verify(path, game='melee'):
    """Raises ValueError unless the file is this game's image. Returns its fingerprint."""
    return games.get(game).check_image(path)


def read_disc():
    """The chosen image of each game. Older versions kept only Melee's path, which overnight.py still reads."""
    kept = jobs.read_json(DISC) or {}
    chosen = dict(kept.get('games') or {})
    if kept.get('path') and 'melee' not in chosen:
        chosen['melee'] = {'path': kept['path']}
    return chosen


def save_disc(game, path, fingerprint):
    chosen = read_disc()
    noticed = game in chosen and chosen[game].get('sha256') not in (None, fingerprint)
    chosen[game] = {'path': str(path), 'sha256': fingerprint}
    jobs.write_json(DISC, {'path': chosen.get('melee', {}).get('path'), 'games': chosen})
    return noticed


FINAL_SMASH_METER = {'ultimate': 104}  # as in league matches: Final Smashes come from the meter, and its Smash Ball stays off
NO_HOME_BOOST = set()  # games whose adapter can't set handicaps (docs/game-parity.md, step P.2)


def settings(fighters, stage, stocks, home, items, frequency, game='melee'):
    owners = {str(item): index // 2 for index, item in enumerate(items) if item is not None}
    if len(owners) != sum(item is not None for item in items):
        raise ValueError('Choose each item only once.')
    boost = 5 if game in NO_HOME_BOOST else 5.1875  # as in league matches
    data = dict(fighters=[dict(character=c, level=l, team=i // 2, costume=0,
                               handicap=boost if home == i // 2 else 5)
                          for i, (c, l) in enumerate(fighters)],
                stage=stage, stocks=stocks, minutes=8, team_attack=True,
                items=list(map(int, owners)), item_owners=owners,
                item_frequency=frequency if owners else 'off', **({'final_smash_meter': True} if game in FINAL_SMASH_METER else {}))
    if game == 'melee':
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
        self.image = None
        self.fighters, self.items = [], []
        self.games = games.playable()
        self.game = self.games[0]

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
        self.picker = choice(disc, [g.name for g in self.games], width=30)
        self.picker.bind('<<ComboboxSelected>>', lambda _: self.guard(lambda: self.set_game(self.games[self.picker.current()])))
        button(disc, 'Choose game file', lambda: self.choose(filedialog.askopenfilename(
            filetypes=[(self.game.name, ' '.join('*' + kind for kind in self.game.image_kinds))])))
        self.disc = label(disc, '', '#b6caf0')
        teams = row()
        for side, name, color in [(0, 'RED TEAM', '#ff909a'), (1, 'BLUE TEAM', '#86bbff')]:
            panel = tk.Frame(teams, bg=PANEL)
            panel.pack(side='left', fill='both', expand=True, padx=4)
            label(row(panel, PANEL), name, color, 12)
            for _ in range(2):
                line = row(panel, PANEL)
                self.fighters.append((choice(line, ['-'], width=20), choice(line, ['-'], width=7)))
            line = row(panel, PANEL)
            for _ in range(2):
                self.items.append(choice(line, ['-'], width=13))
        rules = row()
        self.stage = choice(rules, ['-'], width=23)
        self.stocks = choice(rules, ['-'], width=9)
        self.home = choice(rules, ['Red home', 'Blue home', 'Neutral'], 2, 11)
        self.frequency = choice(rules, ['-'], width=16)
        self.set_game(self.game, choose=False)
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
        spirits = row()
        label(spirits, 'TRAIT TESTS')
        self.spirits = button(spirits, 'Turn on', self.switch_spirits)
        self.show_spirits = toggle(spirits, 'Show the matches', spirit_tests.shown(), lambda: self.guard(lambda: spirit_tests.show_matches(self.show_spirits.get())))
        self.normal_spirits = toggle(spirits, 'At normal speed', spirit_tests.normal_speed(), lambda: self.guard(lambda: spirit_tests.play_at_normal_speed(self.normal_spirits.get())))
        button(spirits, 'Report', self.report_spirits)
        button(spirits, 'Live page', lambda: jobs.start(Path(spirit_tests.__file__).with_name('trait_page.py')))
        button(spirits, 'Files', lambda: self.open_folder(spirit_tests.ROOT))
        self.spirits_line = label(row(), '', '#b6caf0')
        views = row()
        button(views, 'Recent matches', lambda: library.show(window, 'Recent matches', self.game.id))
        button(views, 'Results', lambda: library.show(window, 'Fighters', self.game.id))
        button(views, 'Nightly schedule', self.schedule)
        self.memory = label(views, '', '#b6caf0')
        files = row()
        for name, path in [('Replays', jobs.FOLDER / 'matches'), ('Videos', stream.RECORDINGS),
                           ('Balance results', None), ('Logs', jobs.FOLDER)]:
            button(files, name, lambda folder=path: self.open_folder(folder or nightly.balance_root(self.game.id)))
        accept_files(window, lambda raw: self.guard(lambda: self.choose(raw)))
        if not check:
            self.choose(read_disc().get(self.game.id, {}).get('path'))
            self.refresh()

    def guard(self, command):
        try:
            command()
        except Exception as error:
            messagebox.showerror('Fantasy Smash', str(error))

    def open_folder(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        os.startfile(folder)

    def set_game(self, game, choose=True):
        """Show this game's fighters, stages and items, and its chosen file."""
        if self.busy:
            raise ValueError('Wait until the game file has been checked.')
        self.game, self.ready, self.image = game, False, None
        self.home.configure(state='disabled' if game.id in NO_HOME_BOOST else 'readonly')
        if game.id in NO_HOME_BOOST:
            self.home.current(2)
        self.picker.current(self.games.index(game))
        self.stages = sorted(game.stages, key=game.stages.get)
        self.item_ids = [None] + sorted((i for i in game.items if i != FINAL_SMASH_METER.get(game.id)), key=game.items.get)
        for fighter, level in self.fighters:
            fighter['values'] = [game.characters[i] for i in game.fighter_ids]  # fighters only, by position
            level['values'] = [f'Lv. {n}' for n in game.levels]
            level.current(len(game.levels) - 1)
        for item in self.items:
            item['values'] = ['No item'] + [game.items[i] for i in self.item_ids[1:]]
            item.current(0)
        self.stage['values'] = [game.stages[i] for i in self.stages]
        self.stocks['values'] = [f'{n} stocks' for n in game.stocks]
        self.stocks.current(min(3, len(game.stocks) - 1))
        self.frequency['values'] = [f'Items: {f.replace("_", " ")}' for f in game.item_frequencies]
        self.frequency.current(min(3, len(game.item_frequencies) - 1))
        self.shuffle()
        self.disc.config(text=f'Drop {game.image_label} anywhere in this window.')
        if choose:
            self.choose(read_disc().get(game.id, {}).get('path'))

    def choose(self, raw):
        if not raw or self.busy:
            return
        path, game = Path(raw), self.game
        if path.name.lower().endswith('.miis.zip'):
            ultimate_pc.load_miis(path)
            messagebox.showinfo('Fantasy Smash', 'The league Miis are in place.')
            return
        self.ready, self.busy = False, True
        self.disc.config(text='Checking game file…')
        def check_disc():
            try:
                changed = save_disc(game.id, path, verify(path, game.id))
                self.result = (game, path, 'Changed since last time   /   ' if changed else '', None)
            except (OSError, ValueError) as error:
                self.result = (game, None, '', str(error))
        threading.Thread(target=check_disc, daemon=True).start()

    def bring_ultimate(self):
        """A new PC: copy the player's own keys, firmware and save from the Eden that already plays their Ultimate."""
        needs = ', '.join(ultimate_pc.missing())
        self.disc.config(text=f'Ultimate still needs {needs}.')
        if not messagebox.askokcancel('Fantasy Smash', f'Ultimate still needs {needs} on this PC.\n\nChoose the folder of an Eden that '
                                      'already plays your Ultimate. They are copied from it, and it is left as it is.'):
            return
        folder = filedialog.askdirectory(title='Eden folder')
        if not folder:
            return
        ultimate_pc.bring(folder)
        miis = ultimate_pc.missing_miis()
        if miis:
            messagebox.showinfo('Fantasy Smash', f'This save has no Mii fighter for {", ".join(miis)}.\n\nOn the PC that has them, run '
                                'ultimate_pc.py save-miis, then drop that file in this window.')
        self.choose(read_disc().get('ultimate', {}).get('path'))

    def shuffle(self):
        for (fighter, _), index in zip(self.fighters, random.sample(range(len(self.game.fighter_ids)), 4)):
            fighter.current(index)
        self.stage.current(random.randrange(len(self.stages)))

    def start(self):
        if not self.ready or jobs.is_watching() or jobs.league_on():
            return
        game = self.game
        if not game.ready:
            raise ValueError(f'{game.name} can’t be played yet.')
        match = settings([(game.fighter_ids[f.current()], game.levels[l.current()]) for f,l in self.fighters],
                         self.stages[self.stage.current()], game.stocks[self.stocks.current()], self.home.current(),
                         [self.item_ids[i.current()] for i in self.items], game.item_frequencies[self.frequency.current()], game.id)
        if self.record.get() and (not stream.PROGRAM.exists() or not stream.room()):
            raise ValueError('Recording needs OBS and at least 5 GB free.')
        jobs.start_watch(match, self.full.get(), self.record.get(), game.id, self.image)

    def stop(self):
        if jobs.is_watching() and jobs.watching().get('pid'):
            jobs.stop_watch()

    def simulate(self):
        if self.ready and not jobs.is_watching() and not jobs.league_on() and not jobs.balance():
            datetime.time.fromisoformat(self.until.get())
            jobs.start_balance(self.until.get(), self.game.id, self.image)
            self.run.config(state='disabled')

    def switch_spirits(self):
        if spirit_tests.switch()['on']:
            return spirit_tests.turn_off()
        image = read_disc().get('ultimate', {}).get('path')
        if not image or not Path(image).is_file():
            raise ValueError('Choose the Ultimate game file first.')
        spirit_tests.turn_on(image)

    def report_spirits(self):
        def write():
            import spirit_stats
            path = spirit_tests.ROOT / 'report.txt'
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(spirit_stats.report(spirit_stats.spirit_runs.played(spirit_tests.ROOT)), encoding='utf8')
            os.startfile(path)
        threading.Thread(target=write, daemon=True).start()

    def schedule(self):
        enabled = overnight.schedule()
        if not enabled and not self.ready:
            raise ValueError('Verify a game file before scheduling games.')
        current = overnight.selected()
        question = (f'Turn off nightly balance games for {games.get(current).name}?' if enabled else
                    f'Play hidden {self.game.name} games every night from midnight to 8 AM? Windows can wake this PC while you are signed in.')
        if messagebox.askyesno('Nightly balance games', question):
            overnight.schedule(not enabled, self.game.id)
            messagebox.showinfo('Nightly balance games', 'Schedule off.' if enabled else 'Schedule on.')

    def stop_balance(self):
        current = jobs.balance()
        if current:
            jobs.stop(current)
            if current.get('game', 'melee') == 'melee':
                threading.Thread(target=nightly.write_report, daemon=True).start()

    def refresh(self):
        if self.result:
            game, path, note, error = self.result
            self.result, self.busy = None, False
            if game is self.game:
                self.ready, self.image = bool(path), path
                self.disc.config(text=f'{note}Verified   /   {path.name[:56]}' if path else error[:75])
            if path and game.id == 'ultimate' and game is self.game and ultimate_pc.missing():
                self.ready = False
                self.window.after_idle(lambda: self.guard(self.bring_ultimate))
            if path and game.id == 'melee':
                os.environ['FS_LOCAL_DISC'] = str(path)  # league matches and balance games play Melee
        try:
            spirit_tests.tend()
            self.spirits.config(text='Turn off' if spirit_tests.switch()['on'] else 'Turn on')
            self.spirits_line.config(text=spirit_tests.describe()[:110])
            game = jobs.watching() or {}
            playing = jobs.is_watching() or jobs.league_on()
            info = jobs.balance_status(self.game.id)
            self.play.config(state='normal' if self.ready and not playing else 'disabled')
            self.run.config(state='normal' if self.ready and not playing and not info['running'] else 'disabled')
            self.memory.config(text=f'{nightly.free_memory_mb():,} MB free')
            progress = f"{info['thisRun']} this run to {info['until']} / " if info['running'] else ''
            if info['running'] and info['game'] != self.game.id:
                progress = f"{info['game']} running / "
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
        for file in (stream.PROGRAM, stream.GUARD, ROOT / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe', ROOT / '.runner-local/dolphin-2609b/app/Dolphin.exe',
                     ROOT / '.runner-local/cemu-2.6/app/Cemu.exe', ROOT / '.runner-local/azahar-2127.1.1/app/azahar.exe', ultimate_eden.EDEN / 'eden.exe', ultimate_eden.BUILT, ultimate_eden.SKYLINE_ZIP, ultimate_eden.SETTINGS):
            if not file.is_file():
                raise FileNotFoundError(file)
        for script in ('extract-stats.ts','verify-replay.ts','live-stats.ts'):
            command = node_command(script)
            if command[-1].endswith('.ts'):
                # Source builds use node --import tsx. Compile without executing the live reader.
                check_command = [command[0], '-e', "require('esbuild').buildSync({entryPoints:[process.argv[1]],"
                                 "bundle:true,platform:'node',write:false})", command[-1]]
            else:
                check_command = [command[0], '--check', command[-1]]
            subprocess.run(check_command, cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW, check=True)
        window.destroy()
        return
    window.deiconify()
    window.mainloop()


if __name__ == '__main__':
    main()
