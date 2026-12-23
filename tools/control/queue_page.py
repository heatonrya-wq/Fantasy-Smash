"""The queue page: what runs on this PC, what waits, and what each session does (Ryan, December 22, 2026).

  .runner-venv/Scripts/pythonw.exe tools/control/queue_page.py        opens http://localhost:3470, starting the page if needed
  .runner-venv/Scripts/python.exe tools/control/queue_page.py --icon  puts "Fantasy Smash Queue" on the desktop
  .runner-venv/Scripts/python.exe tools/control/queue_page.py --sign-in  starts the page, without opening it, whenever Ryan signs in to Windows

Read only and for this PC only: the activity log is private. It runs until someone stops it, and does nothing while nobody looks.
.runner-local/queue-page.log says when it started, why it stopped and what went wrong.
"""

import faulthandler
import json
import os
import re
import subprocess
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'runner'))

import win32api

import turn

PORT = 3470
QUIET = 0x08000000  # git without a console window
# The first words found in a branch name or a job's text name the feature or the game.
FEATURES = (('summons', 'Teams’ own Pokémon'), ('pokemon', 'Teams’ own Pokémon'), ('marker', 'No CPU markers'), ('singles', '1 v 1'), ('big-teams', 'Bigger teams'),
            ('music', 'Song votes'), ('queue', 'Queue page'), ('trim', 'Less text on the site'), ('validation', 'Season form checks'), ('delete-seasons', 'Deleting seasons'),
            ('announce', 'Announcements'), ('site-look', 'Site look'), ('primetime', 'Primetime matches'), ('tooltips', 'Hover cards'), ('test-season', 'Big test seasons'),
            ('scale', 'Big test seasons'), ('structure', 'Season structure'), ('admin', 'Admin center'), ('parity', 'Game features'), ('icons', 'Fighter pictures'),
            ('highlight-reel', 'Coordinator'), ('project-m', 'Project M'))
GAMES = (('sm4sh3ds', 'Smash 4 3DS'), ('smash4-3ds', 'Smash 4 3DS'), ('sm4sh', 'Smash 4 Wii U'), ('smash4', 'Smash 4 Wii U'), ('wiiu', 'Smash 4 Wii U'), ('ultimate', 'Ultimate'), ('projectm', 'Project M'),
         ('project-m', 'Project M'), ('brawl', 'Brawl'), ('remix', 'Remix'), ('n64', 'Smash 64'), ('ssb64', 'Smash 64'), ('melee', 'Melee'))
KINDS = (('typecheck|types|tsc', 'Type check'), (r'build\.(sh|ps1)|cargo', 'Build'), ('shot|browser|look|screen', 'Pictures'), ('--test|unittest|e2e|test', 'Tests'), ('battle|live|duel|probe|check', 'Test battle'))
STATES = (('ready', 'Ready'), ('done|finish|complete|merged', 'Done'), ('wait|hold|held', 'Waiting'), ('pause|block|stop', 'Paused'), ('', 'Working'))


def first(table, text, otherwise=''):
    return next((name for word, name in table if re.search(word, text.lower())), otherwise)


def plain(name):
    """A branch or session name as words."""
    name = re.sub(r'^claude/|\b[0-9a-f]{6,}\b| session$| agent$| helper$', '', name.strip()).strip(' -')
    return first(FEATURES, name) or name.replace('-', ' ').capitalize()


def job(row):
    """The label of a job: its own words, or a guess from its branch and command."""
    command = row.get('command', '')
    script = ' '.join(re.split(r'[\\/]', part)[-1] for part in command.split())  # folders would name the wrong game
    label = row['what'] or plain(row['who'])
    game = '' if row['what'] else first(GAMES, row['who'].lower()) or first(GAMES, script)
    kind = '' if row['what'] or not command else first(KINDS, script)
    return {'label': label, 'more': ' · '.join(x for x in (game if game != label else '', kind) if x)}


class Notes:
    """The page's own log, since pythonw shows no errors. A program that is killed can't write why, so the next start says so."""

    def __init__(self, path):
        self.path, self.last = path, ''
        path.parent.mkdir(exist_ok=True)

    def add(self, text):
        with self.path.open('a', encoding='utf8') as file:
            file.write(f'{datetime.now().astimezone().isoformat(timespec="seconds")} | {os.getpid()} | {text.rstrip()}\n')

    def started(self):
        old = self.path.read_text(encoding='utf8', errors='replace').splitlines() if self.path.exists() else []
        if len(old) > 500:
            self.path.write_text('\n'.join(old[-200:]) + '\n', encoding='utf8')
        if old and '| stopped' not in old[-1]:
            self.add('the copy before this one ended without a reason: it was killed, it crashed or the PC went off')
        self.add('started')

    def error(self, where):
        """The error being handled, once in a row, as an open page asks every 4 seconds."""
        text = f'error {where}: {traceback.format_exc()}'
        if text != self.last:
            self.last = text
            self.add(text)


