"""The trait tests page: the match under way, the newest results and the first findings (Ryan, December 23, 2026).

  .runner-venv/Scripts/pythonw.exe tools/control/trait_page.py               opens http://localhost:3471, starting the page if needed
  .runner-venv/Scripts/pythonw.exe tools/control/trait_page.py --no-browser  only starts it

For this PC only. It changes one thing: the switch, on or off. While the switch is on it also starts the worker again if that died.
"""

import json
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import spirit_tests as tests  # puts tools/runner on the path
import spirit_runs
import spirit_stats
import ultimate_catalog as catalog

PORT = 3471
NEWEST, LISTED = 15, 20
STAGES = dict(catalog.STAGES)


def setup(match):
    """A planned match as the page shows it."""
    fighters = [{'name': catalog.FIGHTERS[f['character']], 'team': f['team'], 'cpu': f['level'], 'start': f['start_percent'],
                 'traits': [spirit_runs.trait(n) for n in ([f['spirit']['id'], *f['spirit']['supports']] if f['spirit'] else [])]} for f in match['fighters']]
    return {'stage': STAGES[match['stage']], 'level': match['spirit_level'], 'fighters': fighters}


def findings(games):
    """How often teams won with each trait in them, most seen first. Plain counts: nothing else about the match is taken out."""
    seen = {}
    for match, result in games:
        for f in match['fighters']:
            for n in [f['spirit']['id'], *f['spirit']['supports']] if f['spirit'] else []:
                seen.setdefault(n, []).append(result['winner'] == f['team'])
    rows = sorted(seen.items(), key=lambda row: (-len(row[1]), row[0]))[:LISTED]
    return [{'trait': spirit_runs.trait(n), 'effect': spirit_runs.effect_of(n) or 'Attack and defense only', 'count': len(won),
             **{k: round(v) for k, v in spirit_runs.batch.wilson(sum(won), len(won)).items() if k in ('points', 'low', 'high')}} for n, won in rows]


def certainty(count):
    """What the matches so far can and can't show."""
    if count < spirit_stats.ENOUGH:
        return f'Too few matches to say anything about a trait. The first general figures come at {spirit_stats.ENOUGH}.'
    if count < spirit_stats.GROUPS_AT:
        return f'Enough for general figures, not for single traits. Those are sorted into groups from {spirit_stats.GROUPS_AT:,} matches.'
    if count < spirit_stats.PRICES_AT:
        return f'Traits are in groups. Prices come at {spirit_stats.PRICES_AT:,} matches.'
    return 'Prices are in the report, each with its range.'


class Page:
    def __init__(self, root=None):
        self.root, self.lock = Path(root or tests.ROOT), threading.Lock()
        self.key, self.games, self.found, self.report, self.reported = None, [], [], None, 0

    def load(self):
        """The matches played, read again only when there is a new one."""
        folders = spirit_runs.rounds(self.root)
        files = [folder / 'results.jsonl' for folder in folders]
        key = [(str(f), f.stat().st_size) for f in files if f.exists()]
        if key == self.key:
            return
        self.games = [(folder, plan[i]['match'], r) for folder in folders for plan in [spirit_runs.planned(folder)]
                      for i, r in sorted(spirit_runs.results(folder).items()) if r.get('winner') in (0, 1)]
        self.key, self.found = key, findings([(m, r) for _, m, r in self.games])
        count = len(self.games)
        if count >= spirit_stats.ENOUGH and count - self.reported >= 25:  # the whole model takes a moment
            self.report, self.reported = spirit_stats.report([(m, r) for _, m, r in self.games]), count

    def get(self):
        with self.lock:
            self.load()
            switch, state = tests.switch(), tests.state()
            count, playing = len(self.games), switch['on'] and state.get('doing') == 'Playing' and state.get('game')
            now = None
            if playing:
                plan = {g['id']: g['match'] for g in spirit_runs.planned(self.root / playing[0])}
                now = {**setup(plan[playing[1]]), 'since': state.get('since')}
            newest = [{**setup(m), 'winner': r['winner'], 'left': r['stocksLeft'], 'play': round((r.get('frames') or 0) / 60), 'took': r.get('seconds'), 'clock': r['reason'] == 'time', 'at': r.get('at')}
                      for _, m, r in self.games[:-NEWEST - 1:-1]]
            today = sum(time.time() - (r.get('at') or 0) < 24 * 3600 for _, _, r in self.games)
            return {'on': switch['on'], 'error': switch.get('error'), 'doing': state.get('doing') if switch['on'] else 'Off', 'count': count, 'today': today, 'rate': state.get('rate'),
                    'goals': [spirit_stats.ENOUGH, spirit_stats.GROUPS_AT, spirit_stats.PRICES_AT], 'now': now, 'newest': newest,
                    'certainty': certainty(count), 'findings': self.found, 'report': self.report}


