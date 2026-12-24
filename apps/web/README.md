# Fantasy Smash web app

Read-only pages for the CPU league, built with Next.js: season overview, standings, schedule, playoffs, fighters, CPU teams, set results and public fantasy leagues. Pages are rendered on the server from the public `/v1` API. The browser never calls the API. Only the account page needs an account.

## Run it

Start Postgres and the API first (see the root README), then from the repository root:

```bash
API_URL=http://127.0.0.1:3000 npm run dev:web     # http://localhost:3400
npm -w apps/web run build                         # production build
API_URL=http://127.0.0.1:3000 npm -w apps/web run start
```

`API_URL` defaults to `http://127.0.0.1:3000`. On Node 20 the API needs `NODE_OPTIONS=--experimental-detect-module`.

## Sign-in

Sign-in uses Clerk and is off until `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is set at build time. Copy `.env.example` to `.env.local` and fill in the keys from the Clerk dashboard. In Clerk, turn on sign-up with email and the email verification code. Then start the API with the same file, from the repository root, and the site as usual:

```bash
node --experimental-detect-module --env-file=apps/web/.env.local --import tsx apps/api/src/server.ts
```

Signed-in owners get an account page (handle, display name, picture). They can create a league, join one by invite link or code, queue and draft fighters, and set their lineup. Commissioners can change settings, remove teams and start the draft. Without keys every page works as it does for a visitor.

## Deleting a season

Admin center, All seasons (`/admin/seasons`, `components/season-list.tsx`) lists every season from `GET /admin/seasons`. Clicking one opens its delete step in place: copy the name, paste it, delete. The request carries the clicked season's id, and the API checks the name against that id. It refuses while one of the season's matches is being played, while its automatic run is on, or when it is the only season open to everyone. The list shows that reason before anyone tries.

## ChatGPT Sites build

Use Node 22.19 or later to install dependencies and build the Worker. The existing Next.js commands above still serve the regular development build.

```bash
npm ci
npm -w apps/web run build:sites
npm -w apps/web run preview:sites -- --var API_URL:http://127.0.0.1:3301
```

Use the port of a local API that serves season data. The preview listens on port 3490. The Worker build uses the existing app routes and server-side API client.

For a hosted staging deployment, configure the staging Site's runtime `API_URL` with a reachable HTTPS base URL for the Fastify API. The frontend sends the data requests from its Worker. Keep the API and PostgreSQL on their own host. The staging deployment needs its own Sites project ID and hosting manifest, and should package the web build from `apps/web/dist`. Use the Sites workflow from a deployment checkout scoped to the frontend. The local preview URL and the prototype Site's project ID are separate from staging.

Local validation used the built Worker and the regular-season API on port 3301. All eight page routes rendered, the standings included all 13 API teams, CSS loaded, a React Server Components navigation request returned its component payload, and an invalid fighter returned HTTP 404. The Sites packager accepted the Worker and static assets using a local test manifest.

### Render staging

The staging API runs at https://fantasy-smash-api-staging.onrender.com on Render's free plan, with a free PostgreSQL 16 database and demo data. Render deploys every push to the private repository `fantasy-smash-render-staging`, which has the same GitHub owner as this one. Only the coordinator on the match PC pushes there. To update it from a commit in this repository, run `bash tools/hosting/render/sync.sh <staging repository>` (clone it into `.sites-publish/render-api-source` in the project root, which Git ignores), then push that repository.

- `render.yaml` also defines the website, `fantasy-smash-web-staging`, built from `apps/web/Dockerfile`. Anyone with its address can open it. Sign-in needs `CLERK_SECRET_KEY` on both services and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` on the website, typed into Render by hand. Set the API's key first, and rebuild the website after adding its keys. Render makes up the API's `ADMIN_TOKEN`.
- The website and the API build separately, so check each one after a push. Both show the commit they were built from, which is the staging repository's commit, not this repository's. All three commands should print the same one:

  ```bash
  git -C .sites-publish/render-api-source rev-parse HEAD   # from the project root
  curl -s https://fantasy-smash-api-staging.onrender.com/health | grep -o '"version":"[^"]*'
  curl -s https://fantasy-smash-web-staging.onrender.com/about | grep -o '<meta name="version"[^>]*'
  ```

  Away from Render, the API says `"version":null` and the website leaves the tag out.
