"""The link between this PC and the live site. The code from the site's admin page is kept encrypted for this Windows account."""

import base64
import json
import urllib.parse
import urllib.request

import pywintypes
import win32crypt

import jobs

FILE = jobs.FOLDER / 'connection.bin'
TEST_FILE = jobs.FOLDER / 'connection-test.bin'  # this PC's own test site (testsite.py), beside the live one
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


def save(link, test=False):
    FILE.parent.mkdir(parents=True, exist_ok=True)
    (TEST_FILE if test else FILE).write_bytes(win32crypt.CryptProtectData(json.dumps(link).encode(), 'Fantasy Smash', None, None, None, 0))


def load(test=False):
    try:
        return json.loads(win32crypt.CryptUnprotectData((TEST_FILE if test else FILE).read_bytes(), None, None, None, 0)[1])
    except (OSError, ValueError, pywintypes.error):
        return None


def get(link, path, timeout=WAKE_SECONDS):
    with urllib.request.urlopen(link['api'] + path, timeout=timeout) as reply:
        return json.loads(reply.read())


def show_on(link):
    """The game of the match night that is on, or None: from the opening, 10 minutes before the first match, to the end of the wrap-up. The site decides."""
    live = get(link, '/v1/live')
    return live['set']['gameId'] if live.get('show') else None


def teams(link):
    """The teams of each game's current season, for choosing a practice match. With more than one game on (Melee and
    Smash Remix), each name says its season, and a practice match pairs two teams of the same season."""
    seasons, games = [], set()
    for season in get(link, '/v1/seasons'):  # newest first
        if season['phase'] not in ('setup', 'complete') and season.get('game_id', 'melee') not in games:
            games.add(season.get('game_id', 'melee'))
            seasons.append(season)
    chosen = []
    for season in seasons:
        named = sorted(get(link, f'/v1/seasons/{season["id"]}/standings'), key=lambda team: team['name'])
        chosen += [{'id': team['id'], 'name': f"{team['name']} ({season['name']})" if len(seasons) > 1 else team['name']} for team in named]
    return chosen
