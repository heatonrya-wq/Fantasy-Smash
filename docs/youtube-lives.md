# YouTube lives that make themselves

Built December 22, 2026 for Ryan: "do we need to set up an entire new youtube stream for each upcoming game? that's a lot to do". Not yet used with the real YouTube.

## What happens

- **Match nights:** the live is made a set time before the night's first match (24 hours at first; Admin → Match PC → YouTube lives, 1 hour to 14 days). A night is the site's own show: matches at most 2 hours apart. Seasons that play at about the same time share one stream, so they share one live.
- **Test seasons and practice matches:** a live is made when the show starts, only if **Stream to YouTube** was chosen for it. Rehearsals keep their separate YouTube box.
- **Each live** is unlisted, may be embedded, has a title such as "Melee Season 2, week 3: Riptide at Lava Lords", and uses the channel's stream with the stream key saved in the app. Its link goes on the site's live page when the show starts, as before, and shows to admins as soon as it exists.
- **Moved night:** the same live gets the new time and title, also on another day. **Cancelled night,** or one played without streaming: its live is deleted.
- **End:** the live ends after the last clip and the site's delay. After "Stop now" or a crash it ends about 3 minutes later, unless a PC carries on with it. If nothing ends it, it is ended after 12 hours, once an app is open.
- **By hand:** a pasted link always wins. In the app it is used for the next show only; clear the box to go back to automatic. On the website, "Video on the live page" replaces the link at once.
- **Failures** show in Admin → Match PC, and in the app next to **Connect YouTube** and in the match status. The night's live is tried again every 10 minutes, and every 2 minutes during a show. A match waits at most 150 seconds for YouTube, then plays.

## Ryan's steps, once

1. Open console.cloud.google.com with the Google account that owns the channel and create a project.
2. Find **YouTube Data API v3** and press **Enable**.
3. Open **Google Auth Platform** → **Get started**. For the audience choose **Personal** if it is offered, otherwise **External**, and then **Publish app**. Don't leave it on "Testing": Google then ends the sign-in after 7 days.
4. **Clients** → **Create client** → **Desktop app**, and download its JSON file. Never paste it in chat or put it in the project.
5. In the new app: League matches → **Connect YouTube**, choose that file, and sign in on the page that opens. Choose the channel that streams. With External, Google warns that the app isn't verified: Advanced → continue. The app then shows the channel's name.
6. In YouTube Studio, delete old scheduled streams that use the same stream key. With auto-start on, they could go live together with ours. We never touch them.
7. Say yes to a first test.

## Decisions

- **The sign-in lives on the match PC,** encrypted for the Windows account like the stream key (`.runner-local/control/youtube.bin`). It can manage and delete everything on the channel, so it stays off the server and out of the database. The price: a PC that is off makes nothing. That costs little, because the same PC has to be on to stream, friends only see the link once the show starts, and a missed live is made as soon as the app opens. Admin says so when a live is due and no app is open.
- **The site decides, the PC does.** The table `youtube_lives` (migration 034) holds one row per live. `apps/api/src/services/youtube.ts` works out what is due and hands each piece of work to one PC at a time. `tools/control/lives.py` asks every minute while the app is open.
- **Only our own videos.** Each description holds "Fantasy Smash live" and the row's number. Before every change, the PC reads the video and leaves it alone without that line. The same line finds a live that was made just before a crash, so there is never a second one.
- **The stream key is attached when the show starts,** not when the live is made. YouTube starts every waiting live on a key when video arrives. If it hasn't started ours after 20 seconds, the PC tells it to.
- **Auto-stop is off for match nights,** because the stream restarts when the next match is another game. It is on for tests and practice.
- **Embedding:** asked for when the live is made. YouTube turned it off at going live on December 21, 2026, so the check every 15 seconds now also ticks it again on the video itself, 3 times at most.
- **Set for every live:** "not made for kids" and low latency (measure the delay again: the old number was measured with Studio's setting).

## What Google's pages say (read December 22, 2026)

- Making a live needs the scope `youtube` or `youtube.force-ssl`; nothing smaller works. We ask for the second. [insert](https://developers.google.com/youtube/v3/live/docs/liveBroadcasts/insert)
- Live calls cost 1 unit each of 10,000 a day, `videos.update` 50. A night needs under 300. [Quota](https://developers.google.com/youtube/v3/determine_quota_cost)
- A sign-in ends after 7 days only for External projects in Testing. Personal projects need no verification and have no such limit. It also ends after 6 months unused, or if Ryan removes the access. [OAuth](https://developers.google.com/identity/protocols/oauth2), [audiences](https://support.google.com/cloud/answer/15549945)
- An unverified External project works for up to 100 people and shows a warning. Uploads from unverified projects are no longer forced to private (November 2, 2026); the pages say nothing about lives. [History](https://developers.google.com/youtube/v3/revision_history)
- A new live may be embedded by default, if the channel is allowed to embed lives. [liveBroadcasts](https://developers.google.com/youtube/v3/live/docs/liveBroadcasts)

## Not known until the first real test

- Whether the app's own project may make unlisted lives, and whether Personal lets Ryan pick a channel that belongs to a brand account.
- Whether the saved stream key is in the list YouTube gives (it should be, if it is a reusable key).
- Whether embedding holds, and if not, whether ticking it again during the live works.
- How fast YouTube goes live by itself, the real delay with low latency, and that the last clip isn't cut off when the live ends.
- Whether an old Studio stream on the same key also goes live.

First test: a short test season with **Stream to YouTube** and the rehearsal's YouTube box on. Look at the link in Admin, play it on the site, stop, and check in Studio that it ended. Then let the next real night's live be made ahead of time.

## Tests

`tools/control/test_lives.py` uses a pretend YouTube and never reaches Google. `apps/api/test/youtube.e2e.test.ts` covers the site's side.
