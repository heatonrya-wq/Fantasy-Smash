# Spirit testing (Ultimate)

How we learn what each spirit effect and each spirit level is worth, so that every spirit gets a downside that matches it (Ryan, December 22, 2026). The first real match was played on December 23, 2026: every setting held. Ryan's answer on precision and hours, passed on by the coordinator: as exact as possible, and day and night with an easy way to turn it off. So there is one run without an end, behind a switch. The old nightly runs stay off.

| File in tools/runner | What it does |
| --- | --- |
| ultimate_spirits.py, ultimate_spirits.json | The game's own catalog, from the `spirits-ultimate` branch: 1,291 spirits. Only the 246 on offer are tested (143 main, 103 extra), with 149 effects that can act in our matches |
| ultimate_groups.py, ultimate_groups.json | The kinds of fighters the report compares. export_ultimate_groups.py reads weight and speed from the game |
| spirit_runs.py | Plans the matches, 500 at a time without end, and plays one |
| ../control/spirit_tests.py | The switch and the program that plays on and on |
| spirit_stats.py | The report with prices, and the check on made-up matches |
| spirit_finals.py | What each Final Smash did, worked out from the kept recordings |
| spirit_points.py | The points that balance themselves, written to points.json in the data folder |
| ../control/trait_page.py | The page to watch it on: http://localhost:3471 |
| test_spirits.py, ../control/test_spirit_tests.py | Tests, no emulator |

## What each match gets

Six fighters, 3 against 3, four stocks, eight minutes, team attack on, items at medium (the default of an Ultimate season). The same for every match. What differs is drawn at random:

**Everything is dealt like a shuffled deck** (Ryan, December 23, 2026: "We go through all of them once, then again, then again"). Each kind of thing has its own deck. Everything in it comes up once before anything comes up a second time. Which things meet in a match stays random. The counts go on from round to round and start from the matches that were really played.

Counted on December 23, 2026 after 122 matches, no deck is more than one apart, except: traits that began again (Bad With Elements, those about Final Smashes, main traits whose effect was missing), newer ones (the bundles, our own negative traits), and the four Mind Readers, which only Ness and Lucas can use. Meters and levels count from when they were first dealt. `test_a_run_can_stop_anywhere_and_still_be_even` fails when a deck stops drawing from its least tested.

| What | Values | Dealt to each |
| --- | --- | --- |
| Fighter | 96, all different in a match | fighter |
| Side and player slot | 1 to 6 | fighter, shuffled |
| CPU level | 1 to 9, the least tested first, and at most three of six fighters below 5. An owner can pay down to 1. Until December 23, 2026, 14:20, levels 1 to 4 came to one fighter in six, so they are catching up: half of all fighters until they are level | fighter |
| Starting percent | Half at 0, the rest 10, 20, 30, 40, 50 or 60. It comes back after every KO, so it counts on all four stocks | fighter |
| Launched further | Three of the six not at all, the others 20, 40 or 60%, the least tested first | fighter |
| Fewer stocks | Three of the six start with all 4, the others with 3, 2 or 1, the least tested first | fighter |
| No trait at all | 1 in 10. The zero point: what having any trait is worth | fighter |
| Main trait | 143 | fighter |
| Number of extra traits | None to five | fighter |
| Extra traits | 103 good ones (124 until round 10) and every negative one a battle has proved, all in one deck and equally often. Not tied to the main trait: there are no slots (Ryan, December 23, 2026). Rounds 6 to 8 had the first six negative ones, three times as often | fighter |
| Trait level | 1 to 99, its own for each fighter with traits | fighter |
| Stage | All in the catalog, in their normal form | match |
| Song | The one of the stage's songs heard least | match |
| Team items | Two for each team out of 72, never the same. Only that team can take them | team |
| Pokémon, Assist Trophy | One of 55 and one of 59 for each team | team |

When a trait can't go to a fighter, it stays in front for the next place that fits. These rules get in its way:

- No effect comes twice in a match: on both teams it would cancel out.
- A fighter has two traits at most that bring an item. One with three got only the first two.
- Some traits work only with an item the team owns, and a team owns two.
- Some traits work only on some fighters (next table).

**How even it is**, as the lowest and highest count (a plan from nothing; the running one carries on from the matches played):

| After this many matches | 30 | 60 | 150 | 500 |
| --- | --- | --- | --- | --- |
| Main traits | 1 to 2 | 2 to 3 | 5 to 6 | 18 to 19 |
| Extra traits | 3 to 4 | 6 to 7 | 16 to 17 | 55 to 56 |
| Fighters | 1 to 2 | 3 to 4 | 9 to 10 | 31 to 32 |
| Stages | 0 to 1 | 0 to 1 | 1 to 2 | 4 to 5 |
| Items | 1 to 2 | 3 to 4 | 7 to 8 | 25 to 26 |
| Pokémon | 1 to 2 | 2 to 3 | 5 to 6 | 18 to 19 |
| Assist Trophies | 1 to 2 | 2 to 3 | 5 to 6 | 16 to 17 |

CPU levels, starting percents and the number of extra traits are exactly even at those points, and trait levels to within one. Songs are not: a stage with few songs repeats them sooner, 0 to 3 times after 500 matches.

Everything else is even too.

### Not fully independent

**Any trait goes to any fighter, whatever its team has** (Ryan, December 23, 2026: "traits should be completely independent from anything else"). Since round 12 a trait brings no item to its team and waits for no fighter, so a trait for swords is also tried by those without one, and one for food without food. Before that they mostly met those who can use them. A trait that gives an item still gives it, on top of the team's two. The other team may own that kind: the given one still belongs to its fighter's team, in the mod and in the check of the match.

A trait for magic, PSI or aura says something only on the twelve fighters with a tenth or more of their damage in it (Zelda, Hero, Rosalina & Luma, Sephiroth, Robin, Palutena, Sora, Peach, Daisy; Ness, Lucas; Lucario; from the move scripts, December 23, 2026). Its price is for them, and takes about eight times as many matches as another's.

| What goes together | Why | What it could blur, and what is done about it |
| --- | --- | --- |
| Effects that share a fighter | No effect comes twice in a match | Little: the partners differ every time |
| Spirit, attack, defense, effects | They come on one spirit | What any spirit is worth, against its attack and defense. Fighters without a spirit and the 99 levels keep them apart |

Which items count as battering, shooting or throwing items, food and so on is from general knowledge.

