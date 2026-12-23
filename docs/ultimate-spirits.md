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

The website and the API have their own copy, `apps/api/src/domain/ultimateSpirits.json`, because only `apps/` is deployed. `tools/runner/site_spirits.py` writes it, and a test fails while the two differ. `spiritCatalog.ts` beside it has each effect in plain words. The public page is `/spirits`.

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

## XP

Read from the game's code and spirit list, not watched in a battle. `ultimate_spirits.xp_needed(id, level)` gives the total a spirit has at a level.

- Every primary has its own total for level 99 (`xp` in the catalog). Each level takes a fixed share more than the one before: 3% for class 1, 3.5% for class 2, 4% for classes 3 and 4.
- Example, Claus (class 4): level 10 at 309 XP, 25 at 1,140, 50 at 4,255, 75 at 12,558, 99 at 33,330.
- The game's list also gives each spirit a `battle_exp`: 100, 150, 200 or 250 for classes 1 to 4. By its name that is what beating the spirit in its own spirit battle gives. What a normal match gives was not found.

## More than one primary, more than three supports

- **Supports.** The limit of three is in the menus and the player's block. The fighter itself has 59 places for effects, and the game applies all 59 (`0x6f3624`). The same effect counts up to five times. The Spirit Board's skill tree uses the places after the fourth. So more than three supports should work by writing further places.
- **Primaries.** A fighter has one attack, one defense and one type. Nothing in the game combines two primaries. We would have to choose a rule ourselves, such as adding their attack and defense (the game stops at 10000), keep one type, and put the other primaries' effects in the free places.

Nothing is built for either yet.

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

## Spirits on offer

Ryan wants no two spirits that do the same thing (December 22, 2026). The catalog keeps all 1,291, so an old number still reads, and `"offered": true` marks the 383 to choose from.

- **Supports, 132.** One for each effect that can work in our matches. In a battle the game gets only the effect, so which character gives it changes nothing. Each pick is the best known character that fits. Any of them can be swapped for another with the same effect.
- **Primaries, 251.** Of those with the same type, support slots and effect, only the one with the highest attack plus defense at level 99. An effect that can never work in our matches counts as no effect. 74 of the primaries left out beat the one kept in attack or in defense alone.

### Supports

