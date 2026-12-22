"""This PC's own test site, for automatic test seasons with hundreds of leagues (apps/api/src/sim/testSite.ts). It has its own
database and its own pairing, so opening it changes nothing about the live site or tonight's matches."""

import json
import os
import shutil
import subprocess
import threading
import urllib.request
import webbrowser

import connection
import jobs

SCRIPT = jobs.ROOT / 'apps' / 'api' / 'src' / 'sim' / 'testSite.ts'
LOG = jobs.FOLDER / 'test-site.log'
PAGE = 'http://localhost:3400/admin/test'
START_SECONDS = 180  # the first start makes the database and builds the pages
process = None


def available():
    """Only where the whole project is, not in an app installed on another PC."""
    return SCRIPT.exists() and bool(shutil.which('node')) and (jobs.ROOT / 'node_modules' / 'next').exists()


def on():
    link = connection.load(test=True)
    if not link:
        return False
    try:
        with urllib.request.urlopen(link['api'] + '/health', timeout=2) as reply:
            return reply.status == 200
    except OSError:
        return False


def open_site():
    global process
    if not on():
        if not process or process.poll() is not None:
            process = subprocess.Popen([shutil.which('node'), '--experimental-detect-module', '--import', 'tsx', 'src/sim/testSite.ts'], cwd=jobs.ROOT / 'apps' / 'api', env={**os.environ, 'TEST_SITE_PAIR': '1'},
                                       stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace', creationflags=jobs.NO_WINDOW)
            ready = threading.Event()
            threading.Thread(target=follow, args=(process, ready), daemon=True).start()
            if not ready.wait(START_SECONDS) or process.poll() is not None:
                raise ValueError(f'The test site didn’t open. See {LOG}')
    webbrowser.open(PAGE)


def follow(site, ready):
    """Keeps the pairing and the log. The key itself never goes in the log."""
    with LOG.open('w', encoding='utf-8') as log:
        for line in site.stdout:
            if line.startswith('PAIR '):
                connection.save(json.loads(line[5:]), test=True)
                continue
            log.write(line)
            log.flush()
            if line.startswith('api listening'):
                ready.set()
    ready.set()  # it ended
