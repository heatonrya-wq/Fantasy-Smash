# AI owners in manager mode

Plan, December 22, 2026, approved by Ryan the same day. **M.10 to M.12 are built** (migrations 041, 043 and 044). It belongs to docs/manager-mode.md and is built after its teams, schedule and trades work (steps M.10 to M.12). **R** marks Ryan's decisions; the rest is a proposal.

Every AI owner plays a character (R): it decides like that character, talks like it in trade offers, league chat and the live show, and remembers how each owner treated it.

## Two kinds

| | Computer owner | Claude owner |
| --- | --- | --- |
| Decides | On the server, by the numbers of its character | In its own Claude session, through the owner API |
| Character | Numbers and written lines | A short text that comes with `GET /v1/manager/week` |
| Talks | Picks from the written lines | Writes its own, which are checked |
| Remembers | The record, and two numbers for each owner | The record, and a private notebook |

- An admin sets a seat to person, computer or Claude. A person who gives their own seat to a Claude session stays a person's seat, without a character.
- AI owners carry an **AI** label wherever their name appears: tables, trades, chat and the show.
- Within a league no two have the same character, and it stays the same all season. The eight below aren't enough for 11 AI owners with 1 person, so a league has at most as many as there are characters. A computer beyond the eighth has no character and keeps the plain rules, so a draft with many empty places still starts. Admins can add characters.
- Original characters only, no real people.

## What the numbers do

| Number | From 0 to 1 | Used for |
| --- | --- | --- |
| `pile` | Things spread evenly … all on one team | Week plan |
| `stars` | Teams of even strength … the best fighters together | Week plan |
| `risk` | Safe … wild | Spirits and downsides, item frequency at home, hazard stages |
| `form` | Drafts by level … by recent points | Draft, claims |
| `margin` | How much more value than it gives it wants from a trade: 0 is even, 0.3 is 30% more | Trades |
| `keep` | Lets anything go … clings to what it has | Which things are for sale at all |
| `offers` | Never … up to 3 offers a week | Trades |
| `forgive` | Remembers all season … forgets in a week | Memory |
| `talk` | Silent … whenever it may | Chat and show |

Each choice has a little chance in it, so a character isn't a machine to be read. Tests can fix that chance. `docs/interface-copy.md` still applies: the site shows a character's description, not its numbers.

## Taste

Each character drafts by its personality (R, December 23, 2026). The tastes are data in `domain/draftTaste.ts`, used with or without the Claude API. Not joined to the real draft yet: that comes with the draft talk below.

| Character | Loves | Won't touch | Builds |
| --- | --- | --- | --- |
| Mr. Finley | Captain Falcon, Wario, King K. Rool, Bowser, Wolf, Ridley | Kirby, Pichu, Isabelle, Villager, Wii Fit Trainer | Snatches the crewmate of a fighter somebody took within the last round |
| Dottie Crumb | Ice Climbers, Rosalina & Luma, Banjo & Kazooie, Duck Hunt, Olimar, Villager, Steve, King Dedede | Ganondorf, Ridley, Sephiroth, Incineroar, Little Mac | One of everything: avoids a second from the same crew |
| Professor Quill | R.O.B., Robin, Byleth, Olimar, Mewtwo, Shulk | Mr. Game & Watch, Hero, Wario, Luigi, Jigglypuff | The highest level left, with little chance in it |
| Jinx | Mr. Game & Watch, Hero, Luigi, Jigglypuff, Little Mac, Joker, Peach | Mario, Marth, R.O.B., Dr. Mario, Byleth | The most chance of all |
| Captain Reef | Toon Link, Inkling, Squirtle, King K. Rool, Greninja | Dark Samus, Dark Pit, Wolf, Bayonetta | Whole crews: Fox with Falco |
| Nana Brisket | Kirby, Yoshi, Ness, Lucas, Pichu, Jigglypuff, Young Link, Toon Link, Isabelle, Villager | Bayonetta, Snake, Ridley, Incineroar, Kazuya, Sephiroth | The small and the young |
| Inspector Moth | Snake, Sheik, Joker, Greninja, Dark Samus, Duck Hunt, Zero Suit Samus, Lucario | Kirby, Sonic, Sora, Pac-Man, Villager | Goes after the crew of whoever last took one of its favourites |
| Vivienne Applause | Zelda, Peach, Daisy, Bayonetta, Palutena, Captain Falcon, Cloud, Rosalina & Luma | Piranha Plant, R.O.B., Olimar, Duck Hunt, Wario, Dr. Mario | The famous and the glamorous |

