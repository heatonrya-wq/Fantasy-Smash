"""Native local match library and sortable balance results."""
import datetime
import queue
import threading
import tkinter as tk
from tkinter import ttk

import game_balance
import games
import jobs
import nightly
import reports

VIEWS = {'Recent matches':'history', 'Fighters':'fighters', 'Items':'items', 'Levels':'levels',
         'Level pairs':'levelPairs', 'Level lead':'levelLeads', 'Home boost':'boosts',
         'Levels and boosts':'settings', 'Stages':'stages', 'Partners':'partners',
         'Fighters by stage':'fighterStages'}
LABELS = {'date':'Played', 'game':'Game', 'red':'Red team', 'blue':'Blue team', 'stage':'Stage', 'winner':'Winner',
          'name':'Name', 'games':'Games', 'won':'Won', 'winRate':'Win %', 'points':'Win effect (pp)', 'low':'Low', 'high':'High',
          'fantasy':'Fantasy pts', 'fantasyMargin':'Margin', 'minutes':'Minutes', 'damage':'Damage / stock', 'sds':'SD %'}


def history(game_id=None):
    for row in jobs.history(100, game_id):
        settings, game = row['settings'], games.get(row.get('game', 'melee'))
        def team(side):
            return ' + '.join(f"{game.characters[f['character']]} ({f['level']})"
                              for f in settings['fighters'] if f['team'] == side)
        yield dict(date=datetime.datetime.fromtimestamp(row['since']).strftime('%Y-%m-%d %H:%M'),
                   game=game.name, red=team(0), blue=team(1), stage=game.stages.get(settings['stage'], '?'),
                   winner={0:'Red',1:'Blue'}.get(row['winner'], 'Draw'))


def show(parent, initial, game_id='melee'):
    game = games.get(game_id)
    views = VIEWS if game_id == 'melee' else {
        'Recent matches':'history', 'Fighters':'fighters', 'Levels':'levels', 'Stages (red wins)':'stages'}
    win = tk.Toplevel(parent, bg='#101a32')
    win.title(f'Fantasy Smash   /   {game.name} results')
    win.geometry('960x550')
    bar = tk.Frame(win, bg='#101a32')
    bar.pack(fill='x', padx=15, pady=14)
    select = ttk.Combobox(bar, state='readonly', values=list(views), width=22)
    select.set(initial)
    select.pack(side='left')
    note = tk.Label(bar, bg='#101a32', fg='#ffda69')
    note.pack(side='left', padx=12)
    frame = ttk.Frame(win)
    frame.pack(expand=True, fill='both', padx=15, pady=(0,15))
    table = ttk.Treeview(frame, show='headings')
    table.tag_configure('clear', background='#fff1be', foreground='#121a30')
    for orientation, side, fill, scroll, axis in [('horizontal','bottom','x',table.xview,'xscrollcommand'),
                                                  ('vertical','right','y',table.yview,'yscrollcommand')]:
        scrollbar = ttk.Scrollbar(frame, orient=orientation, command=scroll)
        scrollbar.pack(side=side, fill=fill)
        table.configure(**{axis:scrollbar.set})
    table.pack(expand=True, fill='both')

    def draw(rows, key, order=None, reverse=False):
        table.delete(*table.get_children())
        fields = [k for k in LABELS if rows and k in rows[0]]
        table.configure(columns=fields)
        chance = key in ('levels','levelPairs','levelLeads','boosts')
        for k in fields:
            title = 'Win %' if k == 'points' and chance else LABELS[k]
            if k == order:
                title += ' ▼' if reverse else ' ▲'
            table.heading(k, text=title, command=lambda name=k: draw(rows,key,name,not reverse if name == order else False))
            table.column(k, width=260 if k in ('red','blue','name') else 155 if k in ('stage','date') else 106)
        if order:
            rows = sorted(rows, key=lambda row: (row[order] is None,row[order]), reverse=reverse)
        def format_cell(value):
            if value is None:
                return '–'
            return f'{value:.2f}' if isinstance(value,float) else str(value)
        for row in rows:
            table.insert('', 'end', values=[format_cell(row[k]) for k in fields], tags=('clear',) if row.get('clear') else ())

    results = queue.Queue()
    def load(key):
        try:
            if key == 'history':
                rows = list(history(game_id))
                results.put((rows, f'{len(rows)} recent matches' if rows else 'No local matches yet.'))
            elif game_id != 'melee':
                total, rows = game_balance.report(game, nightly.balance_root(game_id), key)
                results.put((rows, f'{total} matches · Observed wins per appearance' if total else 'No results yet.'))
            else:
                stats = reports.stats() if nightly.report_folders() else {'games':0}
                rows = stats[key] if stats['games'] else []
                message = f"{stats['games']} games · Low and high show the 95% range." if rows else 'No results yet. Pair reports need 10 games together.'
                results.put((rows, message))
        except Exception as error:
            results.put(([], str(error)[:90]))

    def poll(key):
        if results.empty():
            win.after(120, poll, key)
            return
        rows, message = results.get()
        note.configure(text=message)
        draw(rows,key)
        select.configure(state='readonly')
        refresh.configure(state='normal')

    def update(*_):
        key = views[select.get()]
        note.configure(text='Reading local results…')
        select.configure(state='disabled')
        refresh.configure(state='disabled')
        threading.Thread(target=load,args=(key,),daemon=True).start()
        poll(key)

    refresh = ttk.Button(bar, text='Refresh', command=update)
    refresh.pack(side='right')
    select.bind('<<ComboboxSelected>>', update)
    update()
    return win
