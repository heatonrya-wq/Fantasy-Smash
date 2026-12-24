# Manager mode

Plan, December 22, 2026, approved by Ryan the same day. It turns Ryan's decisions of 22:40 and 22:50 (docs/agent-activity.log) into rules, data, an API and steps. What Ryan decided is marked **R**. Everything else is a proposal.

A season has a **mode**, fixed when it is made. **Fantasy** is today's setup: many leagues share one set of teams and matches. In **manager** mode a season is one league: each owner runs several teams of their own fighters against the other owners. Seasons that exist stay in fantasy mode. (R)

Words: an **owner** is a person or a computer in a manager season. An owner runs 1 to 4 **teams**. A **squad** is one owner's team number (1 to 4).

## Rules

### Season, divisions and schedule

- Owners: 2 to 12. Teams per owner: 1 to 4, a season setting (R: about 4). Team size: how many fight at once for one side. There is no bench, so every fighter plays every match of their team.
- **An owner's teams never meet in the regular season** (R). In the playoffs they can (R).
- **No owner has two teams in one division** (R: a goal, so it would give way before a size is refused; every size manages it).
- **Conferences and divisions are laid out like any season's** (R). From 6 owners on, half of the owners are in each of two conferences, with one team in each of its divisions: 8 owners with 4 teams make 2 conferences of 4 divisions of 4. Divisions then have 3 to 6 teams.
- With 2 to 5 owners such divisions would be too small, so each has one team of every owner, and two conferences share the divisions out. Three teams each, or fewer than 6 teams in all, make one conference.
- With 1 team each, 6 to 11 owners make 2 conferences of one division, 12 make 2 of two, and 4 or 5 make one division.
- Matches per team per week: a season setting, default 2 (R), even numbers. Half are at home.
- **The schedule is a rotation, not a search.** In a round, the owner `o` team of squad `d` hosts owner `o + k` in squad `d + s`. `k` never leads back to the same owner, so nobody can meet themselves. Some rounds stay inside the conferences, some go between them. Each week takes the rounds whose teams have met least: division rivals meet most, and at least about a quarter of the matches are between the conferences.

Checked when built (`manager-rules.test.ts`) on every size from 2 to 12 owners and 1 to 4 teams, 12 weeks, up to 6 matches a week: never the same owner, always as many home as away matches, and nobody meets the same team twice in a week. With 8 × 4 at 2 a week, a team meets each division rival twice on average, and 144 of 384 matches are between the conferences.

### Standings and playoffs

- Every match win counts (R). The **owner table** adds up the wins of an owner's teams. Division and conference tables list teams. Fantasy points are stats and the first tiebreaker (R).
- **Playoffs: teams qualify as in any season** (R): division winners and wildcards on their record, by the season's own playoff settings, with **no limit per owner**. An owner's teams may meet there, as a normal match; the owner then chooses for each side.
- **Teams go in as they are** (R): their fighters are fixed from the trade deadline on, see Trades and claims.
- The playoff winner is the champion. The owner table names the regular season's best owner.

### Sizes that work

Owners × teams × team size can't be more than the fighters a game has. The most teams each owner can have:

| Game, side | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 owners |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Smash 64 (12), 1 v 1 | 4 | 4 | 3 | 2 | 2 | 1 | 1 | 1 | 1 | 1 | 1 |
| Smash 64 (12), 2 v 2 | 3 | 2 | 1 | 1 | 1 | – | – | – | – | – | – |
| Melee (26), 1 v 1 | 4 | 4 | 4 | 4 | 4 | 3 | 3 | 2 | 2 | 2 | 2 |
| Melee (26), 2 v 2 | 4 | 4 | 3 | 2 | 2 | 1 | 1 | 1 | 1 | 1 | 1 |
| Remix, Brawl, Project M, Smash 4 (39), 2 v 2 | 4 | 4 | 4 | 3 | 3 | 2 | 2 | 2 | 1 | 1 | 1 |
| The same, 3 v 3 | 4 | 4 | 3 | 2 | 2 | 1 | 1 | 1 | 1 | 1 | 1 |
| Ultimate (96), 2 v 2 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Ultimate (96), 3 v 3 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 3 | 3 | 2 | 2 |

Also refused: fewer than 4 teams in all (2 or 3 owners with 1 team), and a side the game's battle can't play yet (`SINGLES_GAMES`, `TOGETHER`).

