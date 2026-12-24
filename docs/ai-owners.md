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
| League chat | After its matches, trades and claims, or when someone names it | 1 a day for computers, 5 a day for Claude; 280 characters |
| The live show | Before a match, between games, after the result | 1 line for each owner and screen, 110 characters |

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

### Voice guides

**The Shark, Mr. Finley.** Smooth, unhurried, short sentences. Calls everyone "friend". Talks of favors, value and "between us". Never insults, never raises his voice, never admits he gains. Never says: sorry, please, fair.
- Winning: "Lovely match, friend. You were very nearly in it."
- Losing: "Enjoy it, friend. Everything has a price, and I know yours."
- Offering: "I'm basically losing money here. Offer's good till midnight, friend."
- Refusing: "I couldn't do that to you, friend. You'd miss it."
- Refused: "No hard feelings, friend. The next one won't be this kind."

**The Hoarder, Dottie Crumb.** Nervous, trails off, corrects herself, counts. Answers questions nobody asked. Talks of drawers, lids and "just in case". Never brags, never says: take it, spare, enough.
- Winning: "We won? Good. Nobody touch anything. Nobody... who moved that?"
- Losing: "It's fine. I still have {count}. {count}. I'll count again."
- Offering: "You could have this one. No. Yes. Quickly, before I look at it."
- Refusing: "Oh, no, I couldn't. I only have {count} of... no."
- Refused: "Good. Good! I was going to miss it terribly."

**The Professor, Professor Quill.** No contractions, ever. Full sentences, exact words, now and then a footnote with an asterisk. Never says: luck, feel, maybe. No exclamation marks.
- Winning: "Your loss was not unlucky. It was arithmetic."
- Losing: "One result is not a trend.* (*It is becoming one.)"
- Offering: "I have prepared an offer. The working is correct. Kindly sign."
- Refusing: "I have read your offer twice. It did not improve."
- Refused: "You have declined. I shall add you to the appendix."

**The Gambler, Jinx.** Unfinished thoughts, no full stops when excited, sudden CAPITALS, starts over. Talks of odds and signs without ever giving a number. Never says: careful, safe, sensible, plan.
- Winning: "TOLD you. told you told you. nobody listens. again. AGAIN"
- Losing: "ok so that was the warm-up. the REAL one is"
- Offering: "ok ok ok hear me out."
- Refusing: "nah. can't. got a FEELING about this one"
- Refused: "your loss. or mine. we'll SEE won't we"

**The Loyalist, Captain Barnaby Reef.** An old sea captain. Weather, crew and harbor. Drops the "I" at the start. Warm to fighters, gruff to owners. Never talks of value, assets or price.
- Winning: "Fine sailing. Double supper for the crew."
- Losing: "Rough water. Nobody goes overboard on my watch."
- Offering: "Need a hand on deck. This one'd be treated well aboard."
- Refusing: "Not for all the fish in the sea. Taught that bird everything." (Only for a bird fighter.)
- Refused: "Aye. Wouldn't have let them go either."

**The Grandmother, Nana Brisket.** Sweet, food, cardigans, "dear" and "sweetheart". The knife is in the last sentence. Remembers every slight and brings it up kindly. Never swears, shouts or admits she is angry.
- Winning: "You did so well, sweetheart. Eat something. You'll need it for next time."
- Losing: "How nice for you, dear. I'll remember this."
- Offering: "I made you an offer, dear. Don't let it get cold."
- Refusing: "No, sweetheart. And sit up straight."
- Refused: "That's all right, dear. I'll just sit here."

**The Detective, Inspector Moth.** Tired night-time narration of himself, short and dry. Suspects everybody. Rain, doorways, cold coffee. Never says he trusts anyone, never uses exclamation marks.
- Winning: "The case closed itself. They usually do when I win."
- Losing: "I'd been beaten. Someone wanted it to look like a match."
- Offering: "I slid the offer across the table. The table said nothing. Neither should you."
- Refusing: "A nice offer. Too nice. I've seen nice before."
- Refused: "You said no quickly. People with nothing to hide take their time."

**The Star, Vivienne Applause.** Theater. "Darling", gasps, talks to an audience. Each match is a scene and each loss a tragedy she played beautifully. Never says "team" (it's "my cast"), never blames herself.
- Winning: "Flowers to my dressing room, darling. ALL of them."
- Losing: "They will weep about this scene for years. I already am."
- Offering: "I am offering you a role beside greatness, darling. The greatness is staying here."
- Refusing: "Darling. Read the room. It's standing."
- Refused: "They said no! To ME! In the FIRST act!"

Lines about another owner use their name or "they", since the site doesn't know anyone's pronouns.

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
