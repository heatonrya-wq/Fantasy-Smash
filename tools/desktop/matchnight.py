"""Native league controls. Only explicit enablement joins the website election."""
import os
import queue
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import uuid

import jobs
import connection
import lives
import remote
import server
import service
import stream
import testsite
import youtube

BG, FG, GOLD = '#101a32', '#eef3ff', '#ffda69'
DISPLAY = jobs.FOLDER / 'display.json'  # the last "Show on" choice


def default_display(ids, saved):
    """The last choice if it still exists, else the second screen (the TV), else the main one. Like the old command center page."""
    if saved in ids:
        return ids.index(saved)
    screens = [i for i in ids if i not in ('offscreen', 'hidden')]
    return ids.index(screens[1] if len(screens) > 1 else screens[0]) if screens else len(ids) - 1


class Session:
    """One in-memory enablement, renewed before the site's 60-second expiry."""
    def __init__(self, link, form):
        self.api = service.Api(link['api'],link['token'])
        self.form = form
        self.session = str(uuid.uuid4())
        self.cancel = threading.Event()
        self.role = 'Connecting'
        self.worker = False
        self.done = False
        self.deadline = 0

    def lease(self, stop=False):
        return self.api.post('/runner/lease', {'session':self.session,'stop':stop}, timeout=7)['role']

    def stop_worker(self):
        if self.worker:
            if jobs.league_on():
                jobs.stop_league(True)
            if self.form['stream']:
                stream.forget_key()
                try:
                    self.api.post('/runner/video', {'videoId':None}, timeout=4,
                                  headers={'x-match-session':self.session})
                except (service.ApiError, *service.CONNECTION_ERRORS):
                    pass
            self.worker = False

    def run(self):
        try:
            while not self.cancel.is_set():
                if self.worker and not jobs.league_on():
                    self.role = (jobs.league() or {}).get('error') or 'Off'
                    break
                started = time.monotonic()
                try:
                    role = self.lease()
                except service.CONNECTION_ERRORS:
                    self.role = 'Reconnecting'
                    if self.worker and time.monotonic() >= self.deadline:
                        self.stop_worker()
                    self.cancel.wait(3)
                    continue
                if self.cancel.is_set():
                    break
                if role == 'active':
                    self.deadline = started + 35
                    self.role = 'Active'
                    if not self.worker:
                        if jobs.is_watching():
                            self.role = 'Waiting for local match'
                            self.lease(True)
                        else:
                            os.environ['FS_MATCH_SESSION'] = self.session
                            try:
                                server.start_league(self.form)
                                self.worker = True
                            finally:
                                os.environ.pop('FS_MATCH_SESSION',None)
                else:
                    self.stop_worker()
                    self.role = 'Standby'
                    if role == 'yield':
                        self.lease(True)
                self.cancel.wait(8)
        except service.ApiError as error:
            self.role = {401:'Pair this PC again',409:'Another session is using this code. Retry in a minute.',
                         404:'This site needs the Match PC update.'}.get(error.status, f'Site error {error.status}')
        except Exception as error:
            self.role = str(error)
        finally:
            try:
                self.stop_worker()
                self.lease(True)
            except (service.ApiError, *service.CONNECTION_ERRORS):
                pass  # The server also expires unrenewed sessions.
            finally:
                if self.cancel.is_set():
                    self.role = 'Off'
                self.done = True


