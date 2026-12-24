# Spirits in Ultimate: what the game does and how we set them

Started December 22, 2026, on branch `spirits-ultimate`. Everything here was read from the game's code and files (13.0.5). What has been seen in a battle is listed next; the rest comes from reading only.

## Seen in battles, December 22

Three 3v3 battles of six level 9 CPU Marios, two hidden and one in a window with sound. The last one, hidden, ended with nothing wrong in the runner's checks.

- **CPUs keep the spirits we set.** All six held exactly the attack, defense and effects asked for, in all three.
- **Damage follows the level.** Average hit on a fighter without a spirit, in the hidden battle: 12.8% from a level 99 Claus and 8.5% from a level 1 Claus, against 3.8% for both fighters in a battle without spirits. Different moves are mixed in these averages, so they are not exact factors.
- **Autoheal works.** The two fighters with it healed 93% and 99% in the hidden battle. Nobody else healed.
- **An item from a spirit** (Beam Sword) came, and only its own team could pick it up: 5 pickups, 2 tries by the other team refused. It came as the battle loaded.
- **Starting percent** came back after every lost stock.
- **Not checked yet:** the extra jump, the speed effect and all other effects.

## The catalog

The website and the API have their own copy, `apps/api/src/domain/ultimateSpirits.json`, because only `apps/` is deployed. `tools/runner/site_spirits.py` writes it, and a test fails while the two differ. `spiritCatalog.ts` beside it has each effect in plain words. The public page is `/traits`, and `/spirits` leads there.

`tools/runner/ultimate_spirits.json` holds all 1,291 spirits a fighter can use: 691 primaries and 600 supports. It was written from the game's own files, and every type, class, slot count, cost, attack and defense in it matches the public wiki tables. A spirit's ID is its number in the game's list.

- 86 spirits on the wiki are not in our copy of the game, because they came from online events (1322, 1323, 1347 to 1355, 1368 to 1379, many from 1394). They can't be used.
- Fighter spirits (124) and master spirits (24) have no stats and no effect, so they are left out.
- A primary has a type (neutral, attack, shield, grab), 0 to 3 support slots, attack and defense, and sometimes an effect. A support has an effect and costs 1 to 3 slots. The slots are only a rule of the game's menus: our matches ignore them.
- Effects marked `hazard`, `stamina` or `unlisted-item` do nothing in our matches. Those marked `final-smash-meter` do something only in a match with the meter (`final_smash_meter`; `works(id, meter=True)`): trait matches since December 23, 2026, no league match. This marking comes from what each effect is for, not from a test. `ultimate_spirits.works(id)` answers it.

## How a battle holds them

As a battle loads, the game copies the menus' choices into one block for each player (`t+52c5730`, 0x260 bytes each). One byte (`t+52c51d8`) says whether anybody has a spirit. The fighters then get what their block says. The plugin (`plugin/src/spirits.rs`) writes the blocks and the byte at the start of the battle's preload (`0x14d91a0`) and of the two functions that create fighters (`0x14e58f0`, `0x156f9c0`), so the save doesn't have to own a spirit, and nothing in the save changes. For a match without spirits it clears what the last match left.

The first try, on December 22, wrote them at `0x33034f0`, where the game itself sets the byte. A normal battle never gets there, so no fighter had a spirit.

| In the player's block | What |
|---|---|
| `+18` | stocks to begin with (seen: 3 in a 3-stock battle) |
| `+210` to `+224` | six powers as floats, -10000 to 10000. The third (`+218`) is attack and the sixth (`+224`) is defense, with the level already in them. The other four are not identified |
| `+228` | type: 0 neutral, 1 attack, **2 grab, 3 shield**. The menus and our data count shield 2 and grab 3 (docs/trait-types.md) |
| `+22e` | the primary's effect |
| `+232`, `+234`, `+236` | the three supports' effects. Nothing says which spirit gave one, so two supports with the same effect are the same in a battle, and no same-series bonus can apply to them |

`+1ba` to `+1c4` look like the same thing (on, level, attack, defense), but they are an **amiibo's**. A fighter with them gets a different CPU level value (10 where a level 9 CPU has 9), so we never set them, and the read-back refuses a fighter that has them.

At the first frame the plugin reads back what each fighter really holds, and a match whose fighters hold anything else than asked is refused.

## How stats grow

Read from the running game on December 22: attack and defense grow slowly at first. Level 25 has 11% of the growth, level 50 has 29%, level 75 has 59% and level 99 all of it. The catalog has the share for each level (`growth`).

## XP

Read from the game's code and spirit list, not watched in a battle. `ultimate_spirits.xp_needed(id, level)` gives the total a spirit has at a level.

- Every primary has its own total for level 99 (`xp` in the catalog). Each level takes a fixed share more than the one before: 3% for class 1, 3.5% for class 2, 4% for classes 3 and 4.
- Example, Claus (class 4): level 10 at 309 XP, 25 at 1,140, 50 at 4,255, 75 at 12,558, 99 at 33,330.
- The game's list also gives each spirit a `battle_exp`: 100, 150, 200 or 250 for classes 1 to 4. By its name that is what beating the spirit in its own spirit battle gives. What a normal match gives was not found.

## More than one primary, more than three supports

- **More than three supports.** Ryan approved five slots on December 23, 2026, the fourth and fifth bought with extra downsides. The limit of three is in the menus and the player's block. The fighter itself has 59 places for effects (`+3e0` of its own information, 0x18 bytes each: the kind, at `+8` the hash of its name, at `+10` a 0), and the game applies all 59 (`0x6f3624`). `0x25d0be0` fills the first four from the block and then lists which effects the fighter has. The plugin writes the fourth and fifth support into the next two places at `0x25d15c8`, just before that list is made. The same effect counts up to five times. The Spirit Board's skill tree uses the places after the fourth, which our matches never have. **Seen on December 23, 2026,** in two 3v3s in a window: three CPUs held all five and the runner's checks were clean. The fourth (Autoheal) healed its fighter 23 times in one battle, and the fifth (Trade-Off Ability) gave its 30% at the start and again after a lost stock.
- **Supports that bring an item go first.** A Beam Sword in the fifth place never came. The runner now puts such supports in the first places, and then it came and its own team picked it up. A match refuses more than three. **Not settled:** a fighter with a Ray Gun, a Bunny Hood and a Beam Sword in the first three places got the first two only. Probably a fighter starts with one item in its hand.
- **No limit but the fighter's own places.** Ryan asked for no limit on December 23, 2026, as in Project Zomboid, where traits balance each other. Read from the game's code (13.0.5):
  - A fighter has 59 places (`+3e0`), and everything the game keeps for each place has room for 59. One is the primary's effect, so 58 supports fit.
  - `0x25d0be0` fills only the first four in our battles. The other 55 are for Adventure's skills: `0x65eae0` writes skill n into place n + 4, and it only runs in those modes (`0x14ec704`, `0x24944f8`).
  - Nothing in the game checks for a full list, because it only writes to fixed places. The plugin (`MOST`) and the runner (`MAX_SUPPORTS`) therefore stop at 58.
  - The same effect counts up to five times (`0x6f32a8` counts it, and its strength is looked up by that count). The runner refuses a sixth (`MAX_SAME`).
  - **Seen on December 23, 2026,** in a 3v3 in a window: stacks of 12 and 58 were held in full, and the match reached the victory screen. The fighter with 58 began at 120% (four Trade-Offs), got 50% back a frame later (Critical-Health Healing), and took 0.8 for each hit on average, where a fighter with the same stats and no extra trait took 2.7. Five Autoheals healed 9% each time, one healed 3%.
- **Seasons still allow three** (`MAX_SUPPORTS` in `apps/api/src/domain/spirits.ts`), until the extra ones have a price.
- **Several primaries: later.** Ryan wants to try it after the planned testing (December 23, 2026), so nothing is built. A fighter has one attack, one defense and one type, and nothing in the game combines two primaries. We would have to choose a rule ourselves, such as adding their attack and defense (the game stops at 10000), keep one type, and put the other primaries' effects in the free places.

## Which effects work in our matches

Checked on December 23, 2026, in the game's code, in 47 recorded trait matches and in two 3v3s in a window. The traits on offer have 157 effects, and every one was in at least one recorded match.