| ID | Spirit | Effect | Cost |
|---|---|---|---|
| 485 | Ho-Oh | Additional Midair Jump | 2 |
| 456 | Gyarados | Air Attack ↑ | 1 |
| 27 | Baby Peach | Air Defense ↑ | 1 |
| 330 | Halberd | Armor Knight | 2 |
| 967 | Pyra | Assist Killer | 1 |
| 626 | Merric | Aura Attack ↑ | 1 |
| 623 | Wrys | Aura Resist ↑ | 1 |
| 868 | Roll | Autoheal | 2 |
| 404 | General Pepper | Back Shield Equipped | 1 |
| 143 | Swanky Kong | Banana Gun Equipped | 1 |
| 117 | Flies & Hand | Battering Items ↑ | 1 |
| 358 | Susie | Beam Sword Equipped | 1 |
| 849 | Blathers | Black Hole Equipped | 2 |
| 50 | Bob-omb | Bob-omb Equipped | 1 |
| 370 | Bomber | Bomber Equipped | 1 |
| 199 | Zora | Boomerang Equipped | 1 |
| 856 | Frillard | Braking Ability ↑ | 1 |
| 214 | Postman | Bunny Hood Equipped | 1 |
| 122 | Polterpup | Bury Immunity | 1 |
| 1094 | Smash Ball | Chance of Double Final Smash | 2 |
| 1465 | Pneuma | Critical Healing & Metal | 2 |
| 132 | Mario (Mario Tennis Aces) | Critical Hit ↑ | 1 |
| 968 | Mythra | Critical Hit ↑ ↑ | 2 |
| 582 | Hinawa | Critical Immunity | 2 |
| 1420 | Max Brass | Critical Super Giant | 3 |
| 553 | Pyukumuku | Critical-Health Attack ↑ | 1 |
| 424 | Metapod | Critical-Health Defense ↑ | 1 |
| 29 | Peach (Wedding) | Critical-Health Healing | 2 |
| 1388 | Sothis | Critical-Health Healing ↑ ↑ | 3 |
| 467 | Togepi | Critical-Health Stats ↑ | 1 |
| 250 | Aryll | Critical-Health Stats ↑ ↑ | 2 |
| 82 | Barrel Train | Dash Attack ↑ | 1 |
| 555 | Mimikyu | Death's Scythe Equipped | 1 |
| 1028 | Judd | Double Final Smash | 3 |
| 732 | Mona | Down Special ↑ | 1 |
| 349 | Moley | Drill Equipped | 1 |
| 846 | Kapp'n | Easier Dodging | 1 |
| 192 | Saria | Easier Perfect Shield | 1 |
| 295 | Gandrayda | Electric Attack ↑ | 1 |
| 432 | Dugtrio | Electric Resist ↑ | 1 |
| 120 | Professor Elvin Gadd | Energy Shot Attack/Resistance ↑ | 2 |
| 757 | Rosemary | Energy-Shot Attack ↑ | 1 |
| 755 | Mei Ling | Energy-Shot Resist ↑ | 1 |
| 76 | Sprixie Princesses | Fairy Bottle Equipped | 1 |
| 1449 | Bahamut ZERO | Final Smash ↑ | 2 |
| 448 | Weezing | Fire & Explosion Attack ↑ | 1 |
| 83 | Bloom Coach | Fire Bar Equipped | 1 |
| 19 | Fire Flower | Fire Flower Equipped | 1 |
| 197 | Goron | Fire/Explosion Resist ↑ | 1 |
| 20 | Super Star | First-Strike Advantage | 2 |
| 945 | Piston Hondo | Fist Attack ↑ | 1 |
| 186 | Cucco | Floaty Jumps | 1 |
| 154 | Winky | Foot Attack ↑ | 1 |
| 350 | Dark Mind | Franklin Badge Equipped | 2 |
| 114 | Freezie | Freezie Equipped | 1 |
| 210 | Moon | Giant | 2 |
| 331 | Dragoon | Giant Killer | 1 |
| 486 | Celebi | Great Autoheal | 3 |
| 37 | Koopa Troopa | Green Shell Equipped | 1 |
| 79 | Pauline | Healing Shield | 2 |
| 58 | Hothead | Hothead Equipped | 2 |
| 520 | Victini | Hyper Smash Attacks | 1 |
| 470 | Marill | Impact Run | 1 |
| 774 | Cardboard Box | Improved Escape | 1 |
| 219 | Moosh | Instadrop | 2 |
| 313 | Super Happy Tree | Invincibility after Eating | 2 |
| 1306 | Phantom Thieves of Hearts | Item Autograb | 1 |
| 64 | Nabbit | Item Gravitation | 1 |
| 75 | Starship Mario | Jump ↑ | 1 |
| 277 | Metroid | KOs Heal Damage | 2 |
| 235 | Ravio | Killing Edge Equipped | 1 |
| 425 | Pidgey | Landing Lag ↓ | 1 |
| 22 | Boo Mario | Lightweight | 1 |
| 60 | Wiggler | Lip's Stick Equipped | 1 |
| 385 | Slippy Toad | Made of Metal | 1 |
| 118 | Wanda | Magic Attack ↑ | 1 |
| 317 | Hongo | Magic Resist ↑ | 1 |
| 391 | Great Fox | Metal Killer | 1 |
| 435 | Arcanine | Mouthful of Curry | 2 |
| 1438 | Ender Dragon | Mouthful of Curry ↑ ↑ | 3 |
| 1123 | Excitebike | Move Speed ↑ | 1 |
| 743 | Pyoro | Mr. Saturn Equipped | 1 |
| 85 | B Dasher | Neutral Special ↑ | 1 |
| 860 | Cyrus & Reese | Ore Club Equipped | 3 |
| 434 | Psyduck | PSI Attack ↑ | 1 |
| 473 | Unown | PSI Resist ↑ | 1 |
| 488 | Gardevoir | Perfect-Shield Reflect | 1 |
| 23 | Rock Mario | Physical Attack ↑ | 1 |
| 768 | Strangelove | Rage Blaster Equipped | 1 |
| 34 | Toadsworth | Ramblin' Evil Mushroom Equipped | 1 |
| 393 | Walker | Ray Gun Equipped | 1 |
| 168 | Kalypso | Rocket Belt Equipped | 1 |
| 515 | Manaphy | Running Start | 2 |
| 428 | Sandshrew | Screw Attack Equipped | 2 |
| 577 | Mr. Saturn | Shield Damage ↑ | 1 |
| 943 | King Hippo | Shield Durability ↑ | 1 |
| 396 | Pigma Dengar | Shooting Attack ↑ | 1 |
| 388 | ROB 64 | Shooting Items ↑ | 1 |
| 720 | Reaper & Reapette | Side Special ↑ | 1 |
| 511 | Regigigas | Slow Super Armor | 2 |
| 465 | Mew | Special-Move Power ↑ | 1 |
| 707 | Centurion | Staff Equipped | 1 |
| 128 | MC Ballyhoo & Big Top | Star Rod Equipped | 1 |
| 18 | Super Mushroom | Stats ↑ after Eating | 1 |
| 378 | Chef Kawasaki | Stats ↑ ↑ after Eating | 2 |
| 895 | Dive Man | Steel Diver Equipped | 2 |
| 78 | Cappy | Strong Throw | 1 |
| 24 | Gold Mario | Super Armor | 3 |
| 71 | Luma | Super Launch Star Equipped | 1 |
| 338 | ChuChu | Super Leaf Equipped | 1 |
| 392 | Landmaster | Super Scope Equipped | 2 |
| 452 | Goldeen | Swimmer | 1 |
| 1328 | Hero's Comrades | Team Power Up | 2 |
| 433 | Meowth | Thrown Items ↑ | 1 |
| 333 | Kine | Toss & Meteor | 1 |
| 209 | Majora's Mask | Trade-Off Ability ↑ | 1 |
| 458 | Ditto | Trade-Off Attacks ↑ | 1 |
| 144 | Wrinkly Kong | Trade-Off Defense ↑ | 1 |
| 113 | Sidestepper | Trade-Off Speed ↑ | 1 |
| 471 | Sudowoodo | Transformation Duration ↑ | 1 |
| 196 | Epona | Undamaged Attack & Speed ↑ | 1 |
| 491 | Milotic | Undamaged Attack ↑ | 1 |
| 87 | Standard Bike | Undamaged Speed ↑ | 1 |
| 648 | Hector (Fire Emblem) | Unflinching Charged Smashes | 2 |
| 337 | Pitch | Unira Equipped | 1 |
| 777 | Tails | Up Special ↑ | 1 |
| 157 | Ellie | Water & Ice Attack ↑ | 1 |
| 102 | Huey | Water/Freezing Resist ↑ | 1 |
| 676 | Azura | Weapon Attack & Move Speed ↑ | 2 |
| 1507 | Roxas | Weapon Attack & Move Speed ↑↑ | 3 |
| 133 | Luigi (Mario Tennis Aces) | Weapon Attack ↑ | 1 |
| 52 | Thwomp | Weapon Resist ↑ | 2 |