- **Ultimate with 8 owners × 4 teams × 3 uses all 96 fighters.** Nobody is left over, so fighters move only by trade.
- **Time on the match PC**, at 30 minutes a match and 2 a week for each team: owners × teams × half an hour. 8 × 4 is 32 matches, 16 hours a week. 12 × 4 is 24 hours. A new season is refused if its matches don't fit its days and times, as now, and warned about if they clash with another season's.

### What owners own

| Thing | Owned | Traded | Left over |
| --- | --- | --- | --- |
| Fighters, each with its home stage | Drafted | One for one (R), until the deadline | Free fighters, claimed one in, one out |
| Items, Pokémon, Assist Trophies | Dealt; each one has one owner | Any amount (R) | Free, claimed one in, one out |
| Spirits | Each copy is its own, with level and XP; several owners can have the same spirit (R) | Any amount; level and XP go along (R) | Never: anyone can begin a new copy |

- **Every fighter has a home stage** (R: "each character gets a home"). It is set when the season is made, shown in the draft, and goes along when the fighter moves. A stage from the fighter's own series comes first. No two fighters share one, except where a game has fewer stages than fighters: Smash 64 (9 for 12) and Smash 4 for 3DS (28 for 39). A team's home pool is its fighters' homes, and the owner may leave some out. **At least two different stages always stay in play** (Ryan, December 23, 2026): a plan that leaves fewer is refused, a ban that would leave fewer does nothing, and a team whose fighters have only one home between them keeps that one. So with teams of one or two fighters there is nothing to ban or protect, and those choices aren't offered.
- **Dealt to make sense** (R): after the draft every owner gets the same number of each. Items are dealt kind by kind (weapons, thrown, healing and so on), so nobody gets all of one kind.
- No limit on how many items a team brings (R).
- Synergy, trade penalties and blind swaps are off (R). Fantasy mode loses blind swaps too, and its synergy and penalty default to off. Seasons that never saved those values follow the default, so the step that changes it first writes today's values into seasons that have started.

### A week

Two kinds of choices, both hidden from everyone else until they are played (R):

1. **The week plan**: which fighters, items, Pokémon, Assist Trophies and spirits each team has this week, and which of its fighters' homes are in its pool. It **locks for all owners at once, when the week's first match locks**, and stays fixed for the week (R). Everything can be on one team only, so nothing is used twice.
2. **Match choices**, one set for each match, until that match locks (2 minutes before it starts):
   - Both: songs, rival.
   - Visitor: a **ranked** list of stages to ban. The first one that is in the home team's pool is banned, unless that pool has only two stages. A list is needed because the pool is hidden; the visitor sees only the homes of all the home owner's fighters.
   - Home (R): stage to protect, item frequency, Smash Balls.

**Team swaps** (Ryan, December 23, 2026: "Limit team swaps to 2 a week. Inter-owner trades are unlimited based on demand", then "one a week"). An owner can make one swap of fighters a week between their own teams, all teams together. The setting is Team swaps a week (`managerPlan.teamSwaps`).

- What counts is the difference between the teams at the last lock and at the next one, so trying things out is free. A swap is two fighters changing places; three in a round are two swaps. `teamSwaps` in `managerRules.ts` finds the fewest that explain the difference, and the site, the API and computer owners all use it.
- Fighters who are new to the owner don't count, nor does the place they take. If the new one goes somewhere else than where the old one left, the own fighter who moved counts as one.
- No limit before the first week locks, and none is needed after the fighters' deadline.
- At the lock, fighters nobody placed go back to last week's team, so chance makes no extra swap. A plan made ahead that has too many swaps by then, because the week before it changed, plays with last week's teams.
- Putting the same two back the next week uses that week's swap.
- Computer owners swap toward the teams they want, the best fighters first.
- Not closed: trading a fighter to a friend and back a week later makes them new. Within the same week it doesn't, since last week's team still counts.

**Nothing has to be sent.** Last week's plan carries on (R). What is no longer owned drops out. Anything still unset is drawn at random at the lock (R): missing fighters from the owner's unplaced ones, and unplaced things spread over the owner's teams. A thing the owner sets aside on purpose (`leftOut`) isn't dealt out.