class Page:
    def __init__(self, root):
        self.root, self.log = root, root / 'docs' / 'agent-activity.log'
        self.lock, self.made, self.data = threading.Lock(), 0, None
        self.times, self.busy = turn.Room.times(), None
        self.line, self.limits = {}, {}  # who waited, and the limit of each job that began without a note of it
        self.read, self.sessions, self.features = None, [], []

    def git(self, *args):
        return subprocess.run(['git', '-C', str(self.root), *args], capture_output=True, text=True, creationflags=QUIET)

    def get(self):
        with self.lock:
            if not self.data or time.monotonic() - self.made > 2:
                self.data, self.made = self.make(), time.monotonic()
            return self.data

    def make(self):
        now, queue = time.time(), turn.snapshot()
        self.load()
        gone = [row for pid, row in self.line.items() if pid not in {r['id'] for r in queue['waiting']}]
        self.line = {row['id']: row for row in queue['waiting']}
        lanes = []
        for name in ('heavy', 'light'):
            row = queue[name]
            if row:
                key = (name, row['who'])
                for old in gone:
                    if old['who'] == row['who']:
                        self.limits[key] = old['minutes']
                lanes.append({'lane': name.capitalize(), **job(row), 'seconds': now - row['since'], 'minutes': row['minutes'] or self.limits.get(key), 'match': row['match']})
            else:
                lanes.append({'lane': name.capitalize(), 'label': ''})
        idle, total = turn.Room.times()
        if total - self.times[1] > 5_000_000:
            self.busy = round(100 * (1 - (idle - self.times[0]) / (total - self.times[1])))
            self.times = idle, total
        memory = win32api.GlobalMemoryStatusEx()
        return {'lanes': lanes, 'waiting': [{**job(row), 'minutes': row['minutes'], 'seconds': now - row['joined'], 'light': row['light'], 'why': row['why']} for row in queue['waiting']],
                'sessions': self.sessions, 'features': self.features, 'busy': self.busy, 'free': memory['AvailPhys'] / 2 ** 30, 'memory': memory['TotalPhys'] / 2 ** 30}

    def load(self):
        """The activity log and what main holds, only when one of them has changed."""
        try:
            head = self.root / '.git' / 'refs' / 'heads' / 'main'
            key = (self.log.stat().st_mtime, head.stat().st_mtime if head.exists() else 0)
            if key == self.read:
                return
            lines = self.log.read_text(encoding='utf8', errors='replace').splitlines()[-600:]
        except OSError:
            return
        entries = []
        for line in lines:
            parts = [part.strip() for part in line.split('|', 4)]
            try:
                at = datetime.fromisoformat(re.sub(r'([+-]\d\d)(\d\d)$', r'\1:\2', parts[0])).timestamp()
            except (ValueError, IndexError):
                continue
            if len(parts) == 5 and time.time() - at < 24 * 3600:
                entries.append((at, *parts[1:]))
        self.sessions, self.features, self.read = self.latest(entries), self.steps(entries), key

    @staticmethod
    def latest(entries):
        """Each session's newest line, newest first, for three hours."""
        found = {}
        for at, who, branch, status, text in entries:
            inside = re.search(r'\((.+?)\)', who)
            name = plain(inside[1] if inside else branch if branch != 'main' else who)
            game = first(GAMES, inside[1] if inside else branch)
            found[name, game] = {'label': name, 'more': game if game != name else '', 'state': first(STATES, status), 'at': at, 'text': short(text)}
        return sorted((row for row in found.values() if time.time() - row['at'] < 3 * 3600 and row['label'] != 'Claude'), key=lambda row: -row['at'])

    def steps(self, entries):
        """Finished work: ready, merged into main, sent to the site, or live. Git says what main and the site hold."""
        ready, sent, live = {}, None, None
        for at, who, branch, status, text in entries:
            if status.upper().startswith('READY'):
                commit = re.search(r'\b(?=[0-9a-f]*\d)[0-9a-f]{7,8}\b', f'{branch} {text}')
                name = plain(branch.split()[0])
                if commit:
                    ready[name, first(GAMES, branch)] = (at, commit[0])
            if branch.startswith('main'):
                up = re.search(r'\blive with ([0-9a-f]{7})', text, re.I)
                push = re.search(r'pushed: main ([0-9a-f]{7})|main ([0-9a-f]{7}) pushed to staging', text)
                live, sent = up[1] if up else live, (push[1] or push[2]) if push else sent
        has = lambda commit, where: bool(where) and self.git('merge-base', '--is-ancestor', commit, where).returncode == 0
        rows = [{'label': name, 'more': game if game != name else '', 'at': at,
                 'step': 'Live' if has(commit, live) else 'Sent to the site' if has(commit, sent) else 'Merged' if has(commit, 'main') else 'Ready'}
                for (name, game), (at, commit) in ready.items()]
        return sorted(rows, key=lambda row: (['Ready', 'Merged', 'Sent to the site', 'Live'].index(row['step']), -row['at']))[:14]


