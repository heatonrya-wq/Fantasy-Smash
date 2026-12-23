"""The channel's lives, through YouTube's own API. The Google sign-in is made in the browser and kept encrypted for this Windows account.

Every live made here has its number from the site in its description (MARK). Nothing without that mark is ever changed, ended or deleted.
"""

import base64
import datetime
import hashlib
import http.client
import http.server
import json
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

import pywintypes
import win32crypt

import jobs
import stream

FILE = jobs.FOLDER / 'youtube.bin'
SIGN_IN, TOKENS = 'https://accounts.google.com/o/oauth2/v2/auth', 'https://oauth2.googleapis.com/token'
API = 'https://www.googleapis.com/youtube/v3/'
SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl'  # YouTube has nothing smaller that can make a live
MARK = 'Fantasy Smash live '
SIGN_IN_SECONDS = 300
OVER = ('complete', 'revoked')
SIGNED_OUT = 'YouTube signed this PC out. Connect YouTube again in the app'
BUSY = 'YouTube isn’t answering'
WORDS = {
    'quotaExceeded': 'YouTube’s daily limit for this app is used up. It resets at 3 AM ET', 'dailyLimitExceeded': 'YouTube’s daily limit for this app is used up. It resets at 3 AM ET',
    'userRequestsExceedRateLimit': 'YouTube asked this app to slow down', 'rateLimitExceeded': 'YouTube asked this app to slow down',
    'liveStreamingNotEnabled': 'This channel can’t go live. Turn on live streaming in YouTube Studio', 'livePermissionBlocked': 'YouTube doesn’t let this channel go live. Check YouTube Studio',
    'insufficientLivePermissions': 'YouTube doesn’t let this channel go live. Check YouTube Studio', 'authError': SIGNED_OUT, 'insufficientPermissions': 'YouTube wasn’t allowed to manage videos. Connect it again and tick every box',
    'userBroadcastsExceedLimit': 'The channel has too many scheduled streams. Delete some in YouTube Studio',
    'accessNotConfigured': 'Turn on YouTube Data API v3 in the Google project', 'SERVICE_DISABLED': 'Turn on YouTube Data API v3 in the Google project',
    'youtubeSignupRequired': 'That Google account has no YouTube channel'}
signing = threading.Lock()
token = {'value': None, 'until': 0}


class Problem(Exception):
    """Something YouTube refused or couldn't do, in words for a person."""

    def __init__(self, text, reason=None):
        super().__init__(text)
        self.reason = reason


def load():
    try:
        return json.loads(win32crypt.CryptUnprotectData(FILE.read_bytes(), None, None, None, 0)[1])
    except (OSError, ValueError, pywintypes.error):
        return {}


def save(kept):
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_bytes(win32crypt.CryptProtectData(json.dumps(kept).encode(), 'Fantasy Smash', None, None, None, 0))
    token.update(value=None, until=0)


def connected():
    return bool(load().get('refresh'))


def channel():
    return load().get('channel')


def disconnect():
    FILE.unlink(missing_ok=True)
    token.update(value=None, until=0)


# Signing in