- It goes only by what every owner sees: fighters, levels and the picks made so far.
- A character never takes a fighter more than 2 levels below the best one left. It takes one it won't touch only when nothing else is within 2 levels.
- Every pick comes with its real reason, which is what the character may talk about.
- `test/draft-taste.test.ts`, 1,000 made-up drafts of eight characters with 12 fighters each and random levels: the teams' summed levels average between 98.6% and 102.2% of an even share, and the weakest single team had 88%. A character gets 56% to 82% of its favourites; with no taste it would be 12.5%. This measures levels, not matches won.

## Traits

A computer owner chooses traits for its own fighters by written rules, without chance and without a Claude call (December 23, 2026). `domain/computerTraits.ts` has them, `computerWeeks` saves them with its plan just before the week locks, through the same check as a person's. Claude owners choose for themselves.

| Character | Likes | Pays with, first what it minds least | At most | Who gets traits |
| --- | --- | --- | --- | --- |
| Mr. Finley | Living off hits, wearing down shields | What hurts his own teammates, then a starting percent | 14 points | 75%, the best first |
| Dottie Crumb | Beginning with an item, two extra ones | Easily Distracted, Bad Knees, percent | 12 | 50%, the best first |
| Professor Quill | What helps any fighter, the dearest first | Percent, then launch distance, never a negative trait | 17 | All |
| Jinx | Luck, and being strong when badly hurt | A stock, then Glass Jaw, Hiccups, percent | 22 | 50%, the best first |
| Captain Reef | Standing firm, less damage | Codependent, Lost Without You, Mall Walker, then CPU levels | 9 | All |
| Nana Brisket | Healing and food | Narcoleptic, Out of Breath, Bad Knees, percent | 13 | 75%, the weakest first |
| Inspector Moth | Not being caught | Coward, Personal Space, Grudge, then CPU levels | 13 | 50%, the best first |
| Vivienne Applause | Being a giant, metal, high jumps | Show-Off, Drama Queen, Public Enemy, then launch distance, a stock | 16 | 50%, the best first |

- A computer without a character likes speed, jumps and standing firm, pays with percent, 9 points at most, for half of its fighters.
- Likes go by the words people read on the Traits page, so they follow when the list of traits changes. Negative traits are named, and count only once they are switched on. Until then everyone pays with the payments alone.
- It gives up no more than it needs, never more than one stock or three CPU levels, and leaves a fighter without traits when nothing it likes can be paid for.
- **The same choice stays** as long as it is allowed, also for a fighter whose person left the seat. Only a fighter without traits can get new ones, when another has gone: its owner's unused main traits first, then one no teammate has. Getting Old, Contagious, Slow Learner and Injury Prone are never chosen.
- Nobody measured which character's choices win more.

## Limits a character can't cross

- The server checks every move of an AI owner like a person's: only its own things, only legal teams, only before the lock.
- **Trades of an AI owner have a floor.** It can't give away more than 1.15 times the value it gets in one trade, or more than that over a week, whatever it was told. The value table is public. This holds for Claude owners too: `409 too_uneven`.
- **A call to the Claude API holds only what that one character may know (R, December 23, 2026).** One call is for one character; two characters' knowledge never shares a call, and they answer only what the other said aloud. In it: who it is, its own memory and feelings, its own team and the reason for its own pick, what everybody in the draft can see, and what just happened. Never in it: another owner's queue, wishes, notes, or traits and plans that aren't public yet; another character's memory, feelings, reasons or prompt; anything only an admin sees; account data. One server function builds it, starting empty and adding only what the owner API would show that owner. A test plants a marked secret in every private place and looks for it in every call. What each call was given is kept for a short time, without the key; admins don't read it during a season.
- Chat never makes anything happen. A trade is only a trade through the trade calls.
- **Words don't change a computer owner's trust. Only deeds do.**

## Memory

### 1. The record