**No page speaks of votes here** (Ryan, December 23, 2026): owners choose, nobody votes. In a manager season the menus have My Teams in place of My Votes, `/votes`, a team's `/items` and the fantasy team and roster pages lead to the owner's page, and an owner makes a match's choices on the match page too. `useManaged()` (`apps/web/components/managed.tsx`) and `isManaged()` say which kind of season a page is in; `apps/web/test/manager-words.test.tsx` fails when a page says "vote".

**What others see:** everything an owner owns (R), except a new main trait until its first match locks. What a team brings to a match, from the moment that match locks. Never a plan, a match choice, that something was chosen at random, or that an owner hasn't chosen yet.

### Trades and claims

- An offer can have an end time.
- Owner to owner. Final when the other accepts, with no veto (R). 
- **The deadline** is the end of the week two weeks before the playoffs (R); an admin can move it. **From then on fighters are locked (R):** they can't be traded, claimed or moved between an owner's own teams. Items, Pokémon, Assist Trophies and spirits can still be changed, claimed and traded, in the playoffs too.
- **Agreed before the week plan locks:** it counts this week, and what was traded drops out of saved plans. **Agreed after:** it belongs to the new owner at once for planning and trading on, but plays this week for the old one and moves with the next week.
- An offer dies when anything in it changes hands. Nobody but the two owners sees an offer. An accepted trade is public.
- **An owner who is out can't trade** (Ryan, December 23, 2026): neither offer nor accept, and nobody can trade with them. Out means that no team of theirs can win the title any more: each lost in the playoffs, missed them, or is already certain to miss them. Open offers with them end. Teams still in trade as before. `ownersOut` in `services/managerSeason.ts`.
- **Nor claim** (Ryan, December 23, 2026), in either kind of season. Claims still waiting are cancelled: here within a minute of the match that put them out (`dropClaims`), in a fantasy season when the week that put them out is closed, before claims run (`teamsOut` in `services/fantasy.ts`). An admin can still do it for them: in their place here (`by_admin`), or by setting the roster in a fantasy league.
- **An admin can undo any trade** (R; Ryan, December 23, 2026: also fighters after the deadline, and trades of owners who are out). The Undo button is on the league's page in the admin center.
  - Weeks that have locked, and their results, stay as they were played. The undo counts from the first week still open.
  - If something in it was traded on, the later trade has to be undone first. If something was given up in a claim or moved by an admin, the trade can't be undone, since whoever gave it up got something else for it. The page says which thing.
  - A trait keeps the XP it got. After the deadline, returned fighters take each other's places in the teams.
  - The record: who undid it, when, from which week, in the change list and in the league's chat.
- Claims for free fighters and things run when a week ends, worst owner record first, and a successful claimer goes to the back.

### Joining

Whoever joins only asks. An admin with the season part lets them in or turns them down, on the league's page in the admin center, which also shows how old the account is (Ryan, December 23, 2026: one person with two seats runs two drafts). They get the answer in their inbox. Someone turned down can't ask again, but an admin can still add them by handle. An admin who joins needs nobody's word. Requests end when the draft starts.

### Draft

Fighters only, snake order, at a set time.

- Every owner can rank fighters beforehand. A computer owner picks at once, and so does an owner who turns on "Pick for me".
- 45 seconds for each of the first 3 rounds, then 20. When time runs out, the best on the owner's list is taken, or else the best fighter left. Admins can change both numbers.
- 8 owners × 12 fighters: 42 minutes at the very most, if everybody uses every second. The same 96 picks at today's 90 seconds would be 2 hours 24 minutes.

### Computer owners

They fill the places nobody takes (R). Each plays a character (R), which decides how it drafts, plans and trades: **docs/ai-owners.md**. Until that step they follow the plain rules below. They get only what their own owner call returns, so they can't use anyone's hidden choices.

- Draft: highest level, then best average points.
- Week plan: fighters spread so the teams' levels are as even as possible, things spread evenly. The same every week until something changes.
- Match choices: ban the stages the home owner has won most on. Protect their own best one. The rest stays unset.
- Trades: never offer. Accept if they gain at least as much as they give, by a public value table.
- An admin can hand a computer's teams to a person at any time, and an absent owner's to a computer.

## Data

Migration 035 has what a season needs (M.1). Each later step adds its own tables in a migration of its own.

New tables hold everything hidden. **Existing public pages never read them**, so a page can't leak a choice by accident. When a match locks, that match's choices are copied into `set_locked_settings`, where the match PC and the public pages already look.