def send(method, url, body=None, headers=None, timeout=20):
    """The only door to the internet here, so tests can put a pretend YouTube behind it. Returns the status and the answer."""
    request = urllib.request.Request(url, method=method, data=body, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as reply:
            return reply.status, json.loads(reply.read() or b'{}')
    except urllib.error.HTTPError as error:
        try:
            return error.code, json.loads(error.read() or b'{}')
        except ValueError:
            return error.code, {}
    except (OSError, ValueError, http.client.HTTPException) as error:
        raise Problem(BUSY, 'offline') from error


def tokens(**fields):
    status, answer = send('POST', TOKENS, urllib.parse.urlencode(fields).encode(), {'content-type': 'application/x-www-form-urlencoded'})
    if status >= 500:
        raise Problem(BUSY, 'offline')
    if status != 200:
        raise Problem(SIGNED_OUT, answer.get('error') if isinstance(answer.get('error'), str) else 'refused')
    return answer


def access():
    """A pass for the next hour. Raises Problem if the sign-in no longer works."""
    with signing:
        if token['value'] and time.time() < token['until']:
            return token['value']
        kept = load()
        if not kept.get('refresh'):
            raise Problem('Connect YouTube in the app first', 'not_connected')
        answer = tokens(client_id=kept['client'], client_secret=kept['secret'], refresh_token=kept['refresh'], grant_type='refresh_token')
        token.update(value=answer['access_token'], until=time.time() + int(answer.get('expires_in', 3600)) - 120)
        return token['value']


def read_client(path):
    """The file Google gives for a desktop client. Raises ValueError if it's another one."""
    try:
        with open(path, encoding='utf-8') as file:
            found = json.load(file)['installed']
        return str(found['client_id']), str(found['client_secret'])
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise ValueError('That isn’t the file of a “Desktop app” client from Google') from error


def connect(path=None, browse=webbrowser.open, seconds=SIGN_IN_SECONDS):
    """Sign in to Google in the browser. Google sends the answer to a page on this PC only. Returns the channel's name.
    Without a file it uses the one from last time."""
    client, secret = read_client(path) if path else (load().get('client'), load().get('secret'))
    state, proof, answer = secrets.token_urlsafe(24), secrets.token_urlsafe(64), {}

    class Page(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            asked = {key: value[0] for key, value in urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).items()}
            mine = secrets.compare_digest(asked.get('state', '').encode(), state.encode()) and ('code' in asked or 'error' in asked)
            if mine:
                answer.update(asked)
            text = b'You can close this page and go back to Fantasy Smash.' if mine else b'Not found'
            self.send_response(200 if mine else 404)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Content-Length', str(len(text)))
            self.end_headers()
            self.wfile.write(text)

        def log_message(self, *_):  # the address has the code in it
            pass

    with http.server.HTTPServer(('127.0.0.1', 0), Page) as page:
        page.timeout = 1
        back = f'http://127.0.0.1:{page.server_port}'
        browse(SIGN_IN + '?' + urllib.parse.urlencode({
            'client_id': client, 'redirect_uri': back, 'response_type': 'code', 'scope': SCOPE, 'state': state, 'access_type': 'offline', 'prompt': 'consent select_account',
            'code_challenge': base64.urlsafe_b64encode(hashlib.sha256(proof.encode()).digest()).rstrip(b'=').decode(), 'code_challenge_method': 'S256'}))
        deadline = time.monotonic() + seconds
        while not answer and time.monotonic() < deadline:
            page.handle_request()
    if 'code' not in answer:
        raise ValueError('YouTube wasn’t connected')
    try:
        got = tokens(client_id=client, client_secret=secret, code=answer['code'], code_verifier=proof, redirect_uri=back, grant_type='authorization_code')
    except Problem as error:
        raise ValueError('Google didn’t accept the sign-in. Try again') from error
    if SCOPE not in got.get('scope', '').split() or not got.get('refresh_token'):
        raise ValueError(WORDS['insufficientPermissions'])
    before = load()
    save({'client': client, 'secret': secret, 'refresh': got['refresh_token']})
    try:
        found = call('GET', 'channels', part='snippet', mine='true').get('items')
        if not found:
            raise Problem(WORDS['youtubeSignupRequired'])
        save({**load(), 'channel': found[0]['snippet']['title']})
        if stream.load().get('key'):
            stream_id()
    except Problem as error:
        save(before) if before else disconnect()
        raise ValueError(str(error)) from error
    return channel()


# Asking YouTube

def call(method, what, body=None, **query):
    status, answer = send(method, API + what + '?' + urllib.parse.urlencode(query), None if body is None else json.dumps(body).encode(),
                          {'authorization': f'Bearer {access()}', 'content-type': 'application/json'})
    if status < 300:
        return answer
    error = answer.get('error') if isinstance(answer.get('error'), dict) else {}
    reason = ((error.get('errors') or [{}])[0].get('reason')) or error.get('status') or str(status)
    if status == 401:
        token.update(value=None, until=0)
        reason = 'authError'
    raise Problem(WORDS.get(reason) or (BUSY if status >= 500 else f'YouTube refused: {str(error.get("message") or reason)[:200]}'), reason)


def every(what, **query):
    page = {}
    while True:
        answer = call('GET', what, maxResults=50, **query, **page)
        yield from answer.get('items', [])
        if not answer.get('nextPageToken'):
            return
        page = {'pageToken': answer['nextPageToken']}


def stream_id():
    """The channel's stream that belongs to the saved stream key."""
    key = stream.load().get('key')
    for found in every('liveStreams', part='id,cdn', mine='true'):
        if key and found.get('cdn', {}).get('ingestionInfo', {}).get('streamName') == key:
            return found['id']
    raise Problem('The saved stream key isn’t one of this channel’s. Copy it again from YouTube Studio')


def marked(number, found):
    return f'{MARK}{number}' in found.get('snippet', {}).get('description', '').splitlines()


def find(number, video=None):
    """The live with this number, or None if it's gone. One that lost its mark isn't ours any more."""
    if video:
        return next((b for b in call('GET', 'liveBroadcasts', part='id,snippet,status,contentDetails', id=video).get('items', []) if marked(number, b)), None)
    for status in ('upcoming', 'active'):
        for found in every('liveBroadcasts', part='id,snippet,status,contentDetails', broadcastStatus=status):
            if marked(number, found):
                return found
    return None


def phase(found):
    return found['status']['lifeCycleStatus']


def when(at):
    """The start YouTube is told. It has to be in the future."""
    planned = datetime.datetime.fromisoformat(at.replace('Z', '+00:00'))
    return max(planned, datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2)).strftime('%Y-%m-%dT%H:%M:%SZ')