HTML = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Trait tests</title><link rel="icon" href="/icon.ico">
<style>
:root{color-scheme:dark;--line:#2a3040;--soft:#98a2b6;--go:#5ad19a;--wait:#f0b757;--red:#ff8d8d;--blue:#8db8ff}
*{box-sizing:border-box}body{margin:0;background:#10131a;color:#eef1f7;font:15px/1.45 "Segoe UI",system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:24px}h1{font-size:22px;margin:0}h2{font-size:14px;color:var(--soft);font-weight:600;margin:28px 0 8px}p{margin:0 0 10px;max-width:75ch}
header{display:flex;gap:24px;align-items:center;flex-wrap:wrap}header span{color:var(--soft)}header b{color:#eef1f7;font-variant-numeric:tabular-nums}
button{font:inherit;font-weight:600;color:#10131a;background:var(--wait);border:0;border-radius:8px;padding:8px 16px;cursor:pointer;margin-left:auto}button.start{background:var(--go)}button:disabled{opacity:.6;cursor:default}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.bar{height:6px;border-radius:3px;background:var(--line);margin:18px 0 4px;overflow:hidden}.bar i{display:block;height:100%;background:var(--go)}
.card{background:#181d28;border:1px solid var(--line);border-radius:10px;padding:14px 16px}.teams{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}@media(max-width:700px){.teams{grid-template-columns:1fr}}
.f{margin-bottom:8px}small,.soft{color:var(--soft);font-size:13px}.red{color:var(--red)}.blue{color:var(--blue)}.warn{color:var(--wait)}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:13px;color:var(--soft);font-weight:600;padding:4px 10px 6px 0}td{padding:8px 10px 8px 0;border-top:1px solid var(--line);vertical-align:top}.n{white-space:nowrap;font-variant-numeric:tabular-nums}pre{white-space:pre-wrap;font-size:13px}
</style><main><header><h1>Trait tests</h1><span id="doing" role="status"></span><span>Matches <b id="count"></b></span><span>Last 24 hours <b id="today"></b></span><span>An hour <b id="rate"></b></span><button id="switch" hidden></button></header>
<div class="bar"><i id="bar"></i></div><small id="goal"></small><p id="error" class="warn"></p>
<h2>Playing now</h2><div class="card" id="now"></div>
<h2>Newest matches</h2><div class="scroll"><table><thead><tr><th>Red</th><th>Blue</th><th>Stage</th><th>Result</th><th>Ended</th></tr></thead><tbody id="newest"></tbody></table></div>
<h2>First findings</h2><p id="certainty"></p><div class="scroll"><table><thead><tr><th>Trait</th><th>Effect</th><th>Fighters</th><th>Won</th><th>Could be</th></tr></thead><tbody id="findings"></tbody></table></div><pre id="report"></pre></main>
<script>
const $=id=>document.getElementById(id),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e},put=(id,rows)=>$(id).replaceChildren(...rows)
const time=s=>s<60?Math.round(s)+' s':Math.floor(s/60)+' min '+Math.round(s%60)+' s',tr=(...c)=>{const r=el('tr');r.append(...c);return r}
const team=(m,t,c)=>{const d=el(c||'td');for(const f of m.fighters.filter(f=>f.team==t)){const b=el('div','f');b.append(el('div',t?'blue':'red',f.name),el('small','',(f.traits.join(', ')||'No traits')+' · CPU '+f.cpu+(f.start?' · starts at '+f.start+'%':'')));d.append(b)}return d}
let on=null
async function load(){try{const r=await fetch('/data',{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw 0;const d=await r.json(),now=Date.now()/1000;on=d.on
 $('doing').textContent=d.doing||'';$('count').textContent=d.count.toLocaleString('en');$('today').textContent=d.today;$('rate').textContent=d.rate??'–';$('error').textContent=d.on?'':d.error||''
 const b=$('switch');b.hidden=false;b.disabled=false;b.textContent=on?'Stop the tests':'Start the tests';b.className=on?'':'start'
 const g=d.goals.find(g=>d.count<g)||d.goals.at(-1);$('bar').style.width=Math.min(100,100*d.count/g)+'%';$('goal').textContent=d.count.toLocaleString('en')+' of '+g.toLocaleString('en')
 if(d.now){const h=el('div','',d.now.stage+' · trait level '+d.now.level+' · '+time(Math.max(0,now-d.now.since))+' since it started loading'),t=el('div','teams');t.append(team(d.now,0,'div'),team(d.now,1,'div'));put('now',[h,t])}else put('now',[el('span','soft',d.doing||'Nothing')])
 put('newest',d.newest.map(m=>{const e=el('td',m.winner?'blue':'red',(m.winner?'Blue':'Red')+' won, '+m.left[m.winner]+' to '+m.left[1-m.winner]+' stocks left'+(m.clock?', by the clock':''));return tr(team(m,0),team(m,1),el('td','',m.stage),e,el('td','n soft',time(m.play)+' of play'+(m.at?', at '+new Date(m.at*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'')))}))
 $('certainty').textContent=d.certainty;put('findings',d.findings.map(f=>tr(el('td','',f.trait),el('td','soft',f.effect),el('td','n',f.count),el('td','n',f.points+'%'),el('td','n soft',f.low+' to '+f.high+'%'))));$('report').textContent=d.report||''
}catch(e){$('doing').textContent=e===0?'The page could not read the data':'This page is no longer running'}}
$('switch').onclick=async()=>{const b=$('switch');b.disabled=true;b.textContent=on?'Stopping':'Starting';await fetch('/switch',{method:'POST',headers:{'Content-Type':'application/json','X-Trait-Tests':'1'},body:JSON.stringify({on:!on})}).catch(()=>0);load()}
load();setInterval(load,4000)
</script></html>'''.encode()


def serve(page, port=PORT):
    class Handler(BaseHTTPRequestHandler):
        def here(self):
            """No other site may use the page, through a name of its own or from a page of its own."""
            hosts = [f'{name}:{self.server.server_port}' for name in ('localhost', '127.0.0.1')]
            return self.headers.get('Host') in hosts and self.headers.get('Origin') in (None, *(f'http://{host}' for host in hosts))

        def do_GET(self):
            if not self.here():
                return self.send_error(403)
            if self.path == '/data':
                return self.reply(json.dumps(page.get()).encode(), 'application/json')
            if self.path == '/icon.ico':
                return self.reply(Path(__file__).with_name('icon.ico').read_bytes(), 'image/x-icon')
            return self.reply(HTML, 'text/html; charset=utf-8') if self.path == '/' else self.send_error(404)

        def do_POST(self):
            if not self.here() or self.headers.get('X-Trait-Tests') != '1' or self.path != '/switch':
                return self.send_error(403)
            wanted = json.loads(self.rfile.read(min(100, int(self.headers.get('Content-Length', 0)))))['on']
            if wanted is False:
                tests.turn_off()
            elif wanted is True and tests.switch().get('image'):
                tests.turn_on(tests.switch()['image'])
            self.reply(b'{}', 'application/json')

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
                with (page.root / 'page.log').open('a', encoding='utf8') as log:
                    import traceback
                    log.write(f'{time.strftime("%d %H:%M:%S")} {traceback.format_exc()}\n')

    return Server(('127.0.0.1', port), Handler)


def keep_running():
    while True:
        try:
            tests.tend()
        except Exception:  # noqa: BLE001 - the drive may be away for a moment; it tries again
            pass
        time.sleep(20)


def main():
    address = f'http://localhost:{PORT}/'
    try:
        server = serve(Page())
    except OSError:
        server = None  # it already runs
        with urllib.request.urlopen(address, timeout=10) as reply:
            if b'<title>Trait tests</title>' not in reply.read():
                raise
    if '--no-browser' not in sys.argv:
        webbrowser.open(address)
    if server:
        threading.Thread(target=keep_running, daemon=True).start()
        server.serve_forever()


if __name__ == '__main__':
    main()