**Seen working.**
- An item at the start, 33 effects: Back Shield Equipped, Banana Gun Equipped, Beam Sword Equipped, Black Hole Equipped, Bob-omb Equipped, Bomber Equipped, Boomerang Equipped, Bunny Hood Equipped, Death's Scythe Equipped, Drill Equipped, Fairy Bottle Equipped, Fire Bar Equipped, Fire Flower Equipped, Franklin Badge Equipped, Freezie Equipped, Green Shell Equipped, Hothead Equipped, Killing Edge Equipped, Lip's Stick Equipped, Mr. Saturn Equipped, Ore Club Equipped, Rage Blaster Equipped, Ramblin' Evil Mushroom Equipped, Ray Gun Equipped, Rocket Belt Equipped, Screw Attack Equipped, Staff Equipped, Star Rod Equipped, Steel Diver Equipped, Super Launch Star Equipped, Super Leaf Equipped, Super Scope Equipped, Unira Equipped. The item came for all but two of the fighters that had one.
- Damage at the start: Trade-Off Ability ↑, Trade-Off Attacks ↑, Trade-Off Defense ↑, Trade-Off Speed ↑. 30% each, on top of the fighter's own, and it adds up.
- Healing: Great Autoheal (5% about every 5 seconds); Lifesteal (small amounts back, often); Critical-Health Healing (50% back, once); Critical Healing & Metal (30% back); Critical-Health Healing ↑ ↑ (100% back, once); KOs Heal Damage (20% back).

