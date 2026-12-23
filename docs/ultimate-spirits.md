# Spirits in Ultimate: what the game does and how we set them

Started December 22, 2026, on branch `spirits-ultimate`. Everything here was read from the game's code and files (13.0.5). **Not yet seen in a battle** unless a line says so.

## The catalog

`tools/runner/ultimate_spirits.json` holds all 1,291 spirits a fighter can use: 691 primaries and 600 supports. It was written from the game's own files, and every type, class, slot count, cost, attack and defense in it matches the public wiki tables. A spirit's ID is its number in the game's list.

- 86 spirits on the wiki are not in our copy of the game, because they came from online events (1322, 1323, 1347 to 1355, 1368 to 1379, many from 1394). They can't be used.
- Fighter spirits (124) and master spirits (24) have no stats and no effect, so they are left out.
- A primary has a type (neutral, attack, shield, grab), 0 to 3 support slots, attack and defense, and sometimes an effect. A support has an effect and costs 1 to 3 slots.
- Effects marked `hazard`, `stamina`, `final-smash-meter` or `unlisted-item` do nothing in our matches. This marking comes from what each effect is for, not from a test. `ultimate_spirits.works(id)` answers it.

## How a battle holds them

As a battle loads, the game copies the menus' choices into one block for each player (`t+52c5730`, 0x260 bytes each). One byte (`t+52c51d8`) says whether anybody has a spirit. The fighters then get what their block says. The plugin (`plugin/src/spirits.rs`) writes the blocks and the byte at the start of the battle's preload (`0x14d91a0`) and of the two functions that create fighters (`0x14e58f0`, `0x156f9c0`), so the save doesn't have to own a spirit, and nothing in the save changes. For a match without spirits it clears what the last match left.

The first try, on December 22, wrote them at `0x33034f0`, where the game itself sets the byte. A normal battle never gets there, so no fighter had a spirit.

| In the player's block | What |
|---|---|
| `+18` | stocks to begin with (seen: 3 in a 3-stock battle) |
| `+210` to `+224` | six powers as floats, -10000 to 10000. The third (`+218`) is attack and the sixth (`+224`) is defense, with the level already in them. The other four are not identified |
| `+228` | type: 0 neutral, 1 attack, 2 shield, 3 grab |
| `+22e` | the primary's effect |
| `+232`, `+234`, `+236` | the three supports' effects. Nothing says which spirit gave one, so two supports with the same effect are the same in a battle, and no same-series bonus can apply to them |

`+1ba` to `+1c4` look like the same thing (on, level, attack, defense), but they are an **amiibo's**. A fighter with them gets a different CPU level value (10 where a level 9 CPU has 9), so we never set them, and the read-back refuses a fighter that has them.

At the first frame the plugin reads back what each fighter really holds, and a match whose fighters hold anything else than asked is refused.

## How stats grow

Read from the running game on December 22: attack and defense grow slowly at first. Level 25 has 11% of the growth, level 50 has 29%, level 75 has 59% and level 99 all of it. The catalog has the share for each level (`growth`).

## More than one primary, more than three supports

- **Supports.** The limit of three is in the menus and the player's block. The fighter itself has 59 places for effects, and the game applies all 59 (`0x6f3624`). The same effect counts up to five times. The Spirit Board's skill tree uses the places after the fourth. So more than three supports should work by writing further places.
- **Primaries.** A fighter has one attack, one defense and one type. Nothing in the game combines two primaries. We would have to choose a rule ourselves, such as adding their attack and defense (the game stops at 10000), keep one type, and put the other primaries' effects in the free places.

Nothing is built for either yet.

## Downsides that are possible

| Downside | How |
|---|---|
| Starting percent | Our plugin gives it at the start of every stock. It is not counted as damage taken. **Seen in a 3v3 battle:** 50% and 80% came back after every lost stock, also on a stock taken from a teammate |
| Lower CPU level | Already a setting for each fighter |
| Slower, lighter, lower jump | The game's own effects: speed x0.9; jump x0.9; weight x0.8, which also makes the fighter faster on the ground (x1.4) |
| Weak to fire | The game's own effect: x1.2 damage from fire. Water and electricity have one too |
| Items hit less hard | The game's own effect: x0.9 |
| One stock fewer | A fighter's `stocks` setting. The plugin lowers the count in the player's block before the fighter is created. Not run yet |

## Items from spirits

Some spirits give an item at the start. A match refuses such a spirit unless the season's list has that item. The plugin marks the item given, so only that fighter's team can pick it up.