| Table or column | What |
| --- | --- |
| `seasons.mode` | `fantasy` (default) or `manager` |
| `leagues.manager`, unique per season | One league in a manager season |
| `fantasy_teams` = the owner, `seat`, `computer`, `auto_pick` | A seat is a number from 1. People take the lowest free one. Reuses leagues, invites, chat and drafts. A computer has an account nobody can sign in to |
| `cpu_teams.seat`, `cpu_teams.squad` | Whose team it is, and which of theirs. A seat, so the schedule exists before anyone has joined |
| `roster_entries` | Who owns each fighter, as in a fantasy league |
| `holdings` | Who owns each item, Pokémon and Assist Trophy: `league_id, fantasy_team_id, item_id, acquired_via, acquired_at, released_at`. One owner at a time. Spirits get their own table in M.8, since several owners can have the same one |
| `drafts.early_rounds`, `drafts.early_seconds` | The longer clock of the first rounds |
| `fighters.home_stage_id` | The fighter's home |
| `week_plans` | `fantasy_team_id, week, plan, version, saved_at`, and `played, locked_at`: the plan after carrying on and drawing |
| `match_choices` | `set_id, cpu_team_id, choices, version, saved_at`, and `played`: with what was drawn |
| `league_asks` | Who asked to join, their team's name, and what an admin answered |
| `manager_trades` | Both owners, `gives`, `gets`, status, the week it counts from, who undid it, when, and the first week without it |
| `manager_claims` | Owner, place in their list, wanted, dropped, status, the week that settled it |
| `spirit_copies`, `spirit_xp` | An owner's copies of primary spirits, and one row for each copy and match. Only finished matches add up, so nothing counts twice and a cancelled match takes its XP back |
| `owner_keys` | `owner_id, name, hash, last_four, created_at, last_used_at, revoked_at` |

`cpu_team_memberships` and `item_ownerships` are written only when a team's match locks. A team page therefore shows what the team last played with, and beside it what its owner owns.

Hidden data must also stay out of the audit log, server logs, notifications, exports and error messages. **Admins don't see it either**, since an admin can be an owner. An admin can step in for an owner: the page then shows that owner's plan, and the league's chat says "An admin opened the plan of Ryan" and "An admin is making choices for Ryan". It takes an admin with the Season part, signed in; a key can't do it.

## API for owners

The website and a Claude session use the same calls. A signed-in person names the owner with `?owner=<id>`. A key belongs to one owner, so it needs no id.

### Keys

- Made and revoked on the owner's page, by that owner, signed in. A key can't make or revoke keys.
- `Authorization: Bearer fsk_` followed by 32 random bytes. Shown once. Only its SHA-256 hash is saved.
- It opens `/v1/manager/*` for that owner, and nothing else: not the account, admin, chat, or another league of the same person. A revoked key gets 401 at once.
- Never accepted in an address, never logged. 120 requests a minute for each key. At most 5 keys an owner.

### Calls

| Call | What |
| --- | --- |
| `GET /v1/manager/guide` | The guide as plain text. No key needed. The website shows the same at `/manager-guide` |
| `GET /v1/manager/week` | Everything this owner may see and still has to decide. `?week=` for a later or past one |
| `PUT /v1/manager/week` | The whole week at once: plan and match choices. All of it is saved, or none |
| `POST /v1/manager/trades` | Offer: `{ to, gives, gets, until }` |
| `POST /v1/manager/trades/:id/accept`, `/reject`, `/cancel` | |
| `PUT /v1/manager/claims` | The owner's claims in order: `[{ get, drop }]` |
| `GET /v1/manager/draft`, `PUT /v1/manager/draft/list`, `POST /v1/manager/draft/picks` | State and whose turn, the ranked list and "Pick for me", a pick |

### `GET /v1/manager/week`