### Primaries

| ID | Spirit | Type | Slots | Effect | Attack + defense at 99 |
|---|---|---|---|---|---|
| 1105 | Galeem | Neutral | 0 | Bane of Darkness | 6200 + 6200 |
| 1106 | Dharkon | Neutral | 0 | Bane of Light | 6200 + 6200 |
| 1464 | Malos | Neutral | 1 | Battering Items Power ↑ | 7900 + 2704 |
| 1485 | Jack-7 | Neutral | 1 | Fist Attack ↑ | 2322 + 2726 |
| 882 | Yellow Devil | Neutral | 1 | Speed ↓ | 3704 + 6879 |
| 301 | Baby Bowser | Neutral | 2 | - | 4542 + 6020 |
| 244 | Bokoblin | Neutral | 2 | Battering Items Power ↑ | 2034 + 1598 |
| 647 | Eliwood | Neutral | 2 | Fire Attack ↑ | 4233 + 3830 |
| 1243 | Captain Rainbow | Neutral | 2 | First-Strike Advantage | 4415 + 3540 |
| 282 | Zebesian | Neutral | 2 | Fist Attack ↑ | 3279 + 2738 |
| 36 | Goomba | Neutral | 2 | Foot Attack ↑ | 1807 + 1807 |
| 1342 | The Mighty Jinjonator | Neutral | 2 | Giant | 6699 + 2541 |
| 935 | Glass Joe | Neutral | 2 | Initial Damage 30% | 2346 + 1468 |
| 387 | Krystal | Neutral | 2 | Magic Attack ↑ | 4778 + 5281 |
| 274 | Young Samus | Neutral | 2 | Shooting Items Power ↑ | 3243 + 2162 |
| 1463 | Jin | Neutral | 2 | Speed ↑ | 6016 + 3311 |
| 1215 | Dr. Kawashima (Concentration Training) | Neutral | 2 | Unflinching Charged Smashes | 5125 + 5125 |
| 1434 | Enderman | Neutral | 2 | Water Weakness | 5548 + 3856 |
| 191 | Ganon | Neutral | 2 | Weight ↑ | 5301 + 3534 |
| 1209 | Drake Redcrest | Neutral | 2 | Weight ↓ | 2593 + 2441 |
| 519 | Arceus | Neutral | 3 | - | 5015 + 5015 |
| 638 | Alm & Celica | Neutral | 3 | Back Shield Equipped | 4413 + 3836 |
| 862 | Digby | Neutral | 3 | Battering Items Power ↑ | 3225 + 2860 |
| 361 | Bandana Waddle Dee | Neutral | 3 | Battering Items ↑ | 5424 + 3692 |
| 742 | 5-Volt (Angry) | Neutral | 3 | Critical-Health Attack ↑ | 5216 + 3477 |
| 106 | Fawful | Neutral | 3 | Electric Attack ↑ | 3185 + 2606 |
| 1487 | Razewing Ratha | Neutral | 3 | Fire Attack ↑ | 5963 + 2616 |
| 165 | Tiki Tak Tribe | Neutral | 3 | Fire Weakness | 1571 + 3191 |
| 631 | Tiki (Naga's Voice) | Neutral | 3 | Fire/Explosion Resist ↑ | 4421 + 3843 |
| 300 | Baby Mario (Superstar Mario) | Neutral | 3 | First-Strike Advantage | 5190 + 4888 |
| 1287 | Spring Man | Neutral | 3 | Fist Attack ↑ | 6187 + 2062 |
| 49 | King Boo | Neutral | 3 | Floaty Jumps | 3020 + 3338 |
| 35 | Waluigi | Neutral | 3 | Foot Attack ↑ | 5362 + 2887 |
| 1076 | Soma Cruz | Neutral | 3 | Giant Killer | 6275 + 4734 |
| 127 | Mini Mario & Hammers | Neutral | 3 | Hammer Duration ↑ | 4789 + 3468 |
| 1104 | Master Core | Neutral | 3 | Initial Damage 30% | 5405 + 4161 |
| 829 | Tom Nook (Nookington's) | Neutral | 3 | Item Gravitation | 2157 + 5546 |
| 953 | Mecha-Fiora | Neutral | 3 | Jump ↑ | 4404 + 5171 |
| 1044 | Octobot King | Neutral | 3 | Made of Metal | 4144 + 4963 |
| 203 | Twinrova | Neutral | 3 | Magic Attack ↑ | 4350 + 3936 |
| 1389 | Rhea | Neutral | 3 | Magic Attack ↑ | 4698 + 3617 |
| 1100 | Tabuu | Neutral | 3 | PSI Attack ↑ | 5883 + 3683 |
| 832 | K.K. Slider | Neutral | 3 | Running Start | 3903 + 4676 |
| 513 | Giratina (Origin Forme) | Neutral | 3 | Shield Damage ↑ | 5736 + 4789 |
| 708 | Three Sacred Treasures | Neutral | 3 | Shooting Items Power ↑ | 3877 + 3652 |
| 917 | Star Force Mega Man | Neutral | 3 | Shooting Items ↑ | 4663 + 4053 |
| 602 | Jack Levin | Neutral | 3 | Speed ↑ | 3077 + 3686 |
| 814 | Plasm Wraith | Neutral | 3 | Speed ↓ | 4296 + 4654 |
| 178 | Link (The Legend of Zelda) | Neutral | 3 | Sword Attack ↑ | 4802 + 4707 |
| 94 | Paper Mario | Neutral | 3 | Water Weakness | 5042 + 3962 |
| 234 | Link (A Link Between Worlds) | Neutral | 3 | Weapon Attack ↑ | 4347 + 3933 |
| 1181 | Starfy | Neutral | 3 | Weight ↓ | 4908 + 4016 |
| 994 | Akuma | Attack | 0 | - | 7941 + 5294 |
| 1430 | Zombie | Attack | 0 | Fire Weakness | 4276 + 2202 |
| 1364 | Haohmaru | Attack | 0 | Sword Attack ↑ | 5989 + 3910 |
| 1231 | T-Rex | Attack | 0 | Weight ↑ | 3992 + 2717 |
| 161 | Klaptrap | Attack | 0 | Weight ↓ | 4728 + 2717 |
| 243 | Calamity Ganon | Attack | 1 | - | 6165 + 6165 |
| 1383 | Edelgard - Five Years Later | Attack | 1 | Armor Knight | 3754 + 6530 |
| 1510 | Terra | Attack | 1 | Battering Items Power ↑ | 4992 + 2515 |
| 674 | Owain | Attack | 1 | Electric Attack ↑ | 2580 + 1720 |
| 151 | Enguarde | Attack | 1 | Electric Weakness | 4306 + 3315 |
| 1452 | Ifrit | Attack | 1 | Fire Attack ↑ | 5890 + 3534 |
| 379 | Knuckle Joe | Attack | 1 | Fist Attack ↑ | 4766 + 3381 |
| 487 | Blaziken | Attack | 1 | Foot Attack ↑ | 4097 + 2789 |
| 56 | Boom Boom & Pom Pom | Attack | 1 | Hyper Smash Attacks | 3877 + 4552 |
| 42 | Banzai Bill | Attack | 1 | Impact Run | 4708 + 2480 |
| 493 | Salamence | Attack | 1 | Jump ↑ | 4115 + 3041 |
| 97 | Kammy Koopa | Attack | 1 | Magic Attack ↑ | 2231 + 2727 |
| 960 | Metal Face | Attack | 1 | Metal and Giant | 5882 + 4529 |
| 1335 | Great Sabrecat | Attack | 1 | Physical Attack ↑ | 5939 + 3877 |
| 150 | Rambi | Attack | 1 | Speed ↑ | 3087 + 4631 |
| 66 | King Bob-omb | Attack | 1 | Strong Throw | 3590 + 3248 |
| 208 | Fierce Deity Link | Attack | 1 | Sword Attack ↑ | 7252 + 3258 |
| 421 | Charmander | Attack | 1 | Water Weakness | 3150 + 2577 |
| 131 | Rabbid Kong | Attack | 1 | Weight ↑ | 3209 + 1069 |
| 162 | Kaptain K. Rool | Attack | 2 | - | 5609 + 4974 |
| 665 | Black Knight | Attack | 2 | Armor Knight | 5820 + 4667 |
| 1194 | Wandering Samurai (Rhythm Heaven Fever) | Attack | 2 | Critical Hit ↑ | 5652 + 3179 |
| 646 | Lyn (Blade Lord) | Attack | 2 | Critical Hit ↑ ↑ | 6005 + 4530 |
| 1011 | Cutie J | Attack | 2 | Easier Dodging | 6166 + 5467 |
| 242 | Urbosa | Attack | 2 | Electric Attack ↑ | 4046 + 2586 |
| 1362 | Kyo Kusanagi | Attack | 2 | Fire Attack ↑ | 4967 + 3902 |
| 476 | Scizor | Attack | 2 | Fire Weakness | 4504 + 3195 |
| 499 | Primal Groudon | Attack | 2 | Fire/Explosion Resist ↑ | 5367 + 4391 |
| 1476 | Heihachi Mishima | Attack | 2 | Fist & Foot Attack ↑ | 6009 + 4090 |
| 1440 | Tifa | Attack | 2 | Fist Attack ↑ | 5322 + 3548 |
| 1483 | Paul Phoenix & Marshall Law | Attack | 2 | Foot Attack ↑ | 3659 + 2993 |
| 711 | Medusa (Kid Icarus: Uprising) | Attack | 2 | Giant | 6066 + 4963 |
| 679 | Hinoka | Attack | 2 | Jump ↑ | 4649 + 3366 |
| 286 | Nightmare | Attack | 2 | Lifesteal | 3857 + 4437 |
| 684 | Leo | Attack | 2 | Magic Attack ↑ | 4005 + 3624 |
| 96 | Paper Bowser (Paper Mario: Sticker Star) | Attack | 2 | Mouthful of Curry | 5768 + 4719 |
| 585 | Kumatora | Attack | 2 | PSI Attack ↑ | 3500 + 2535 |
| 1418 | Kid Cobra | Attack | 2 | Speed ↑ | 5499 + 3370 |
| 813 | Burrowing Snagret | Attack | 2 | Speed ↓ | 4687 + 3913 |
| 1505 | Riku | Attack | 2 | Sword Attack ↑ | 5876 + 3451 |
| 789 | Super Shadow | Attack | 2 | Undamaged Attack & Speed ↑ | 5922 + 5147 |
| 100 | Mr. L | Attack | 2 | Water Weakness | 4210 + 3176 |
| 908 | Zero (Z-Saber) | Attack | 2 | Weapon Attack & Move Speed ↑ | 6118 + 4340 |
| 291 | Omega Ridley | Attack | 2 | Weight ↑ | 5778 + 4271 |
| 987 | Vega | Attack | 2 | Weight ↓ | 3770 + 4337 |
| 343 | Dark Matter | Attack | 3 | - | 5398 + 4691 |
| 1013 | Rodin, the Infinite One | Attack | 3 | Critical-Health Attack ↑ | 6262 + 4263 |
| 352 | Dark Daroach | Attack | 3 | Fire & Explosion Attack ↑ | 5763 + 4715 |
| 557 | Solgaleo | Attack | 3 | Fire Attack ↑ | 2913 + 5410 |
| 112 | Papercraft Mario | Attack | 3 | Fire Weakness | 3068 + 1920 |
| 1294 | Akira | Attack | 3 | Fist Attack ↑ | 5245 + 4292 |
| 221 | Beast Ganon | Attack | 3 | Impact Run | 6484 + 3974 |
| 570 | Flying Man | Attack | 3 | Initial Damage 30% | 4822 + 3083 |
| 356 | Landia | Attack | 3 | Jump ↑ | 3372 + 2442 |
| 594 | Samurai Goroh | Attack | 3 | Speed ↑ | 6656 + 2852 |
| 140 | Cranky Kong | Attack | 3 | Speed ↓ | 4155 + 3992 |
| 682 | Xander | Attack | 3 | Sword Attack ↑ | 4357 + 5218 |
| 249 | King of Hyrule | Attack | 3 | Transformation Duration ↑ | 4803 + 3930 |
| 588 | Absolutely Safe Capsule | Shield | 0 | - | 0 + 10000 |
| 316 | Don Bongo | Shield | 0 | Fire Attack ↑ | 3187 + 3522 |
| 229 | The Imprisoned | Shield | 0 | Speed ↓ | 5413 + 3248 |
| 354 | Galacta Knight | Shield | 0 | Sword Attack ↑ | 6673 + 5459 |
| 230 | Demise | Shield | 1 | - | 5560 + 4369 |
| 1310 | Ryuji Sakamoto | Shield | 1 | Battering Items Power ↑ | 5153 + 2054 |
| 556 | Tapu Koko | Shield | 1 | Electric Attack ↑ | 4324 + 3758 |
| 65 | Big Urchin | Shield | 1 | Electric Weakness | 3618 + 3618 |
| 63 | Dry Bowser | Shield | 1 | Fire Attack ↑ | 4579 + 6455 |
| 339 | Whispy Woods | Shield | 1 | Fire Weakness | 3565 + 5461 |
| 872 | Duo | Shield | 1 | Fist Attack ↑ | 3241 + 3583 |
| 279 | Mother Brain (2nd Form) | Shield | 1 | Giant | 5302 + 5197 |
| 535 | Keldeo (Resolute Form) | Shield | 1 | Hyper Smash Attacks | 5727 + 5182 |
| 129 | Rabbid Peach | Shield | 1 | Jump ↑ | 2882 + 3669 |
| 875 | Mettaur | Shield | 1 | Jump ↓ | 1510 + 4531 |
| 185 | Agahnim | Shield | 1 | Magic Attack ↑ | 2960 + 3546 |
| 773 | Sahelanthropus | Shield | 1 | Metal and Giant | 4208 + 3657 |
| 494 | Metagross | Shield | 1 | PSI Attack ↑ | 1801 + 5405 |
| 1367 | Ralf & Clark | Shield | 1 | Shooting Items Power ↑ | 4468 + 2738 |
| 482 | Raikou, Entei, & Suicune | Shield | 1 | Speed ↑ | 4665 + 4759 |
| 1415 | Master Mummy | Shield | 1 | Strong Throw | 2414 + 4792 |
| 183 | Darknut | Shield | 1 | Sword Attack ↑ | 2398 + 4453 |
| 367 | Angry Scarfy | Shield | 1 | Unflinching Charged Smashes | 4082 + 3080 |
| 1224 | Kurikin | Shield | 1 | Water Attack ↑ | 1959 + 2122 |
| 438 | Geodude | Shield | 1 | Water Weakness | 2143 + 3283 |
| 1102 | Master Beast | Shield | 1 | Weight ↑ | 5841 + 3145 |
| 1259 | Sakura Samurai | Shield | 1 | Weight ↓ | 4542 + 3497 |
| 662 | Queen Elincia | Shield | 2 | Additional Midair Jump | 4526 + 5999 |
| 190 | Zelda (Ocarina of Time) | Shield | 2 | Assist Killer | 4154 + 7227 |
| 247 | Zelda (The Wind Waker) | Shield | 2 | Chance of Double Final Smash | 4844 + 6165 |
| 423 | Blastoise | Shield | 2 | Electric Weakness | 3176 + 4210 |
| 787 | Hero Chao | Shield | 2 | - | 5091 + 4606 |
| 528 | Reshiram | Shield | 2 | Fire Attack ↑ | 3621 + 4426 |
| 888 | Wood Man | Shield | 2 | Fire Weakness | 3165 + 3869 |
| 988 | Sagat | Shield | 2 | Fist Attack ↑ | 5210 + 2805 |
| 984 | Guile | Shield | 2 | Foot Attack ↑ | 2555 + 7464 |
| 1018 | Father Balder | Shield | 2 | Franklin Badge Equipped | 4873 + 4408 |
| 273 | Light Suit | Shield | 2 | Healing Shield | 4526 + 5999 |
| 1385 | Dimitri - Five Years Later (Fire Emblem) | Shield | 2 | Hyper Smash Attacks | 6582 + 3097 |
| 345 | Dyna Blade | Shield | 2 | Jump ↑ | 5813 + 4756 |
| 1020 | Prophet | Shield | 2 | Magic Attack ↑ | 3082 + 3273 |
| 574 | Poo | Shield | 2 | PSI Attack ↑ | 4633 + 3791 |
| 604 | Black Shadow | Shield | 2 | Speed ↑ | 5522 + 4518 |
| 834 | Don | Shield | 2 | Speed ↓ | 3876 + 3876 |
| 811 | Empress Bulblax | Shield | 2 | Stats ↑ ↑ after Eating | 4454 + 6150 |
| 915 | ProtoMan.EXE | Shield | 2 | Sword Attack ↑ | 3907 + 4148 |
| 259 | Zelda (Spirit Tracks) | Shield | 2 | Trade-Off Ability ↑ | 3989 + 4408 |
| 718 | Hades (Final Form) | Shield | 2 | Trade-Off Attacks ↑ | 7006 + 4574 |
| 969 | Nia | Shield | 2 | Water Attack ↑ | 4192 + 3430 |
| 483 | Tyranitar | Shield | 2 | Water Weakness | 3799 + 3954 |
| 1081 | Dark Emperor | Shield | 3 | - | 6406 + 4183 |
| 1460 | Rex (Master Driver) | Shield | 3 | Critical-Health Stats ↑ | 5436 + 5773 |
| 441 | Magneton | Shield | 3 | Electric Attack ↑ | 1876 + 1802 |
| 287 | Mecha Ridley | Shield | 3 | Initial Damage 30% | 3176 + 2598 |
| 620 | Caeda | Shield | 3 | Jump ↑ | 4041 + 5467 |
| 688 | Tsubasa Oribe (Carnage Form) | Shield | 3 | Jump ↑ | 3822 + 4487 |
| 1512 | Aqua | Shield | 3 | Magic Attack ↑ | 2931 + 5565 |
| 572 | Paula | Shield | 3 | PSI Attack ↑ | 3392 + 6164 |
| 769 | Metal Gear REX | Shield | 3 | Speed ↓ | 3557 + 4092 |
| 698 | Octopus | Shield | 3 | Strong Throw | 4374 + 5135 |
| 1055 | Alucard | Shield | 3 | Sword Attack ↑ | 5800 + 3708 |
| 1144 | Prince of Sablé | Shield | 3 | Transformation Duration ↑ | 4679 + 5836 |
| 200 | Ruto | Shield | 3 | Water Attack ↑ | 3370 + 4559 |
| 497 | Primal Kyogre | Shield | 3 | Water/Freezing Resist ↑ | 4334 + 4790 |
| 634 | Sirius | Shield | 3 | Weapon Attack ↑ | 5794 + 4740 |
| 28 | Cat Princess Peach | Shield | 3 | Weight ↓ | 4853 + 4134 |
| 1110 | Bytans | Grab | 0 | - | 2430 + 2970 |
| 1125 | Fish | Grab | 0 | Electric Weakness | 3337 + 4079 |
| 502 | Deoxys (Normal Forme) | Grab | 0 | PSI Attack ↑ | 6641 + 4908 |
| 750 | Liquid Snake | Grab | 1 | - | 5322 + 5765 |
| 521 | Oshawott | Grab | 1 | Electric Weakness | 3530 + 2209 |
| 207 | Deku Link | Grab | 1 | Fire Weakness | 4328 + 3687 |
| 124 | Waluigi (Super Mario Strikers) | Grab | 1 | Foot Attack ↑ | 3271 + 2959 |
| 1467 | Arthur | Grab | 1 | Item Throw ↑ | 6866 + 2670 |
| 838 | Gulliver | Grab | 1 | Jump ↑ | 3279 + 3279 |
| 204 | ReDead | Grab | 1 | Jump ↓ | 2688 + 3636 |
| 656 | Lyon | Grab | 1 | Magic Attack ↑ | 3803 + 3049 |
| 464 | Mega Mewtwo Y | Grab | 1 | PSI Attack ↑ | 5516 + 3833 |
| 88 | Cheep Charger | Grab | 1 | Speed ↑ | 2190 + 2571 |
| 1069 | Mummy | Grab | 1 | Speed ↓ | 3640 + 4360 |
| 138 | Donkey Kong Jr. | Grab | 1 | Strong Throw | 4143 + 3529 |
| 906 | Full Armor X | Grab | 1 | Super Armor | 3918 + 3206 |
| 785 | Chaos | Grab | 1 | Water Attack ↑ | 2898 + 3614 |
| 446 | Cubone | Grab | 1 | Water Weakness | 2601 + 3115 |
| 1258 | Mallo | Grab | 1 | Weight ↑ | 4117 + 3578 |
| 90 | Biddybuggy | Grab | 1 | Weight ↓ | 3548 + 4515 |
| 1054 | Maria Renard (Symphony of the Night) | Grab | 2 | Additional Midair Jump | 5362 + 4387 |
| 451 | Mega Kangaskhan | Grab | 2 | Chance of Double Final Smash | 5003 + 3852 |
| 545 | Zygarde (Complete Forme) | Grab | 2 | Critical-Health Healing | 5348 + 5139 |
| 402 | Andross (True Form) | Grab | 2 | Critical-Health Stats ↑ | 5101 + 5988 |
| 715 | Amazon Pandora | Grab | 2 | Easier Dodging | 5552 + 4188 |
| 567 | Lloyd | Grab | 2 | Electric Attack ↑ | 3753 + 4318 |
| 453 | Staryu | Grab | 2 | Electric Weakness | 2501 + 2263 |
| 477 | Heracross | Grab | 2 | Fire Weakness | 2310 + 5390 |
| 781 | Knuckles | Grab | 2 | Fist Attack ↑ | 4341 + 3698 |
| 54 | Petey Piranha | Grab | 2 | Giant | 4862 + 3978 |
| 342 | Nightmare Wizard | Grab | 2 | - | 5950 + 5069 |
| 1078 | Kid Dracula | Grab | 2 | Jump ↑ | 3196 + 4068 |
| 833 | Resetti | Grab | 2 | Jump ↓ | 4876 + 4592 |
| 206 | Skull Kid & Majora's Mask | Grab | 2 | Lifesteal | 3990 + 5985 |
| 666 | Micaiah | Grab | 2 | Magic Attack ↑ | 4430 + 3625 |
| 759 | Big Boss | Grab | 2 | Metal Killer | 6190 + 5380 |
| 565 | Ninten | Grab | 2 | PSI Attack ↑ | 5448 + 4641 |
| 763 | Revolver Ocelot (Metal Gear Solid V) | Grab | 2 | Shooting Attack ↑ | 4769 + 4062 |
| 93 | Master Cycle | Grab | 2 | Speed ↑ | 5471 + 4568 |
| 1101 | Master Giant | Grab | 2 | Speed ↓ | 6197 + 3337 |
| 1140 | Sukapon | Grab | 2 | Strong Throw | 5265 + 4764 |
| 1207 | Super Chibi-Robo | Grab | 2 | Thrown Items ↑ | 4890 + 4424 |
| 484 | Lugia | Grab | 2 | Water Attack ↑ | 4859 + 3975 |
| 1200 | Sumo Brothers | Grab | 2 | Weight ↑ | 2191 + 1619 |
| 1331 | King Slime | Grab | 2 | Weight ↑ ↑ | 4989 + 4250 |
| 914 | MegaMan.EXE | Grab | 3 | - | 5321 + 4718 |
| 223 | Wolf Link & Midna | Grab | 3 | Dash Attack ↑ | 5258 + 5258 |
| 776 | Dr. Eggman | Grab | 3 | Electric Attack ↑ | 5537 + 4009 |
| 1169 | Isaac (Dark Dawn) | Grab | 3 | Energy Shot Attack/Resistance ↑ | 6362 + 4154 |
| 940 | Super Macho Man | Grab | 3 | Fist Attack ↑ | 5224 + 4361 |
| 547 | Mega Diancie | Grab | 3 | Franklin Badge Equipped | 4202 + 6304 |
| 505 | Mega Lucario | Grab | 3 | Initial Damage 30% | 4966 + 2979 |
| 32 | Captain Toad | Grab | 3 | Item Gravitation | 4454 + 4636 |
| 518 | Shaymin (Sky Forme) | Grab | 3 | Jump ↑ | 5415 + 5100 |
| 629 | Pegasus Sisters | Grab | 3 | Jump ↑ | 3806 + 3375 |
| 281 | Queen Metroid | Grab | 3 | Jump ↓ | 5645 + 4906 |
| 1161 | Ray Mk III | Grab | 3 | Lightweight | 4752 + 3512 |
| 348 | Marx (True Form) | Grab | 3 | Magic Attack ↑ | 6333 + 4135 |
| 1340 | Mumbo Jumbo | Grab | 3 | Magic Attack ↑ | 4578 + 3671 |
| 989 | M. Bison | Grab | 3 | PSI Attack ↑ | 5187 + 4331 |
| 981 | Chun-Li | Grab | 3 | Physical Attack ↑ | 4184 + 4533 |
| 778 | Super Sonic | Grab | 3 | Speed ↑ | 5537 + 4009 |
| 137 | Donkey Kong & Lady | Grab | 3 | Strong Throw | 5967 + 3580 |
| 1309 | Morgana | Grab | 3 | Sword Attack ↑ | 4490 + 3825 |
| 146 | Dixie Kong & Kiddy Kong | Grab | 3 | Thrown Items ↑ | 5531 + 5004 |
| 549 | Hoopa (Unbound) | Grab | 3 | Toss & Meteor | 5164 + 3976 |
| 920 | Model ZX | Grab | 3 | Transformation Duration ↑ | 3680 + 3011 |
| 1387 | Claude - Five Years Later | Grab | 3 | Weapon Attack & Move Speed ↑ | 4356 + 4719 |
| 770 | Metal Gear RAY | Grab | 3 | Weight ↑ | 3592 + 1934 |
| 321 | Yarn Yoshi | Grab | 3 | Weight ↓ | 3928 + 3774 |