- Free services sleep when idle, so the first page after a quiet spell can take a minute or more. The website waits up to 80 seconds for the API (`API_TIMEOUT_MS`).
- The free database expires on January 18, 2027.
- `WORKER=1` runs the whole league clock: drafts, votes, locking matches, match jobs and weekly results. The start script adds Season 2, starting January 6, 2027, and pauses Season 1 at every start. A standard season an admin deleted is not made again. Season 1 is only a demo, and without the pause its old matches would all be handed to the PC that plays Melee.
- The PC connects with a code from Admin → Match PC. See `tools/control/README.md`. While league matches are on, the PC asks the API for work every few seconds, which also keeps the free server awake.

### Hosted staging and permanent API

The owner-only staging Site is https://fantasy-smash-staging.oakounce128.chatgpt.site. The preview uses a temporary Cloudflare Quick Tunnel to the seeded demo API. The tunnel points to `tools/hosting/read-only-api.mjs`, a loopback relay that accepts the GET routes the frontend needs and forwards no caller credentials. The temporary URL changes when the tunnel restarts. Set the new `API_URL` in Sites and redeploy the staging version after a restart.

For a permanent deployment, build the API from the repository root with `docker build -f apps/api/Dockerfile .`. Run the image on a persistent host with private PostgreSQL. Inject `DATABASE_URL` through that host's secret manager. The image applies migrations at startup and starts with development authentication and the worker disabled. With the worker off, scheduled drafts, pick timers, votes and weekly results don't run, so set `WORKER=1` on one instance for a live season. Local Compose explicitly enables both for development. Use a fresh staging database and seed it once with `node --import tsx src/seed/index.ts` inside the API image. Enable HTTPS and expose the required public read routes. Keep database and runner/admin access private.

Set the staging Site's `API_URL` to the durable HTTPS origin and redeploy. Verify the API's `/health` and the hosted standings, fighter, result and league pages before changing the existing public Site.

For simulated data, run `npm run db:seed -- --until <time>` against an empty database. For a finished season, seed until `2027-03-01T12:00:00Z` and pin the API's clock to the same time with `POST /admin/clock`. Set `WORKER=0` so the API doesn't advance the season by itself.

## Test it

The tests compare rendered pages with the database, so they need a running site and the database behind it:

```bash
WEB_URL=http://127.0.0.1:3400 DATABASE_URL=postgres://app@localhost:5432/smash npm run test:web
npm -w apps/web run typecheck
```

They expect simulated data, because they check the "Simulated result" label. Run them on both a mid-season and a finished season: the upcoming-set test is skipped when every set has been played.

## Layout

| Path | What |
| --- | --- |
| `app/` | One folder per page, plus the layout, error and not-found pages |
| `app/globals.css` | Base look copied from `prototype/arcade.css`, with page additions at the end |
| `components/` | Shared pieces. `menu`, `nav` and `fighter-table` run in the browser |
| `components/guide.tsx` | The How to Play guide at `/about`. Update it with any rule it describes |
| `lib/api.ts` | API client |
| `lib/types.ts` | API response shapes, written by hand. Update them when `apps/api/src/services/queries.ts` changes |
| `lib/seeds.ts` | Playoff seeds, using the rules in `apps/api/src/domain/cpuLeague.ts` |
| `lib/marks.ts` | Fighter insignia from the prototype |

## Behaviour

- The newest season that has been set up is shown.
- Pages refresh every 30 seconds while the tab is visible, until the season is complete.
- Simulated results are labelled on set pages and in the header.
- Times are Eastern.