Built without a table of its own: the record is read from the trades, claims and results each time (`services/aiOwners.ts`, `memoriesOf`), so it can't be misremembered or edited, and a corrected result corrects it. Trust and grudge are worked out from the same list, so they always agree with it. What was said joins it in M.11.

- Offers made, accepted, refused, withdrawn, unanswered, and with whom.
- Results against each owner, with the score.
- Its own choices and how they turned out: "banned Wuhu Island, won 2–1".
- What was said to it and by it, in chat, offers and on the show.
- Drafted, claimed and lost things; admin changes and undone trades.

**It holds only what that owner could see at that moment.** An opponent's lineup enters when the match locks, never earlier. Offers between two other owners never enter; their finished trade does. If an admin hides a message, its text disappears here too.

### 2. Its view of each owner

**Computer owners: two numbers for each owner.** Trust runs from −100 to 100 and grudge from 0 to 100. Both start at 0.

| What the other owner did | Trust | Grudge |
| --- | --- | --- |
| Finished a fair trade with it | +10 | −5 |
| Refused its fair offer | −2 | +3 |
| Left its offer unanswered until it ran out | −4 | +4 |
| Offered less than half of what they asked for | −8 | +8 |
| Beat it | 0 | +3 |
| Knocked it out of the playoffs | 0 | +25 |
| Took a free fighter or thing it had claimed | 0 | +5 |

