"""Verify desktop activation and child session propagation on a disposable copy."""
import base64
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root, image = map(Path, sys.argv[1:])
sys.path.insert(0,str(root/'tools/desktop'))
import desktop
import jobs
import matchnight
import connection
import server

assert not connection.FILE.exists() and not jobs.LEAGUE.exists(), 'Use a fresh disposable install'
os.environ.update(FS_DESKTOP='1',FS_LOCAL_DISC=str(image))
desktop.verify(image)
claimed = threading.Event()
released = threading.Event()
calls = []


class MockSite(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or '{}')
        calls.append(self.path)
        result = {'ok':True}
        if self.path == '/runner/lease':
            result = {'role':'active'}
            if body.get('stop'):
                released.set()
        if self.path == '/runner/jobs/claim':
            if self.headers.get('x-match-session') == current.session:
                claimed.set()
            result = {'kind':'idle'}
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


with ThreadingHTTPServer(('127.0.0.1',0),MockSite) as site:
    threading.Thread(target=site.serve_forever,daemon=True).start()
    address = f'http://127.0.0.1:{site.server_port}'
    link = dict(api=address,web=address,token='disposable')
    server.connect({'code':'fs1.'+base64.urlsafe_b64encode(json.dumps(link).encode()).decode()})
    assert calls == ['/runner/heartbeat']
    current = matchnight.Session(connection.load(),dict(screen='hidden',record=False,stream=False))
    thread = threading.Thread(target=current.run,daemon=True)
    thread.start()
    try:
        assert claimed.wait(55), (current.role,jobs.league())
    finally:
        current.cancel.set()
        thread.join(12)
        site.shutdown()
        connection.FILE.unlink(missing_ok=True)
    assert released.is_set() and current.done and not jobs.league_on()
    print('Pairing, explicit activation, authenticated worker claim and release passed.')