## Hover cards

`components/tip.tsx` shows a small card when someone points at something, focuses it with the keyboard or taps it on a phone (tapping a link still opens its page). Escape, scrolling or clicking elsewhere closes it.

- **CPU team names** (`TeamLink`, set cards): record, division place, both fighters with level, the level they play at during a chemistry penalty and season points, then chemistry, home stages, items and rivals.
- **Fantasy team names** (`FantasyLink`, league page): owner, record, points for, starters with their CPU team, and the bench.
- **Fighter names** (`FighterLink`, knockout lines on match pages, admin and the draft): CPU team with conference and division, level, partners with icon and level, home stages, the team's items and its own Pokémon and Assist Trophies, season points, points per game and games won. Built from the shared fighter card (`GET /v1/fighters/:id/card`, one query; `/v1/seasons/:id/fighter-cards` gives the whole season for the draft room, from `apps/api/src/services/fighterCards.ts`). With an older API the card falls back to the fighter page's data.
- These three load from `app/tips/[kind]/[id]/route.ts` the first time a card opens, built by `lib/tips.ts` from the API's existing team, fantasy team and fighter routes. Private leagues answer 404 the same way their pages do.
- **Points** on set pages and fantasy team pages: what each point was for, the average, the bonus and the total. The API sends each fighter's saved per-game breakdown (`pointDetails` in `apps/api/src/services/queries.ts`, ported from the unmerged point-breakdown branch).
- **Rule words** (`Word`): meanings from `lib/terms.ts` with a link to the How to Play page. The guide's word table is built from the same list, so the two can't drift.
- **Locked controls** (`Why`): a disabled lineup box or roster button says why, such as a fighter who has already played this week or a full roster.
- **Admin center**: team and fighter names in lists and pickers open the same cards; setting labels open a rule word (`settingTerm` in `lib/terms.ts` maps setting keys to words, and settings with no word stay plain); disabled buttons say why, such as nothing changed yet, a missing date or name, or a stage that is a team’s only home stage. Rule words avoid fixed numbers, because team size, items, playoff places and weeks vary by season.

## Fighter stats

- **Fighters list** (`components/fighter-table.tsx`): conference, division, games played, season points and per-game stats in switchable groups (Points, Knockouts, Stocks, Damage). Every column sorts. Filter by conference or division. Phones show the first two stats of a group, and wider screens show the rest. Fighters who haven't played show a dash.
- **A fighter's page**: boxes give per-game averages, their rank in points, and who they knock out most and are knocked out most by. The game log (`components/game-log.tsx`) averages each match per game, and each match opens into its games with stage, result, the game's own points and the rest of its stat line. "Open all games" opens every match.
- Totals come from `fighters()` in `apps/api/src/services/queries.ts`: one query over the season, counting only games in matches that scored the fighter. The pages divide by games played. All seven games' runners measure every stat shown (`tools/runner/match_trace.py` measures). The pages still open with an older API, showing dashes for what it doesn't send.
- **Column headings**: short or unclear headings use `ColHead` from `components/tip.tsx`, a dotted underline whose card opens on hover, keyboard focus or tap. A sortable heading sorts and explains at once.

## Traits

`/traits` (once `/spirits`, which leads there) has Ultimate's spirits on offer under our own trait names; people never see the word spirit or a spirit character's name. It comes with search and filters. It needs no API: the list is `apps/api/src/domain/spiritCatalog.ts`, shared with the API. Its menu link shows only while an Ultimate season is chosen.

## League pages

They show public leagues only: standings, weekly matchups, the draft board and each team's roster. Private leagues need sign-in (B.7) and show as not found. The seed creates only a private league, so its league list is empty; to see the pages, set `leagues.visibility` to `public` in a local test database.

## Admin pages