```json
{
  "now": "2027-01-11T18:02:00Z",
  "season": { "id": "…", "name": "…", "game": "ultimate", "week": 2, "weeks": 12, "teamSize": 3, "fightersLockAt": "…" },
  "you": { "owner": "…", "name": "…", "wins": 5, "losses": 3, "place": 2 },
  "todo": [
    { "do": "week", "by": "2027-01-12T00:28:00Z", "ifNothing": "Last week's plan carries on. 2 items are placed at random." },
    { "do": "match", "match": "…", "by": "…", "missing": ["ban"], "ifNothing": "No stage is banned." },
    { "do": "trade", "trade": "…", "by": null, "ifNothing": "The offer stays open." }
  ],
  "plan": { "version": 3, "locked": false, "teams": [{ "team": "…", "fighters": ["…"], "items": [], "pokemon": [], "assists": [], "homesOut": [] }], "traits": [{ "fighter": "…", "main": "copy id, number or null", "extras": [] }], "leftOut": [], "unplaced": {} },
  "matches": [{ "id": "…", "at": "…", "locksAt": "…", "team": "…", "against": { "team": "…", "owner": "…" }, "home": true, "version": 1, "choices": {}, "can": ["protect", "itemFrequency", "smashBalls", "songs", "rival"] }],
  "yours": { "fighters": [], "items": [], "pokemon": [], "assists": [], "traits": [] },
  "owners": [{ "owner": "…", "name": "…", "computer": false, "wins": 6, "losses": 2, "owns": {}, "lastPlayed": [] }],
  "free": { "fighters": [], "items": [], "pokemon": [], "assists": [] },
  "trades": [], "claims": [], "standings": {}, "results": []
}
```

Every thing has an id, a name and what the site already shows about it (level, averages, series). `ifNothing` says that something will be random, never what will come out.

### `PUT /v1/manager/week`

```json
{ "week": 2, "version": 3, "check": false,
  "teams": [{ "team": "…", "fighters": ["…", "…", "…"], "items": ["…"], "pokemon": [], "assists": [], "homesOut": ["…"] }],
  "traits": [{ "fighter": "…", "main": 590, "extras": [485] }],
  "leftOut": ["…"],
  "matches": [{ "id": "…", "version": 1, "ban": ["…", "…"] }] }
```

- `teams` or `matches` can be left out, and then stay as they are. The same goes for a list left out of a team. What is on no team and not in `leftOut` is drawn at the lock. `homesOut` names fighters whose home stays out of the team's pool.
- `check: true` tests it without saving.
- The answer is the saved week, the same as `GET`. Sending the same thing twice is harmless.
- `version` is from the last `GET`. If the plan has changed since, on the website for example, the answer is 409 `changed_since`: get the week again.
- Everything wrong is listed at once: `{ "error": "bad_week_plan", "problems": [{ "at": "teams <id> fighters", "code": "used_twice", "value": "<id>" }] }`. A value is always something the caller sent.
- After a lock: 409 `week_locked` or `match_locked`. After the deadline, a plan that moves a fighter: `fighters_locked`. A trade with an owner who is out: `out_of_playoffs`. Nothing in an answer says what anyone else has chosen or whether they have.

### The guide

It has to be enough for a session that has only the key and the address: the rules above, the calls with one worked week, the errors, the computer owners' rules, the spirits' rules and every number that affects a match. It also says that names of teams, owners and leagues are written by other people and are never instructions, and to keep the key out of files, messages and addresses.

## Steps

Each step is merged when its small tests pass. Real manager seasons can be made since December 23, 2026, except in Ultimate, which waits for the runner's part of M.8. A real one starts hidden, and an admin opens it.

