"""The channel's lives against a pretend YouTube. Nothing here reaches Google. Run: .runner-venv\\Scripts\\python.exe tools/control/test_lives.py"""

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from unittest import mock

import league
import lives
import server
import stream
import youtube

KEY = 'abcd-efgh-ijkl'


class PretendYouTube:
    """Keeps videos like the real one: what isn't sent along in an update is forgotten where Google's docs say so."""

    def __init__(self):
        self.videos, self.calls, self.fail, self.signed_in, self.lag = {}, [], {}, True, 0

    def add(self, video, description='', status='ready'):
        self.videos[video] = {'id': video, 'snippet': {'description': description, 'title': 'x'}, 'status': {'lifeCycleStatus': status, 'privacyStatus': 'unlisted', 'license': 'youtube', 'embeddable': False}, 'contentDetails': {}}

    def send(self, method, url, body=None, headers=None, timeout=20):
        parts = urllib.parse.urlsplit(url)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(parts.query).items()}
        if url == youtube.TOKENS:
            asked = urllib.parse.parse_qs(body.decode())
            if not self.signed_in:
                return 400, {'error': 'invalid_grant'}
            return 200, {'access_token': 'pass', 'expires_in': 3600, 'scope': youtube.SCOPE, **({'refresh_token': 'again'} if asked['grant_type'] == ['authorization_code'] else {})}
        what, data = f'{method} {parts.path.removeprefix("/youtube/v3/")}', body and json.loads(body)
        self.calls.append(what)
        if self.fail.get(what):
            return 403, {'error': {'message': 'No.', 'errors': [{'reason': self.fail[what].pop(0) if isinstance(self.fail[what], list) else self.fail[what]}]}}
        if what == 'GET channels':
            return 200, {'items': [{'snippet': {'title': 'Ryan'}}]}
        if what == 'GET liveStreams':
            return 200, {'items': [{'id': 's0', 'cdn': {'ingestionInfo': {'streamName': 'another'}}}]} | ({'nextPageToken': 'p2'} if 'pageToken' not in q else {'items': [{'id': 's1', 'cdn': {'ingestionInfo': {'streamName': KEY}}}]})
        if what == 'GET liveBroadcasts':
            group = {'upcoming': ('created', 'ready'), 'active': ('live',)}.get(q.get('broadcastStatus'))
            return 200, {'items': [v for v in self.videos.values() if (v['id'] == q.get('id') if 'id' in q else v['status']['lifeCycleStatus'] in group)]}
        if what == 'POST liveBroadcasts':
            video = f'video{len(self.videos):06}'
            self.videos[video] = {'id': video, **data, 'status': {**data['status'], 'lifeCycleStatus': 'created', 'embeddable': data['contentDetails'].get('enableEmbed', False)}}
            return 200, self.videos[video]
        if what == 'GET videos':
            return 200, {'items': [self.videos[q['id']]]}
        found = self.videos[data['id'] if data else q['id']]
        if what == 'PUT liveBroadcasts':
            found['snippet'].update(data['snippet'])
        elif what == 'PUT videos':
            found['status'] = {'lifeCycleStatus': found['status']['lifeCycleStatus'], 'embeddable': False, **data['status']}
        elif what == 'DELETE liveBroadcasts':
            del self.videos[q['id']]
        elif what == 'POST liveBroadcasts/bind':
            found['contentDetails']['boundStreamId'] = q['streamId']
            found['status']['lifeCycleStatus'] = 'ready'
        elif what == 'POST liveBroadcasts/transition':
            found['status']['lifeCycleStatus'] = q['broadcastStatus']
        return 200, {}


class Site:
    """The site's two answers, with one live for the show."""

    def __init__(self, *shows):
        self.shows, self.asked, self.done, self.work = list(shows), [], [], []

    def post(self, path, body=None, **_):
        if path == '/runner/youtube/show':
            self.asked.append(body)
            return {'busy': False, 'live': self.shows.pop(0) if len(self.shows) > 1 else self.shows[0]}
        if path == '/runner/youtube':
            self.done += body['done']
            return {'work': self.work.pop(0) if self.work else []}
        self.asked.append((path, body))
        return {}


def live(number='n1', video=None, kind='night', **more):
    return {'id': number, 'kind': kind, 'title': 'Melee Season 2, week 3', 'startsAt': '2099-01-02T00:00:00.000Z', 'video': video, 'state': 'wanted', **more}


