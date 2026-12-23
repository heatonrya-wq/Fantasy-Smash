# Spirit testing (Ultimate)

How we learn what each spirit effect and each spirit level is worth, so that every spirit gets a downside that matches it (Ryan, December 22, 2026). No match has been played yet. **Nothing here starts by itself: a run needs hours Ryan has named.** Nightly runs stay off.

| File in tools/runner | What it does |
| --- | --- |
| ultimate_spirits.py, ultimate_spirits.json | The game's own catalog, from the `spirits-ultimate` branch: 691 main spirits, 600 support spirits, 154 effects that can act in our matches |
| spirit_runs.py | Plans the matches and plays them. Stops at the time it is given and carries on from there next time |
| spirit_stats.py | The report with prices, and the check on made-up matches |
| test_spirits.py | Tests, no emulator |

## What each match gets

- Six fighters, 3 against 3, four stocks, all 76 items at medium. Fighters and stages are the ones used least so far, so a run that stops anywhere is still even.
- One random spirit level from 1 to 99, the same for everyone in the match, so a level's worth is learned apart from the spirit's.
- Each fighter gets a main spirit and up to three supports that fit its slots, built around the effects tested least. About ten effects are tested in every match. No effect is on both teams, because it would cancel out.
- One fighter in ten has no spirit. That gives the zero point: what having any spirit is worth.
- Each fighter has its own CPU level (5 to 9). Half start at 0%, the rest at 20% to 120%. The price of a spirit is read from the same matches.
- Effects only some fighters can use (sword, PSI, aura) go to those fighters, and only half the time, so the fighter and the effect can be told apart. The list of who can use them is from general knowledge and needs a check against the game.
- A match counts only when the settings read back from the battle are right. One that fails three times is written down and passed over. Five of those in a row end the run.

## How a price is worked out

One model explains all matches at once: fighters, CPU levels, starting percents, spirit attack and defense at the match's level, type advantage and effects. It uses how many stocks the winner had left, not only who won. An effect's price is the number of CPU levels, or the starting percent, that cancels it. With this many effects, the top of the first list is partly luck, so the strongest get a second round and a last check. The usual cure for that luck, pulling every value toward zero, was tried on made-up matches and dropped: it priced the strongest spirits a third too cheap.

Things the model leaves out, so a price is an average over them: an effect that suits one fighter much better than another, two effects that are stronger together, and stages that help an effect. Starting percent is taken as a straight line.

## How many matches

@@TABLE@@

## Order of work

1. The `spirits-ultimate` branch makes spirits, starting percent and 3 against 3 work in the game, and reads them back. It also settles whether starting percent returns after a KO, and whether spirits do anything for CPU fighters. If they don't, stop here.
2. Time ten matches. That turns matches into hours.
3. Ryan names hours. First round, then its report.
4. Second round, mostly on the 35 effects that look strongest: `plan <new folder> --matches 1500 --seed 2 --after <first folder>`. The report takes both folders.
5. Before a price goes live: play the strongest spirits with their downsides on. They should win about half.

## Open

- The game has no level 0: a new spirit plays as level 1.
- How attack and defense grow between level 1 and 99 is a straight line until it is read from the game.
- 22 effects can never act in our matches (floor hazards, stamina, the Final Smash meter), so they are not tested and those spirits are worth only their attack, defense and type.