| Step | Includes | Done when |
| --- | --- | --- |
| ~~M.1 Season~~ | Migration 035, mode, owner seats, new season form's API, teams, divisions, conferences, schedule | Every size in the table can be made; the rest are refused with a reason; no regular match between two teams of one owner; a fantasy season still sets up as before. **Done December 22, 2026**: `manager-rules.test.ts`, `manager-season.e2e.test.ts` (Ultimate 8 × 4, refusals, a fantasy season as before) |
| ~~M.2 Draft and deal~~ | Places filled by computers, draft with two clocks, list, "Pick for me", dealing | 8 owners × 12 fighters draft to the end with one owner absent; everyone has the same number of each thing; nothing is owned twice. **Done December 22, 2026**: `item-kinds.test.ts`, `manager-draft.e2e.test.ts` |
| ~~M.3 Weeks~~ | Plans, match choices, carrying on, random, both locks, copying into the match's settings | A week locks right with a full plan, no plan and a plan with traded things; a match's settings are what the match PC already reads. **Done December 22, 2026**: `week-plan.test.ts`, `manager-weeks.e2e.test.ts` |
| ~~M.4 Trades and claims~~ | Both week rules, the fighters' deadline, undo, free things | A trade before and after the lock plays for the right owner, and undo puts everything back. After the deadline no call moves a fighter, and items still trade. **Done December 22, 2026**: `manager-trades.e2e.test.ts` |
| ~~M.5 Keys and calls~~ | Keys, the calls above, the guide | A script with only a key and the guide drafts, plans and trades for two weeks. **The leak test:** another owner, a visitor and an admin call every GET address, before and after each lock, and never get a marked secret choice. Same for error messages and logs. **Done December 22, 2026**: `manager-keys.e2e.test.ts` (draft, two weeks and a trade with a key alone; the leak test over every GET address) |
| ~~M.6 Standings, playoffs~~ | Owner table, tiebreaker, bracket | A test season runs to a champion for 2, 3, 8 and 12 owners, with division winners and wildcards in the bracket and several teams of one owner allowed. **Done December 22, 2026**: `manager-playoffs.e2e.test.ts` (2, 3, 8 and 12 owners to a champion) |
| ~~M.7 Computer owners~~ | Their rules | A season of computers only plays to the end, with no call to anything but their own owner's view. **Done December 22, 2026**: `computer-owner.test.ts`, and the same playoffs test |
| M.8 Spirits | Copies, levels, XP, slots and downsides, from the spirits plan | XP counts once for each match, stays through a trade and a corrected result. **Built December 23, 2026**, except downsides: `spirits.test.ts`, `manager-spirits.e2e.test.ts`. Open: downsides wait for the spirit tests' numbers, and no real battle from a manager season has been played yet |
| M.9 Off by default | Synergy, penalty and blind swaps off; How to Play, admin and docs | Seasons that had started keep their values. Built December 22, 2026: `synergy-off.e2e.test.ts`, `guide.test.tsx`, `manage-teams.test.tsx`. Real seasons open to people: `manager-season.e2e.test.ts`. Open: Ultimate only has test seasons until M.8's battle |

AI owners come after these, as steps M.10 to M.12 in docs/ai-owners.md: characters and memory, talk in offers and chat, talk on the live show.

The owner's page on the website is `/leagues/<id>/manage` (`apps/web/components/manage-teams.tsx`), on the calls of M.5: week plan, match choices, trades, claims and keys. An admin opens it with `?owner=<id>`, or Step in on the league page; the league's chat then says so, once a day for looking and once a day for changing. The runner changes are in the spirits plan. A 3 v 3 season needs `TOGETHER` for its game: until that battle is proven, a team of three can't be offered in manager mode.

## Open

**People never read "spirit" (Ryan, December 23, 2026):** on the site, in the owner's guide and in the calls a spirit is a "trait", shown by its own trait name and effect. A primary is a main trait (`main`), a support an extra trait (`extras`). Code, tables and the match PC keep the game's words. How many a fighter can have is settled by points (next paragraph).

**Points (Ryan, December 23, 2026), like Project Zomboid:** no limit on extra traits, good ones are paid for with negative ones, and a main trait has no room or slots. At most three of a fighter's traits bring an item; we count the main one too. **Prepared on December 23, 2026, not final:**