`/admin` edits everything about the league: fighters, teams, rules, votes, points, schedule, results, the season’s calendar and divisions, fantasy leagues, people and the announcement. It also shows the change history. Only signed-in admins can open it; anyone else gets a 404. The API checks every change again. Teams can have any number of items and one or more home stages. In games that have them, Setup and calendar also turns teams' own Pokémon and Assist Trophies on or off, sets how many each team gets, leaves some out and deals them again, until the season's first match locks. One team, All teams and each match's rules can change them after that. Forms send only the fields that changed, so a page left open can't overwrite another admin's work.

Most season settings come from one list, `apps/api/src/services/settings.ts`. Adding a setting there makes the API check it and the page show it.

**Test mode** (`/admin/test`) makes a test season with its own clock and jumps it from event to event with made-up results. Only admins see test seasons. "Show this season on the site" sets a cookie that makes every page use that season, for that admin only.

**Guided run-through** (the first choice on `/admin/test`) makes a test season with several leagues whose test owners draft, vote, trade and manage their teams. `components/guide-panel.tsx` shows what is happening and why, plays it at any speed, and lets an admin set votes, match winners and what owners do.

## Match-night show

`/live` shows the screens of a match night where the game goes (`components/show-screens.tsx`), and `/live?tv` shows the same on the TV and the stream. The API decides which screen is on. While an admin is viewing a test season, `/live` follows that season and has a "Next part of the stream" button. Nobody else sees it.

To try it, make a test season in Admin, view it, then open `/live`. In development, open the site as `localhost`, not `127.0.0.1`, or buttons do nothing.

## API gaps

Found while building. None blocks these pages, and the API was not changed.

- No season-wide flag says whether results are simulated. The header checks the latest finished set.
- A fighter's game log doesn't say which side they played on, so it shows both teams. This matters after a trade or blind swap.
- Set details don't include each game's fantasy points, only the set average and total.
- No odds, win chances or projections anywhere (Ryan). The projection fields in the API are never shown.

## Validation, December 18, 2026

- Two simulated seasons: one at week 5 with 56 of 156 sets played, and one complete with all 161 sets, including playoffs.
- Standings, all 26 fighters' points, KOs and game logs, stat lines for 12 sets in each season, every week's schedule, all 13 team pages and the playoff bracket match the database.
- The type check and production build pass.
- Checked in a browser at 1280 x 850 and 375 x 812. No page scrolls sideways on a phone. On a phone, per-game stat tables show each fighter as a small block.
- League pages were added later the same day. On both seasons, standings, every finished matchup, all six rosters and the draft board match the database.
- Not tested with real runner results.

## My Votes

With sign-in configured, open `/votes` from the navigation. The count shows unanswered questions. Choose an option to save immediately, then change it until the displayed Eastern time deadline. Results show the latest 100 eligible decisions. A blind swap ballot reveals only the choice of entrant. Item proposal links go to the team board. Expand Propose a fighter trade on a weekly ballot to choose a fighter from each team. Sending the proposal creates two ballots and casts no vote.

Live countdowns start from the API clock. Test clocks stay fixed until the admin advances the test season. With the Voting setting Show live game-day totals to eligible voters enabled, shareholders see per-option weighted totals on game-day ballots. Totals refresh on a saved vote or the site's normal refresh. Recent results show the full tally, including all winning stage choices. Weekly votes stay private until close.

The API applies migration `010_vote_alerts.sql` on startup. Use a single full worker (`WORKER=1`) for regular weekly and game-day scheduling. The inbox and in-app notifications work without external push credentials. For optional browser delivery, configure the API environment with a matching VAPID key pair (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) and a contact URI (`VAPID_SUBJECT`). Keep the private key on the API server. Serve `/vote-alerts.js` over HTTPS. On a supported device, select Enable vote alerts and grant permission. Turn them off on shared devices before signing out. Delivery supports FCM, Mozilla and Apple Web Push endpoints. Test seasons skip outbound alerts.