**Did nothing until the fix below, 21 "personal" effects** (some share their name with an ordinary effect in the next list, which is a different one)**:** Battering Items Power ↑, Electric Attack ↑, Electric Weakness, Fire Attack ↑, Fire Weakness, Fist & Foot Attack ↑, Fist Attack ↑, Foot Attack ↑, Jump ↑, Jump ↓, Magic Attack ↑, PSI Attack ↑, Shooting Items Power ↑, Speed ↑, Speed ↓, Strong Throw, Sword Attack ↑, Water Attack ↑, Water Weakness, Weight ↑, Weight ↓. With the three that still do nothing, 73 of the 147 main traits had a personal effect (69 of the 143 since the four that began with 30% left the list), and so do all six negative traits. Their attack, defense and type always worked.
- *Why.* The game keeps personal effects apart. It takes them from two places of their own on the fighter (`+3b0` and `+3c8`, from `+22c` and `+22a` of the player's block). We put them in the 59 places of ordinary effects, where the game's loop (`0x6f3624`) looks for strengths called `param_rate`. Theirs are called `param_rate_single`, so it skips them.
- *Seen.* A Mario with lower jumps jumped 17.5 and 36.3 high, exactly like one without. Start damage never came for five fighters.
- *The fix.* The mod hands each of them to the function the game uses for its own two (`0x77cc90`), every time the game works out a fighter's strengths (`on_strengths` in `spirits.rs`). 
- *Shown on December 23, 2026,* with mod 0f9731e6979b in a 3v3 in a window. The mod's `params` command reports the numbers a fighter plays with. Next to a plain Mario, every number read was exactly what `spirits.prc` says, applied once:
  - Jump ↓ ×0.9, as a main trait and as an extra. Speed ↓ as an extra ×0.9 on running and dashing.
  - Weight ↓ with the fire, water and electric weaknesses, four on one fighter: weight ×0.8, damage from each ×1.2. Weight ↓ also gives ×1.4 on walking and running and ×1.1 on jumps, so it may be no drawback at all.
  - Fist Attack ↑ ×1.1 as a main trait, and the ordinary one still ×1.1.
  - The other personal effects go the same way through the code, but were not read one by one.
  - Two matches in one launch, with the traits on other fighters in the second: every fighter had only its own match's numbers, and everybody began at 0%. Nothing is left over.
  - Not measured: a harder hit or a longer launch itself. The hits in those two matches are too different to compare.

**Still do nothing:** Bane of Darkness, Bane of Light, Initial Damage 30%. The game adds the damage only through the second of its own two places. The slayers are for fights against Galeem's or Dharkon's side; their strength would hold against everybody, so the mod leaves them out.

**In the game's loop, but not seen in a match by themselves, 63 effects:** Air Attack ↑, Air Defense ↑, Armor Knight, Assist Killer, Aura Attack ↑, Aura Resist ↑, Battering Items ↑, Braking Ability ↑, Critical-Health Attack ↑, Critical-Health Defense ↑, Critical-Health Stats ↑, Critical-Health Stats ↑ ↑, Dash Attack ↑, Down Special ↑, Easier Dodging, Easier Perfect Shield, Electric Attack ↑, Electric Resist ↑, Energy Shot Attack/Resistance ↑, Energy-Shot Attack ↑, Energy-Shot Resist ↑, Final Smash ↑, Fire & Explosion Attack ↑, Fire/Explosion Resist ↑, Fist Attack ↑, Floaty Jumps, Foot Attack ↑, Hyper Smash Attacks, Improved Escape, Instadrop, Jump ↑, Landing Lag ↓, Lightweight, Magic Attack ↑, Magic Resist ↑, Move Speed ↑, Neutral Special ↑, PSI Attack ↑, PSI Resist ↑, Physical Attack ↑, Running Start, Shield Damage ↑, Shield Durability ↑, Shooting Attack ↑, Shooting Items ↑, Side Special ↑, Slow Super Armor, Special-Move Power ↑, Stats ↑ ↑ after Eating, Strong Throw, Thrown Items ↑, Transformation Duration ↑, Undamaged Attack & Speed ↑, Undamaged Attack ↑, Undamaged Speed ↑, Up Special ↑, Water & Ice Attack ↑, Water/Freezing Resist ↑, Weapon Attack & Move Speed ↑, Weapon Attack & Move Speed ↑↑, Weapon Attack ↑, Weapon Resist ↑, Weight ↑ ↑.

**Not seen yet, and not looked up in the code, 27 effects:** Additional Midair Jump, Bury Immunity, Chance of Double Final Smash, Critical Hit ↑ ↑, Critical Immunity, Critical Super Giant, Double Final Smash, First-Strike Advantage, Giant, Giant Killer, Hammer Duration ↑, Healing Shield, Impact Run, Invincibility after Eating, Item Autograb, Item Gravitation, Made of Metal, Metal Killer, Metal and Giant, Mouthful of Curry, Mouthful of Curry ↑ ↑, Perfect-Shield Reflect, Super Armor, Swimmer, Team Power Up, Toss & Meteor, Unflinching Charged Smashes. The curry, metal and mushroom ones may work without an item being handed out: the recordings show none for many of their fighters.

### Numbers for the tips

Read on December 23, 2026, for the tips on the trait page, and kept for programs in `tools/runner/ultimate_effect_numbers.json`. They are for one copy. The sources are `spirits.prc` and `fighter/common/param/item.prc` (giant, metal, hammer), with 60 frames to a second.

**Checked in the recorded trait matches:**
- Lifesteal: 179 times it healed right after one hit of its own, typically 3.1% of the damage. The file says 3.
- Critical-Health Healing, both kinds: from 100.1% damage on, never below. Critical Healing & Metal: 32 times, from 80.0% on.
- Giant: 480 to 550 frames from the start of the match (15 fighters), and never again after a lost stock. Metal and Giant: 484 to 523 (7 fighters), so the ×2 in its settings doesn’t lengthen the giant part.
- Critical Super Giant: 659 to 760 frames, three times. A fourth was over after a second.
- Healing Shield: the usual heals of 0.5% and 0.6% fit 15% of a hit of 3 to 4%. The blocked hits themselves aren’t recorded.

The rest is from the file only.

| Effect | One copy | From |
|---|---|---|
| Battering Items Power ↑ | Items it swings do 10% more damage. | file |
| Chance of Double Final Smash | A second Final Smash 40% of the time. | file |
| Critical Fast Final Smash Meter ↑ ↑ | Badly hurt means at 80% damage or more. | file |
| Critical Healing & Metal | Badly hurt means at 80% damage or more. | file and battles |
| Critical Hit ↑ ↑ | 12% of its hits do 30% more damage. | file |
| Critical Immunity | At 100% damage or more: can't be hurt for 7 seconds. | file |
| Critical Super Giant | From 85% damage on: 2.4 times its size, for 11 to 13 seconds. | file and battles |
| Critical-Health Attack ↑ | Badly hurt means at 80% damage or more. | file |
| Critical-Health Healing | Badly hurt means at 100% damage or more. | file and battles |
| Critical-Health Healing ↑ ↑ | Badly hurt means at 100% damage or more. | file and battles |
| Critical-Health Stats ↑ | Badly hurt means at 80% damage or more. | file |
| Critical-Health Stats ↑ ↑ | Badly hurt means at 80% damage or more. | file |
| Electric Attack ↑ | Electric attacks do 10% more damage. | file |
| Fire Attack ↑ | Fire attacks do 10% more damage. | file |
| First-Strike Advantage | Lasts 5 seconds. | file |
| Fist & Foot Attack ↑ | Punches, elbows, kicks and knees do 20% more damage. | file |
| Foot Attack ↑ | Kicks and knees do 10% more damage. | file |
| Giant | 1.7 times its size for the first 8 to 9 seconds of the match. | file and battles |
| Giant Killer | 40% more damage to giant opponents. | file |
| Hammer Duration ↑ | Hammers last twice as long: 17 seconds instead of 9. | file |
| Healing Shield | Heals 15% of the damage its shield stops. | file |
| Impact Run | Running into somebody does 3% to 5% damage. | file |
| Invincibility after Eating | Can't be hurt for 4 seconds after eating. | file |
| Item Gravitation | Pulls items from up to 45 units away. | file |
| Jam FS Charge | Their meters fill 40% slower. | file |
| Jump ↑ | Jumps 10% higher. | file |
| Lifesteal | Heals 3% of the damage it does. | file and battles |
| Made of Metal | Metal for 13 seconds. | file |
| Magic Attack ↑ | Magic attacks do 10% more damage. | file |
| Metal Killer | 40% more damage to metal opponents. | file |
| Metal and Giant | Giant for the first 8 to 9 seconds of the match, 1.7 times its size. | file and battles |
| Mouthful of Curry ↑ ↑ | Lasts 22 seconds. | file |
| PSI Attack ↑ | PSI attacks do 10% more damage. | file |
| Running Start | Lasts 20 seconds. | file |
| Shooting Items Power ↑ | Shooting items do 10% more damage. | file |
| Speed ↑ | Runs and dashes 10% faster. | file |
| Stats ↑ ↑ after Eating | Lasts 7 seconds after eating. | file |
| Strong Throw | Throws, and hits while it holds somebody, do 10% more damage. | file |
| Sword Attack ↑ | Sword attacks do 10% more damage. | file |
| Toss & Meteor | Attacks that launch upward are 10% stronger. | file |
| Water Attack ↑ | Water attacks do 10% more damage. | file |
| Weight ↑ | Weighs 10% more, but is 20% slower on the ground and jumps 10% less high. | file |

**Still open:**
- Critical Immunity: Whether it comes once or each time.
- Impact Run: Its time of 30 frames, probably how long it has to run first, isn’t shown.
- Toss & Meteor: What the 10% is on, the damage or the launch, and what it does for meteors.
- Chance of Double Final Smash: A second number, 70, has no readable name.
- Critical Fast Final Smash Meter ↑ ↑: How much faster: ×50, ×5 and ×3, for strengths whose names can’t be read.
- Critical-Health Attack ↑: The file has a time of 20 seconds, for the stats below too (25 for ↑ ↑). That it wears off after that isn’t shown in a battle.
- Improved Escape: One strength, ×0.6, whose name can’t be read. The game’s tip says it is for grabs, being buried, shock, sleep, dizziness and ice. Whether that makes the time 40% shorter isn’t shown.
- Item Autograb: Not in the file.
- Made of Metal: Whether hits end the metal earlier: the item file has metal_cancel_damage 50, not worked out.
- Metal and Giant: The file has a time ×2. The giant part didn’t last longer than with Giant in seven matches, so it may count for the metal only. How long the metal lasts isn’t shown.
- Mouthful of Curry: Not in the file, and the item’s own time wasn’t found.
- Slow Super Armor: The same 132.
- Super Armor: The limit is 132 in the game’s own measure of a launch. What hit that is, is not worked out.
- Team Power Up: Not in the file.
- Unflinching Charged Smashes: The limit is 130 in the same measure.

### What each further copy adds

The game has its own number for one to five copies (`fighter/common/param/spirits.prc`). They match the battle: five Autoheals healed 9%, four Trade-Offs gave 120%. The fifth copy never adds anything, so four are the most worth having, and for some effects no copy after the first adds anything. Of an effect that changes many things, only the first three different strengths are here.

| Effect | What it changes | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Additional Midair Jump | more jumps | 1 | 2 | 3 | 4 | 4 |
| Air Attack ↑ | power attack air, throw attack power and 2 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Air Defense ↑ | defense | ×1.3 | ×1.38 | ×1.46 | ×1.5 | ×1.5 |
| Armor Knight | power attack 1, power attack 3 and 16 more | ×1.15 | ×1.25 | ×1.35 | ×1.4 | ×1.4 |
| Armor Knight | defense | ×1.8 | ×2.6 | ×3.4 | ×4.2 | ×4.2 |
| Armor Knight | walk accel mul, walk accel add and 15 more | ×0.7 | ×0.7 | ×0.7 | ×0.7 | ×0.7 |
| Assist Killer | attack power mul for assist | ×1.4 | ×1.45 | ×1.5 | ×1.55 | ×1.55 |
| Aura Attack ↑ | attack power mul attr aura | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Aura Resist ↑ | damage mul attack attr aura | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Battering Items ↑ | item attack power, item attack dash power | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Braking Ability ↑ | ground brake | ×2 | ×3 | ×4 | ×5 | ×5 |
| Critical Healing & Metal | % healed | 30% | 40% | 50% | 50% | 50% |
| Critical-Health Attack ↑ | power attack 1, power attack 3 and 16 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Critical-Health Defense ↑ | defense | ×1.3 | ×1.38 | ×1.46 | ×1.5 | ×1.5 |
| Critical-Health Healing | % healed | 50% | 75% | 100% | 125% | 125% |
| Critical-Health Healing ↑ ↑ | % healed | 100% | 150% | 150% | 150% | 150% |
| Critical-Health Stats ↑ | power attack 1, power attack 3 and 16 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Critical-Health Stats ↑ | defense | ×1.3 | ×1.38 | ×1.46 | ×1.5 | ×1.5 |
| Critical-Health Stats ↑ | walk accel mul, walk accel add and 14 more | ×1.3 | ×1.6 | ×1.9 | ×2.2 | ×2.2 |
| Critical-Health Stats ↑ ↑ | power attack 1, power attack 3 and 16 more | ×1.18 | ×1.26 | ×1.3 | ×1.34 | ×1.34 |
| Critical-Health Stats ↑ ↑ | defense | ×1.38 | ×1.46 | ×1.5 | ×1.53 | ×1.53 |
| Critical-Health Stats ↑ ↑ | walk accel mul, walk accel add and 14 more | ×1.4 | ×1.8 | ×2.2 | ×2.6 | ×2.6 |
| Dash Attack ↑ | dash speed | ×1.2 | ×1.4 | ×1.6 | ×1.8 | ×1.8 |
| Dash Attack ↑ | power attack dash, item attack dash power | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Dash Attack ↑ | run accel mul, run accel add and 1 more | ×1.1 | ×1.2 | ×1.3 | ×1.4 | ×1.4 |
| Down Special ↑ | power special lw | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Easier Dodging | escape invincible frame, escape air slide distance mul | ×1.2 | ×1.4 | ×1.6 | ×1.8 | ×1.8 |
| Easier Perfect Shield | just shield check frame | ×1.4 | ×1.6 | ×1.8 | ×2 | ×2 |
| Electric Attack ↑ | attack power mul attr elec | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Electric Resist ↑ | damage mul attack attr elec | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Energy Shot Attack/Resistance ↑ | attack power mul region energy | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Energy Shot Attack/Resistance ↑ | damage mul attack region energy | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Energy-Shot Attack ↑ | attack power mul region energy | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Energy-Shot Resist ↑ | damage mul attack region energy | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Final Smash ↑ | power final | ×1.5 | ×1.5 | ×1.5 | ×1.5 | ×1.5 |
| Fire & Explosion Attack ↑ | attack power mul attr fire, attack power mul attr purple | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Fire/Explosion Resist ↑ | damage mul attack attr fire, damage mul attack attr purple | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Fist Attack ↑ | attack power mul region punch, attack power mul region elbow | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Floaty Jumps | air accel y, dive speed y | ×0.8 | ×0.8 | ×0.8 | ×0.8 | ×0.8 |
| Floaty Jumps | air speed y stable | ×0.65 | ×0.6 | ×0.55 | ×0.5 | ×0.5 |
| Floaty Jumps | air brake y | ×0.9 | ×0.9 | ×0.9 | ×0.9 | ×0.9 |
| Foot Attack ↑ | attack power mul region kick, attack power mul region knee | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Great Autoheal | % healed | 5% | 5% | 5% | 5% | 5% |
| Hyper Smash Attacks | attack 4 hold frame | ×1.2 | ×1.35 | ×1.5 | ×1.6 | ×1.6 |
| Hyper Smash Attacks | power attack 4 | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Improved Escape | 0x1583f01775 | ×0.6 | ×0.4 | ×0.2 | ×0.1 | ×0.1 |
| Instadrop | dive speed y | ×3 | ×3 | ×3 | ×3 | ×3 |
| Jump ↑ | jump y | ×1.4 | ×1.8 | ×2.2 | ×2.6 | ×2.6 |
| Jump ↑ | jump initial speed y, mini jump speed y | ×1.2 | ×1.4 | ×1.6 | ×1.8 | ×1.8 |
| Jump ↑ | tread jump speed y, tread mini jump speed y | ×1.1 | ×1.2 | ×1.3 | ×1.4 | ×1.4 |
| KOs Heal Damage | % healed | 20% | 30% | 40% | 50% | 50% |
| Landing Lag ↓ | landing attack air frame n, landing attack air frame f and 6 more | ×0.7 | ×0.6 | ×0.5 | ×0.4 | ×0.4 |
| Lightweight | weight, jostle weight | ×0.9 | ×0.8 | ×0.7 | ×0.6 | ×0.6 |
| Lightweight | walk accel mul, walk accel add and 18 more | ×1.3 | ×1.6 | ×1.9 | ×2.2 | ×2.2 |
| Lightweight | tread jump speed y, tread mini jump speed y | ×1.15 | ×1.3 | ×1.45 | ×1.6 | ×1.6 |
| Magic Attack ↑ | attack power mul region magic | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Magic Resist ↑ | damage mul attack region magic | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Move Speed ↑ | walk accel mul, walk accel add and 15 more | ×1.2 | ×1.4 | ×1.6 | ×1.8 | ×1.8 |
| Neutral Special ↑ | power special n | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| PSI Attack ↑ | attack power mul region psi | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| PSI Resist ↑ | damage mul attack region psi | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Physical Attack ↑ | attack power mul region head, attack power mul region body and 8 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Running Start | power attack 1, power attack 3 and 16 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Running Start | defense | ×1.3 | ×1.38 | ×1.46 | ×1.5 | ×1.5 |
| Running Start | walk accel mul, walk accel add and 14 more | ×1.3 | ×1.4 | ×1.5 | ×1.6 | ×1.6 |
| Shield Damage ↑ | sub shield mul | ×1.3 | ×1.45 | ×1.55 | ×1.6 | ×1.6 |
| Shield Durability ↑ | shield max mul | ×1.4 | ×1.7 | ×1.9 | ×2 | ×2 |
| Shield Durability ↑ | shield recovery | ×1.5 | ×1.5 | ×1.5 | ×1.5 | ×1.5 |
| Shooting Attack ↑ | power shoot, item shoot power | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Shooting Items ↑ | item shoot power | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Shooting Items ↑ | item shoot bullet | ×1.2 | ×1.2 | ×1.2 | ×1.2 | ×1.2 |
| Side Special ↑ | power special s | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Slow Super Armor | walk accel mul, walk accel add and 14 more | ×0.3 | ×0.4 | ×0.5 | ×0.6 | ×0.6 |
| Slow Super Armor | jump y, jump speed y and 10 more | ×0.5 | ×0.6 | ×0.7 | ×0.85 | ×0.85 |
| Slow Super Armor | fly speed y mul | ×0.8 | ×0.85 | ×0.9 | ×0.95 | ×0.95 |
| Special-Move Power ↑ | power special n, power special hi and 2 more | ×1.05 | ×1.13 | ×1.17 | ×1.2 | ×1.2 |
| Stats ↑ ↑ after Eating | power attack 1, power attack 3 and 16 more | ×1.18 | ×1.26 | ×1.3 | ×1.34 | ×1.34 |
| Stats ↑ ↑ after Eating | defense | ×1.38 | ×1.46 | ×1.5 | ×1.53 | ×1.53 |
| Stats ↑ ↑ after Eating | walk accel mul, walk accel add and 14 more | ×1.35 | ×1.5 | ×1.65 | ×1.8 | ×1.8 |
| Strong Throw | throw attack power, catch attack power | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Thrown Items ↑ | throw item power mul | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Thrown Items ↑ | throw item speed mul, item throw power speed mul | ×1.3 | ×1.3 | ×1.3 | ×1.3 | ×1.3 |
| Trade-Off Ability ↑ | power attack 1, power attack 3 and 16 more | ×1.18 | ×1.29 | ×1.36 | ×1.41 | ×1.41 |
| Trade-Off Ability ↑ | defense, walk accel mul and 15 more | ×1.2 | ×1.4 | ×1.6 | ×1.8 | ×1.8 |
| Trade-Off Ability ↑ | % at the start | 30% | 60% | 90% | 120% | 120% |
| Trade-Off Attacks ↑ | power attack 1, power attack 3 and 16 more | ×1.23 | ×1.34 | ×1.41 | ×1.46 | ×1.46 |
| Trade-Off Attacks ↑ | % at the start | 30% | 60% | 90% | 120% | 120% |
| Trade-Off Defense ↑ | defense | ×1.4 | ×1.7 | ×2 | ×2.2 | ×2.2 |
| Trade-Off Defense ↑ | % at the start | 30% | 60% | 90% | 120% | 120% |
| Trade-Off Speed ↑ | walk accel mul, walk accel add and 15 more | ×1.4 | ×1.8 | ×2.2 | ×2.6 | ×2.6 |
| Trade-Off Speed ↑ | % at the start | 30% | 60% | 90% | 120% | 120% |
| Transformation Duration ↑ | item state frame, item equipment frame | ×1.5 | ×1.8 | ×2 | ×2.2 | ×2.2 |
| Undamaged Attack & Speed ↑ | power attack 1, power attack 3 and 16 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Undamaged Attack & Speed ↑ | walk accel mul, walk accel add and 15 more | ×1.3 | ×1.6 | ×1.9 | ×2.2 | ×2.2 |
| Undamaged Attack ↑ | power attack 1, power attack 3 and 16 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Undamaged Speed ↑ | walk accel mul, walk accel add and 15 more | ×1.5 | ×2 | ×2.5 | ×3 | ×3 |
| Up Special ↑ | power special hi | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Water & Ice Attack ↑ | attack power mul attr water, attack power mul attr ice | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Water/Freezing Resist ↑ | damage mul attack attr water, damage mul attack attr ice | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Weapon Attack & Move Speed ↑ | attack power mul region object, attack power mul region sword and 6 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Weapon Attack & Move Speed ↑ | walk accel mul, walk accel add and 15 more | ×1.1 | ×1.2 | ×1.3 | ×1.4 | ×1.4 |
| Weapon Attack & Move Speed ↑↑ | attack power mul region object, attack power mul region sword and 6 more | ×1.2 | ×1.28 | ×1.36 | ×1.4 | ×1.4 |
| Weapon Attack & Move Speed ↑↑ | walk accel mul, walk accel add and 15 more | ×1.28 | ×1.36 | ×1.4 | ×1.44 | ×1.44 |
| Weapon Attack ↑ | attack power mul region object, attack power mul region sword and 6 more | ×1.1 | ×1.18 | ×1.26 | ×1.3 | ×1.3 |
| Weapon Resist ↑ | damage mul attack region object, damage mul attack region sword and 6 more | ×0.6 | ×0.55 | ×0.5 | ×0.5 | ×0.5 |
| Weight ↑ ↑ | weight, jostle weight | ×1.2 | ×1.2 | ×1.2 | ×1.2 | ×1.2 |
| Weight ↑ ↑ | walk accel mul, walk accel add and 14 more | ×0.6 | ×0.6 | ×0.6 | ×0.6 | ×0.6 |
| Weight ↑ ↑ | jump y, jump initial speed y and 9 more | ×0.8 | ×0.8 | ×0.8 | ×0.8 | ×0.8 |

## Downsides that are possible

| Downside | How |
|---|---|
| Starting percent | The plugin gives it at the start of every stock. It is not counted as damage taken. **Seen in a 3v3 battle:** 50% and 80% came back after every lost stock, also on a stock taken from a teammate |
| Lower CPU level | Already a setting for each fighter |
| Slower, lighter, lower jump | The game's own effects: speed x0.9; jump x0.9; weight x0.8, which also makes the fighter faster on the ground (x1.4) |
| Weak to fire | The game's own effect: x1.2 damage from fire. Water and electricity have one too |
| Items hit less hard | The game's own effect: x0.9 |
| One stock fewer | A fighter's `stocks` setting. The plugin lowers the count in the player's block before the fighter is created. **Seen:** a fighter began with 2 of 3 and kept its costume |

## Items from spirits

Some spirits give an item at the start. A match refuses such a spirit unless the season has that item: `season_items` in the match settings, or the match's own `items` when that is left out. The plugin marks the item given, so only that fighter's team can pick it up.

The item also comes when it is switched off for the match. **Seen on December 23, 2026,** in a 3v3 in a window with every item off: the Beam Sword came as the battle loaded, its fighter's team picked it up 4 times and the other team was refused twice. Nothing else was wrong in the runner's checks.

## Spirits on offer

Ryan wants no two spirits that do the same thing (December 22, 2026). The catalog keeps all 1,291, so an old number still reads, and `"offered": true` marks the 241 to choose from. It was 267 until 26 extra traits went into others on December 23, 2026 (Bundles, below).

- **Supports, 98, and five bundles: 103 positive extra traits.** Until December 23, 2026 there were 124: one for each effect that can work in our matches. In a battle the game gets only the effect, so which character gives it changes nothing. Each pick is the best known character that fits. Any of them can be swapped for another with the same effect.
- **Primaries, 143.** Of those with the same type and effect, only the one with the highest attack plus defense at level 99. An effect that can never work in our matches counts as no effect.
- **Slots mean nothing here** (Ryan, December 23, 2026: "room means nothing in fantasy smash. They just have negatives."). Any extra traits go with any main trait, and negative traits pay for the good ones. The list had 251 primaries while slots counted. The 95 that differed only in strength left it; 45 of them beat the one kept in attack or in defense alone.
- **Two strengths of one effect count as the same.** That took 9 more primaries and 8 supports off the list, such as Autoheal beside Great Autoheal and ↑ beside ↑ ↑. Of the supports the stronger effect stayed. Of the primaries the higher attack plus defense stayed, even where the other has the stronger effect: Calm Mage, Quiet Slugger and Steady Jumper.
- **Bane of Darkness and Bane of Light can't work either** (December 23, 2026). The game's code gives their bonus only against Galeem's or Dharkon's side. Lone Lamplighter and Lone Candle Snuffer have the highest attack plus defense of the neutral primaries, so they stay on offer, and the site shows them without an effect.
- **"Initial Damage 30%" does nothing** (December 23, 2026). None of the four recorded fighters with it got any percent from it. Three of them had been dealt a starting percent. The fourth had none and no Trade-Off: it began at 0% and came back at 0% on all three later stocks, while a Trade-Off gave another fighter its 30% in the same battle (round 4, match 31). A battle on December 23 showed it a fifth time, with Friendly Casualty (1104). Why is not known. Its text was untrue and nothing was left but a weaker Purist, so its four main traits left the list: Careful, Playful, Eager and Friendly Casualty (287, 505, 570, 1104; 570 was never played).
- **Whoever has one of those four** has the Purist of the same type instead, at the same level (`nowIs` in `spirits.ts`). It happens as a copy is read: the database keeps the old number, and levels go on by the old trait's steps. A plan that asked for a new one gets the Purist. Matches that locked keep what they were played with.
- **What left the list** keeps its trait name, for a season that has one.

### Trait names

People never see the word spirit, primary or support, or a spirit character's name (Ryan, December 23, 2026). On screen a spirit is a **trait** with a name we made up: a primary is a main trait, a support an extra trait. The names are `trait` in the catalog, one for each of the 271, and no two are the same. The tables below have them all.

- **Extra traits** are named after their effect, one by one.
- **Main traits** are two words. The first gives the type, and each type has four words for it. The second gives the effect, and Purist has none that works.

| Type | First word |
|---|---|
| Neutral | Lone, Quiet, Calm, Friendly |
| Attack | Savage, Fierce, Bold, Eager |
| Shield | Ironclad, Stubborn, Steady, Careful |
| Grab | Ruthless, Grabby, Crafty, Playful |

Which of the four a trait has means nothing. It once told the slots, and nobody's trait was renamed when those went.

Downsides are negative traits in the same list. They and every trait's price in points are in `apps/api/src/domain/traitPoints.json`, with placeholder prices until the trait tests have measured them (docs/manager-mode.md, Points).

### Bundles

Ryan approved fewer positive extra traits on December 23, 2026 ("Yes, they all look good if they're possible"). Main traits stayed as they are. Every claim was checked in the game's own `spirits.prc`.

| ID | Trait | What a fighter with it holds | In a battle | Test points |
|---|---|---|---|---|
| 11001 | Walking Weather | Plays With Fire (448), Cold Front (157), Live Wire (295) | x1.1 damage with fire, water, ice and electricity | 3 |
| 11002 | Weatherproof | Fireproof (197), Waterproof (102), Well Grounded (432) | x0.6 damage taken from them | 4 |
| 11003 | Weird Powers | Spellcaster (118), Mind Over Matter (434), Strong Aura (626) | x1.1 damage with magic, PSI and aura | 3 |
| 11004 | Total Skeptic | Magic Skeptic (317), Closed Mind (473), Auraproof (623) | x0.6 damage taken from them | 4 |
| 11005 | Something Special | Plainly Special (85), Side Hustle (720), Up and Coming (777), Down to Business (732) | x1.1 on all four special moves. The game's own one for all four (465) is x1.05 | 4 |

- **No change to the mod.** The match PC gets the game's separate effects. Each part strengthens something else, so they add up. A bundle takes three or four of a fighter's 59 places. The API counts them that way, and refuses a match over the limit.
- **Into a stronger trait that covers all of it:** High Energy (757) and Energy Absorber (755) into Energy Expert, which has the same numbers. Heavy Hands (945) and Strong Kick (154) into All Muscle, whose ten kinds of hit are head, body, hip, punch, elbow, kick, knee, spin, bite and tail. Cornered Animal (553) and Hard to Finish (424) into Great in a Crisis, Weapon Expert (133) into Quicker Blade, Hits Harder Unhurt (491) into Perfect Start.
- **Gone:** Never Sinks (452), the only one that depended on the stage.
- **Seasons already running keep the old 26 and have no bundles.** `before` in `traitPoints.json` lists them, and migration 048 marks the Ultimate manager seasons whose draft had begun (`oldTraits`). The numbers below keep their names for that.

### Supports

| ID | Trait | Spirit | Effect |
|---|---|---|---|
| 485 | Spare Jump | Ho-Oh | Additional Midair Jump |
| 456 | Sky Fighter | Gyarados | Air Attack ↑ |
| 27 | Safe Up High | Baby Peach | Air Defense ↑ |
| 330 | Walking Fortress | Halberd | Armor Knight |
| 967 | Helper Hater | Pyra | Assist Killer |
| 626 | Strong Aura | Merric | Aura Attack ↑ |
| 623 | Auraproof | Wrys | Aura Resist ↑ |
| 404 | Got My Own Back | General Pepper | Back Shield Equipped |
| 143 | Armed and Fruity | Swanky Kong | Banana Gun Equipped |
| 117 | Big Swinger | Flies & Hand | Battering Items ↑ |
| 358 | Glow Stick | Susie | Beam Sword Equipped |
| 849 | Pocket Black Hole | Blathers | Black Hole Equipped |
| 50 | Short Fuse | Bob-omb | Bob-omb Equipped |
| 370 | Big Red Button | Bomber | Bomber Equipped |
| 199 | Comes Right Back | Zora | Boomerang Equipped |
| 856 | Good Brakes | Frillard | Braking Ability ↑ |
| 214 | All Ears | Postman | Bunny Hood Equipped |
| 122 | Unburiable | Polterpup | Bury Immunity |
| 1465 | Metal Comeback | Pneuma | Critical Healing & Metal |
| 968 | Luckier Hitter | Mythra | Critical Hit ↑ ↑ |
| 582 | Not Dead Yet | Hinawa | Critical Immunity |
| 1420 | Grows When Hurt | Max Brass | Critical Super Giant |
| 553 | Cornered Animal | Pyukumuku | Critical-Health Attack ↑ |
| 424 | Hard to Finish | Metapod | Critical-Health Defense ↑ |
| 1388 | Back From the Brink | Sothis | Critical-Health Healing ↑ ↑ |
| 250 | Great in a Crisis | Aryll | Critical-Health Stats ↑ ↑ |
| 82 | Running Tackle | Barrel Train | Dash Attack ↑ |
| 555 | Grim Gardener | Mimikyu | Death's Scythe Equipped |
| 1028 | Guaranteed Encore | Judd | Double Final Smash |
| 732 | Down to Business | Mona | Down Special ↑ |
| 349 | Power Tools | Moley | Drill Equipped |
| 846 | Hard to Pin Down | Kapp'n | Easier Dodging |
| 192 | Perfect Timing | Saria | Easier Perfect Shield |
| 295 | Live Wire | Gandrayda | Electric Attack ↑ |
| 432 | Well Grounded | Dugtrio | Electric Resist ↑ |
| 120 | Energy Expert | Professor Elvin Gadd | Energy Shot Attack/Resistance ↑ |
| 757 | High Energy | Rosemary | Energy-Shot Attack ↑ |
| 755 | Energy Absorber | Mei Ling | Energy-Shot Resist ↑ |
| 76 | Bottled Health | Sprixie Princesses | Fairy Bottle Equipped |
| 1449 | Grand Finale | Bahamut ZERO | Final Smash ↑ |
| 448 | Plays With Fire | Weezing | Fire & Explosion Attack ↑ |
| 83 | Fire Twirler | Bloom Coach | Fire Bar Equipped |
| 19 | Hot Bouquet | Fire Flower | Fire Flower Equipped |
| 197 | Fireproof | Goron | Fire/Explosion Resist ↑ |
| 20 | Strikes First | Super Star | First-Strike Advantage |
| 945 | Heavy Hands | Piston Hondo | Fist Attack ↑ |
| 186 | Light as a Feather | Cucco | Floaty Jumps |
| 154 | Strong Kick | Winky | Foot Attack ↑ |
| 350 | Bulletproof | Dark Mind | Franklin Badge Equipped |
| 114 | Cold Hands | Freezie | Freezie Equipped |
| 210 | Growth Spurt | Moon | Giant |
| 331 | Giant Slayer | Dragoon | Giant Killer |
| 486 | Miracle Healer | Celebi | Great Autoheal |
| 37 | Shell Collector | Koopa Troopa | Green Shell Equipped |
| 79 | Soothing Shield | Pauline | Healing Shield |
| 58 | Hot Potato | Hothead | Hothead Equipped |
| 520 | Overcharged | Victini | Hyper Smash Attacks |
| 470 | Living Bulldozer | Marill | Impact Run |
| 774 | Escape Artist | Cardboard Box | Improved Escape |
| 219 | Drops Like a Rock | Moosh | Instadrop |
| 313 | Full and Fearless | Super Happy Tree | Invincibility after Eating |
| 1306 | Sticky Fingers | Phantom Thieves of Hearts | Item Autograb |
| 64 | Magnetic | Nabbit | Item Gravitation |
| 75 | Springy Legs | Starship Mario | Jump ↑ |
| 277 | Feeds on Victory | Metroid | KOs Heal Damage |
| 235 | Sharp Edge | Ravio | Killing Edge Equipped |
| 425 | Soft Landing | Pidgey | Landing Lag ↓ |
| 22 | Fast but Frail | Boo Mario | Lightweight |
| 60 | Flower Planter | Wiggler | Lip's Stick Equipped |
| 385 | Heavy Metal | Slippy Toad | Made of Metal |
| 118 | Spellcaster | Wanda | Magic Attack ↑ |
| 317 | Magic Skeptic | Hongo | Magic Resist ↑ |
| 391 | Can Opener | Great Fox | Metal Killer |
| 1438 | Extra Spicy Breath | Ender Dragon | Mouthful of Curry ↑ ↑ |
| 1123 | Quick Feet | Excitebike | Move Speed ↑ |
| 743 | Odd Little Friend | Pyoro | Mr. Saturn Equipped |
| 85 | Plainly Special | B Dasher | Neutral Special ↑ |
| 860 | Really Big Club | Cyrus & Reese | Ore Club Equipped |
| 434 | Mind Over Matter | Psyduck | PSI Attack ↑ |
| 473 | Closed Mind | Unown | PSI Resist ↑ |
| 488 | Return to Sender | Gardevoir | Perfect-Shield Reflect |
| 23 | All Muscle | Rock Mario | Physical Attack ↑ |
| 768 | Anger Issues | Strangelove | Rage Blaster Equipped |
| 34 | Mushroom Picker | Toadsworth | Ramblin' Evil Mushroom Equipped |
| 393 | Retro Gunner | Walker | Ray Gun Equipped |
| 168 | Frequent Flyer | Kalypso | Rocket Belt Equipped |
| 515 | Early Bird | Manaphy | Running Start |
| 428 | Spin Doctor | Sandshrew | Screw Attack Equipped |
| 577 | Shield Wrecker | Mr. Saturn | Shield Damage ↑ |
| 943 | Sturdy Shield | King Hippo | Shield Durability ↑ |
| 396 | Sharpshooter | Pigma Dengar | Shooting Attack ↑ |
| 388 | Trigger Happy | ROB 64 | Shooting Items ↑ |
| 720 | Side Hustle | Reaper & Reapette | Side Special ↑ |
| 511 | Slow and Steady | Regigigas | Slow Super Armor |
| 465 | Something Special | Mew | Special-Move Power ↑ |
| 707 | Long Shot | Centurion | Staff Equipped |
| 128 | Star Swinger | MC Ballyhoo & Big Top | Star Rod Equipped |
| 378 | Eats for Two | Chef Kawasaki | Stats ↑ ↑ after Eating |
| 895 | Pocket Submarine | Dive Man | Steel Diver Equipped |
| 78 | Strong Arm | Cappy | Strong Throw |
| 24 | Unshakable | Gold Mario | Super Armor |
| 71 | Personal Launch Pad | Luma | Super Launch Star Equipped |
| 338 | Leaf Glider | ChuChu | Super Leaf Equipped |
| 392 | Shoulder Cannon | Landmaster | Super Scope Equipped |
| 452 | Never Sinks | Goldeen | Swimmer |
| 1328 | Team Player | Hero's Comrades | Team Power Up |
| 433 | Good Arm | Meowth | Thrown Items ↑ |
| 333 | Ups and Downs | Kine | Toss & Meteor |
| 209 | No Pain, No Gain | Majora's Mask | Trade-Off Ability ↑ |
| 458 | Bruised and Angry | Ditto | Trade-Off Attacks ↑ |
| 144 | Scar Tissue | Wrinkly Kong | Trade-Off Defense ↑ |
| 113 | Running on Pain | Sidestepper | Trade-Off Speed ↑ |
| 471 | Stays Changed | Sudowoodo | Transformation Duration ↑ |
| 196 | Perfect Start | Epona | Undamaged Attack & Speed ↑ |
| 491 | Hits Harder Unhurt | Milotic | Undamaged Attack ↑ |
| 87 | Fresh Legs | Standard Bike | Undamaged Speed ↑ |
| 648 | Never Flinches | Hector (Fire Emblem) | Unflinching Charged Smashes |
| 337 | Spiky Pet | Pitch | Unira Equipped |
| 777 | Up and Coming | Tails | Up Special ↑ |
| 157 | Cold Front | Ellie | Water & Ice Attack ↑ |
| 102 | Waterproof | Huey | Water/Freezing Resist ↑ |
| 1507 | Quicker Blade | Roxas | Weapon Attack & Move Speed ↑↑ |
| 133 | Weapon Expert | Luigi (Mario Tennis Aces) | Weapon Attack ↑ |
| 52 | Cutproof | Thwomp | Weapon Resist ↑ |

### Primaries

| ID | Trait | Spirit | Type | Effect | Attack + defense at 99 |
|---|---|---|---|---|---|
| 1105 | Lone Lamplighter | Galeem | Neutral | Bane of Darkness | 6200 + 6200 |
| 1106 | Lone Candle Snuffer | Dharkon | Neutral | Bane of Light | 6200 + 6200 |
| 1464 | Quiet Slugger | Malos | Neutral | Battering Items Power ↑ | 7900 + 2704 |
| 882 | Quiet Plodder | Yellow Devil | Neutral | Speed ↓ | 3704 + 6879 |
| 301 | Calm Purist | Baby Bowser | Neutral | - | 4542 + 6020 |
| 1342 | Calm Colossus | The Mighty Jinjonator | Neutral | Giant | 6699 + 2541 |
| 387 | Calm Mage | Krystal | Neutral | Magic Attack ↑ | 4778 + 5281 |
| 1463 | Calm Sprinter | Jin | Neutral | Speed ↑ | 6016 + 3311 |
| 1215 | Calm Stoic | Dr. Kawashima (Concentration Training) | Neutral | Unflinching Charged Smashes | 5125 + 5125 |
| 1434 | Calm Sugar Cube | Enderman | Neutral | Water Weakness | 5548 + 3856 |
| 191 | Calm Heavyweight | Ganon | Neutral | Weight ↑ | 5301 + 3534 |
| 638 | Friendly Turtle | Alm & Celica | Neutral | Back Shield Equipped | 4413 + 3836 |
| 742 | Friendly Underdog | 5-Volt (Angry) | Neutral | Critical-Health Attack ↑ | 5216 + 3477 |
| 106 | Friendly Electrician | Fawful | Neutral | Electric Attack ↑ | 3185 + 2606 |
| 1487 | Friendly Firestarter | Razewing Ratha | Neutral | Fire Attack ↑ | 5963 + 2616 |
| 165 | Friendly Tinderbox | Tiki Tak Tribe | Neutral | Fire Weakness | 1571 + 3191 |
| 631 | Friendly Firefighter | Tiki (Naga's Voice) | Neutral | Fire/Explosion Resist ↑ | 4421 + 3843 |
| 300 | Friendly Quick Draw | Baby Mario (Superstar Mario) | Neutral | First-Strike Advantage | 5190 + 4888 |
| 1287 | Friendly Puncher | Spring Man | Neutral | Fist Attack ↑ | 6187 + 2062 |
| 49 | Friendly Floater | King Boo | Neutral | Floaty Jumps | 3020 + 3338 |
| 35 | Friendly Kicker | Waluigi | Neutral | Foot Attack ↑ | 5362 + 2887 |
| 1076 | Friendly Giant Toppler | Soma Cruz | Neutral | Giant Killer | 6275 + 4734 |
| 127 | Friendly Carpenter | Mini Mario & Hammers | Neutral | Hammer Duration ↑ | 4789 + 3468 |
| 829 | Friendly Magnet | Tom Nook (Nookington's) | Neutral | Item Gravitation | 2157 + 5546 |
| 953 | Friendly Jumper | Mecha-Fiora | Neutral | Jump ↑ | 4404 + 5171 |
| 1044 | Friendly Tin Can | Octobot King | Neutral | Made of Metal | 4144 + 4963 |
| 1100 | Friendly Mind Reader | Tabuu | Neutral | PSI Attack ↑ | 5883 + 3683 |
| 832 | Friendly Fast Starter | K.K. Slider | Neutral | Running Start | 3903 + 4676 |
| 513 | Friendly Wrecker | Giratina (Origin Forme) | Neutral | Shield Damage ↑ | 5736 + 4789 |
| 917 | Friendly Crack Shot | Star Force Mega Man | Neutral | Shooting Items ↑ | 4663 + 4053 |
| 178 | Friendly Fencer | Link (The Legend of Zelda) | Neutral | Sword Attack ↑ | 4802 + 4707 |
| 234 | Friendly Duelist | Link (A Link Between Worlds) | Neutral | Weapon Attack ↑ | 4347 + 3933 |
| 1181 | Friendly Featherweight | Starfy | Neutral | Weight ↓ | 4908 + 4016 |
| 994 | Savage Purist | Akuma | Attack | - | 7941 + 5294 |
| 1510 | Fierce Slugger | Terra | Attack | Battering Items Power ↑ | 4992 + 2515 |
| 151 | Fierce Lightning Rod | Enguarde | Attack | Electric Weakness | 4306 + 3315 |
| 1452 | Fierce Firestarter | Ifrit | Attack | Fire Attack ↑ | 5890 + 3534 |
| 487 | Fierce Kicker | Blaziken | Attack | Foot Attack ↑ | 4097 + 2789 |
| 56 | Fierce Overcharger | Boom Boom & Pom Pom | Attack | Hyper Smash Attacks | 3877 + 4552 |
| 960 | Fierce Statue | Metal Face | Attack | Metal and Giant | 5882 + 4529 |
| 1335 | Fierce Bruiser | Great Sabrecat | Attack | Physical Attack ↑ | 5939 + 3877 |
| 66 | Fierce Wrestler | King Bob-omb | Attack | Strong Throw | 3590 + 3248 |
| 208 | Fierce Fencer | Fierce Deity Link | Attack | Sword Attack ↑ | 7252 + 3258 |
| 665 | Bold Tank | Black Knight | Attack | Armor Knight | 5820 + 4667 |
| 646 | Bold High Roller | Lyn (Blade Lord) | Attack | Critical Hit ↑ ↑ | 6005 + 4530 |
| 1011 | Bold Dodger | Cutie J | Attack | Easier Dodging | 6166 + 5467 |
| 242 | Bold Electrician | Urbosa | Attack | Electric Attack ↑ | 4046 + 2586 |
| 476 | Bold Tinderbox | Scizor | Attack | Fire Weakness | 4504 + 3195 |
| 499 | Bold Firefighter | Primal Groudon | Attack | Fire/Explosion Resist ↑ | 5367 + 4391 |
| 1476 | Bold Kickboxer | Heihachi Mishima | Attack | Fist & Foot Attack ↑ | 6009 + 4090 |
| 711 | Bold Colossus | Medusa (Kid Icarus: Uprising) | Attack | Giant | 6066 + 4963 |
| 679 | Bold Jumper | Hinoka | Attack | Jump ↑ | 4649 + 3366 |
| 286 | Bold Vampire | Nightmare | Attack | Lifesteal | 3857 + 4437 |
| 684 | Bold Mage | Leo | Attack | Magic Attack ↑ | 4005 + 3624 |
| 96 | Bold Fire-Breather | Paper Bowser (Paper Mario: Sticker Star) | Attack | Mouthful of Curry | 5768 + 4719 |
| 585 | Bold Mind Reader | Kumatora | Attack | PSI Attack ↑ | 3500 + 2535 |
| 813 | Bold Plodder | Burrowing Snagret | Attack | Speed ↓ | 4687 + 3913 |
| 789 | Bold Perfectionist | Super Shadow | Attack | Undamaged Attack & Speed ↑ | 5922 + 5147 |
| 100 | Bold Sugar Cube | Mr. L | Attack | Water Weakness | 4210 + 3176 |
| 908 | Bold Skirmisher | Zero (Z-Saber) | Attack | Weapon Attack & Move Speed ↑ | 6118 + 4340 |
| 291 | Bold Heavyweight | Omega Ridley | Attack | Weight ↑ | 5778 + 4271 |
| 987 | Bold Featherweight | Vega | Attack | Weight ↓ | 3770 + 4337 |
| 1013 | Eager Underdog | Rodin, the Infinite One | Attack | Critical-Health Attack ↑ | 6262 + 4263 |
| 352 | Eager Demolitionist | Dark Daroach | Attack | Fire & Explosion Attack ↑ | 5763 + 4715 |
| 1294 | Eager Puncher | Akira | Attack | Fist Attack ↑ | 5245 + 4292 |
| 221 | Eager Steamroller | Beast Ganon | Attack | Impact Run | 6484 + 3974 |
| 594 | Eager Sprinter | Samurai Goroh | Attack | Speed ↑ | 6656 + 2852 |
| 249 | Eager Shapeshifter | King of Hyrule | Attack | Transformation Duration ↑ | 4803 + 3930 |
| 229 | Ironclad Plodder | The Imprisoned | Shield | Speed ↓ | 5413 + 3248 |
| 354 | Ironclad Fencer | Galacta Knight | Shield | Sword Attack ↑ | 6673 + 5459 |
| 1310 | Stubborn Slugger | Ryuji Sakamoto | Shield | Battering Items Power ↑ | 5153 + 2054 |
| 556 | Stubborn Electrician | Tapu Koko | Shield | Electric Attack ↑ | 4324 + 3758 |
| 63 | Stubborn Firestarter | Dry Bowser | Shield | Fire Attack ↑ | 4579 + 6455 |
| 339 | Stubborn Tinderbox | Whispy Woods | Shield | Fire Weakness | 3565 + 5461 |
| 279 | Stubborn Colossus | Mother Brain (2nd Form) | Shield | Giant | 5302 + 5197 |
| 535 | Stubborn Overcharger | Keldeo (Resolute Form) | Shield | Hyper Smash Attacks | 5727 + 5182 |
| 875 | Stubborn Groundhog | Mettaur | Shield | Jump ↓ | 1510 + 4531 |
| 773 | Stubborn Statue | Sahelanthropus | Shield | Metal and Giant | 4208 + 3657 |
| 1367 | Stubborn Gunslinger | Ralf & Clark | Shield | Shooting Items Power ↑ | 4468 + 2738 |
| 367 | Stubborn Stoic | Angry Scarfy | Shield | Unflinching Charged Smashes | 4082 + 3080 |
| 1102 | Stubborn Heavyweight | Master Beast | Shield | Weight ↑ | 5841 + 3145 |
| 662 | Steady Acrobat | Queen Elincia | Shield | Additional Midair Jump | 4526 + 5999 |
| 190 | Steady Party Crasher | Zelda (Ocarina of Time) | Shield | Assist Killer | 4154 + 7227 |
| 247 | Steady Gambler | Zelda (The Wind Waker) | Shield | Chance of Double Final Smash | 4844 + 6165 |
| 423 | Steady Lightning Rod | Blastoise | Shield | Electric Weakness | 3176 + 4210 |
| 988 | Steady Puncher | Sagat | Shield | Fist Attack ↑ | 5210 + 2805 |
| 984 | Steady Kicker | Guile | Shield | Foot Attack ↑ | 2555 + 7464 |
| 1018 | Steady Mirror | Father Balder | Shield | Franklin Badge Equipped | 4873 + 4408 |
| 273 | Steady Medic | Light Suit | Shield | Healing Shield | 4526 + 5999 |
| 345 | Steady Jumper | Dyna Blade | Shield | Jump ↑ | 5813 + 4756 |
| 604 | Steady Sprinter | Black Shadow | Shield | Speed ↑ | 5522 + 4518 |
| 811 | Steady Glutton | Empress Bulblax | Shield | Stats ↑ ↑ after Eating | 4454 + 6150 |
| 259 | Steady Martyr | Zelda (Spirit Tracks) | Shield | Trade-Off Ability ↑ | 3989 + 4408 |
| 718 | Steady Grudge Holder | Hades (Final Form) | Shield | Trade-Off Attacks ↑ | 7006 + 4574 |
| 483 | Steady Sugar Cube | Tyranitar | Shield | Water Weakness | 3799 + 3954 |
| 1081 | Careful Purist | Dark Emperor | Shield | - | 6406 + 4183 |
| 1460 | Careful Survivor | Rex (Master Driver) | Shield | Critical-Health Stats ↑ | 5436 + 5773 |
| 1512 | Careful Mage | Aqua | Shield | Magic Attack ↑ | 2931 + 5565 |
| 572 | Careful Mind Reader | Paula | Shield | PSI Attack ↑ | 3392 + 6164 |
| 698 | Careful Wrestler | Octopus | Shield | Strong Throw | 4374 + 5135 |
| 1144 | Careful Shapeshifter | Prince of Sablé | Shield | Transformation Duration ↑ | 4679 + 5836 |
| 200 | Careful Splasher | Ruto | Shield | Water Attack ↑ | 3370 + 4559 |
| 497 | Careful Ice Bather | Primal Kyogre | Shield | Water/Freezing Resist ↑ | 4334 + 4790 |
| 634 | Careful Duelist | Sirius | Shield | Weapon Attack ↑ | 5794 + 4740 |
| 28 | Careful Featherweight | Cat Princess Peach | Shield | Weight ↓ | 4853 + 4134 |
| 1125 | Ruthless Lightning Rod | Fish | Grab | Electric Weakness | 3337 + 4079 |
| 502 | Ruthless Mind Reader | Deoxys (Normal Forme) | Grab | PSI Attack ↑ | 6641 + 4908 |
| 750 | Grabby Purist | Liquid Snake | Grab | - | 5322 + 5765 |
| 207 | Grabby Tinderbox | Deku Link | Grab | Fire Weakness | 4328 + 3687 |
| 124 | Grabby Kicker | Waluigi (Super Mario Strikers) | Grab | Foot Attack ↑ | 3271 + 2959 |
| 906 | Grabby Bulwark | Full Armor X | Grab | Super Armor | 3918 + 3206 |
| 446 | Grabby Sugar Cube | Cubone | Grab | Water Weakness | 2601 + 3115 |
| 90 | Grabby Featherweight | Biddybuggy | Grab | Weight ↓ | 3548 + 4515 |
| 1054 | Crafty Acrobat | Maria Renard (Symphony of the Night) | Grab | Additional Midair Jump | 5362 + 4387 |
| 451 | Crafty Gambler | Mega Kangaskhan | Grab | Chance of Double Final Smash | 5003 + 3852 |
| 545 | Crafty Comeback Kid | Zygarde (Complete Forme) | Grab | Critical-Health Healing | 5348 + 5139 |
| 402 | Crafty Survivor | Andross (True Form) | Grab | Critical-Health Stats ↑ | 5101 + 5988 |
| 715 | Crafty Dodger | Amazon Pandora | Grab | Easier Dodging | 5552 + 4188 |
| 54 | Crafty Colossus | Petey Piranha | Grab | Giant | 4862 + 3978 |
| 206 | Crafty Vampire | Skull Kid & Majora's Mask | Grab | Lifesteal | 3990 + 5985 |
| 759 | Crafty Scrapper | Big Boss | Grab | Metal Killer | 6190 + 5380 |
| 763 | Crafty Marksman | Revolver Ocelot (Metal Gear Solid V) | Grab | Shooting Attack ↑ | 4769 + 4062 |
| 93 | Crafty Sprinter | Master Cycle | Grab | Speed ↑ | 5471 + 4568 |
| 1101 | Crafty Plodder | Master Giant | Grab | Speed ↓ | 6197 + 3337 |
| 1140 | Crafty Wrestler | Sukapon | Grab | Strong Throw | 5265 + 4764 |
| 484 | Crafty Splasher | Lugia | Grab | Water Attack ↑ | 4859 + 3975 |
| 1331 | Crafty Anvil | King Slime | Grab | Weight ↑ ↑ | 4989 + 4250 |
| 223 | Playful Charger | Wolf Link & Midna | Grab | Dash Attack ↑ | 5258 + 5258 |
| 776 | Playful Electrician | Dr. Eggman | Grab | Electric Attack ↑ | 5537 + 4009 |
| 1169 | Playful Power Plant | Isaac (Dark Dawn) | Grab | Energy Shot Attack/Resistance ↑ | 6362 + 4154 |
| 940 | Playful Puncher | Super Macho Man | Grab | Fist Attack ↑ | 5224 + 4361 |
| 547 | Playful Mirror | Mega Diancie | Grab | Franklin Badge Equipped | 4202 + 6304 |
| 32 | Playful Magnet | Captain Toad | Grab | Item Gravitation | 4454 + 4636 |
| 518 | Playful Jumper | Shaymin (Sky Forme) | Grab | Jump ↑ | 5415 + 5100 |
| 281 | Playful Groundhog | Queen Metroid | Grab | Jump ↓ | 5645 + 4906 |
| 1161 | Playful Paper Plane | Ray Mk III | Grab | Lightweight | 4752 + 3512 |
| 348 | Playful Mage | Marx (True Form) | Grab | Magic Attack ↑ | 6333 + 4135 |
| 981 | Playful Bruiser | Chun-Li | Grab | Physical Attack ↑ | 4184 + 4533 |
| 1309 | Playful Fencer | Morgana | Grab | Sword Attack ↑ | 4490 + 3825 |
| 146 | Playful Pitcher | Dixie Kong & Kiddy Kong | Grab | Thrown Items ↑ | 5531 + 5004 |
| 549 | Playful Juggler | Hoopa (Unbound) | Grab | Toss & Meteor | 5164 + 3976 |
| 920 | Playful Shapeshifter | Model ZX | Grab | Transformation Duration ↑ | 3680 + 3011 |
| 1387 | Playful Skirmisher | Claude - Five Years Later | Grab | Weapon Attack & Move Speed ↑ | 4356 + 4719 |