- **A bundle's parts always come together** (ultimate-spirits.md, Bundles), so the report, the points and the check before a round price them as one. Nothing played before is lost: a match with a single part says what that part is worth, and the bundle is worth the sum of its parts. A match with one part is not a match with the bundle: the page counts only fighters who had all of it.
- **Bad With Elements began again** (Ryan, December 23, 2026: "set to 0"). Nothing before `deck` 2 counts for its row, its price or its place in the deck (`AGAIN` in spirit_runs.py). The matches still count for everything else in them. The small weakness that eleven main traits have is learned apart from it.
- **Twelve negative traits began again on December 24, 2026** with mod abf583f82574, whose computers no longer try moves they can't do: 10104, 10402, 10601, 10602, 10603, 10604, 10606, 10607, 10608, 10610, 10611 and 10613. Nothing before `deck` 3 counts for them. Squirtle, Ivysaur, Charizard, Pyra and Mythra also play differently from then on, because they stop trying to swap; their older matches still count on the tab Fighters.

### The check before every round

Before a round of 500 starts, the plan so far and the new round are checked, and the run turns itself off and says why if either fails:

1. Every pair of variables, about 200,000 of them, against what chance explains, set so that a good plan is stopped once in a thousand times. The pairs in the table above are left out here.
2. For those: how much wider each effect's range is than if it stood alone. Over twice as wide fails.

The second look found a fault in the first plan with team items: once an item was on a team, all effects that need it went to that team, so nothing could tell them apart, however many matches were played.

A match counts only when the settings read back from the battle are right. One that fails three times is written down and passed over.

**Spirits are called traits wherever people see them**, as in Project Zomboid (Ryan, December 23, 2026): in the command center, the report and the tables. A trait is shown by its name and ID, never by the spirit character's name. Until the catalog has a trait's name, its effect stands in. The code and this page still say spirit.

## The page

http://localhost:3471. Phones and other devices on the home network can look at it too, at the address the page shows on the match PC (Ryan, December 23, 2026). They can look only: the switch works on the match PC alone. It answers there only while Windows calls the network Private and `network` is on in switch.json. It shows the match being played, and everything from the first match on, however few there are (Ryan, December 23, 2026): Items, Pokémon and Assist Trophies are counted in teams, with what the team did together, and stages in matches. Teammates share one result, so every "could be" counts them as one. The page starts itself again when its files change, but only after the new code has read all the matches without an error. An unknown extra trait shows as "Unknown (number)", a match the page can't read is left out and mentioned, and a page with an error says so.

- **Tables** for traits, fighters, items, Pokémon, Assist Trophies, CPU level, starting percent, number of traits, trait level and stages. Each has how often it came up, wins with their range, damage, knockouts, falls and place. Any column sorts, and a refresh keeps the order.
- **These are plain averages.** They don't take out who else was in the match. The prices in the report do, from 750 matches in groups and from 1,500 one by one.
- **Place** is our own order, since the game gives none in team battles: stocks taken less stocks lost and partners knocked out, then stocks left. Fighters who are even share their places. Damage doesn't settle it any more (December 23, 2026). A team's item, Pokémon or Assist Trophy counts for all three of its fighters.
- **More columns** adds assists, self-destructs, partners knocked out and damage to them, healing, items, spikes, first knockout and first to fall, damage a minute in play, seconds a stock, knockouts a fall, the percent of falls and knockouts, the sides fallen off, last standing, shutouts and comebacks. The choice is remembered. A fighter can fall more often than it has stocks: one who is out takes a partner's spare.
- **Needs new recording by the mod, not built:** what each knockout was made with (the move), how long each item was held and used, damage by items apart from the fighter's own, time on the ledge and in shield, distance moved.
- **Every match opens** to its setup, each fighter's stats and every knockout.
- **Not counted** is how many matches failed or were closed, with when and why.

It has the same switch as the command center, and starts the tests again if they die while they are on.

## The switch

"Trait tests" in the command center: **Turn on** or **Turn off**, what it is doing, matches played and matches an hour. **Live page** opens the page above. **Files** opens the folder with the data. **Report** opens what the matches show so far: general figures from 300 matches, effects in groups from 750, prices from 1,500. **Show the matches** (on unless you turn it off) plays them in a window, without taking the keyboard or mouse. Off plays them hidden. Either way they run as fast as the PC can, about a quarter over normal speed on December 23, 2026. **At normal speed** (off unless you turn it on) slows the matches in the window to the game's own speed. Both count from the next match. **Open the data** opens the folder with everything.

- **Off is at once.** The match under way is closed with its emulator and thrown away. It stays off, also after a restart.
- **On lasts.** It plays at low priority on four processor cores (the match PC has six), and goes on when the command center is closed. The page starts it again within 20 seconds if it dies, and it starts the page again within a minute, between matches. After a restart of the PC the shortcut "Fantasy Smash Trait Tests" in the Windows Startup folder opens the page, which goes on with the tests three minutes after sign-in, if they were on. A match that was cut off is played again. The PC does not go to sleep while it is on.
- **It gives way.** When a league, Quick or practice match, show or rehearsal starts, it closes its own match within a second and goes on when that is over. For development jobs it holds the shared turn one match at a time, and only when nobody who may start is in line.
- **It waits** while less than 3 GB of memory or 5 GB on the project's drive or the games folder's drive is free.
- **It pauses** for 15 minutes and says why after the same failure three times in a row, any six in a row, or three unexpected stops without a match in between. A match that takes over 30 minutes counts as a failure.
- Everything is in `Trait tests` in the games folder (`games` in `.runner-local/control/folders.json`; tools/runner/folders.py): the switch, the plans, one line for each match, the report and `log.txt`, which has a line for every start and stop, with the reason.

- **Several matches in one launch** (December 23, 2026): up to 5, and up to 10 once 20 have followed another without a fault. The emulator grows by about 0.3 GB with each match, and 20 would save only about 3 seconds a match more. Before each battle everything dealt is read back and compared: fighters, teams, levels, traits, items, Pokémon, Assist Trophies, rules and stage, then the percents and the song as the battle begins. Any difference means a fresh start, and that match doesn't count. After two failed starts in a row every match gets a launch of its own again. A launch also ends when the game slows down by 30%, or less than 1 GB is free. matches.csv has the fight of its launch, the seconds to the battle and the emulator's memory.
- **Matches from before the starting percent was right** (U18 in game-modifications.md) stay on the page and in the data, but set no prices. matches.csv says so in `counts toward prices`, and has the mod's version in `plugin`. If the percents are wrong in two matches in a row, the run goes on, marks such matches the same way and writes it in its log (`percents_wrong` in switch.json).