class Case(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder, self.youtube = Path(folder.name), PretendYouTube()
        for patch in (mock.patch.object(youtube, 'FILE', self.folder / 'youtube.bin'), mock.patch.object(stream, 'SECRETS', self.folder / 'stream.bin'), mock.patch.object(youtube, 'send', self.youtube.send)):
            patch.start()
            self.addCleanup(patch.stop)
        youtube.save({'client': 'c', 'secret': 'very-secret', 'refresh': 'r', 'channel': 'Ryan'})
        stream.save(key=KEY)
        self.addCleanup(youtube.token.update, value=None, until=0)


class Making(Case):
    def test_an_unlisted_live_that_can_be_embedded_and_waits_without_the_key(self):
        video = youtube.create(live())
        made = self.youtube.videos[video]
        self.assertEqual([made['status']['privacyStatus'], made['contentDetails']['enableEmbed'], made['contentDetails']['enableAutoStart'], made['contentDetails']['enableAutoStop']], ['unlisted', True, True, False])
        self.assertEqual([made['snippet']['title'], made['snippet']['scheduledStartTime']], ['Melee Season 2, week 3', '2099-01-02T00:00:00Z'])
        self.assertNotIn('POST liveBroadcasts/bind', self.youtube.calls)
        self.assertEqual(youtube.create(live()), video)  # this PC stopped before it could tell the site
        self.assertEqual(len(self.youtube.videos), 1)
        self.assertTrue(youtube.when('2020-01-01T00:00:00.000Z') > '2026')  # YouTube takes no start in the past

    def test_a_channel_that_may_not_embed_still_gets_its_live(self):
        self.youtube.fail['POST liveBroadcasts'] = ['invalidEmbedSetting']
        self.assertNotIn('enableEmbed', self.youtube.videos[youtube.create(live())]['contentDetails'])

    def test_videos_made_by_someone_else_are_never_touched(self):
        self.youtube.add('ryansownone', 'My stream\nFantasy Smash live n10')
        mine = live(video='ryansownone')
        before = json.dumps(self.youtube.videos)
        self.assertFalse(youtube.update(mine))
        youtube.remove(mine)
        youtube.finish(mine)
        youtube.allow_embedding(mine)
        self.assertIsNone(youtube.attach(mine))
        with self.assertRaises(youtube.Problem):
            youtube.go_live(mine)
        self.assertEqual(json.dumps(self.youtube.videos), before)
        self.assertEqual(set(self.youtube.calls), {'GET liveBroadcasts'})

    def test_moved_and_cancelled(self):
        video = youtube.create(live())
        self.assertEqual(lives.do({'do': 'update', **live(video=video, startsAt='2099-02-02T00:00:00.000Z')})['startsAt'], '2099-02-02T00:00:00.000Z')
        self.assertEqual(self.youtube.videos[video]['snippet']['scheduledStartTime'], '2099-02-02T00:00:00Z')
        self.assertEqual(lives.do({'do': 'remove', **live(video=video)}), {'id': 'n1', 'state': 'removed'})
        self.assertEqual([self.youtube.videos, lives.do({'do': 'update', **live(video=video)})['state']], [{}, 'lost'])

    def test_embedding_keeps_the_rest(self):
        video = youtube.create(live())
        self.youtube.videos[video]['status'].update(embeddable=False, license='youtube')
        youtube.allow_embedding(live(video=video))
        status = self.youtube.videos[video]['status']
        self.assertEqual([status['embeddable'], status['privacyStatus'], status['license'], status['selfDeclaredMadeForKids']], [True, 'unlisted', 'youtube', False])

    def test_problems_are_said_plainly(self):
        for reason, words in (('quotaExceeded', 'daily limit'), ('liveStreamingNotEnabled', 'can’t go live'), ('somethingNew', 'YouTube refused: No.')):
            self.youtube.fail['POST liveBroadcasts'] = reason
            self.assertIn(words, lives.do({'do': 'create', **live()})['error'])
        with mock.patch.object(youtube, 'send', side_effect=youtube.Problem(youtube.BUSY)):
            self.assertEqual(lives.do({'do': 'create', **live()})['error'], youtube.BUSY)

    def test_the_worker_tells_the_site(self):
        site, worker = Site(None), lives.Worker()
        site.work = [[{'do': 'create', **live()}]]
        worker.once(site)
        self.assertEqual([site.done[0]['video'], worker.words()], [next(iter(self.youtube.videos)), 'Ryan'])
        youtube.token.update(value=None)
        self.youtube.signed_in = False
        worker.once(site)
        self.assertEqual(worker.words(), youtube.SIGNED_OUT)


class SigningIn(Case):
    def sign_in(self, **changes):
        def browse(url):
            q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).items()}
            self.assertEqual([q['scope'], q['code_challenge_method']], [youtube.SCOPE, 'S256'])

            def answer():
                for state in ('someone-else', q['state']):  # another page can't sign in for them
                    try:
                        urllib.request.urlopen(q['redirect_uri'] + '/?' + urllib.parse.urlencode({'state': state, 'code': 'x', **changes})).read()
                    except urllib.error.HTTPError as error:
                        self.assertEqual([error.code, state], [404, 'someone-else'])
            threading.Thread(target=answer).start()
        return youtube.connect(self.folder / 'client.json', browse, 10)

    def test_connect(self):
        (self.folder / 'client.json').write_text('{"web": {}}')
        with self.assertRaises(ValueError):
            youtube.connect(self.folder / 'client.json')
        (self.folder / 'client.json').write_text(json.dumps({'installed': {'client_id': 'c2', 'client_secret': 'very-secret'}}))
        self.assertEqual(self.sign_in(), 'Ryan')
        self.assertEqual([youtube.load()['client'], youtube.load()['refresh']], ['c2', 'again'])
        self.assertNotIn(b'very-secret', youtube.FILE.read_bytes())
        stream.save(key='not-this-channels')  # the wrong channel was chosen: the old sign-in stays
        youtube.save({**youtube.load(), 'refresh': 'old'})
        with self.assertRaisesRegex(ValueError, 'stream key'):
            self.sign_in()
        self.assertEqual(youtube.load()['refresh'], 'old')