Run `node --import tsx --test test/votes.test.tsx test/songs.test.tsx` from apps/web to check rendering, including the song vote (docs/music-votes.md). The API tests in `apps/api/test/vote-inbox.e2e.test.ts` use a temporary database and a simulated push transport.

## Android installation

Open the HTTPS site in Chrome on Android. Tap **More** in the phone navigation, then **Install Fantasy Smash** if offered. Otherwise use Chrome’s **Add to Home screen** menu and choose **Install** if available. Launch from the FS icon. Android uses the manifest icon and background for the startup screen. The app uses the same site and needs a connection. No service worker caches league pages or account data.

At widths up to 760 px, the bottom bar replaces the desktop tabs. My Team opens a sole team directly. Otherwise it opens Account for sign-in or team selection. Without account support that slot shows Standings. During a match, Live takes the Schedule slot and Schedule moves to More.

Run `node --import tsx --test test/mobile.test.tsx` from apps/web. For a device check, install from HTTPS, open the icon, confirm the standalone window and launch colors, sign in, open a team, close and reopen, and check that the Android Back gesture and More menu work.

### December 19, 2026 validation

The production build passed with sign-in configured. All 13 component and manifest tests passed. With a local sample season and accounts off, Chromium reported no manifest or installability errors. Home fit at 320, 360, 390, 430, 760 and 1280 px without horizontal overflow. Checked the bottom bar, Schedule, More, Escape, Fighters and desktop navigation to Leagues. The development toolbar overlaps Home in phone previews, so use the production build for a device check.

The local sign-in run reached the Clerk development handshake and timed out with a Node 20.11 internal connection assertion. Sign-in, the Android installation prompt, standalone launch and a signed-in team visit still require validation. No deployment was made.

### Android dashboard, live chat and alerts

On phones, Home shows the owner’s weekly matchup, points, starter and lock counts, and shortcuts for lineup, chat, voting and Inbox. Choose a team at the top if you have more than one. Team selection is limited to the current account. The lineup page has larger checkboxes and a sticky save bar. Reset discards unsaved selections. The server still enforces team ownership and lineup locks.

During a broadcast, open Live and switch between Scores and League chat. The player stays mounted. Chat reads the newest 30 messages every eight seconds while visible, through the existing league permissions. Switching leagues resets the composer. The full chat page keeps the longer history. The TV route omits the mobile controls.

Open **Inbox → League alerts on this device** to opt in. This subscription is separate from the vote-opening alerts on My Votes. The API needs migration 014, the same VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT as vote alerts, and the full worker enabled. The worker checks every 30 seconds. Draft and unanswered ballot reminders start 15 minutes before the deadline, match reminders 10 minutes before play. Completed matches are eligible for 30 minutes. Match alerts cover the seasons you participate in. Test seasons, paused seasons and exhibition matches are excluded. Only the event category goes to the device. Lines of AI owners in league chat are different (migration 055, docs/ai-owners.md): they go out within seconds, in test seasons too, with the character's name and the line. They can also be turned on from the chat page. On shared devices, disable alerts before signing out.

**Local checks, December 19, 2026.** The production build and 17 web tests passed after merging the match-night show. In Chromium, a component fixture with sample team data and simulated actions fit widths 320, 360, 390, 430, 760 and 1280. Checked locked starters, invalid count, reset, save, league switching, message submission and player frame continuity. All 11 selected API tests passed across chat, scoring, live matches, the match-night show and alerts. Database tests used a throwaway PostgreSQL 16 container and a simulated push sender. The alert tests also passed after adding cases for another account attempting to unsubscribe a device, answered ballots and expired endpoints. No real notifications went out.

**Still open.** On an HTTPS Android installation, sign in, reload a saved lineup, test chat during a real stream and check notification permission, delivery, tap destination and unsubscribe. The browser fixture used a placeholder frame and simulated actions. It did not establish real playback, persistence or device delivery.
