"""The link between this PC and the live site. The code from the site's admin page is kept encrypted for this Windows account."""

import base64
import datetime
import json
import urllib.parse
import urllib.request

import pywintypes
import win32crypt

import jobs

FILE = jobs.FOLDER / 'connection.bin'
SITE = 'https://fantasy-smash-web-staging.onrender.com'
PREFIX = 'fs1.'
WAKE_SECONDS = 100  # a free server that went to sleep needs about a minute


def read_code(code):
    """The site, API and token inside a code. Raises ValueError if it isn't one."""
    try:
        found = json.loads(base64.urlsafe_b64decode(code.strip().removeprefix(PREFIX) + '==='))
        link = {key: str(found[key]).rstrip('/') for key in ('api', 'web', 'token')}
    except Exception as error:
        raise ValueError('That code isn’t right. Copy the whole code from the website') from error
    for address in (link['api'], link['web']):
        parts = urllib.parse.urlsplit(address)
        if not parts.hostname or parts.scheme != 'https' and not (parts.scheme == 'http' and parts.hostname in ('127.0.0.1', 'localhost')):
            raise ValueError('That code has an address that isn’t secure')
    return link


def save(link):
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_bytes(win32crypt.CryptProtectData(json.dumps(link).encode(), 'Fantasy Smash', None, None, None, 0))


def load():
    try:
        return json.loads(win32crypt.CryptUnprotectData(FILE.read_bytes(), None, None, None, 0)[1])
    except (OSError, ValueError, pywintypes.error):
        return None


def get(link, path, timeout=WAKE_SECONDS):
    with urllib.request.urlopen(link['api'] + path, timeout=timeout) as reply:
        return json.loads(reply.read())


def next_match(link):
    """When the next match starts, in seconds, or None."""
    live = get(link, '/v1/live')
    return datetime.datetime.fromisoformat(live['set']['scheduledAt'].replace('Z', '+00:00')).timestamp() if live['state'] != 'none' else None


def teams(link):
    """The teams in the season the site is showing, for choosing a practice match."""
    season = next((s for s in get(link, '/v1/seasons') if s['phase'] not in ('setup', 'complete')), None)
    if not season:
        return []
    return sorted(({'id': team['id'], 'name': team['name']} for team in get(link, f'/v1/seasons/{season["id"]}/standings')), key=lambda team: team['name'])