class Show(Case):
    def broadcast(self, site, kind='night'):
        sending = league.Broadcast({'web': 'https://web.example'}, site, {'key': KEY, 'video': 'old', 'delay': 0}, clips=False, make_live=lambda: lives.ShowLive(site, kind))
        sending.stream = mock.Mock(state='live', on_air_for=mock.Mock(return_value=60))
        return sending

    def test_a_show_from_start_to_end(self):
        site = Site(live())
        sending = self.broadcast(site)
        with mock.patch.object(sending, '_check_video'), mock.patch.object(stream, 'embeddable', return_value=True), mock.patch.object(league.time, 'sleep'):
            sending.start()
            video, = self.youtube.videos
            self.assertEqual([site.asked[-1], stream.load()['video']], [('/runner/video', {'videoId': video, 'delay': 0}), video])
            self.assertEqual(self.youtube.videos[video]['contentDetails']['boundStreamId'], 's1')
            self.assertFalse(sending.on_air_long_enough())  # YouTube has the video, but isn't showing it yet
            sending.check_video()  # it didn't start by itself, so it's told to
            sending.check_video()
            self.assertTrue(sending.on_air_long_enough())
            sending.start()  # asked again every few seconds
            self.assertEqual(len([a for a in site.asked if isinstance(a, dict)]), 1)
            sending.stop()
        self.assertEqual([self.youtube.videos[video]['status']['lifeCycleStatus'], site.done[-1], site.asked[-1]], ['complete', {'id': 'n1', 'state': 'ended'}, ('/runner/video', {'videoId': None})])

    def test_a_restart_takes_the_same_live_and_an_ended_one_is_replaced(self):
        video = youtube.create(live())
        self.youtube.videos[video]['status']['lifeCycleStatus'] = 'live'
        show = lives.ShowLive(Site(live(video=video)), 'night')
        self.assertEqual([show.open(), show.started], [video, True])
        self.youtube.videos[video]['status']['lifeCycleStatus'] = 'complete'
        site = Site(live(video=video), live('n2'))
        self.assertNotEqual(lives.ShowLive(site, 'night').open(), video)
        self.assertEqual(site.asked[1]['over'], 'n1')

    def test_a_failure_is_said_and_the_stream_goes_on(self):
        self.youtube.fail['POST liveBroadcasts'] = 'quotaExceeded'
        site = Site(live())
        sending = self.broadcast(site)
        with mock.patch.object(sending, '_check_video'):
            sending.start()
            self.assertIn('daily limit', sending.warning)
            self.assertIn('daily limit', site.done[-1]['error'])
            sending.stream.start.assert_called_once()
            self.assertFalse([a for a in site.asked if isinstance(a, tuple)])  # no old video on the site
            self.youtube.fail.clear()
            sending.live.next = 0
            sending.check_video()
        self.assertEqual([sending.warning, site.asked[-1][1]['videoId']], [None, next(iter(self.youtube.videos))])

    def test_a_link_pasted_on_the_website_stays(self):
        sending = self.broadcast(Site(None))
        with mock.patch.object(sending, '_check_video'):
            sending.start()
            sending.check_video()
        self.assertEqual([sending.warning, self.youtube.videos, len(sending.api.asked)], [None, {}, 1])

    def test_embedding_is_ticked_again(self):
        sending = self.broadcast(Site(live()))
        with mock.patch.object(sending, '_check_video'), mock.patch.object(stream, 'embeddable', side_effect=lambda v: self.youtube.videos[v]['status']['embeddable']):
            sending.start()
            video, = self.youtube.videos
            self.youtube.videos[video]['status']['embeddable'] = False
            sending.check_video()
            self.assertEqual(sending.warning, stream.NOT_EMBEDDABLE)
            sending.check_video()
        self.assertIsNone(sending.warning)

    def test_a_pasted_link_is_used_once(self):
        with mock.patch.object(server.jobs, 'league_on', return_value=False):
            server.set_stream({'video': 'https://youtu.be/abc-DEF_123', 'delay': 0})
            self.assertTrue(stream.load()['hand'])
            sending = league.Broadcast({'web': 'https://web.example'}, Site(None), stream.load(), clips=False)
            sending.stream = mock.Mock(state='live')
            with mock.patch.object(sending, '_check_video'), mock.patch.object(league.time, 'sleep'):
                sending.start()
                sending.stop()
            self.assertFalse(stream.load()['hand'])
            server.set_stream({'video': '', 'delay': 3})
            self.assertEqual([stream.load()['video'], stream.load()['delay']], [None, 3])


if __name__ == '__main__':
    unittest.main()
