# Balance testing

How we measure what each league setting is worth. Tool: `tools/runner/batch.py` (Step 0.7). Targets are in design spec section 4.

## What the games must get right

| Setting | State on December 18, 2026 |
| --- | --- |
| Handicap | **Was broken until commit e42ae84.** Melee turns the handicap into knockback ratios on a menu we skip, so every match before that ran at 1.0. This covers all 15 sets of the first season test. The ratios are now set from the game's own table, and the replay checker tests them. |
| Team-only items | Built. Every pickup, catch and CPU item search goes through five calls to one game function, plus one for items used by touch. Our code answers "no" when the item belongs to the other team. A fighter can still knock an enemy shell or Bob-omb away by attacking it, and any item can still hit anyone. |
| Home handicap | A quarter step for whoever hosts the game, approved by Ryan on December 19, 2026. A full step won 79% +/- 11 points of 38 paired games. A quarter step should land near the 58% target, but that is an estimate until the `handicap:0.25` batch is in. |
| Part steps | Handicaps can be fractions. Knockback dealt and taken change by an even percentage between two whole steps. The game's own handicap number, which only affects escape times, stays at the lower whole step. |
| Themed home stages | Built, effect unknown. |

## Speed

- Drawing is skipped during matches. On the same match, one emulator went from 1.85x to 3.76x real time, and CPU use fell from 1.6 to 1.3 cores.
- With the same seed, drawn and undrawn games are identical until drawing uses a random number (hit sparks do). After that the luck differs. The rules do not: off-screen damage still works, and an early comparison of damage, stocks and self-destructs looked similar. It needs more games.
- Each emulator has its own controller pipes, so several can run at once, and Slippi's replay player no longer interferes.
- Emulators run at low priority and give way to everything else. Four at once filled the CPU and left 0.6 GB of memory. Two at once also slowed the PC too much for Ryan, so **run one emulator at a time in total, limited to two cores**. Ryan is fine with slower results (December 19, 2026).

## Measuring every setting

There are about a trillion combinations, so we cannot play them all. The `random` experiment draws every setting at random, and `batch.py effects` estimates what each one adds. Swapped pairs (`levels:9v5`, `handicap:1`, `chemistry:full`) measure one thing precisely. Pairs that matter together, such as a fighter on a certain stage, are not modeled yet.