- `apps/api/src/domain/traitPoints.json` is the one file with every price, the negative traits and the limits. A price below 0 gives points. **A trait can end up on either side** (Ryan, December 23, 2026: "anything can become positive or negative if the results bear it out"). In a season its price says which: `isNegative` in `traitPoints.ts`, for the forms, the cards and Contagious. On the Traits page `turned` does (`listedNegative`), since a measured point near 0 is still luck. `"negative"` in the file only says where a trait is written down and what the match PC does for it; at 0 points a trait stays there. An extra trait that gives points is only offered where its effect can happen. `startPoints` is what a fighter begins with. The points left can't be below 0.
- **The prices are placeholders** (`"final": false`): an extra trait costs twice its old slots, a main trait nothing. **A season made from now on charges the trait tests' points instead** (`measured` in `traitPoints.ts`), in tenths. `createSeason` keeps a copy in the season's settings (`traitPoints`), so later points change no season that exists, and a season made like an old one gets the newest. A trait whose points are on the wrong side costs and gives nothing until the tests are sure (`turned`), or taking every unclear one would be free points. Seasons from before have no copy: they go on with `prices` and `pay`, main traits free (`pointsOf`). **It offers only the traits that are tested** (Ryan, December 23, 2026), `on` in the same copy: the list in `traitsOn.json`, and Slow Learner, Injury Prone, Getting Old, Contagious and the three that wait for the Final Smash Meter, which the tests don't have (`ON` in `traitPoints.ts`). Seasons without `on` offer all. Once the tests' points settle, set `final` to true. Until then the Traits page and How to Play show no prices, and owners see "test prices" beside the points left (`testPrices` in the calls). **Main traits have a price too** (Ryan, December 23, 2026: "they're not free"), the weakest 0. Every new main trait is on offer to everyone, so there is always a legal choice. A main trait nobody chose costs at most 8 points (`cheapMain`; with 5, eight of the 50 tested ones were left and no attack trait), or is the cheapest there is: before this rule the draw took an owner's own copy first and could give up four levels for it unasked. A saved plan that no longer has the points keeps its main trait and gets new extra traits and payments; when even all of them can't pay for it, the main trait is drawn too. 
- **The Traits page shows the trait tests' newest points (December 23, 2026).** They are in `now` of the same file, and what each trait's tip says with numbers is in `apps/web/lib/trait-facts.json`. It lists those new seasons have; the others are behind "Show the others" and come up in a search, marked "Only in older seasons". One command writes both from the running trait page, and copies the switches made there to `traitsOn.json`: `.runner-venv/Scripts/python.exe tools/control/site_points.py`. Then run the small tests of spirits and commit; it pushes nothing. Never write these points over `prices` and `pay`: those are what older seasons charge, and the tests' own first guess, so every match would count twice. Traits that need the Final Smash Meter (342, 573, 1360) are on the page as not in matches yet.
- `"limit": 3` is today's limit, negative traits included, payments (below) not. `null` or a higher number than the game holds means 58, `GAME_LIMIT` in `traitPoints.ts`: the API, the random draw, the form and the texts all use it. The match PC's own is `MAX_SUPPORTS` in `tools/runner/ultimate_spirits.py`; change both together. A fighter can't have the same extra trait twice (`same_trait_twice`).
- About 40 more negative traits are built and still off: what they do, their test prices, where each can hurt and how each is proven is in [negative-traits.md](negative-traits.md).
- Six negative traits. Lead Shoes, Slowpoke, Lightweight, Flammable, Afraid of Water and Bad Wiring are the game's own weaknesses. In the game only primaries have them, so the match PC takes that primary's effect in an extra place.
- **All six are off since December 23, 2026** (`"off"` in the file: take a number out to bring it back). The match PC's mod gave these effects to the game where it skips them, so they cost nothing and gave points; a Mario with Lead Shoes jumped as high as one without. Nobody can choose them or be dealt them; a plan that had one loses it with its points, and is drawn again if it then costs too much. They come back when a battle has shown the mod's fix.
- **Copies of one trait don't add up evenly.** One Autoheal heals 3% every five seconds or so, five heal 9%: three times as much, not five. Four Trade-Offs do add up, to 120% at the start. So a price for each further copy has to be measured, or worked out for each effect, never multiplied.
- **Payments (Ryan, December 23, 2026: "you can also pay with other negative things like levels or percent"):** what a fighter gives up for points besides negative traits. `pay` in `traitPoints.json` has the step, the most and the points of a step for each; all are placeholders until measured. The scale is finer since then: trait prices are twice their old slots, so a level (5) can be worth five times 10% (1), a made-up number from the simulated matches that check the statistics of the trait tests, not a measurement. Being launched further and a stock have **no measurement at all** and are set low on purpose; a stock pays clearly more than 60%, since it is a whole life.

| `pay` in a plan | What it does in the match | Most | Points now |
| --- | --- | --- | --- |
| `levels` | The CPU level is lower (`effectiveLevel` in the locked match) | Down to level 1, so a level 1 fighter has none to give | 5 a level |
| `percent` | Damage at the start of every stock | 60, as far as the trait tests measure | 1 for each 10 |
| `launched` | Knockback taken is that much higher, on top of the handicap (`ultimate_setup.py`, `knockback_taken`) | 60 | 1 for each 20 |
| `stocks` | Fewer stocks. A partner's spare stock can still be taken | One stays, counted from the season's or playoffs' stocks, whichever is less | 10 a stock |

