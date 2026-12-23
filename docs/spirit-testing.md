# Spirit testing (Ultimate)

How we learn what each spirit effect and each spirit level is worth, so that every spirit gets a downside that matches it (Ryan, December 22, 2026). No match has been played yet. Ryan's answer on precision and hours, passed on by the coordinator: as exact as possible, and day and night with an easy way to turn it off. So there is one run without an end, behind a switch. The old nightly runs stay off.

| File in tools/runner | What it does |
| --- | --- |
| ultimate_spirits.py, ultimate_spirits.json | The game's own catalog, from the `spirits-ultimate` branch: 1,291 spirits. Only the 383 on offer are tested (251 main, 132 support), with 154 effects that can act in our matches |
| ultimate_groups.py, ultimate_groups.json | The kinds of fighters the report compares. export_ultimate_groups.py reads weight and speed from the game |
| spirit_runs.py | Plans the matches, 500 at a time without end, and plays one |
| ../control/spirit_tests.py | The switch and the program that plays on and on |
| spirit_stats.py | The report with prices, and the check on made-up matches |
| test_spirits.py, ../control/test_spirit_tests.py | Tests, no emulator |

## What each match gets

- Six fighters, 3 against 3, four stocks, all 76 items at medium. Fighters and stages are the ones used least so far, so a run that stops anywhere is still even.
- One random spirit level from 1 to 99, the same for everyone in the match, so a level's worth is learned apart from the spirit's.
- Each fighter gets a main spirit and up to three supports that fit its slots, built around the effects tested least. About ten effects are tested in every match. No effect is on both teams, because it would cancel out.
- One fighter in ten has no spirit. That gives the zero point: what having any spirit is worth.
- Each fighter has its own CPU level (5 to 9). Half start at 0%, the rest at 10% to 60%. The percent comes back after every KO (seen in a battle, December 22, 2026), so it counts on all four stocks. The price of a spirit is read from the same matches.
- Effects only some fighters can use (sword, PSI, aura) go to those fighters, and only half the time, so the fighter and the effect can be told apart. The list of who can use them is from general knowledge and needs a check against the game.
- A match counts only when the settings read back from the battle are right. One that fails three times is written down and passed over.

## The switch

"Spirit tests" in the command center: **Turn on** or **Turn off**, what it is doing, matches played and matches an hour. **Report** opens what the matches show so far: general figures from 300 matches, effects in groups from 1,500, prices from 3,000. **Watch the next one** plays the next match in a window at normal speed.

- **Off is at once.** The match under way is closed with its emulator and thrown away. It stays off, also after a restart.
- **On lasts.** It plays hidden at low priority on two cores, and goes on when the command center is closed. After a restart of the PC, or if it dies, it goes on when the command center opens, so tick "Open at sign-in" there. The PC does not go to sleep while it is on.
- **It gives way.** When a league, Quick or practice match, show or rehearsal starts, it closes its own match within a second and goes on when that is over. For development jobs it holds the shared turn one match at a time, and only when nobody who may start is in line.
- **It waits** while less than 3 GB of memory or 5 GB on C or D is free.
- **It turns itself off** and says why after the same failure three times in a row, any six in a row, or three unexpected stops without a match in between. A match that takes over 30 minutes counts as a failure.
- Everything is in `D:/Fantasy Smash Games/Spirit tests`: the switch, the plans, one line for each match, the report and `log.txt`.

## How a price is worked out

One model explains all matches at once: fighters, CPU levels, starting percents, spirit attack and defense at the match's level, type advantage and effects. It uses how many stocks the winner had left, not only who won. An effect's price is the number of CPU levels, or the starting percent, that cancels it. With this many effects, the top of the list is partly luck, so the strongest get a last check (step 4). The usual cure for that luck, pulling every value toward zero, was tried on made-up matches and dropped: it priced the strongest spirits a third too cheap.