def snippet(live):
    return {'title': live['title'], 'scheduledStartTime': when(live['startsAt']), 'description': f'{MARK}{live["id"]}'}


def create(live):
    """Make this live, or find it if it was made before this PC could say so. Returns YouTube's ID.
    It gets the stream key only when its show starts: two lives waiting on one key would both go live."""
    found = find(live['id'], live.get('video'))
    if found:
        return found['id']
    details = {'enableEmbed': True, 'enableAutoStart': True, 'enableAutoStop': live['kind'] != 'night',  # a night's stream restarts when the game changes
               'enableDvr': True, 'recordFromStart': True, 'latencyPreference': 'low', 'monitorStream': {'enableMonitorStream': False}}
    body = {'snippet': snippet(live), 'status': {'privacyStatus': 'unlisted', 'selfDeclaredMadeForKids': False}, 'contentDetails': details}
    try:
        return call('POST', 'liveBroadcasts', body, part='snippet,status,contentDetails')['id']
    except Problem as error:
        if error.reason != 'invalidEmbedSetting':
            raise
        details.pop('enableEmbed')  # it is turned on another way once the stream is live (allow_embedding)
        return call('POST', 'liveBroadcasts', body, part='snippet,status,contentDetails')['id']


def update(live):
    """The night moved. False if the live is gone."""
    found = find(live['id'], live['video'])
    if not found:
        return False
    if phase(found) in ('created', 'ready'):
        call('PUT', 'liveBroadcasts', {'id': found['id'], 'snippet': snippet(live)}, part='snippet')
    return True


def remove(live):
    """Delete a live that never went on air."""
    found = find(live['id'], live.get('video'))
    if found and phase(found) in ('created', 'ready'):
        call('DELETE', 'liveBroadcasts', id=found['id'])


def attach(live):
    """Give this live the stream key. Returns its phase, or None if it's gone."""
    found = find(live['id'], live['video'])
    if not found:
        return None
    if phase(found) in ('created', 'ready'):
        wanted = stream_id()
        if found.get('contentDetails', {}).get('boundStreamId') != wanted:
            call('POST', 'liveBroadcasts/bind', id=found['id'], streamId=wanted, part='id')
    return phase(found)


def go_live(live):
    """In case YouTube didn't start it by itself. True once it's live."""
    found = find(live['id'], live['video'])
    if not found or phase(found) in OVER:
        raise Problem('YouTube ended this live. Turn matches off and on for a new one')
    if phase(found) in ('live', 'liveStarting'):
        return phase(found) == 'live'
    call('POST', 'liveBroadcasts/transition', id=found['id'], broadcastStatus='live', part='status')
    return False


def finish(live):
    """End it. False if it was never on air, so there is nothing to keep."""
    found = find(live['id'], live['video'])
    if not found or phase(found) in OVER:
        return True
    if phase(found) in ('created', 'ready'):
        return False
    try:
        call('POST', 'liveBroadcasts/transition', id=found['id'], broadcastStatus='complete', part='status')
    except Problem as error:
        if error.reason != 'redundantTransition':
            raise
    return True


def allow_embedding(live):
    """Tick "Allow embedding" on the video itself. YouTube unticks it when a stream goes live, and forgets whatever isn't sent along."""
    if not find(live['id'], live['video']):
        return
    found = call('GET', 'videos', part='status', id=live['video'])['items'][0]['status']
    kept = {name: found[name] for name in ('privacyStatus', 'license', 'publicStatsViewable', 'selfDeclaredMadeForKids') if name in found}
    call('PUT', 'videos', {'id': live['video'], 'status': {**kept, 'embeddable': True}}, part='status')