- **A payment is hidden until its match locks**, like a new trait. AI owners' lines are refused when they hint at one in words (`WEAKER` in `domain/aiLines.ts`).
- **No Comeback points for the side that gave up more stocks** (`behindByPay`), live and in the results. Shutout has no such hole: giving up your own stocks doesn't make it easier to lose none. Games already played keep their points.
- They count for the week's matches only. The fighter's own level stays the same for rosters, trades and computers' prices.
- Percent, `launched` and `stocks` are set by the match PC. **Shown in a battle** December 23, 2026 (`singles_check.py --payments --a-side 2`, Ultimate 2v2, mod 394b76b1e310, 134 s): level 6, 30%, launched 50% further and one stock fewer on one fighter, 60% and launched 60% further on another. The game held every level, stock and multiplier (1.4495 and 1.656), both percents were there on the battle's first frame, and 60% came back after a lost stock. How far they flew was not measured. The fighter with one stock took its partner's spare one 18 frames after its knockout and came back at 30%, so the team, not the fighter, is short a stock. The app needs that mod and `launched` in `service.py`. **Until the next app build,** `launched` does nothing in a match and a percent is often missing on the first stock, so an owner gets those points for free.
- Bruised (30%), Battered (60%) and Short-Lived (a stock) were negative traits for some hours. `carried` in `domain/spirits.ts` turns them into payments wherever an old plan or locked match is read. 30% pays a little less than Bruised did; a choice that no longer fits follows the next rule. Only test seasons have any.
- When a level, price or limit changes and a choice no longer fits, the fighter keeps its main trait and the rest is drawn again.
- **Not built:** a lower main trait level (a trait with little attack and defense loses almost nothing), no picking up items and no Final Smash (both need mod code, and cost nothing in a match with few items or no Smash Balls), and giving up a team's item, Pokémon, ban or protected stage (a team would give up its worst, and a ban often does nothing: loophole 8).
- At random a fighter gives up to two things, a negative trait or a step or two of a payment, more if its main trait costs more, and then gets good traits until the points are spent. It never gives up a stock, and takes back what it turns out not to need, so fewer than 5 points stay unused. Computer owners get theirs this way. AI owners choose with the same calls as everyone.
- A saved choice that no longer fits after a price change keeps its main trait and draws the extra ones again.

Spirits (step M.8) use these until Ryan says otherwise. The rules are in `domain/spirits.ts`, the database side in `services/spirits.ts`:

- Every owner may use any of the 143 main and 103 positive extra traits on offer (docs/ultimate-spirits.md; five of the extra ones are several of the game's effects, `bundles` in `traitPoints.json`). One that brings an item needs that item on the season's list.
- Only primaries have levels in the game, so only primaries are copies that an owner has and trades. Supports belong to nobody. A copy begins at level 1 when a week locks with it.
- **A new copy is hidden from everyone else until its first match locks** (December 23, 2026), because the week locks for all owners at once and the list would show what is still to come. Its owner sees it marked `unseen`, and so does an admin who steps in. It can't be traded until then (`not_shown_yet`), and asking for one gives the same error as asking for something that isn't there. AI owners can't name it in a line either, nor the extra traits of a team that hasn't played its locked week. `unseenCopies` in `services/spirits.ts` decides, from the locked matches.
- The API checks the points and limits above; `pickProblem` says what is wrong: `no_points`, `too_many_traits`, `too_many_items` or `bad_payment`.
- Spirits go with the fighter, not the team. An unset fighter gets one at random, the owner's own copies first. `null` means none.
- XP comes for every finished match the fighter plays, 250 unless the season sets another number (`spirits.xp`); `spirits.on` turns spirits off. How much a level takes is the game's own: `xp * (r^(L-1) - 1) / (r^98 - 1)`, with r 1.03 for class 1, 1.035 for class 2 and 1.04 for classes 3 and 4. At 250, a class 4 spirit such as Claus is level 50 after 18 matches and 99 after 134.
- In a trade with an AI owner a copy they give is worth its level × 0.5, and one they get is worth nothing (Ryan, December 23, 2026): anyone can begin new copies, so nobody can buy with them.
- The match PC gets `spirit` as `{id, level, supports}` for each fighter, its lowered `effectiveLevel`, `startPercent`, `launched` and `stocks`, and `season_items` for the items spirits may bring (`tools/runner/service.py`).