def short(text):
    """The start of a log line without commits, ids and paths."""
    text = re.sub(r'\([^)]*\)|\b(id|job) \d+|`[^`]*`|\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b|\S*[\\/_]\S*|\S+\.(py|ts|tsx|md|ps1|rs|iss|css|sql)\b', '', text)
    text = re.sub(r'\s+([,.:;])', r'\1', re.sub(r'\s+', ' ', text)).strip(' ,.:;')
    parts = re.split(r'(?<=[a-zA-Z0-9])[.;] ', text)
    text = next((part for part in parts if len(part.split()) > 4 and not re.match(r'(on |with )?main\b', part)), parts[0])  # not a scrap left by a commit
    return text if len(text) <= 110 else text[:110].rsplit(' ', 1)[0] + '…'


HTML = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Queue</title><link rel="icon" href="/icon.ico">
<style>
:root{color-scheme:dark;--line:#2a3040;--soft:#98a2b6;--go:#5ad19a;--wait:#f0b757}
*{box-sizing:border-box}body{margin:0;background:#10131a;color:#eef1f7;font:15px/1.45 "Segoe UI",system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:24px}h1{font-size:22px;margin:0}h2{font-size:14px;color:var(--soft);font-weight:600;margin:28px 0 8px}
header{display:flex;gap:24px;align-items:baseline;flex-wrap:wrap}header span{color:var(--soft)}header b{color:#eef1f7;font-variant-numeric:tabular-nums}
.lanes{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-top:18px}.lane{background:#181d28;border:1px solid var(--line);border-radius:10px;padding:14px 16px;min-height:112px}
.lane small,td small,.soft{color:var(--soft);font-size:13px}.lane strong{display:block;font-size:19px}.bar{height:5px;border-radius:3px;background:var(--line);margin-top:12px;overflow:hidden}.bar i{display:block;height:100%;background:var(--go)}
.row{display:flex;justify-content:space-between;gap:12px}table{width:100%;border-collapse:collapse}td{padding:7px 10px 7px 0;border-top:1px solid var(--line);vertical-align:top}td.n{white-space:nowrap;text-align:right;color:var(--soft);font-variant-numeric:tabular-nums;padding-right:0}
.two{display:grid;grid-template-columns:3fr 2fr;gap:0 36px}@media(max-width:820px){.two{grid-template-columns:1fr}}
.tag{white-space:nowrap;font-size:13px}.Ready,.Live,.Done{color:var(--go)}.Waiting,.Paused,.why{color:var(--wait)}#off{color:var(--wait)}
</style><main><header><h1>Queue</h1><span>Memory free <b id="free"></b></span><span>Processor <b id="busy"></b></span><span id="off" role="status"></span></header>
<section class="lanes" id="lanes"></section><div class="two"><section><h2>Waiting <span id="count"></span></h2><table id="waiting"></table><h2>Sessions</h2><table id="sessions"></table></section><section><h2>Finished work</h2><table id="features"></table></section></div></main>
<script>
const $=id=>document.getElementById(id),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e},put=(id,rows)=>$(id).replaceChildren(...rows)
const span=s=>{s=Math.max(0,Math.round(s));return s<60?s+' s':s<3600?Math.floor(s/60)+' min':Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min'}
const name=r=>{const d=el('td');d.append(el('div','',r.label));if(r.more)d.append(el('small','',r.more));return d}
const tr=(...c)=>{const r=el('tr');r.append(...c);return r}
function lane(l){const d=el('div','lane'),h=el('div','row');h.append(el('small','',l.lane));d.append(h)
 if(!l.label){d.append(el('strong','soft','Free'));return d}
 h.append(el('small','',span(l.seconds)+(l.minutes?' of '+l.minutes+' min':'')));d.append(el('strong','',l.label));if(l.match||l.more)d.append(el('small',l.match?'why':'',l.match?'Waiting for a match to end':l.more))
 if(l.minutes){const b=el('div','bar'),i=el('i');i.style.width=Math.min(100,l.seconds/l.minutes/.6)+'%';b.append(i);d.append(b)}return d}
async function load(){try{const r=await fetch('/data',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw 0;const d=await r.json(),now=Date.now()/1000;$('off').textContent=''
 $('free').textContent=d.free.toFixed(1)+' of '+Math.round(d.memory)+' GB';$('busy').textContent=d.busy==null?'–':d.busy+'%';put('lanes',d.lanes.map(lane));$('count').textContent=d.waiting.length
 put('waiting',d.waiting.map((w,i)=>{const s=el('td','tag'+(w.why?' why':' soft'),w.why=='hold'?'On hold':w.why=='go'?'Needs a go-ahead':w.light?'Light':'Heavy');return tr(el('td','soft',i+1),name(w),s,el('td','n','up to '+w.minutes+' min'),el('td','n','waited '+span(w.seconds)))}))
 put('sessions',d.sessions.map(s=>{const n=name(s),t=el('td');t.append(el('small','',s.text));return tr(n,el('td','tag '+s.state,s.state),t,el('td','n',span(now-s.at)))}))
 put('features',d.features.map(f=>tr(name(f),el('td','tag '+f.step.split(' ')[0],f.step),el('td','n',span(now-f.at)))))
}catch(e){$('off').textContent=e===0?'Error, see .runner-local/queue-page.log':'Stopped. Open Fantasy Smash Queue on the desktop.'}}
load();setInterval(load,4000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})
</script></html>'''.encode()


def serve(page, notes, port):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get('Host') not in (f'localhost:{self.server.server_port}', f'127.0.0.1:{self.server.server_port}'):  # no other site may read it through a name of its own
                return self.send_error(403)
            if self.path == '/data':
                try:
                    body = json.dumps(page.get()).encode()
                except Exception:
                    notes.error('while reading the queue')
                    return self.send_error(500)
                return self.reply(body, 'application/json')
            if self.path == '/icon.ico':
                return self.reply((HERE / 'icon.ico').read_bytes(), 'image/x-icon')
            return self.reply(HTML, 'text/html; charset=utf-8') if self.path == '/' else self.send_error(404)

        def reply(self, body, kind):
            self.send_response(200)
            for name, value in (('Content-Type', kind), ('Content-Length', len(body)), ('Cache-Control', 'no-store'), ('X-Frame-Options', 'DENY')):
                self.send_header(name, str(value))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    class Server(ThreadingHTTPServer):
        allow_reuse_address = False  # on Windows it would let a second copy listen too

        def handle_error(self, request, address):
            if not isinstance(sys.exc_info()[1], ConnectionError):  # a closed tab is no error
                notes.error('while answering')

    return Server(('127.0.0.1', port), Handler)


def project():
    """The main checkout, also when this runs from a worktree."""
    found = subprocess.run(['git', '-C', str(HERE), 'rev-parse', '--path-format=absolute', '--git-common-dir'], capture_output=True, text=True, creationflags=QUIET)
    return Path(found.stdout.strip()).parent if found.returncode == 0 else HERE.parents[1]


def shortcut(root, folder, extra=''):
    """A shortcut to this page in one of Ryan's own Windows folders, "Desktop" or "Startup"."""
    import win32com.client
    shell = win32com.client.Dispatch('WScript.Shell')
    link = shell.CreateShortcut(str(Path(shell.SpecialFolders(folder)) / 'Fantasy Smash Queue.lnk'))
    link.TargetPath, link.Arguments = str(root / '.runner-venv/Scripts/pythonw.exe'), f'"{root / "tools/control/queue_page.py"}"{extra}'
    link.WorkingDirectory, link.IconLocation = str(root), f'{root / "tools/control/icon.ico"},0'
    link.Save()


def answers(address):
    try:
        with urllib.request.urlopen(address, timeout=10) as reply:
            return b'<title>Queue</title>' in reply.read()
    except OSError:
        return False


def main():
    root = project()
    if '--icon' in sys.argv:
        return shortcut(root, 'Desktop')
    if '--sign-in' in sys.argv:
        return shortcut(root, 'Startup', ' --no-browser')
    address, notes = f'http://localhost:{PORT}/', Notes(root / '.runner-local' / 'queue-page.log')
    try:
        server = serve(Page(root), notes, PORT)
    except Exception:
        server = None
        if not answers(address):  # otherwise it already runs
            notes.error('at the start')
            notes.add('stopped: it could not start')
    if server:
        notes.started()
    if '--no-browser' not in sys.argv:
        webbrowser.open(address)
    if not server:
        return
    with notes.path.open('a', encoding='utf8') as crashes:
        faulthandler.enable(crashes)
        reason = 'the server ended'
        try:
            server.serve_forever()
        except BaseException as error:
            notes.error('in the server')
            reason = type(error).__name__
            raise
        finally:
            notes.add(f'stopped: {reason}')
            faulthandler.disable()


if __name__ == '__main__':
    main()