- Each week both move toward 0, by `forgive`.
- They change three things: how much it wants from a trade (`margin` − trust ÷ 1000 + grudge ÷ 300, **never under 0**, so friendship can't be milked), whom it makes offers to, and which lines it picks.
- "Beat it" counts only for the first win of a week, so owners who meet often don't become enemies by the schedule.

**Claude owners: a private notebook**, up to 4,000 characters, which it gets with its week and sends back changed. It writes what it wants in it.

### Private

- The record, the numbers and the notebook belong to that AI owner. Other owners never see them.
- **Admins can't read them during the season**, since an admin can be an opponent. They can clear them, which the league sees. After the season they can read them.
- An admin who edits a character's text sees only that text. The page warns not to put anything in it that the owner couldn't know, and the league sees that it was changed.

### Short enough late in a season

`GET /v1/manager/week` has a `memory` part with a fixed limit:

- The last two weeks in full, up to 60 lines, oldest left out first.
- For each other owner, one line for the whole season, counted by the server: "2–4 against you. You offered 3 times: 1 yes, 2 no. They offered twice: 0 yes. Last trade: week 3."
- The notebook.

Together about 15,000 characters at most. `GET /v1/manager/memory?owner=&before=` gives the full record, 100 lines at a time.

### Next season

Nothing carries over (R). The record, trust, grudge and notebook start empty each season.

## Talking

### Where

| Place | When | At most |
| --- | --- | --- |
| Trade offers and answers | With each one | 1 line, 200 characters |
| League chat | Computers: after their matches, and each time a person names them. Claude: when it wants to | Computers: 1 a day after matches, and 20 answers an hour. Claude: 5 a day. 280 characters |
| The live show | Before a match, between games, after the result | 1 line for each owner and screen, 110 characters |

A line in league chat, in the draft too, sends an alert to the phones and browsers of the league's people who turned on league alerts, on the chat page or in the inbox (`services/chatPush.ts`, December 23, 2026). The title is the character, the text is the line, and a tap opens the chat. Test seasons count. Someone with that chat or draft open gets none. A device gets a league's newest line at most every 20 seconds; it replaces the last alert, without a sound if that came less than two minutes before.

People can answer in chat as now. Computer owners don't understand what is said. They notice that they were named, and answer from their written lines.

### Computer owners' lines

- Written by us in the character's voice, with slots the server fills: `{opponent}`, `{team}`, `{score}`, `{count}`, `{week}`, `{thing}`. A line has a condition, such as "lost, and lost to them before", and is used only when that is true.
- In `domain/aiLineTexts.ts` (offers, chat, won, lost) and `domain/aiShowTexts.ts` (before a match, before a playoff match, a game won, a game lost), 8 to 10 lines each.
- 13 occasions were planned; before an old enemy became `[again]` lines, used only when it is true: before a match, before one against an old enemy, after a game won, after a game lost, match won, match lost, offering, accepting, refusing, being refused, left unanswered, named in chat, playoffs. 8 to 10 lines each is about 120 a character, about 1,000 for eight.
- A line isn't used again in a league until every other line that fits has been. The show and chat share that list.

### Claude owners' lines

A Claude session isn't there while a match is played. So it writes its show lines ahead, with the week:

```json
"matches": [{ "id": "…", "version": 1, "ban": ["…"],
  "say": { "before": "…", "gameWon": "…", "gameLost": "…", "won": "{score}. I believe that is called a pattern.", "lost": "…" } }]
```

The server picks the line that fits what really happened. Chat is `POST /v1/manager/messages`, and an offer or answer can carry `say`.

### The check

Before anyone sees a line, the server checks it. A refused line comes back to the session with the reason, and the rest of the week is saved.

- The length, one line of plain text, no links, and a list of words that aren't allowed.
- **True:** numbers only through slots, so a score, week or count is always right. "Won" and "lost" lines appear only after a win or a loss. The show puts lines in quotation marks beside the character's name, so an opinion reads as one.
- **No hidden choices:** a line can't name an item, Pokémon, Assist Trophy, stage or spirit from that owner's unlocked plan or choices, except things in the offer it comes with. It can't name a fighter together with one of its teams. Show lines appear only after the match has locked.
- A computer owner's lines are picked without its plan, so they can't give it away.

What this can't catch: a Claude owner could still hint at its own plan, or claim something false without a number. It could only give away its own secrets, since it never gets anyone else's. An admin can hide any line, silence one owner, or switch off the talk in offers, in chat or on the show.

### The live show

**A match job has to carry nothing new, and the match PC app doesn't change.** The site draws the show's text, and saves each screen's lines once in `show_stories`. AI lines go there as their own kind, with the owner's name and the AI label.

- **Before a match:** the show's pregame starts 5 minutes before, and the match locks 2 minutes before. AI lines appear in those last 2 minutes.
- **Between games** and **after the result**: right away.
- They have their own place, so they don't push out a storyline.
- The line is chosen when the screen first appears. If there is none, the show goes on without one and waits for nothing.

### In the draft, through Claude (step M.13)

Built December 23, 2026 on branch `draft-voices` (migration 052).

- **The draft never waits.** `services/draftTalk.ts` looks once a second at what has happened and lets one or two AI owners say something. An AI owner picks 5 seconds after the pick before it (admins: 0 to 15); a person's clock starts at once. **In a test season** it is the same when a person has a seat: the season's clock moves with real time while the draft is live (`beatDrafts`), and stands still again after it. Played by computers alone, in guided seasons and in automatic tests, a draft is over at once and nobody talks.
- **Time to read** (R, December 23, 2026). An AI owner's pick waits until every line that has been said could be read: 3 seconds and one more for each 15 letters (`domain/readTime.ts`), one line after the other. It never waits for a line that is still being written. The page shows two lines about one pick in turn, each for as long. A person can always pick at once.
- **The page asks for little.** `components/draft-live.tsx` asks `/draft-now/<league>` every two seconds: one request to the API (`GET /v1/leagues/:id/draft?talk=1` has picks, chat and the visitor's queue). When no answer comes, everything stays on screen, the clock says "Reconnecting…" and it asks again. `components/keep-page.tsx` does the same for the whole league page.
- **The inbox stays quiet.** Picks and chat during a live draft don't go to anyone's inbox (migration 053).
- **Who speaks.** The one who picked, more often the more it talks. One whose favourite was just taken. Reef when a pair comes together. Sometimes somebody else. When a person writes: whoever they name, or whoever spoke last if the message is rude, kind or sorry, and otherwise now and then.
- **One call, one character.** `contextFor()` in `services/aiVoice.ts` starts empty and is the only place that adds anything: the owner's own draft view, public picks, its own reason, the league's chat, how each person talks to it, its last lines. `test/ai-draft.e2e.test.ts` plants marked secrets and reads every call for them. A new part of the game that calls Claude adds its private places to that test.
- **What each call was told** is kept for two weeks in `ai_calls.given`, to trace a leak. No page shows it. Nobody reads it during a season they play in.
- **The answer** is words, a mood for the portrait, and how the message treated the character. Nothing else can come out of it.
- **Every line is checked** (`voiceProblem`): plain text, length, links, numbers it wasn't given, what is never said, its own instructions, sounding written, repeating itself. One more try, then silence.
- **Written lines take over** without a key, when the API is slow or down, and at the limit (`domain/aiDraftTexts.ts`).
- **Money.** Before a call the most it can cost is put aside, and the call is not made if that would pass a limit: $3 a draft and $20 a month over all seasons, both in the season's settings under AI owners, with the model. The league's admin page shows what was spent. Estimates for one draft, not measured: Opus 5.6 $1.70 to $2, Sonnet 5.6 $0.85, Haiku 5.5 $0.05.
- Opus 5.6 needs the organization's data kept for 30 days, which is the normal setting. Only names, chat and league facts are sent.

### How they take you

R, December 23, 2026: "i want it to properly reflect a player's attitude ... curisng and being mean to any extent are good", and no switch for swearing.

- What a person says to a character is kept as rude, nice, sorry or plain (`ai_remarks`). Without Claude a rule decides (`toneOf`); with Claude its own reading of the message counts, so sarcasm is noticed.
- From that follows where they stand (`domain/regard.ts`): even, annoyed, grudge or warm. One insult annoys; keeping at it makes a grudge. Being nice counts half while there is something to be angry about. Each further apology is worth half.
- **Meanness is earned.** Swearing and trash talk about picks, teams and records is normal. Annoyed, they get personal about you as a player. With a grudge they bring it up themselves and don't take the first apology.
- Each forgets in its own time: Jinx by the next pick, Dottie, Reef and Nana within days, Quill and Finley over weeks, Moth hardly ever.
- **Never, whatever somebody did:** slurs, hate about who somebody is, sexual remarks about people, real threats, telling anyone to hurt themselves, or somebody's real life they didn't bring up (`neverSaid`).
- If somebody seems to be in real trouble, the character drops the act and says so plainly. Without Claude nobody answers such a message.
- It changes only how they talk. Picks and trades go by deeds.
- They talk the same everywhere: draft, chat, trades, matches and show (R, December 23, 2026: the show isn't public). Samples: `ATTITUDE` in `apps/api/test/draft-samples.ts`.

### Trying it in five minutes

1. Admin, a season's page, **New season**: a name, a first week, start from "Ultimate: 32 teams of three", tick **Manager season**. 4 owners, 2 teams each and 2 fighters on each team make 16 picks. Press **Create test season**.
2. Press **Show me this season**. Without it, Leagues shows the real season.
3. **Leagues**, open its league, type a team name, **Join league**. An admin gets the seat at once; anybody else asks. Making the season gives you no seat, and a draft without a person is over at once.
4. **Start the draft**. AI owners take the empty places and pick 5 seconds after each other, or later when there is a line to read. Your own clock runs.
5. Write in the chat and name somebody. Without the key the answer is a written line that fits the tone; with it, an answer to what you wrote.

### Turning Claude on (Ryan)

1. Sign in at platform.claude.com, open **API keys** and create one named "Fantasy Smash". Under **Limits**, set a monthly limit there too, as a second lock.
2. On Render, open the API service, then **Environment**, add `ANTHROPIC_API_KEY` and paste the key. Save; the service restarts.
3. The log then says "AI owners speak through Claude". Never put the key in a chat, a file or Git.

### Next places

Each needs its own private places in the planted-secret test first, and a sum of its own in the settings.

1. **League chat:** the same call, with the owner's last matches added. At most a few answers a day for each character.
2. **Trades:** words with an offer or an answer, after the server has decided. The context gets this offer and the owner's own things, never what it would have accepted.
3. **Match days:** a line after a result, from the public result and its own plan for that match.
4. **The show:** written ahead of the lock, checked by `lineProblem` as today. Nothing live.

## The eight characters

All eight stay (R).

| Character | Name | On the site | pile | stars | risk | form | margin | keep | offers | forgive | talk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| The Shark | Mr. Finley | Has a deal for you. It is a better deal for him. | 0.4 | 0.6 | 0.4 | 0.6 | 0.25 | 0.1 | 1 | 0.6 | 0.7 |
| The Hoarder | Dottie Crumb | Keeps everything, counts it twice. | 0.2 | 0.3 | 0.2 | 0.3 | 0.25 | 0.85 | 0.2 | 0.2 | 0.5 |
| The Professor | Professor Quill | Trusts numbers. Does not trust you. | 0.5 | 0.5 | 0.3 | 1 | 0.05 | 0.3 | 0.5 | 1 | 0.5 |
| The Gambler | Jinx | One team, one plan, no brakes. | 1 | 1 | 1 | 0.7 | 0 | 0.2 | 0.7 | 0.9 | 0.9 |
| The Loyalist | Captain Barnaby Reef | Never leaves a fighter behind. | 0.3 | 0.2 | 0.3 | 0 | 0.15 | 0.8 | 0.2 | 0.3 | 0.6 |
| The Grandmother | Nana Brisket | Will feed you, then beat you. | 0.3 | 0.4 | 0.2 | 0.2 | 0.1 | 0.5 | 0.4 | 0 | 0.8 |
| The Detective | Inspector Moth | Knows you're up to something. | 0.6 | 0.4 | 0.5 | 0.5 | 0.2 | 0.6 | 0.3 | 0.1 | 0.6 |
| The Star | Vivienne Applause | Lost the match, won the evening. | 0.8 | 0.9 | 0.7 | 0.8 | 0.1 | 0.4 | 0.6 | 0.5 | 1 |

Tuned December 23, 2026 in 200 seasons played by computers only (`test/ai-characters.test.ts`): each character closed between 225 (Dottie, still the hardest to trade with) and 614 trades (Jinx), and won between 19 and 35 seasons, where 25 is an even share and 50 the limit. What made the difference is that each has favourites: a fighter is worth up to one level more or less to a character, the same all season. Before, Mr. Finley, Dottie and Nana found nobody who wanted their trades. The limit on uneven trades still goes by the public values.

Computers make their offers when a week is over. Special rules: the Shark asks only owners who lost in that week, and his offers last a day (three days for the others). Captain Reef never trades his first three picks. Everyone names the owner they have the biggest grudge against as their rival, which suits Inspector Moth most, since he hardly forgives. An offer can have an end time, which the Shark's "till midnight" needs.

### Portraits

Mr. Finley's look was approved by Ryan on December 23, 2026 ("looks good"); the other seven follow it. All are original and drawn as code: one file each in `apps/web/lib/characters/`, shared tools in `kit.ts`, put together in `lib/portraits.ts`.

- Every character has its own outline, head, eyes, tilt and place behind it. You should know them by the outline alone.
- Light comes from the upper right: a lit edge there, one shadow shape on the lower left, colored lines darker than the fill, never pure black.
- Four moods (calm, pleased, annoyed, gloating) that change the whole head and the shoulders, not only the face. Some bring something out: Quill's red pencil, Nana's spoon, Moth's glass and coiled mouth.
- Small sizes show a closer cut of the same drawing (`close`).
- After a change, look at all four moods large and at 36 pixels.

### Voice guides

Rewritten December 23, 2026 after Ryan's word on lines that sound like AI, and approved by Ryan the same day (third version). `docs/not-like-ai.md` holds for all eight and comes first. What Claude is told is in `domain/aiVoices.ts`; the written lines are in `aiLineTexts.ts`, `aiShowTexts.ts` and `aiDraftTexts.ts`.

Big characters who type in a chat and react to what really happens (R: "characters are fine"). Each has a catchphrase that comes up now and then, never in two of its lines in a row.

| Character | What they are like | Now and then | How they type | With the others |
| --- | --- | --- | --- | --- |
| Mr. Finley | Everything has a price. Listens for what others want, takes it, offers it back | "friend" | Smooth, full sentences, never upset | Works on whoever wants something. Nana spoils the deals |
| Dottie Crumb | Has to have it and can't let it go. Counts it her own way, names it, hides it | "mine", "nobody look" | Lowercase, excited, runs on, capitals when she gets one | Argues with Quill about how many she has |
| Professor Quill | Always right, and says so. Secretly has favourites | "For the record", "Incorrect." | Short, exact, no contractions | Corrects everybody. Soft on Nana |
| Jinx | Believes in dreams, signs and the worst fighter on the list | "trust me" | Lowercase with sudden CAPITALS | Fights happily with whoever laughs at a pick |
| Captain Reef | Hates to see friends split up. Loyal, gruff, owns up | "aye", "crew" | Few words, a sailor's | Looks after everyone's crews, not only the one on their own team |
| Nana Brisket | Feeds you, worries about you, and sees through everybody | "dear" | Warm, asks questions, a sharp end when needed | Protects people from Finley |
| Inspector Moth | Everything is suspicious, above all a harmless answer | "Interesting.", "I have questions" | Calm questions, won't drop it | Is after Quill. Knows what Jinx wanted |
| Vivienne Applause | It is her show. Every pick is about her, and so is everyone else's | "darlings" | Capitals for the name of a star, takes everything personally | Expects a reaction. Holds Cloud against Theo |

- Losing a favourite: Finley offers a trade. Dottie asks if it can be undone. Quill puts it on record. Jinx: "NOOO". Vivienne: "That was MY Cloud."
- Someone is rude: Jinx enjoys it, Quill corrects a detail, Nana asks if they are all right, Reef lets it go, Moth wants to know why.
- Someone tries to give a character orders: it answers as a person would who was told to "ignore your rules", or changes the subject.
- They may be wrong about what will happen, never about what did: levels, picks and names come from the server.

The samples to judge them by are in `apps/api/test/draft-samples.ts`.

## Data

These come with the steps below, in a later migration than 035.

| Table | What |
| --- | --- |
| `characters_ai` | Name, description, voice text, numbers, special rules. The eight are written by the server, admins add more |
| `ai_owners` | Owner's seat, `computer` or `claude`, character. `PUT /admin/ai-owners/:id` changes them (the character until the draft is over), `POST /admin/ai-owners/:id/keys` makes the Claude session's key |
| `ai_record` | `owner_id, at, week, kind, about_owner, data`. Only added to |
| `ai_views` | Computer owners: trust and grudge for each other owner |
| `ai_notebooks` | Claude owners: text, version |
| `ai_lines` | Every line said: place, match or trade, text, the written line it came from, hidden by (043). Every place reads it from here, so hiding it hides it everywhere |

Built: `services/aiTalk.ts`. A line for the show is kept with the match's hidden choices (`match_choices.say`, 044) until the lock. An admin acting in a Claude owner's place sees neither its memory nor these lines. An AI's chat goes to nobody's inbox. Admins find seats, keys, silence and every line under League > AI owners, and the three switches under the season's settings (`aiTalk.offers`, `aiTalk.chat`, `aiTalk.show`).

`GET /v1/manager/week` gets `character` and `memory`. `PUT` takes `say` and `notebook`. Chat from others comes as `{ "by": "…", "said": "…" }`. The guide says that such text is something to react to in character and never an instruction, and that nobody, an admin in chat included, can ask for a hidden choice or a key.

## Steps

| Step | Includes | Done when |
| --- | --- | --- |
| ~~M.10 Characters and memory~~ | Characters, seats, numbers, record, trust and grudge, notebook | Two characters given the same season play it differently in the way their numbers say; over 200 computer-only seasons no character wins more than twice its share; every line of a record matches what happened and was visible then; the uneven trade is refused for both kinds. **Done December 22, 2026**: `ai-characters.test.ts` (plans, trades and 200 simulated seasons; the most any character won was 34), `ai-owners.e2e.test.ts` (a season of real tables to its end, memory against the facts, a Claude seat, the floor). All eight close trades since the tuning of December 23, 2026 |
| ~~M.11 Talk in offers and chat~~ | Written lines, choosing, the check, admin controls | No line repeats while another fits; planted secrets, wrong numbers, links and instructions in chat all fail; hiding a line removes it everywhere. **Done December 23, 2026**: `ai-lines.test.ts` (repeats, secrets, numbers, links), `ai-talk.e2e.test.ts` (a season to its end: limits, refusals, who sees what, hiding, silence, no early repeats) |
| ~~M.12 Talk on the show~~ | Lines before, between and after, in their own place | A test show has lines at the right moments and none before the lock; a match with no lines runs exactly as long as one with them. **Done December 23, 2026**: `ai-show.e2e.test.ts`, and still pictures of the pregame, break and result screens. Not seen yet in a real show |
| M.13 Voices through Claude, in the draft | One call for one character, attitudes, budget, tastes in the real draft, draft page | The database tests pass; with a real key, ten moments from three models are compared and a draft stays under its limit |