class Panel:
    def __init__(self, center):
        self.center = center
        self.parent = center.window
        self.win = None
        self.session = None
        self.pending = queue.Queue()
        self.notice = tk.StringVar(value='')
        self.status = tk.StringVar(value='League matches off')
        self.parent.protocol('WM_DELETE_WINDOW', self.close)
        self.remote = remote.Remote(self)
        self.remote.start()
        self.youtube = tk.StringVar(value='')
        self.lives = lives.Worker()
        self.lives.start()
        self.poll()

    def enabled(self):
        return self.session is not None and not self.session.done

    def close(self):
        if self.enabled() or jobs.league_on():
            if not messagebox.askyesno('End session?', 'Exit and stop the league worker now? An unfinished game may need to restart.'):
                return
            if self.enabled():
                self.session.cancel.set()
            if jobs.league_on():
                jobs.stop_league(True)
            stream.forget_key()
        self.parent.destroy()

    def poll(self):
        self.remote.poll()
        self.youtube.set(self.lives.words())
        while not self.pending.empty():
            callback, value, problem = self.pending.get()
            if self.win and self.win.winfo_exists():
                if problem:
                    self.notice.set(problem)
                else:
                    callback(value)
        job = jobs.league() or {}
        parts = [self.session.role if self.session else 'Off']
        if jobs.league_on() or job.get('state') == 'failed':
            match, cue = job.get('match') or {}, job.get('cue') or {}
            parts.append(job.get('error') or cue.get('label') or ('Waiting for YouTube to show the video' if job.get('state') == 'soon' and job.get('waitingFor') else job.get('state','')))
            if match:
                parts.append(f"Game {match.get('game')}   {' + '.join(match.get('away',[]))} at {' + '.join(match.get('home',[]))}   {match.get('score')}")
            if job.get('streaming'):
                parts.append(job['streaming'].get('error') or job['streaming'].get('warning') or job['streaming'].get('state',''))
            if job.get('stopping'):
                parts.append('Stopping after this match')
        self.status.set('  ·  '.join(str(x) for x in parts if x))
        if self.win and self.win.winfo_exists() and getattr(self,'refresh_stream',None):
            try:
                self.refresh_stream()
            except Exception:  # noqa: BLE001 - only a convenience
                pass
        self.parent.after(750,self.poll)

    def async_call(self, fn, callback):
        self.notice.set('Contacting site…')
        def run():
            try:
                self.pending.put((callback,fn(),None))
            except Exception as e:
                self.pending.put((callback,None,str(e)))
        threading.Thread(target=run,daemon=True).start()

    def available(self):
        if self.enabled() or jobs.league_on():
            raise ValueError('Turn off league matches first.')

    def checked(self, form, test=False):
        """Refuses a start that can't work, from the window or from the website."""
        chosen = (jobs.read_json(jobs.FOLDER / 'disc.json') or {}).get('games') or {}
        if not os.environ.get('FS_LOCAL_DISC') and not any(os.path.isfile(g.get('path') or '') for g in chosen.values()):
            raise ValueError('Verify a game file first.')
        if not connection.load() and not (test and testsite.on()):
            raise ValueError('Pair this PC using a code from Admin → Match PC.')
        if form['screen']=='hidden' and (form['stream'] or form['record']):
            raise ValueError('Choose a display or Off screen for video.')
        if form['stream'] and not (stream.view()['key'] and (stream.view()['video'] or youtube.connected())):
            raise ValueError('Save the YouTube credentials first.')
        if form['record']:
            server.refuse_video()
        if form['screen']=='offscreen' and not (form['stream'] or form['record']):
            raise ValueError('Off screen requires recording or streaming.')
        return form

    def begin(self, mode, form):
        """Turns on league matches, or plays the practice match in the form."""
        self.available()
        self.checked(form)
        if mode == 'league':
            self.session = Session(connection.load(),form)
            threading.Thread(target=self.session.run,daemon=True).start()
        else:
            server.start_league(form)

    def start(self, mode):
        self.available()
        form = self.checked(dict(screen=self.displays[self.display.current()],stream=self.sending.get(),record=self.record.get()),mode == 'test')
        if mode == 'league':
            self.begin(mode,form)
        elif mode == 'practice':
            if min(self.home.current(), self.away.current()) < 0:
                raise ValueError('Load the teams and choose both sides.')
            form['practice'] = [self.teams[i]['id'] for i in (self.home.current(), self.away.current())]
            self.begin(mode,form)
        else:
            if self.season.current() < 0:
                raise ValueError('Find and select a test season first.')
            form.update(testSeason=self.seasons[self.season.current()]['id'],testYouTube=self.test_send.get(),gamesOnly=self.games_only.get())
            if form['stream'] and not form['testYouTube']:
                raise ValueError('Turn off streaming or explicitly allow the rehearsal on YouTube.')
            self.async_call(lambda:server.start_league(form),lambda _:self.notice.set('Rehearsal started'))
            return
        self.notice.set('')

    def stop(self, now):
        if self.enabled():
            if now or not self.session.worker:
                self.session.cancel.set()
            else:
                jobs.stop_league(False)
        elif jobs.league_on():
            if now:
                self.async_call(lambda:server.stop_league({'now':True}),lambda _:self.notice.set('Stopped'))
            else:
                jobs.stop_league(False)

    def show(self):
        if self.win and self.win.winfo_exists():
            self.win.deiconify()
            self.win.lift()
            return
        win = self.win = tk.Toplevel(self.parent,bg=BG)
        win.title('Fantasy Smash  /  League matches')
        win.protocol('WM_DELETE_WINDOW',win.withdraw)
        def row():
            r = tk.Frame(win,bg=BG)
            r.pack(fill='x',padx=16,pady=5)
            return r
        def label(r,text):
            tk.Label(r,text=text,fg=GOLD,bg=BG,font=('Segoe UI',10,'bold')).pack(side='left',padx=4)
        def button(r,text,command):
            ttk.Button(r,text=text,command=lambda:self.center.guard(command)).pack(side='left',padx=4)
        def entry(r,width,secret=False):
            e = ttk.Entry(r,width=width,show='•' if secret else '')
            e.pack(side='left',padx=4)
            return e
        def box(r,width):
            b=ttk.Combobox(r,state='readonly',width=width)
            b.pack(side='left',padx=4)
            return b
        def toggle(r,text):
            v=tk.BooleanVar()
            tk.Checkbutton(r,text=text,variable=v,bg=BG,fg=FG,selectcolor=BG,activebackground=BG,activeforeground=GOLD).pack(side='left')
            return v

        r=row()
        label(r,'Admin → Match PC')
        code=entry(r,40,True)
        def paired(_):
            code.delete(0,'end')
            self.notice.set('Connected. League matches still require manual enablement.')
        def connect():
            self.available()
            value=code.get().strip()
            self.async_call(lambda:server.connect({'code':value}),paired)
        button(r,'Pair PC',connect)
        self.notice.set('Connected' if connection.load() else 'Paste a code from the website.')
        r=row()
        control=toggle(r,'Admins can control this PC from the website')
        control.set(remote.allowed())
        control.trace_add('write',lambda *_:remote.allow(control.get()))
        tk.Label(win,textvariable=self.notice,bg=BG,fg=FG,wraplength=680).pack()
        r=row()
        label(r,'Show on')
        screens=server.screens()
        self.displays=[s['id'] for s in screens]+['offscreen','hidden']
        self.display=box(r,25)
        self.display['values']=[f"Screen {i+1}{' (main)' if s['primary'] else ''} · {s['width']} × {s['height']}" for i,s in enumerate(screens)]+['Off screen','Hidden · no video']
        self.display.current(default_display(self.displays,(jobs.read_json(DISPLAY) or {}).get('screen')))
        self.display.bind('<<ComboboxSelected>>',lambda _:jobs.write_json(DISPLAY,{'screen':self.displays[self.display.current()]}))
        self.record=toggle(r,'Save video')
        self.sending=toggle(r,'Stream to YouTube')
        r=row()
        button(r,'Enable league matches',lambda:self.start('league'))
        button(r,'Stop after match',lambda:self.stop(False))
        button(r,'Stop now',lambda:self.stop(True))
        tk.Label(win,textvariable=self.status,bg='#263454',fg=GOLD,pady=10,wraplength=680).pack(fill='x',padx=15,pady=5)
        r=row()
        label(r,'Practice')
        self.away=box(r,18)
        label(r,'at')
        self.home=box(r,18)
        def teams(values):
            self.teams=values
            for b in (self.home,self.away):
                b.set('')
                b['values']=[v['name'] for v in values]
            self.notice.set('Choose two teams' if values else 'No active teams')
        button(r,'Load teams',lambda:self.async_call(server.teams,teams))
        button(r,'Play',lambda:self.start('practice'))
        r=row()
        label(r,'Rehearsal')
        self.season=box(r,26)
        def seasons(values):
            self.seasons=values
            self.season.set('')
            self.season['values']=[s['name'] for s in values]
            if values:
                self.season.current(0)
            self.notice.set('Choose a test season' if values else 'No active test seasons')
        button(r,'Find seasons',lambda:self.async_call(server.test_seasons,seasons))
        button(r,'Start',lambda:self.start('test'))
        button(r,'Next segment',lambda:server.next_segment({}))
        if testsite.available():
            button(r,'Open test site',lambda:self.async_call(testsite.open_site,lambda _:self.notice.set('Test site is open')))
        r=row()
        self.games_only=toggle(r,'Games only (skip countdowns and breaks)')
        self.test_send=toggle(r,'Allow this rehearsal on YouTube')
        r=row()
        label(r,'YouTube')
        def connected(name):
            self.lives.now.set()
            self.notice.set(f'Connected to {name}')
        def sign_in():
            self.available()
            path=None if youtube.load().get('client') else filedialog.askopenfilename(parent=win,title='The file from Google',filetypes=[('Google client file','*.json')])
            if path!='':
                self.async_call(lambda:youtube.connect(path),connected)
                self.notice.set('Sign in on the page that opened in your browser.')
        def sign_out():
            self.available()
            if messagebox.askyesno('Disconnect YouTube?','Disconnect YouTube?',parent=win):
                youtube.disconnect()
                self.lives.now.set()
        button(r,'Connect YouTube',sign_in)
        button(r,'Disconnect',sign_out)
        tk.Label(r,textvariable=self.youtube,bg=BG,fg=FG,wraplength=400,justify='left').pack(side='left',padx=4)
        r=row()
        kept=stream.view()
        label(r,'YouTube link')
        video=entry(r,37)
        link=lambda saved:'https://youtu.be/'+saved['video'] if saved['video'] else ''
        shown={'video':link(kept)}
        video.insert(0,shown['video'])
        label(r,'Delay (s)')
        delay=entry(r,5)
        delay.insert(0,str(kept['delay']))
        def refresh():
            # The saved link can change while this window is open. Show it, unless someone is typing a new one.
            now=link(stream.view())
            if now!=shown['video'] and video.get().strip()==shown['video'] and win.focus_get() is not video:
                video.delete(0,'end')
                video.insert(0,now)
                shown['video']=now
        self.refresh_stream=refresh
        r=row()
        label(r,'Stream key')
        key=entry(r,31,True)
        def save():
            self.available()
            form={'video':video.get(),'key':key.get(),'delay':delay.get()}
            key.delete(0,'end')
            def check():
                server.set_stream(form)
                shown['video']=link(stream.view())
                return stream.embeddable(stream.view()['video'])
            self.async_call(check,lambda playable:self.notice.set('Saved, but '+stream.NOT_EMBEDDABLE[0].lower()+stream.NOT_EMBEDDABLE[1:]+'.' if playable is False else 'Saved for this Windows account.'))
        button(r,'Save stream',save)
        button(r,'Music folder',lambda:self.center.open_folder(stream.MUSIC))
        tk.Label(win,text='A blank key keeps the saved key. Knockout highlights run during broadcasts.',
                 bg=BG,fg=FG).pack(pady=8)