- **Type advantages were the wrong way round** until the runner sent grab and shield in the game's own numbers (found December 23, 2026). Those matches still count: each result has the type the game held, and the report tells an old match by that (`types_turned` in `ultimate_spirits.py`) and turns the sign of its type advantage. Nothing else in the model changes. The plain win rates on the page are not corrected: types are dealt at random, so on average it cancels out there. `tools/runner/type_check.py` measures the bonus in the recordings. matches.csv says which way a match was played in `type advantages`, and the page counts them.

- **Main traits' "personal" effects were left out by the mod** (found December 23, 2026): 73 of the 147 main traits gave only their attack, defense and type, because our mod wrote the effect where the game skips it. Extra traits were not touched. The builds proven to give the effects are in `PERSONAL_WORKS` in `spirit_runs.py`; for a match with any other build the statistics leave the effect out (`as_played`), and everything else in it counts. The next round deals those main traits more often, until each has its full number of matches with its effect. The page leaves them out of the Traits table, where a trait counts only with its effect and stays at 0 until then. Everything else on the page counts those matches. fighters.csv says it in `main trait's effect`. Add a new build to that list when it is loaded, or its matches count as without the effects. Three effects do nothing with any build (`NEVER_WORKS`). When the fixed mod is loaded, the round ends there (`new_round` in `spirit_tests.py`): the next one is planned from what was really played. Seven personal effects share their name with an ordinary one. Six are equally strong in the game's file and are priced together. The personal Jump ↑ is weaker (×1.1 on every jump value, the ordinary one up to ×1.4) and is priced apart. A match is recorded with the mod its launch was started with.
- **Final Smashes come from the meter, not from Smash Balls** (Ryan, December 23, 2026: "turn off smash balls and turn on FS meter"). `final_smash_meter` is a match setting; league matches don't have it.
  - Each match keeps which way it was played (`Final Smashes from` in matches.csv) and, with a mod that reports it, each fighter's Final Smashes.
  - Older matches count for everything but the traits about Final Smashes (1028, 1449, 247, 451), which begin again: Final Smashes from the meter are weaker and come more often.
  - The older ones count in full, because both teams always play by the same rule. The report compares what each payment costs with the meter and with Smash Balls from 100 matches of both. Only if one clearly changed should older matches count for less.
  - Traits about the meter are added to `METER` in `spirit_runs.py` once a battle has shown them.
  - **Three battles in one launch showed it** (December 23, 2026, 3 stocks, level 9): no Smash Ball, every bar filled on screen, also in the second and third match. Final Smashes: 4 in 124 s, 1 in 217 s with two jammers, 4 in 182 s. A CPU uses a full meter after 1 to 13 seconds. One lost it unused.
  - The bars were measured in pictures and lined up with the recording. A meter fills by about 0.25% for each 1% taken and 0.09% for each 1% dealt.
  - **Works:** Critical Fast Final Smash Meter (1360, all 4 of the first match, by a fighter at 100% and more). Jam FS Charge (342, 573): with two of them, the bars of everyone else filled at 30 to 40% of the normal rate, **partners included**. That cost shows in the team's result, and the model counts jamming only for the fighter who has it, so its points carry it. The Double Final Smash (1028) had a second one ready 9 seconds after the first.
  - **Not shown:** Fast Final Smash Meter (501, 787): 1.35 and 1.4 times the normal rate, but a fighter without it had 1.3 in the same match. It stays out until a battle with the mod that reads the meter (f1654df693ff) shows it. Not shown either: the chance of a double one (247, 451) and Final Smash ↑ (1449), which were in the deck before.
- **A trophy that leaves items comes only when they are all on the match's list** (Chef Kawasaki, Shovel Knight, Rodin, Rathalos; `can_come` in `ultimate_catalog.py`). Only Chef Kawasaki ever fits here, when the match has food.
- **The payments are priced first** (Ryan, December 23, 2026). Rounds 6 to 8 dealt all ten old downsides: the six negative traits (Lead Shoes, Slowpoke, Lightweight, Flammable, Afraid of Water, Bad Wiring), a CPU level, a starting percent, being launched further, and a stock fewer. The six came up three times as often as other extra traits in those rounds. CPU level is on every fighter and a starting percent on half of them, so those can't usefully come up more. The page has a tab of their own, **Downsides**. It shows whatever there is from the first match (Ryan, December 23, 2026: "show data even with just one test"): wins, damage, falls and stocks over expected for fighters with a downside and without it, and from about 20 matches what it costs in stocks at the end of a match, marked "very rough" until 100 matches count and the downside has come up 30 times. The report's list begins there. "Stocks over expected" leaves in what the downside itself is worth.
  - They get a calculation of their own with few unknowns: the ten, the main trait's power and the fighters. Everything else is dealt independently of them, so leaving it out makes none of them cheaper or dearer.
  - What a downside costs is given in stocks a team ends with fewer: that hangs on no other measured number (87 matches: 10% costs 0.34 stocks, 0.21 to 0.47, while a CPU level was hardly clear of nothing). Points at 5 a level stand under "More columns" once a level is clear. The prices on the site are to be set on the stocks, not on the level (the coordinator, December 23, 2026). Levels under 5 are counted apart, because a level there need not be worth the same. The report also says whether a further step (percent beyond 30, launched beyond 20%, a second stock) costs more than the first.
  - **Each step from level 9 down to 5 has a price of its own**, in average steps: a battle holds the level as a strength, and those are far from even (0, 15, 21, 31, 42, 48, 60, 75 and 100 for levels 1 to 9). It is read back in every trait match, and a wrong one doesn't count. The strength isn't used as the scale, because damage dealt doesn't follow it: 80, 93, 97, 112 and 119% of the average for 5 to 9 in the first 79 matches.
  - **What the price of a stock means:** what the team loses in win chance with that stock missing, the stock itself included. It is less than a whole stock, because the fighter can take a partner's spare one: in the first match Lucario began with 3 and lost 4.
  - Place on the page goes by stocks taken less stocks lost. Shutouts (nothing lost) and comebacks (won from the last stock) are right as they were.
- **All negative traits go into the same deck as the good extra ones, in one round** (Ryan, December 23, 2026: "they should be added to the existing positive batch. all of them"). The round starts when the build of our mod that has them comes with the list of those a battle has proved. The others wait for their proof.
  - The step: load the build, add its hash to `PERSONAL_WORKS` and the numbers to `NEW` in `spirit_runs.py`, call `new_round`. The round is planned from what was really played, so new ones come up more often until they have caught up.
  - Fire, water and electricity are one trait there, "Bad With Elements" (10011), as on the site. The game is given all three (`SETS`), and pages and tables show one (`as_dealt`). Its price is that of an average match, most of which have no water. Matches in which one of the three was dealt alone help to price it.
- **A weakness to one kind of attack counts by who could attack that way** (`ultimate_attacks.py`). The model's column for it is not 1 for whoever has it, but how much of what can hit that fighter is of the kind: the opponents' shares, the partners' at two thirds (they did 55 damage to a fighter where an opponent did 81), and a tenth for each fitting item, Pokémon and Assist Trophy of the other team. 0 is a match in which nobody could, and it says nothing about the price. 1 is the usual share among matches in which somebody can, and the price is for that. A fighter's share is read from the game's own move scripts (a public dump): how much of the damage of all its moves is of that kind. It says what a fighter can do, not what a CPU does. The items and summons are from general knowledge, and so is their tenth.
  - Somebody can hit a fighter with **fire** in every match, with **electricity** in 81% and with **water in only 16%**. Only Squirtle (45% of its damage), Corrin (7%) and Greninja (5%) have water attacks; ice is another kind. So Afraid of Water costs its owner nothing in most matches.

## The data

Everything the runner reads is kept in `Trait tests` in the games folder:

| File | What is in it |
| --- | --- |
| matches.csv | One row for each match: setup, result, length, how it ended, what came out of the balls, versions, date |
| fighters.csv | One row for each fighter in each match: setup, spirits with attack, defense and effects, every stat, healing, items taken, damage to each other player |
| knockouts.csv | One row for each knockout: who, by whom, when, at what percent, which side, whether an item did it |
| round-N/plan.json, results.jsonl | The full settings and the full result |
| round-N/raw | For each match, the plugin's own log and the match trace, compressed: percent and stocks over time |
| thrown-away.jsonl | Matches that failed or were closed for a match people watch, with the reason |

The three tables are updated after every match. One that is open in Excel catches up after the next match. The report adds results by fighter, partner, stage, spirit level, CPU level, item, Pokémon and Assist Trophy, each with its number of matches and its range.

A match takes about 0.18 MB (the first real one, December 23, 2026: 0.11 for the plugin's log, 0.05 for the trace, 0.02 for the plan, result and tables). So 3,000 matches take about 0.5 GB and 10,000 about 1.8 GB. Nothing has to be left out.

The runner can't read these today:

- Which move or which item did a hit or a knockout. It knows who did it and whether an item was involved.
- What a Pokémon or Assist Trophy did. Its hits count for the fighter who called it.
- Where the fighters were, shields, dodges and combos.
- Healing apart from what else lowers the percent. The figure is every drop in percent within a stock.

## Why the game crashed after a battle

Found and proven on December 23, 2026. The change to the mod is U16 in game-modifications.md.

1. The battle ends and the result is recorded, so no result was ever lost to it.
2. Under a second later the game loads its victory screen, which is a stage of its own, number 310.
3. Our mod put the match's stage in place of every stage that loads, this one too.
4. Coliseum builds itself from a list that only a battle fills. On the victory screen the list is empty. Coliseum asks for an entry in it (`0x284d490`), and the game's own library answers with an error, "vector out of range". Nothing catches it, so the game stops.
5. That is why it came after some fights only: it depended on the stage, not on traits. A fight without any traits crashed at the same place.

Not known: which other stages do the same. The fix leaves the victory screen alone, so it no longer matters.

## How a price is worked out

One model explains all matches at once: fighters, CPU levels, starting percents, spirit attack and defense at the match's level, type advantage, effects, and each team's items, Pokémon and Assist Trophy. It uses how many stocks the winner had left, not only who won. An effect's price is the number of CPU levels, or the starting percent, that cancels it. With this many effects, the top of the list is partly luck, so the strongest get a last check (step 5). The usual cure for that luck, pulling every value toward zero, was tried on made-up matches and dropped: it priced the strongest spirits a third too cheap.

Things the model leaves out, so a price is an average over them: an effect that suits one fighter much better than another, two effects that are stronger together, and stages that help an effect. Starting percent is taken as a straight line.

### Points that balance themselves

A trait may be worth more than a stock (10 points): nothing here has a highest price. A test price above 9 is taken as less sure, by a third of itself.

Ryan, December 23, 2026: "Can there be a mechanism that auto balances positive and negative points in the tracker as we go?" (`spirit_points.py`)

- **One scale:** 10 points are one stock at the end of a match, for good traits, negative traits and payments alike. A good trait costs what it gains and a negative one gives what it costs, so 4 and 4 cancel out.
- **It starts at the site's test price** (`traitPoints.json`) and moves toward what the matches say as they get surer. The start is treated as a guess that is usually 3 points off. A trait that has hardly come up stays where it began.
- **Traits that are no longer dealt** have no row (Ryan, December 23, 2026: "delete not dealt ones"). Their matches still count, the files keep everything, and an opened match still names them. Dealt again, a trait has its row back.
- **The Values tab** has every trait and payment with one decimal, what the last match changed, and what changed since the page was opened. It opens on what moved most. A value may cross 0. Once all of what it could be lies beyond 0, the trait changes sides there (Ryan, December 23, 2026: "anything can become positive or negative if the results bear it out"). Until then it stays where it is, with "may help" or "may hurt". A way to pay never costs. `points.json` has the turned ones with the other sign; the site needs a rule for them before it takes the prices over. A main trait at 0 is worth as much as the one that began weakest.
  - The word stands with every number: "Gives 14.5" (red, it hurts the fighter) or "Costs 5.2" (green, it helps), because a bare 14.4 beside "Gives" was read as a good trait. "may help" or "may hurt" marks a value on the other side of 0 that is not certain. Points now sorts from the most helpful to the most harmful. Won % says of how many fighters. Last match is the change of the points shown, green when it is good for the fighter.
- **Table or list** on the page depends on the window and the columns, never on the rows shown. `check_sorting.js` checks every column of every tab.
- **Everything on the page explains itself** (Ryan, December 23, 2026: "add tool tips to most things in the trait tests"). Whatever has a dotted line says what it means and which way is good when it is pointed at, reached with Tab or tapped. Headings add an example from their own column. On a phone the tap sorts nothing: the tip has a "Sort by this" button.
  - The texts are in `tools/control/trait_tips.py`, in plain words without terms of statistics. A new column needs one, or a test fails. `check_tips.js` opens all of them in the browser and finds any outside the screen.
  - The names of items, Pokémon, Assist Trophies, stages and traits say what each does, in the site's words and with its small picture. A trait adds its type, and a main trait its attack and defense at level 1 and 99. The words are in `tools/control/site_tips.json`, written from the site's texts by `apps/web/scripts/trait-page-tips.ts`. `apps/web/test/trait-page-tips.test.ts` fails when they differ. The site says nothing about fighters, so their names have no tip.
  - **A trait's tip has everything known about it** (Ryan, December 23, 2026: "just give the FULL detail of the trait/downside to the tooltip"), so no tab has an Effect column. The numbers are in `tools/control/trait_facts.py`, from ultimate-spirits.md, negative-traits.md and the mod's table; a test holds them against the table of the game's own strengths. Numbers read from the game's settings come from `tools/runner/ultimate_effect_numbers.json`. What isn't known is left out and listed in its `UNKNOWN`: 16 traits on offer miss a number. A trait that needs an item or a kind of fighter says how often it had that. What can't go together comes from `traitPairs.json` once main has that file.
- **It learns from stocks, and from more than who won** (Ryan, December 23, 2026: "we should make stocks gained the top signifier of a good result. that should flow into our pricing system"). A match's result says how the two teams differ. What the three partners did apart from each other says how the traits among them differ, so nothing counts twice (`did` and `inside` in spirit_points.py). What a fighter did is the stocks it took from opponents, less its partners' that it took, less its own. Half of a stock goes to the one who knocked it out and half to all who did damage in that stock, by how much. Who that was is in the result (`falls`), or for older matches beside the recording.
  - Damage that took no stock counts for nothing, and neither does time in the match. Until 206 matches both did, because it "usually means you lived longer" (Ryan).
  - 191 real matches, each foretold from others, by how many stocks the guess was off: with damage and time 3.04; stocks to the last hitter 3.06, by the damage in that stock 3.03, half and half 3.03; without any such clue 3.18, clearly worse. The first four can't be told apart.
  - The change moved a price by 0.7 points in the middle case and by 4.9 at most (193 matches). Careful Survivor went from 14.8 to 13.6, Crafty Survivor from 16.8 to 15.0.
  - A fighter without stocks can take one from a partner, so a stock can go without a knockout. `falls` goes by the knockouts.
- **Attack looks worth far less than defense.** Both began at 10 points for each 2.7-fold step. After 193 matches attack stands at 1.6, give or take 5.5, and defense at 14.4, give or take 5.0. The third of the main traits with the most attack beside their defense did 0.7 stocks a fighter worse than their start said (give or take 0.45), the third with the most defense 0.5 better (0.5). The prices follow the matches in this, so the start was left alone: changing it from the same matches would count them twice. Quiet Slugger (attack 4,556, defense 1,559 at level 50) went from 9.4 to 1.1.
  - For each effect this may be off by 2.5 points from what it does for the team, so with few matches it leans on what fighters did, and as they add up the results have the last word.
  - Traits that work through others learn from results alone (`THROUGH_OTHERS`): Punching Bag, Public Enemy, Delicious, Drama Queen, Hasn't Showered, Gift Wrapped, Bad Trainer and the jammed meter. In made-up matches such traits came out wrong and too sure otherwise.
- **Main traits: 0 never moves.** A main trait's points are what it is worth against having no main trait, less what the weakest one began with. Until 182 matches they were its difference from the average main trait. That one lost 1.4 points against none, so every price had 1.4 added, and Careful Survivor rose while it lost all its matches. Ryan's rule (December 23, 2026): a trait that keeps losing more than its setups explain must fall in price itself.
- **Each main trait, and each type, has a part of its own** (`OWN` and `TYPE` in spirit_points.py), beside its attack, defense and effect. 36 effects belong to two or more main traits, and before this those could differ by nothing but their stats, however many matches they played. Extra traits, negative traits and bundles never share an effect with each other. About 40 share one with a main trait, and the main trait's own part tells those apart.
  - The parts start at 0 and are taken to be 3 points wide for a trait and 1 for a type. The matches chose that: of all widths from 0 to 14, 182 matches are likeliest with 3 (log likelihood 1.5 better than none and 2.0 better than 5; at 6 and above it falls off fast). For a type they prefer hardly any.
  - The 3 is where it starts. As matches add up, the width follows how much the traits really differ. In made-up matches where they differed by 6, that found 81% of a difference instead of 65%, and it cost nothing where they differed by 3 or not at all.
  - Tested on made-up matches, for pairs of traits with the same effect at about 50 fighters each (1,350 matches): 65 to 81% of a real difference shows in the prices, 0% before. The range given for 95 of 100 held 94 to 97 of them; before, with traits that differed, only 6 to 10. At 3,000 matches 80 to 89% shows.
  - Left-out real matches are foretold as well as before: 3.00 stocks off against 2.99, far inside luck. The other traits' prices don't suffer.
  - After 182 matches Careful Survivor went from 17.4 to 15.2 (it began at 15.3) and Crafty Survivor from 17.7 to 17.3 (15.2), give or take 8.
- **The balance line** on the page: how far ahead teams really ended for each stock the points put them ahead. 1 means the points balance. Each match is judged by prices from other matches only.
- After 89 real matches: 10% gives 4 points (began at 1), a CPU level 1 (5), launched 20% further 4 (1), a stock 9 (10). Balance 0.8 (0.5 to 1.0). One match moved the price that moved most by 0.3 points in the middle case and by 1.4 at most. Most traits were still under 20% measured.
- **Main traits begin at what they should be worth** (Ryan, December 23, 2026), 0 to 15 points and half of them above 10, and move with the matches from there. The game multiplies damage dealt by 1 + 0.4 for every 1,000 attack and divides damage taken by 1 + 0.6 for every 1,000 defense ([SmashWiki](https://www.ssbwiki.com/Spirit), [Smashboards](https://smashboards.com/threads/quantifying-the-effects-of-spirits.465379)). 105 of our matches agree: an average main trait deals 2.0 times the damage, 2.1 by the formula. Each 2.7-fold step begins at 10 points, at trait level 50, and the effect comes on top (`OF_MAINS` in spirit_points.py for those no extra trait has). Every fighter has a main trait, so only the difference costs: the weakest, Friendly Tinderbox, is 0.
- In made-up matches with known worths, the payments came within 0.4 points on average after 1,000 matches. Extra traits were off by 1.8 where the start was off by 2.5, because each comes up so rarely.
- **Traits that need an item or a kind of fighter** (`SOMETIMES` in spirit_points.py). Until round 11 such a trait always came with its item and mostly to fighters who could use it. Dealt freely, an eating trait has food in 3 of 100 matches, a battering or shooting trait its item in 21, Weird Powers a fighter with such attacks in 13. So the matches say what the trait is worth where it works, and its value is that times how often it works. Without this, old matches would show Weird Powers at 7.8 points instead of 0.3, and Eats for Two at 0.8 instead of 0.0.
  - Before the site takes such a price over: an owner chooses freely and will give the trait to a fighter who can use it. For them it is worth the full value, not the average.
- **How many matches it takes** (worked out again on December 24, 2026 for today's list, 50 main, 44 extra and 52 negative traits, from the luck seen in 193 matches). The usual 95% range, in points either way:

  | Matches | Extra and negative traits | Main traits | Between two main traits |
  |---|---|---|---|
  | 110 | 4.7 | 7.2 | 8.2 |
  | 500 | 3.5 | 4.8 | 5.7 |
  | 1,000 | 2.9 | 3.9 | 4.6 |
  | 2,000 | 2.4 | 3.0 | 3.7 |
  | 3,000 | 2.1 | 2.6 | 3.2 |
  | 4,000 | 1.9 | 2.3 | 2.9 |

  At 1,000 matches 77% of the negative and 95% of the extra traits are within 3 points, and all main traits within 4. At 2,000 all negative and extra traits are within 3, and all differences between two main traits within 4. At 3,000 all main traits are within 3 too.
  - With every trait of the 313, 2,000 matches gave what 1,000 give now (2.8 and 3.8 points).
  - Taking off more traits would save little: with 45 main and 30 extra traits the ranges are at most 0.2 points narrower.
  - Plan at least 3,000 matches for such a question. An answer from 1,000 planned ones leaves traits mixed up with each other and looks too slow.
- **More traits a fighter, or fewer stocks given up?** Not worth changing on what we know. Up to 8 extra traits instead of 5 would take 56 hours instead of 90 for the extra and negative traits and 102 instead of 115 for the main ones, but only if traits never got in each other's way. The gain is gone when each trait more adds about 50 (extra) or 10 (main) to the squared miss of a match, today about 590. The matches so far say -4, give or take 59, so they can't tell. Fewer fighters with fewer stocks makes matches longer: 104 hours instead of 90.
- **Which traits are tested** (Ryan, December 23, 2026: "Trim the fat from both traits and downsides... The ones we select will be the only ones tested from here on out, and the rest will be hidden by default in our dashboard"). 50 main traits, 50 extra ones and 52 negative ones out of 313.
  - The list to begin with is `apps/api/src/domain/traitsOn.json`, by kind and number, for the site to read later. The first switch on the page writes the whole list to `traits-on.json` beside the rounds, in the same shape, and from then on that one counts, over restarts too.
  - Each trait has a switch on Values, Traits and Downsides. It works on the match PC only: devices on the home network can look, as with Stop the tests. The rows of the others are hidden until "Show switched-off traits".
  - A switch counts from the next match. A round notes which traits it was dealt from, and when the list is another one, the next match begins a new round. The decks go on from all matches that were played, and none is thrown away. A trait switched on again comes up first until it has as many matches as the rest.
  - Matches with a trait that is off still count for its price and for those of everything else in them.
  - At least 20 main traits that do different things must stay on, and 60 extra and negative ones, because no effect comes up twice in a match. The page refuses the switch that would go below.
  - With the list, a main trait comes up 54 times in 500 matches instead of 19, and an extra or negative one 65 to 67 times instead of 40. The check of a plan for things that go together finds nothing.
- **Traits that lose stocks** (Ryan, December 24, 2026: "I don't want any positive traits that are going to be functionally negative traits"). A main or extra trait is switched off by itself when its raw "Stocks gained", as on the page, is -1.5 or lower from 20 fighters, -1.0 from 40, -0.5 from 80, and 0 from 150. Negative traits and controls are never removed this way.
  - The run looks before every match (`tools/runner/spirit_weeding.py`). A removed trait is switched off like by hand: hidden, with all it had, and the next match begins a new round. "Removed for losing stocks" on the page has each with its stocks gained, fighters and date, from `removed.json` beside the rounds.
  - A trait that Ryan switches on is never removed again. The removal also stops where the page would refuse a switch.
  - A set such as Weird Powers has its parts to itself: it stays when an extra trait with the same effect is removed.
  - The first five, December 24: Pocket Black Hole, Soft Landing, Walking Weather, Hard to Pin Down, Shoulder Cannon.
  - **Bad luck** (a simulation with the luck seen in 269 matches: one team's result varies by about 4.2 stocks). By 150 fighters each, 17 to 20 of the 45 extra traits are removed. Of the traits that truly help, 3 to 8 go with them, nearly all of them worth less than half a stock; of those worth more than half a stock, fewer than 1. Of the main traits, 2 to 9 of 50 go, about 1 to 3 of them by bad luck. So far the extra traits differ no more than luck alone would make them.
  - **Time**: the rule saves about 8 to 13% of the matches until each extra trait that is left has 150 fighters (940 more without it, 820 to 870 with it), and 1 to 9% for the main ones (1,290 without, 1,170 to 1,270 with). A fighter has one main trait, so the number of main traits decides how long it takes.
- **No sound** (Ryan, December 26, 2026): the run's game is muted by Eden's own setting (`audio_muted`). Every other launch of Ultimate turns the sound on again.
- **Ryan's PC comes first** (December 24, 2026, after it was very slow): the run, its game and the page are below normal priority, the game too when it is in a window (`low` in background.py). League, Quick and practice matches keep normal priority. Numpy uses one core (`OPENBLAS_NUM_THREADS`, set at the top of spirit_tests.py and of the tests). The page needs about 5 seconds of one core after a match; how well the prices balance is worked out every tenth match.
- **Controls** (Ryan, December 23, 2026: "can we also have a control for each?"). One team in ten has "No item", one in ten "No Pokémon" and one in ten "No Assist Trophy", each on its own, whatever else the team has. "No item" takes the place of one of a team's two. Only one team in a match has the same control.
  - **This is the one exception to "least tested first"** (Ryan, the same day: "sure 1 in 10"). Everything on those tabs is compared with its control, so luck in the control moves all of them at once. Until then a control came up only as often as a single item: 13 teams with "No item" that won by 1.4 on average made 64 of 73 items look bad, and 9 teams without a trophy that lost by 1.2 made most trophies look good.
  - In every ten matches of a round one red and one blue team has it, and which match is drawn. So a round of 500 has 100 teams with each, 50 on either side, and it is even wherever it stops. Items, Pokémon and trophies are still dealt least tested first among themselves. It holds from round 15 on.
  - Checked for the prices with 221 real matches and a made-up round of 500: a price against its control is 7.0 to 7.4 points sure either way instead of 9.4 to 10.9, and those of traits and payments stay as they were. The true value was inside the range 93 to 97% of the time.
  - A team without Pokémon (or trophies) can't have the balls: they belong to the other team, by the rule for team items. Its fighters can't pick one up, and CPUs don't go for one. No change to the mod. A match in which something comes out for that team doesn't count.
  - As many balls appear as always, so the other team opens more of them. That is part of what the control measures. With one item fewer on the list, the others appear a little more often.
  - Traits had their controls already: one fighter in ten has no trait at all ("No main trait"), and one in six of the others has a main trait only ("No extra trait").
  - **Stocks gained is raw, the first number and the order of every tab but Stages** (Ryan, December 23, 2026: "ALWAYS just compare to the BASE CASE or the LOWEST VALUE IN THE SET"). It is by how many stocks its teams won on average ("Stocks won by"), less the same average of what it is compared with. A team counts once. Nothing is adjusted ("they'll even out eventually"), so "Stocks over expected" is gone.
    - Base case: no main trait; for extra and negative traits a main trait only; no item, Pokémon or trophy of its own; 0%; not launched further; 4 stocks; no traits; CPU level 1 and trait level 1 to 10. A fighter is compared with the fighter whose teams did worst.
    - On Downsides, every CPU level is compared with level 9, where nothing is given up. The points of a step are still for that one step.
    - A base with fewer than three teams gives a dash. The range beside it comes from the spread of both groups. The heading's tip names the base and its own average.
    - Damage dealt and taken are under More columns, because damage "usually means you lived longer". Damage a minute stays in sight.
    - The points on Values come from the calculation, which does take the other things in a match into account. So they can differ from the raw number beside them.
- **No fighter is left without an attack:** One-Trick Pony never comes with Nothing Special (`NO_USE` in spirit_runs.py). Otherwise the 25 traits added in round 13 are dealt as freely as all others.
- **It changes nothing by itself:** not what is dealt, not the site's prices. `points.json` has the shape of the site's file, for whoever takes the prices over.
- Slow Starter, Out of Breath, Panics and Sore Loser weaken a fighter's own hits only, not its shots or items. Their price is for the average fighter, so they cost a shooter less.

## Final Smashes

Ryan, December 23, 2026: "can it start recording final smash stats too". `spirit_finals.py` works them out for every match with the meter, from round 10 on.

- **On the page:** under More columns, Final Smashes, damage and knockouts of each, what partners took, and how often the meter filled. An opened match has whom each one hit, when the meter was full and how long the fighter waited. The list of knockouts says which came from one. Matches with Smash Balls (rounds 1 to 9) don't count here.
- **Its damage is close, not exact.** The mod logs when a Final Smash starts, not when it ends, so everything the fighter dealt in the next 6.5 seconds counts. The longest one seen landed its hits after 6.1 seconds. A later mod can log `{"t":"final","n":..,"e":..,"on":0}`, which is used as soon as it is there.
- **The meter is seen every 10 seconds**, so "full" can be up to 10 seconds late.
- Sudden death has no part in it: a recording ends before.

## Speed

Measured on the match PC with nothing beside it, December 23, 2026. One battle a row, so differences of a few frames mean nothing.

| Tried | Frames a second (60 is normal) | Start-up | Kept |
| --- | --- | --- | --- |
| As it was, no speed limit | 79 | 106 s | yes |
| Smallest picture | 75 | 123 s | no: no gain, and blurry |
| No vsync (another game ran beside it for part of the test) | 67 against 69 | 212 s, 128 s | no: no gain |

Ultimate uses only about 2.5 of the 6 cores and a third of the graphics card, so one thread of the emulator is the likely limit. It also takes about 9 GB of the 16 GB of memory. In these tests less than 1 GB stayed free, and the PC read 400 to 1,500 pages a second back from the page file on D, a hard disk.

The same night Ryan restarted the PC, with a page file on the SSD, and the game files moved there. After that a start took 90 to 92 seconds (156 the first time), battles ran at 84 and 97 frames a second, and 2 to 3 GB stayed free.

Seconds from the start of a match's setup to its battle, December 23, 2026: 97 and 104 with the old menus, 87 and 86 with the faster ones, and 24 to 26 for another match in the same launch. In the trait run itself, matches 2 to 4 of the first longer launch took 25, 29 and 31, all as dealt, while the emulator grew from 8.4 to 9.5 GB. In a test of six short fights the emulator grew from 9.9 to 10.3 GB and free memory fell from 1.1 to 0.5 GB, with no slower starts.

**Never search the whole memory of a running game** (the plugin's `scan` over everything). From then on Ultimate drew about 5 frames a second until it was closed: a slow victory screen, and menus too slow for the runner's steps. The likely reason is that Eden then copies graphics memory back every frame. That is not proven.

## How many matches

Checked on made-up matches where the right answers are known (`spirit_stats.py check`, December 23, 2026, the plan above, two made-up worlds a row):

| Matches | Hours at 11 an hour | 95% of prices are right to within | Traits worth 2 levels or more shown to be good or bad |
| --- | --- | --- | --- |
| 750 | 68 (3 days) | 2.5 CPU levels | 57% |
| 1,500 | 136 (6 days) | 1.5 | 90% |
| 3,000 | 273 (11 days) | 1.1 | 95% |
| 6,000 | 545 (23 days) | 0.8 | 100% |

11 an hour is the first two matches, 309 and 333 seconds from start to finish, with nothing else in line. Other sessions' jobs take turns with the run, so for now it is less.

**1,500 matches is the smallest run worth pricing from**, in steps of about two levels; 3,000 allows steps of about one. From 750 the report sorts traits into strong, ordinary and weak. The right answer was inside the stated range 94% to 97% of the time, where 95% is the aim. For the strongest traits it was 86% to 95%, so their ranges may be a little too narrow. With two made-up worlds a row, and 21 such traits in all, these shares are rough.

Dealing everything evenly halved the matches needed. With the plan before it, prices were right to within 3.1, 2.1, 1.6 and 1.1 levels in the same four rows.

Since December 23, 2026 every fighter has a trait level of its own; before, a match had one for everyone. In three made-up worlds the prices were equally exact (right to within 1.84 CPU levels against 1.89 at 1,500 matches). What going from level 1 to 99 is worth is known much better: to within 0.9 CPU levels against 1.5 at 1,500 matches, and 1.5 against 2.5 at 750.

What the table rests on: a CPU level worth about 5 points of win chance, and 10% of starting percent worth a fifth of a level. Both are guesses for Ultimate until matches are played. If a level is worth more, the prices come out sharper.

What was compared, on the plan before teams had their own items:

- Several effects on one fighter do save matches. With 3,000 matches, prices were right to within 1.2 levels with up to three supports, 1.5 with one, 1.8 with none (an earlier version of the sums, so only the order counts).
- One fighter in ten without a spirit did as well as one in four (1.2 against 1.3, same earlier version).
- Counting the stocks the winner had left, not only who won, is worth about 40% more matches (1.4 levels against 1.7).
- A second round aimed at the effects that looked strongest gained nothing over the same number of even matches (1.4 both ways), so it was dropped.

### The ten downsides

How exact their prices are, in CPU levels up or down (95% range; made-up matches, December 23, 2026, three worlds). A level is 5 points on the site. Matches count from round 8, the first with all ten over their whole range.

| Matches | 10% at the start | Launched 20% further | A stock | A level below 5 | Flammable, Bad Wiring | Lead Shoes, Slowpoke, Lightweight | Afraid of Water |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 150 | 0.8 | 1.3 | 6.2 | 3.5 | 4 to 6 | 5 to 6 | 9 |
| 300 | 0.35 | 0.5 | 2.0 | 1.2 | 1.8 to 2.3 | 2.4 to 2.6 | 4.6 |
| 500 | 0.2 | 0.4 | 1.4 | 0.8 | 1.2 to 1.5 | 1.6 to 1.8 | 3.0 |
| 1,000 | 0.15 | 0.3 | 0.8 | 0.5 | 0.9 to 1.0 | 1.1 to 1.2 | 1.9 |
| 1,500 | 0.13 | 0.25 | 0.7 | 0.45 | 0.7 to 0.9 | 0.9 to 1.1 | 1.6 |

- **The percent and being launched are usable from 300 matches, stocks and low levels from 500, the negative traits from about 1,000** (to within a level, 5 points). Afraid of Water stays vague: only 16% of matches say anything about it. Its price per match in which it matters should be close to Flammable's and Bad Wiring's, which raise damage by the same 20%.
- **A negative trait gets its group's price**, not one of its own (the coordinator's decision, December 23, 2026): cheap, middling or dear. The report and the page name the group once it is 80% sure, and say so when it isn't clear yet. The groups end at 0.25 and 0.75 stocks for now, `PRICE_GROUPS` in `spirit_stats.py`: a guess, to be set when the first prices are in.
- **With the negative traits in the deck, prices of extra traits need about a third more matches.** The deck goes from 124 to 165 traits, so each comes up 8 times in 100 matches where it was 11. In CPU levels up or down (95% range, worked out from planned rounds with a level worth 0.25; compare the columns, not with the table above, which allows for more unknowns):

| Matches | A good extra trait, no negative ones | With 16 new ones | With 37 new ones | A new negative one, of 37 | A main trait, of 37 | 10% at the start |
| --- | --- | --- | --- | --- | --- | --- |
| 300 | 3.7 | 4.2 | 4.9 | 4.9 | 5.0 | 0.25 |
| 500 | 2.3 | 2.6 | 2.9 | 2.9 | 2.9 | 0.16 |
| 750 | 1.8 | 1.9 | 2.1 | 2.1 | 2.2 | 0.11 |
| 1,000 | 1.5 | 1.6 | 1.7 | 1.7 | 1.8 | 0.09 |
| 1,500 | 1.1 | 1.2 | 1.3 | 1.3 | 1.4 | 0.07 |
| 2,000 | - | 1.05 | 1.1 | 1.1 | 1.2 | 0.06 |

  What 300, 750 and 1,500 matches gave takes about 400, 1,000 and 2,000 with 37 new ones, and 350, 850 and 1,750 with 16. The payments and the main traits hardly change.
- Dealing the new ones three times as often, only after 500 matches, was worked out before and dropped.
- Other shares were not compared.

## Kinds of fighters

The report also says when an effect is worth clearly more to one kind of fighter than to another. This is for information, and to spot a spirit that breaks one kind of fighter: **a price is the same for everyone.** The kinds were fixed before the first match:

| Kind | Split | Where from |
| --- | --- | --- |
| Weight | light, middle, heavy: 31, 33 and 32 fighters | The game's own numbers |
| Ground speed | slow, middle, fast: 29, 35 and 32 | The game's own top running speed |
| Weapon | armed 31 (24 with swords, 7 with another weapon), bare-handed 65 | **General knowledge**, to be checked |
| Projectile | without 20, with 76 | **General knowledge**, to be checked |

Middle fighters count halfway between the two ends. Up to 616 pairs of effect and kind are compared, so a difference must be large to count: all of them together have a 5% chance of one false alarm. Every range shown allows for that. A pair is compared once the effect came up 30 times on both ends. The report always says how large a difference must be to stand out at that point.

How many matches that takes, on made-up matches with known differences (December 23, 2026):

| Matches | A difference must be about | Real differences found | False alarms |
| --- | --- | --- | --- |
| 6,000 | 4.8 CPU levels | 23% of those of 4 levels | none |
| 12,000 | 3.2 | 65% of those of 4 levels | none |
| 24,000 | 2.3 | 40% of those of 2 levels | none |

**A difference of 2 CPU levels needs about 30,000 matches to have an even chance of showing, and about 45,000 to be found four times in five** (both worked out from the 24,000 row, not run). Before that, only very large differences show.

## Order of work

1. The `spirits-ultimate` branch makes spirits, starting percent and 3 against 3 work in the game, and reads them back. Spirits work for CPU fighters: in two battles an average hit on a fighter without a spirit did 12.8% from a level 99 spirit, 8.5% from level 1 and 3.8% without one (that session's figures, December 22, 2026).
2. Time ten matches. That turns matches into hours.
3. Turn the switch on. Groups come at 750 matches and first prices at 1,500. They get better after that for as long as it runs.
4. Later, after the planned testing (Ryan, December 23, 2026): a run with several main spirits on one fighter. This run has one main trait and up to five extra traits.
5. Before a price goes live: play the strongest spirits with their downsides on. They should win about half.

## Open

- The game has no level 0: a new spirit plays as level 1.
- How attack and defense grow between level 1 and 99 is far from a straight line: level 25 has 11% of the growth, level 50 has 29%, level 75 has 59% (first battle, December 22, 2026). The report uses the game's curve once the catalog holds it. The figures above were made with a straight line; that changes what a spirit's power is worth, hardly the effects.
- **Prices for what a fighter gives up** (asked by the session that builds trait payments, December 23, 2026; list in docs/loopholes.md on trait-payments). We measure all CPU levels, starting percent, being launched 20% to 60% further (`launched`) and one to three stocks fewer. Still unknown: pairs that could pay for nothing (percent with healing or low-health traits, a low CPU level with traits that need no skill), and all of it for weak, strong, light and heavy fighters apart. None of that is planned into the matches yet.
- 22 effects can never act in our matches (floor hazards, stamina), so they are not tested and those spirits are worth only their attack, defense and type.