Things the model leaves out, so a price is an average over them: an effect that suits one fighter much better than another, two effects that are stronger together, and stages that help an effect. Starting percent is taken as a straight line.

## How many matches

Checked on made-up matches where the right answers are known (`spirit_stats.py check`, December 22, 2026, three to five made-up worlds a row):

| Matches | Hours at 12 an hour (a guess) | 95% of prices are right to within | Effects worth 2 levels or more shown to be good or bad |
| --- | --- | --- | --- |
| 750 | 63 | 3.0 CPU levels | 45% |
| 1,500 | 125 | 2.0 | 61% |
| 3,000 | 250 | 1.4 | 90% |
| 6,000 | 500 | about 1.0 (worked out from 3,000, not run) | nearly all |

**3,000 matches is the smallest run worth pricing from**, and then in steps of about a level, not finer. After 1,500 the report can only sort spirits into strong, ordinary and weak. The stated ranges hold: the right answer was inside them 94% to 97% of the time.

What the table rests on: a CPU level worth about 5 points of win chance, and 10% of starting percent worth a fifth of a level. Both are guesses for Ultimate until matches are played. The table was made with starting percents up to 120%; they now stop at 60%, so prices in percent are less sharp than prices in levels unless a percent proves worth more than guessed. If a level is worth more, the prices come out sharper. The hours are a guess too, until ten matches are timed.

What was compared:

- Several effects on one fighter do save matches. With 3,000 matches, prices were right to within 1.2 levels with up to three supports, 1.5 with one, 1.8 with none (an earlier version of the sums, so only the order counts).
- One fighter in ten without a spirit did as well as one in four (1.2 against 1.3, same earlier version).
- Counting the stocks the winner had left, not only who won, is worth about 40% more matches (1.4 levels against 1.7).
- A second round aimed at the effects that looked strongest gained nothing over the same number of even matches (1.4 both ways), so it was dropped.

## Kinds of fighters

The report also says when an effect is worth clearly more to one kind of fighter than to another. This is for information, and to spot a spirit that breaks one kind of fighter: **a price is the same for everyone.** The kinds were fixed before the first match:

| Kind | Split | Where from |
| --- | --- | --- |
| Weight | light, middle, heavy: 31, 33 and 32 fighters | The game's own numbers |
| Ground speed | slow, middle, fast: 29, 35 and 32 | The game's own top running speed |
| Weapon | armed 31 (24 with swords, 7 with another weapon), bare-handed 65 | **General knowledge**, to be checked |
| Projectile | without 20, with 76 | **General knowledge**, to be checked |

Middle fighters count halfway between the two ends. Up to 616 pairs of effect and kind are compared, so a difference must be large to count: all of them together have a 5% chance of one false alarm. Every range shown allows for that. A pair is compared once the effect came up 30 times on both ends. The report always says how large a difference must be to stand out at that point.

@@KINDS@@

## Order of work

1. The `spirits-ultimate` branch makes spirits, starting percent and 3 against 3 work in the game, and reads them back. Spirits work for CPU fighters: in two battles an average hit on a fighter without a spirit did 12.8% from a level 99 spirit, 8.5% from level 1 and 3.8% without one (that session's figures, December 22, 2026).
2. Time ten matches. That turns matches into hours.
3. Turn the switch on. Groups come at 1,500 matches and first prices at 3,000. They get better after that for as long as it runs.
4. Before a price goes live: play the strongest spirits with their downsides on. They should win about half.

## Open

- The game has no level 0: a new spirit plays as level 1.
- How attack and defense grow between level 1 and 99 is far from a straight line: level 25 has 11% of the growth, level 50 has 29%, level 75 has 59% (first battle, December 22, 2026). The report uses the game's curve once the catalog holds it. The figures above were made with a straight line; that changes what a spirit's power is worth, hardly the effects.
- 22 effects can never act in our matches (floor hazards, stamina, the Final Smash meter), so they are not tested and those spirits are worth only their attack, defense and type.
