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

- **More than three supports.** Ryan approved five slots on December 23, 2026, the fourth and fifth bought with extra downsides. The limit of three is in the menus and the player's block. The fighter itself has 59 places for effects (`+3e0` of its own information, 0x18 bytes each: the kind, at `+8` the hash of its name, at `+10` a 0), and the game applies all 59 (`0x6f3624`). `0x25d0be0` fills the first four from the block and then lists which effects the fighter has. The plugin writes the fourth and fifth support into the next two places at `0x25d15c8`, just before that list is made. The same effect counts up to five times. The Spirit Board's skill tree uses the places after the fourth, which our matches never have. **Seen on December 23, 2026,** in two 3v3s in a window: three CPUs held all five and the runner's checks were clean. The fourth (Autoheal) healed its fighter 23 times in one battle, and the fifth (Trade-Off Ability) gave its 30% at the start and again after a lost stock.
- **Supports that bring an item go first.** A Beam Sword in the fifth place never came. The runner now puts such supports in the first places, and then it came and its own team picked it up. A match refuses more than three. **Not settled:** a fighter with a Ray Gun, a Bunny Hood and a Beam Sword in the first three places got the first two only. Probably a fighter starts with one item in its hand.
- **No limit but the fighter's own places.** Ryan asked for no limit on December 23, 2026, as in Project Zomboid, where traits balance each other. Read from the game's code (13.0.5):
  - A fighter has 59 places (`+3e0`), and everything the game keeps for each place has room for 59. One is the primary's effect, so 58 supports fit.
  - `0x25d0be0` fills only the first four in our battles. The other 55 are for Adventure's skills: `0x65eae0` writes skill n into place n + 4, and it only runs in those modes (`0x14ec704`, `0x24944f8`).
  - Nothing in the game checks for a full list, because it only writes to fixed places. The plugin (`MOST`) and the runner (`MAX_SUPPORTS`) therefore stop at 58.
  - The same effect counts up to five times (`0x6f32a8` counts it, and its strength is looked up by that count). The runner refuses a sixth (`MAX_SAME`).
  - **Not seen in a battle yet.** The 3v3 for it has a stack of 12, a stack of 58 and one effect five times.
- **Seasons still allow three** (`MAX_SUPPORTS` in `apps/api/src/domain/spirits.ts`), until the extra ones have a price.
- **Several primaries: later.** Ryan wants to try it after the planned testing (December 23, 2026), so nothing is built. A fighter has one attack, one defense and one type, and nothing in the game combines two primaries. We would have to choose a rule ourselves, such as adding their attack and defense (the game stops at 10000), keep one type, and put the other primaries' effects in the free places.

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

Ryan wants no two spirits that do the same thing (December 22, 2026). The catalog keeps all 1,291, so an old number still reads, and `"offered": true` marks the 383 to choose from.

- **Supports, 132.** One for each effect that can work in our matches. In a battle the game gets only the effect, so which character gives it changes nothing. Each pick is the best known character that fits. Any of them can be swapped for another with the same effect.
- **Primaries, 251.** Of those with the same type, support slots and effect, only the one with the highest attack plus defense at level 99. An effect that can never work in our matches counts as no effect. 74 of the primaries left out beat the one kept in attack or in defense alone.

### Trait names

People never see the word spirit, primary or support, or a spirit character's name (Ryan, December 23, 2026). On screen a spirit is a **trait** with a name we made up: a primary is a main trait, a support an extra trait. The names are `trait` in the catalog, one for each of the 383, and no two are the same. The tables below have them all.

- **Extra traits** are named after their effect, one by one.
- **Main traits** are two words. The first gives the type and the slots, and friendlier words have more room. The second gives the effect, and Purist has none that works.

| Type | 0 slots | 1 | 2 | 3 |
|---|---|---|---|---|
| Neutral | Lone | Quiet | Calm | Friendly |
| Attack | Savage | Fierce | Bold | Eager |
| Shield | Ironclad | Stubborn | Steady | Careful |
| Grab | Ruthless | Grabby | Crafty | Playful |

Four pairs share type, slots and effect, so the second of each has another word: Mage and Sorcerer, Jumper and Leaper.

Downsides become negative traits in the same list once they are measured.

### Supports

| ID | Trait | Spirit | Effect | Cost |
|---|---|---|---|---|
| 485 | Spare Jump | Ho-Oh | Additional Midair Jump | 2 |
| 456 | Sky Fighter | Gyarados | Air Attack ↑ | 1 |
| 27 | Safe Up High | Baby Peach | Air Defense ↑ | 1 |
| 330 | Walking Fortress | Halberd | Armor Knight | 2 |
| 967 | Helper Hater | Pyra | Assist Killer | 1 |
| 626 | Strong Aura | Merric | Aura Attack ↑ | 1 |
| 623 | Auraproof | Wrys | Aura Resist ↑ | 1 |
| 868 | Always Healing | Roll | Autoheal | 2 |
| 404 | Got My Own Back | General Pepper | Back Shield Equipped | 1 |
| 143 | Armed and Fruity | Swanky Kong | Banana Gun Equipped | 1 |
| 117 | Big Swinger | Flies & Hand | Battering Items ↑ | 1 |
| 358 | Glow Stick | Susie | Beam Sword Equipped | 1 |
| 849 | Pocket Black Hole | Blathers | Black Hole Equipped | 2 |
| 50 | Short Fuse | Bob-omb | Bob-omb Equipped | 1 |
| 370 | Big Red Button | Bomber | Bomber Equipped | 1 |
| 199 | Comes Right Back | Zora | Boomerang Equipped | 1 |
| 856 | Good Brakes | Frillard | Braking Ability ↑ | 1 |
| 214 | All Ears | Postman | Bunny Hood Equipped | 1 |
| 122 | Unburiable | Polterpup | Bury Immunity | 1 |
| 1094 | Lucky Encore | Smash Ball | Chance of Double Final Smash | 2 |
| 1465 | Metal Comeback | Pneuma | Critical Healing & Metal | 2 |
| 132 | Lucky Hitter | Mario (Mario Tennis Aces) | Critical Hit ↑ | 1 |
| 968 | Luckier Hitter | Mythra | Critical Hit ↑ ↑ | 2 |
| 582 | Not Dead Yet | Hinawa | Critical Immunity | 2 |
| 1420 | Grows When Hurt | Max Brass | Critical Super Giant | 3 |
| 553 | Cornered Animal | Pyukumuku | Critical-Health Attack ↑ | 1 |
| 424 | Hard to Finish | Metapod | Critical-Health Defense ↑ | 1 |
| 29 | Second Wind | Peach (Wedding) | Critical-Health Healing | 2 |
| 1388 | Back From the Brink | Sothis | Critical-Health Healing ↑ ↑ | 3 |
| 467 | Good in a Crisis | Togepi | Critical-Health Stats ↑ | 1 |
| 250 | Great in a Crisis | Aryll | Critical-Health Stats ↑ ↑ | 2 |
| 82 | Running Tackle | Barrel Train | Dash Attack ↑ | 1 |
| 555 | Grim Gardener | Mimikyu | Death's Scythe Equipped | 1 |
| 1028 | Guaranteed Encore | Judd | Double Final Smash | 3 |
| 732 | Down to Business | Mona | Down Special ↑ | 1 |
| 349 | Power Tools | Moley | Drill Equipped | 1 |
| 846 | Hard to Pin Down | Kapp'n | Easier Dodging | 1 |
| 192 | Perfect Timing | Saria | Easier Perfect Shield | 1 |
| 295 | Live Wire | Gandrayda | Electric Attack ↑ | 1 |
| 432 | Well Grounded | Dugtrio | Electric Resist ↑ | 1 |
| 120 | Energy Expert | Professor Elvin Gadd | Energy Shot Attack/Resistance ↑ | 2 |
| 757 | High Energy | Rosemary | Energy-Shot Attack ↑ | 1 |
| 755 | Energy Absorber | Mei Ling | Energy-Shot Resist ↑ | 1 |
| 76 | Bottled Health | Sprixie Princesses | Fairy Bottle Equipped | 1 |
| 1449 | Grand Finale | Bahamut ZERO | Final Smash ↑ | 2 |
| 448 | Plays With Fire | Weezing | Fire & Explosion Attack ↑ | 1 |
| 83 | Fire Twirler | Bloom Coach | Fire Bar Equipped | 1 |
| 19 | Hot Bouquet | Fire Flower | Fire Flower Equipped | 1 |
| 197 | Fireproof | Goron | Fire/Explosion Resist ↑ | 1 |
| 20 | Strikes First | Super Star | First-Strike Advantage | 2 |
| 945 | Heavy Hands | Piston Hondo | Fist Attack ↑ | 1 |
| 186 | Light as a Feather | Cucco | Floaty Jumps | 1 |
| 154 | Strong Kick | Winky | Foot Attack ↑ | 1 |
| 350 | Bulletproof | Dark Mind | Franklin Badge Equipped | 2 |
| 114 | Cold Hands | Freezie | Freezie Equipped | 1 |
| 210 | Growth Spurt | Moon | Giant | 2 |
| 331 | Giant Slayer | Dragoon | Giant Killer | 1 |
| 486 | Miracle Healer | Celebi | Great Autoheal | 3 |
| 37 | Shell Collector | Koopa Troopa | Green Shell Equipped | 1 |
| 79 | Soothing Shield | Pauline | Healing Shield | 2 |
| 58 | Hot Potato | Hothead | Hothead Equipped | 2 |
| 520 | Overcharged | Victini | Hyper Smash Attacks | 1 |
| 470 | Living Bulldozer | Marill | Impact Run | 1 |
| 774 | Escape Artist | Cardboard Box | Improved Escape | 1 |
| 219 | Drops Like a Rock | Moosh | Instadrop | 2 |
| 313 | Full and Fearless | Super Happy Tree | Invincibility after Eating | 2 |
| 1306 | Sticky Fingers | Phantom Thieves of Hearts | Item Autograb | 1 |
| 64 | Magnetic | Nabbit | Item Gravitation | 1 |
| 75 | Springy Legs | Starship Mario | Jump ↑ | 1 |
| 277 | Feeds on Victory | Metroid | KOs Heal Damage | 2 |
| 235 | Sharp Edge | Ravio | Killing Edge Equipped | 1 |
| 425 | Soft Landing | Pidgey | Landing Lag ↓ | 1 |
| 22 | Fast but Frail | Boo Mario | Lightweight | 1 |
| 60 | Flower Planter | Wiggler | Lip's Stick Equipped | 1 |
| 385 | Heavy Metal | Slippy Toad | Made of Metal | 1 |
| 118 | Spellcaster | Wanda | Magic Attack ↑ | 1 |
| 317 | Magic Skeptic | Hongo | Magic Resist ↑ | 1 |
| 391 | Can Opener | Great Fox | Metal Killer | 1 |
| 435 | Spicy Breath | Arcanine | Mouthful of Curry | 2 |
| 1438 | Extra Spicy Breath | Ender Dragon | Mouthful of Curry ↑ ↑ | 3 |
| 1123 | Quick Feet | Excitebike | Move Speed ↑ | 1 |
| 743 | Odd Little Friend | Pyoro | Mr. Saturn Equipped | 1 |
| 85 | Plainly Special | B Dasher | Neutral Special ↑ | 1 |
| 860 | Really Big Club | Cyrus & Reese | Ore Club Equipped | 3 |
| 434 | Mind Over Matter | Psyduck | PSI Attack ↑ | 1 |
| 473 | Closed Mind | Unown | PSI Resist ↑ | 1 |
| 488 | Return to Sender | Gardevoir | Perfect-Shield Reflect | 1 |
| 23 | All Muscle | Rock Mario | Physical Attack ↑ | 1 |
| 768 | Anger Issues | Strangelove | Rage Blaster Equipped | 1 |
| 34 | Mushroom Picker | Toadsworth | Ramblin' Evil Mushroom Equipped | 1 |
| 393 | Retro Gunner | Walker | Ray Gun Equipped | 1 |
| 168 | Frequent Flyer | Kalypso | Rocket Belt Equipped | 1 |
| 515 | Early Bird | Manaphy | Running Start | 2 |
| 428 | Spin Doctor | Sandshrew | Screw Attack Equipped | 2 |
| 577 | Shield Wrecker | Mr. Saturn | Shield Damage ↑ | 1 |
| 943 | Sturdy Shield | King Hippo | Shield Durability ↑ | 1 |
| 396 | Sharpshooter | Pigma Dengar | Shooting Attack ↑ | 1 |
| 388 | Trigger Happy | ROB 64 | Shooting Items ↑ | 1 |
| 720 | Side Hustle | Reaper & Reapette | Side Special ↑ | 1 |
| 511 | Slow and Steady | Regigigas | Slow Super Armor | 2 |
| 465 | Something Special | Mew | Special-Move Power ↑ | 1 |
| 707 | Long Shot | Centurion | Staff Equipped | 1 |
| 128 | Star Swinger | MC Ballyhoo & Big Top | Star Rod Equipped | 1 |
| 18 | Comfort Eater | Super Mushroom | Stats ↑ after Eating | 1 |
| 378 | Eats for Two | Chef Kawasaki | Stats ↑ ↑ after Eating | 2 |
| 895 | Pocket Submarine | Dive Man | Steel Diver Equipped | 2 |
| 78 | Strong Arm | Cappy | Strong Throw | 1 |
| 24 | Unshakable | Gold Mario | Super Armor | 3 |
| 71 | Personal Launch Pad | Luma | Super Launch Star Equipped | 1 |
| 338 | Leaf Glider | ChuChu | Super Leaf Equipped | 1 |
| 392 | Shoulder Cannon | Landmaster | Super Scope Equipped | 2 |
| 452 | Never Sinks | Goldeen | Swimmer | 1 |
| 1328 | Team Player | Hero's Comrades | Team Power Up | 2 |
| 433 | Good Arm | Meowth | Thrown Items ↑ | 1 |
| 333 | Ups and Downs | Kine | Toss & Meteor | 1 |
| 209 | No Pain, No Gain | Majora's Mask | Trade-Off Ability ↑ | 1 |
| 458 | Bruised and Angry | Ditto | Trade-Off Attacks ↑ | 1 |
| 144 | Scar Tissue | Wrinkly Kong | Trade-Off Defense ↑ | 1 |
| 113 | Running on Pain | Sidestepper | Trade-Off Speed ↑ | 1 |
| 471 | Stays Changed | Sudowoodo | Transformation Duration ↑ | 1 |
| 196 | Perfect Start | Epona | Undamaged Attack & Speed ↑ | 1 |
| 491 | Hits Harder Unhurt | Milotic | Undamaged Attack ↑ | 1 |
| 87 | Fresh Legs | Standard Bike | Undamaged Speed ↑ | 1 |
| 648 | Never Flinches | Hector (Fire Emblem) | Unflinching Charged Smashes | 2 |
| 337 | Spiky Pet | Pitch | Unira Equipped | 1 |
| 777 | Up and Coming | Tails | Up Special ↑ | 1 |
| 157 | Cold Front | Ellie | Water & Ice Attack ↑ | 1 |
| 102 | Waterproof | Huey | Water/Freezing Resist ↑ | 1 |
| 676 | Quick Blade | Azura | Weapon Attack & Move Speed ↑ | 2 |
| 1507 | Quicker Blade | Roxas | Weapon Attack & Move Speed ↑↑ | 3 |
| 133 | Weapon Expert | Luigi (Mario Tennis Aces) | Weapon Attack ↑ | 1 |
| 52 | Cutproof | Thwomp | Weapon Resist ↑ | 2 |

### Primaries

| ID | Trait | Spirit | Type | Slots | Effect | Attack + defense at 99 |
|---|---|---|---|---|---|---|
| 1105 | Lone Lamplighter | Galeem | Neutral | 0 | Bane of Darkness | 6200 + 6200 |
| 1106 | Lone Candle Snuffer | Dharkon | Neutral | 0 | Bane of Light | 6200 + 6200 |
| 1464 | Quiet Slugger | Malos | Neutral | 1 | Battering Items Power ↑ | 7900 + 2704 |
| 1485 | Quiet Puncher | Jack-7 | Neutral | 1 | Fist Attack ↑ | 2322 + 2726 |
| 882 | Quiet Plodder | Yellow Devil | Neutral | 1 | Speed ↓ | 3704 + 6879 |
| 301 | Calm Purist | Baby Bowser | Neutral | 2 | - | 4542 + 6020 |
| 244 | Calm Slugger | Bokoblin | Neutral | 2 | Battering Items Power ↑ | 2034 + 1598 |
| 647 | Calm Firestarter | Eliwood | Neutral | 2 | Fire Attack ↑ | 4233 + 3830 |
| 1243 | Calm Quick Draw | Captain Rainbow | Neutral | 2 | First-Strike Advantage | 4415 + 3540 |
| 282 | Calm Puncher | Zebesian | Neutral | 2 | Fist Attack ↑ | 3279 + 2738 |
| 36 | Calm Kicker | Goomba | Neutral | 2 | Foot Attack ↑ | 1807 + 1807 |
| 1342 | Calm Colossus | The Mighty Jinjonator | Neutral | 2 | Giant | 6699 + 2541 |
| 935 | Calm Casualty | Glass Joe | Neutral | 2 | Initial Damage 30% | 2346 + 1468 |
| 387 | Calm Mage | Krystal | Neutral | 2 | Magic Attack ↑ | 4778 + 5281 |
| 274 | Calm Gunslinger | Young Samus | Neutral | 2 | Shooting Items Power ↑ | 3243 + 2162 |
| 1463 | Calm Sprinter | Jin | Neutral | 2 | Speed ↑ | 6016 + 3311 |
| 1215 | Calm Stoic | Dr. Kawashima (Concentration Training) | Neutral | 2 | Unflinching Charged Smashes | 5125 + 5125 |
| 1434 | Calm Sugar Cube | Enderman | Neutral | 2 | Water Weakness | 5548 + 3856 |
| 191 | Calm Heavyweight | Ganon | Neutral | 2 | Weight ↑ | 5301 + 3534 |
| 1209 | Calm Featherweight | Drake Redcrest | Neutral | 2 | Weight ↓ | 2593 + 2441 |
| 519 | Friendly Purist | Arceus | Neutral | 3 | - | 5015 + 5015 |
| 638 | Friendly Turtle | Alm & Celica | Neutral | 3 | Back Shield Equipped | 4413 + 3836 |
| 862 | Friendly Slugger | Digby | Neutral | 3 | Battering Items Power ↑ | 3225 + 2860 |
| 361 | Friendly Batter | Bandana Waddle Dee | Neutral | 3 | Battering Items ↑ | 5424 + 3692 |
| 742 | Friendly Underdog | 5-Volt (Angry) | Neutral | 3 | Critical-Health Attack ↑ | 5216 + 3477 |
| 106 | Friendly Electrician | Fawful | Neutral | 3 | Electric Attack ↑ | 3185 + 2606 |
| 1487 | Friendly Firestarter | Razewing Ratha | Neutral | 3 | Fire Attack ↑ | 5963 + 2616 |
| 165 | Friendly Tinderbox | Tiki Tak Tribe | Neutral | 3 | Fire Weakness | 1571 + 3191 |
| 631 | Friendly Firefighter | Tiki (Naga's Voice) | Neutral | 3 | Fire/Explosion Resist ↑ | 4421 + 3843 |
| 300 | Friendly Quick Draw | Baby Mario (Superstar Mario) | Neutral | 3 | First-Strike Advantage | 5190 + 4888 |
| 1287 | Friendly Puncher | Spring Man | Neutral | 3 | Fist Attack ↑ | 6187 + 2062 |
| 49 | Friendly Floater | King Boo | Neutral | 3 | Floaty Jumps | 3020 + 3338 |
| 35 | Friendly Kicker | Waluigi | Neutral | 3 | Foot Attack ↑ | 5362 + 2887 |
| 1076 | Friendly Giant Toppler | Soma Cruz | Neutral | 3 | Giant Killer | 6275 + 4734 |
| 127 | Friendly Carpenter | Mini Mario & Hammers | Neutral | 3 | Hammer Duration ↑ | 4789 + 3468 |
| 1104 | Friendly Casualty | Master Core | Neutral | 3 | Initial Damage 30% | 5405 + 4161 |
| 829 | Friendly Magnet | Tom Nook (Nookington's) | Neutral | 3 | Item Gravitation | 2157 + 5546 |
| 953 | Friendly Jumper | Mecha-Fiora | Neutral | 3 | Jump ↑ | 4404 + 5171 |
| 1044 | Friendly Tin Can | Octobot King | Neutral | 3 | Made of Metal | 4144 + 4963 |
| 203 | Friendly Mage | Twinrova | Neutral | 3 | Magic Attack ↑ | 4350 + 3936 |
| 1389 | Friendly Sorcerer | Rhea | Neutral | 3 | Magic Attack ↑ | 4698 + 3617 |
| 1100 | Friendly Mind Reader | Tabuu | Neutral | 3 | PSI Attack ↑ | 5883 + 3683 |
| 832 | Friendly Fast Starter | K.K. Slider | Neutral | 3 | Running Start | 3903 + 4676 |
| 513 | Friendly Wrecker | Giratina (Origin Forme) | Neutral | 3 | Shield Damage ↑ | 5736 + 4789 |
| 708 | Friendly Gunslinger | Three Sacred Treasures | Neutral | 3 | Shooting Items Power ↑ | 3877 + 3652 |
| 917 | Friendly Crack Shot | Star Force Mega Man | Neutral | 3 | Shooting Items ↑ | 4663 + 4053 |
| 602 | Friendly Sprinter | Jack Levin | Neutral | 3 | Speed ↑ | 3077 + 3686 |
| 814 | Friendly Plodder | Plasm Wraith | Neutral | 3 | Speed ↓ | 4296 + 4654 |
| 178 | Friendly Fencer | Link (The Legend of Zelda) | Neutral | 3 | Sword Attack ↑ | 4802 + 4707 |
| 94 | Friendly Sugar Cube | Paper Mario | Neutral | 3 | Water Weakness | 5042 + 3962 |
| 234 | Friendly Duelist | Link (A Link Between Worlds) | Neutral | 3 | Weapon Attack ↑ | 4347 + 3933 |
| 1181 | Friendly Featherweight | Starfy | Neutral | 3 | Weight ↓ | 4908 + 4016 |
| 994 | Savage Purist | Akuma | Attack | 0 | - | 7941 + 5294 |
| 1430 | Savage Tinderbox | Zombie | Attack | 0 | Fire Weakness | 4276 + 2202 |
| 1364 | Savage Fencer | Haohmaru | Attack | 0 | Sword Attack ↑ | 5989 + 3910 |
| 1231 | Savage Heavyweight | T-Rex | Attack | 0 | Weight ↑ | 3992 + 2717 |
| 161 | Savage Featherweight | Klaptrap | Attack | 0 | Weight ↓ | 4728 + 2717 |
| 243 | Fierce Purist | Calamity Ganon | Attack | 1 | - | 6165 + 6165 |
| 1383 | Fierce Tank | Edelgard - Five Years Later | Attack | 1 | Armor Knight | 3754 + 6530 |
| 1510 | Fierce Slugger | Terra | Attack | 1 | Battering Items Power ↑ | 4992 + 2515 |
| 674 | Fierce Electrician | Owain | Attack | 1 | Electric Attack ↑ | 2580 + 1720 |
| 151 | Fierce Lightning Rod | Enguarde | Attack | 1 | Electric Weakness | 4306 + 3315 |
| 1452 | Fierce Firestarter | Ifrit | Attack | 1 | Fire Attack ↑ | 5890 + 3534 |
| 379 | Fierce Puncher | Knuckle Joe | Attack | 1 | Fist Attack ↑ | 4766 + 3381 |
| 487 | Fierce Kicker | Blaziken | Attack | 1 | Foot Attack ↑ | 4097 + 2789 |
| 56 | Fierce Overcharger | Boom Boom & Pom Pom | Attack | 1 | Hyper Smash Attacks | 3877 + 4552 |
| 42 | Fierce Steamroller | Banzai Bill | Attack | 1 | Impact Run | 4708 + 2480 |
| 493 | Fierce Jumper | Salamence | Attack | 1 | Jump ↑ | 4115 + 3041 |
| 97 | Fierce Mage | Kammy Koopa | Attack | 1 | Magic Attack ↑ | 2231 + 2727 |
| 960 | Fierce Statue | Metal Face | Attack | 1 | Metal and Giant | 5882 + 4529 |
| 1335 | Fierce Bruiser | Great Sabrecat | Attack | 1 | Physical Attack ↑ | 5939 + 3877 |
| 150 | Fierce Sprinter | Rambi | Attack | 1 | Speed ↑ | 3087 + 4631 |
| 66 | Fierce Wrestler | King Bob-omb | Attack | 1 | Strong Throw | 3590 + 3248 |
| 208 | Fierce Fencer | Fierce Deity Link | Attack | 1 | Sword Attack ↑ | 7252 + 3258 |
| 421 | Fierce Sugar Cube | Charmander | Attack | 1 | Water Weakness | 3150 + 2577 |
| 131 | Fierce Heavyweight | Rabbid Kong | Attack | 1 | Weight ↑ | 3209 + 1069 |
| 162 | Bold Purist | Kaptain K. Rool | Attack | 2 | - | 5609 + 4974 |
| 665 | Bold Tank | Black Knight | Attack | 2 | Armor Knight | 5820 + 4667 |
| 1194 | Bold Lucky Charm | Wandering Samurai (Rhythm Heaven Fever) | Attack | 2 | Critical Hit ↑ | 5652 + 3179 |
| 646 | Bold High Roller | Lyn (Blade Lord) | Attack | 2 | Critical Hit ↑ ↑ | 6005 + 4530 |
| 1011 | Bold Dodger | Cutie J | Attack | 2 | Easier Dodging | 6166 + 5467 |
| 242 | Bold Electrician | Urbosa | Attack | 2 | Electric Attack ↑ | 4046 + 2586 |
| 1362 | Bold Firestarter | Kyo Kusanagi | Attack | 2 | Fire Attack ↑ | 4967 + 3902 |
| 476 | Bold Tinderbox | Scizor | Attack | 2 | Fire Weakness | 4504 + 3195 |
| 499 | Bold Firefighter | Primal Groudon | Attack | 2 | Fire/Explosion Resist ↑ | 5367 + 4391 |
| 1476 | Bold Kickboxer | Heihachi Mishima | Attack | 2 | Fist & Foot Attack ↑ | 6009 + 4090 |
| 1440 | Bold Puncher | Tifa | Attack | 2 | Fist Attack ↑ | 5322 + 3548 |
| 1483 | Bold Kicker | Paul Phoenix & Marshall Law | Attack | 2 | Foot Attack ↑ | 3659 + 2993 |
| 711 | Bold Colossus | Medusa (Kid Icarus: Uprising) | Attack | 2 | Giant | 6066 + 4963 |
| 679 | Bold Jumper | Hinoka | Attack | 2 | Jump ↑ | 4649 + 3366 |
| 286 | Bold Vampire | Nightmare | Attack | 2 | Lifesteal | 3857 + 4437 |
| 684 | Bold Mage | Leo | Attack | 2 | Magic Attack ↑ | 4005 + 3624 |
| 96 | Bold Fire-Breather | Paper Bowser (Paper Mario: Sticker Star) | Attack | 2 | Mouthful of Curry | 5768 + 4719 |
| 585 | Bold Mind Reader | Kumatora | Attack | 2 | PSI Attack ↑ | 3500 + 2535 |
| 1418 | Bold Sprinter | Kid Cobra | Attack | 2 | Speed ↑ | 5499 + 3370 |
| 813 | Bold Plodder | Burrowing Snagret | Attack | 2 | Speed ↓ | 4687 + 3913 |
| 1505 | Bold Fencer | Riku | Attack | 2 | Sword Attack ↑ | 5876 + 3451 |
| 789 | Bold Perfectionist | Super Shadow | Attack | 2 | Undamaged Attack & Speed ↑ | 5922 + 5147 |
| 100 | Bold Sugar Cube | Mr. L | Attack | 2 | Water Weakness | 4210 + 3176 |
| 908 | Bold Skirmisher | Zero (Z-Saber) | Attack | 2 | Weapon Attack & Move Speed ↑ | 6118 + 4340 |
| 291 | Bold Heavyweight | Omega Ridley | Attack | 2 | Weight ↑ | 5778 + 4271 |
| 987 | Bold Featherweight | Vega | Attack | 2 | Weight ↓ | 3770 + 4337 |
| 343 | Eager Purist | Dark Matter | Attack | 3 | - | 5398 + 4691 |
| 1013 | Eager Underdog | Rodin, the Infinite One | Attack | 3 | Critical-Health Attack ↑ | 6262 + 4263 |
| 352 | Eager Demolitionist | Dark Daroach | Attack | 3 | Fire & Explosion Attack ↑ | 5763 + 4715 |
| 557 | Eager Firestarter | Solgaleo | Attack | 3 | Fire Attack ↑ | 2913 + 5410 |
| 112 | Eager Tinderbox | Papercraft Mario | Attack | 3 | Fire Weakness | 3068 + 1920 |
| 1294 | Eager Puncher | Akira | Attack | 3 | Fist Attack ↑ | 5245 + 4292 |
| 221 | Eager Steamroller | Beast Ganon | Attack | 3 | Impact Run | 6484 + 3974 |
| 570 | Eager Casualty | Flying Man | Attack | 3 | Initial Damage 30% | 4822 + 3083 |
| 356 | Eager Jumper | Landia | Attack | 3 | Jump ↑ | 3372 + 2442 |
| 594 | Eager Sprinter | Samurai Goroh | Attack | 3 | Speed ↑ | 6656 + 2852 |
| 140 | Eager Plodder | Cranky Kong | Attack | 3 | Speed ↓ | 4155 + 3992 |
| 682 | Eager Fencer | Xander | Attack | 3 | Sword Attack ↑ | 4357 + 5218 |
| 249 | Eager Shapeshifter | King of Hyrule | Attack | 3 | Transformation Duration ↑ | 4803 + 3930 |
| 588 | Ironclad Purist | Absolutely Safe Capsule | Shield | 0 | - | 0 + 10000 |
| 316 | Ironclad Firestarter | Don Bongo | Shield | 0 | Fire Attack ↑ | 3187 + 3522 |
| 229 | Ironclad Plodder | The Imprisoned | Shield | 0 | Speed ↓ | 5413 + 3248 |
| 354 | Ironclad Fencer | Galacta Knight | Shield | 0 | Sword Attack ↑ | 6673 + 5459 |
| 230 | Stubborn Purist | Demise | Shield | 1 | - | 5560 + 4369 |
| 1310 | Stubborn Slugger | Ryuji Sakamoto | Shield | 1 | Battering Items Power ↑ | 5153 + 2054 |
| 556 | Stubborn Electrician | Tapu Koko | Shield | 1 | Electric Attack ↑ | 4324 + 3758 |
| 65 | Stubborn Lightning Rod | Big Urchin | Shield | 1 | Electric Weakness | 3618 + 3618 |
| 63 | Stubborn Firestarter | Dry Bowser | Shield | 1 | Fire Attack ↑ | 4579 + 6455 |
| 339 | Stubborn Tinderbox | Whispy Woods | Shield | 1 | Fire Weakness | 3565 + 5461 |
| 872 | Stubborn Puncher | Duo | Shield | 1 | Fist Attack ↑ | 3241 + 3583 |
| 279 | Stubborn Colossus | Mother Brain (2nd Form) | Shield | 1 | Giant | 5302 + 5197 |
| 535 | Stubborn Overcharger | Keldeo (Resolute Form) | Shield | 1 | Hyper Smash Attacks | 5727 + 5182 |
| 129 | Stubborn Jumper | Rabbid Peach | Shield | 1 | Jump ↑ | 2882 + 3669 |
| 875 | Stubborn Groundhog | Mettaur | Shield | 1 | Jump ↓ | 1510 + 4531 |
| 185 | Stubborn Mage | Agahnim | Shield | 1 | Magic Attack ↑ | 2960 + 3546 |
| 773 | Stubborn Statue | Sahelanthropus | Shield | 1 | Metal and Giant | 4208 + 3657 |
| 494 | Stubborn Mind Reader | Metagross | Shield | 1 | PSI Attack ↑ | 1801 + 5405 |
| 1367 | Stubborn Gunslinger | Ralf & Clark | Shield | 1 | Shooting Items Power ↑ | 4468 + 2738 |
| 482 | Stubborn Sprinter | Raikou, Entei, & Suicune | Shield | 1 | Speed ↑ | 4665 + 4759 |
| 1415 | Stubborn Wrestler | Master Mummy | Shield | 1 | Strong Throw | 2414 + 4792 |
| 183 | Stubborn Fencer | Darknut | Shield | 1 | Sword Attack ↑ | 2398 + 4453 |
| 367 | Stubborn Stoic | Angry Scarfy | Shield | 1 | Unflinching Charged Smashes | 4082 + 3080 |
| 1224 | Stubborn Splasher | Kurikin | Shield | 1 | Water Attack ↑ | 1959 + 2122 |
| 438 | Stubborn Sugar Cube | Geodude | Shield | 1 | Water Weakness | 2143 + 3283 |
| 1102 | Stubborn Heavyweight | Master Beast | Shield | 1 | Weight ↑ | 5841 + 3145 |
| 1259 | Stubborn Featherweight | Sakura Samurai | Shield | 1 | Weight ↓ | 4542 + 3497 |
| 662 | Steady Acrobat | Queen Elincia | Shield | 2 | Additional Midair Jump | 4526 + 5999 |
| 190 | Steady Party Crasher | Zelda (Ocarina of Time) | Shield | 2 | Assist Killer | 4154 + 7227 |
| 247 | Steady Gambler | Zelda (The Wind Waker) | Shield | 2 | Chance of Double Final Smash | 4844 + 6165 |
| 423 | Steady Lightning Rod | Blastoise | Shield | 2 | Electric Weakness | 3176 + 4210 |
| 787 | Steady Purist | Hero Chao | Shield | 2 | - | 5091 + 4606 |
| 528 | Steady Firestarter | Reshiram | Shield | 2 | Fire Attack ↑ | 3621 + 4426 |
| 888 | Steady Tinderbox | Wood Man | Shield | 2 | Fire Weakness | 3165 + 3869 |
| 988 | Steady Puncher | Sagat | Shield | 2 | Fist Attack ↑ | 5210 + 2805 |
| 984 | Steady Kicker | Guile | Shield | 2 | Foot Attack ↑ | 2555 + 7464 |
| 1018 | Steady Mirror | Father Balder | Shield | 2 | Franklin Badge Equipped | 4873 + 4408 |
| 273 | Steady Medic | Light Suit | Shield | 2 | Healing Shield | 4526 + 5999 |
| 1385 | Steady Overcharger | Dimitri - Five Years Later (Fire Emblem) | Shield | 2 | Hyper Smash Attacks | 6582 + 3097 |
| 345 | Steady Jumper | Dyna Blade | Shield | 2 | Jump ↑ | 5813 + 4756 |
| 1020 | Steady Mage | Prophet | Shield | 2 | Magic Attack ↑ | 3082 + 3273 |
| 574 | Steady Mind Reader | Poo | Shield | 2 | PSI Attack ↑ | 4633 + 3791 |
| 604 | Steady Sprinter | Black Shadow | Shield | 2 | Speed ↑ | 5522 + 4518 |
| 834 | Steady Plodder | Don | Shield | 2 | Speed ↓ | 3876 + 3876 |
| 811 | Steady Glutton | Empress Bulblax | Shield | 2 | Stats ↑ ↑ after Eating | 4454 + 6150 |
| 915 | Steady Fencer | ProtoMan.EXE | Shield | 2 | Sword Attack ↑ | 3907 + 4148 |
| 259 | Steady Martyr | Zelda (Spirit Tracks) | Shield | 2 | Trade-Off Ability ↑ | 3989 + 4408 |
| 718 | Steady Grudge Holder | Hades (Final Form) | Shield | 2 | Trade-Off Attacks ↑ | 7006 + 4574 |
| 969 | Steady Splasher | Nia | Shield | 2 | Water Attack ↑ | 4192 + 3430 |
| 483 | Steady Sugar Cube | Tyranitar | Shield | 2 | Water Weakness | 3799 + 3954 |
| 1081 | Careful Purist | Dark Emperor | Shield | 3 | - | 6406 + 4183 |
| 1460 | Careful Survivor | Rex (Master Driver) | Shield | 3 | Critical-Health Stats ↑ | 5436 + 5773 |
| 441 | Careful Electrician | Magneton | Shield | 3 | Electric Attack ↑ | 1876 + 1802 |
| 287 | Careful Casualty | Mecha Ridley | Shield | 3 | Initial Damage 30% | 3176 + 2598 |
| 620 | Careful Jumper | Caeda | Shield | 3 | Jump ↑ | 4041 + 5467 |
| 688 | Careful Leaper | Tsubasa Oribe (Carnage Form) | Shield | 3 | Jump ↑ | 3822 + 4487 |
| 1512 | Careful Mage | Aqua | Shield | 3 | Magic Attack ↑ | 2931 + 5565 |
| 572 | Careful Mind Reader | Paula | Shield | 3 | PSI Attack ↑ | 3392 + 6164 |
| 769 | Careful Plodder | Metal Gear REX | Shield | 3 | Speed ↓ | 3557 + 4092 |
| 698 | Careful Wrestler | Octopus | Shield | 3 | Strong Throw | 4374 + 5135 |
| 1055 | Careful Fencer | Alucard | Shield | 3 | Sword Attack ↑ | 5800 + 3708 |
| 1144 | Careful Shapeshifter | Prince of Sablé | Shield | 3 | Transformation Duration ↑ | 4679 + 5836 |
| 200 | Careful Splasher | Ruto | Shield | 3 | Water Attack ↑ | 3370 + 4559 |
| 497 | Careful Ice Bather | Primal Kyogre | Shield | 3 | Water/Freezing Resist ↑ | 4334 + 4790 |
| 634 | Careful Duelist | Sirius | Shield | 3 | Weapon Attack ↑ | 5794 + 4740 |
| 28 | Careful Featherweight | Cat Princess Peach | Shield | 3 | Weight ↓ | 4853 + 4134 |
| 1110 | Ruthless Purist | Bytans | Grab | 0 | - | 2430 + 2970 |
| 1125 | Ruthless Lightning Rod | Fish | Grab | 0 | Electric Weakness | 3337 + 4079 |
| 502 | Ruthless Mind Reader | Deoxys (Normal Forme) | Grab | 0 | PSI Attack ↑ | 6641 + 4908 |
| 750 | Grabby Purist | Liquid Snake | Grab | 1 | - | 5322 + 5765 |
| 521 | Grabby Lightning Rod | Oshawott | Grab | 1 | Electric Weakness | 3530 + 2209 |
| 207 | Grabby Tinderbox | Deku Link | Grab | 1 | Fire Weakness | 4328 + 3687 |
| 124 | Grabby Kicker | Waluigi (Super Mario Strikers) | Grab | 1 | Foot Attack ↑ | 3271 + 2959 |
| 1467 | Grabby Quarterback | Arthur | Grab | 1 | Item Throw ↑ | 6866 + 2670 |
| 838 | Grabby Jumper | Gulliver | Grab | 1 | Jump ↑ | 3279 + 3279 |
| 204 | Grabby Groundhog | ReDead | Grab | 1 | Jump ↓ | 2688 + 3636 |
| 656 | Grabby Mage | Lyon | Grab | 1 | Magic Attack ↑ | 3803 + 3049 |
| 464 | Grabby Mind Reader | Mega Mewtwo Y | Grab | 1 | PSI Attack ↑ | 5516 + 3833 |
| 88 | Grabby Sprinter | Cheep Charger | Grab | 1 | Speed ↑ | 2190 + 2571 |
| 1069 | Grabby Plodder | Mummy | Grab | 1 | Speed ↓ | 3640 + 4360 |
| 138 | Grabby Wrestler | Donkey Kong Jr. | Grab | 1 | Strong Throw | 4143 + 3529 |
| 906 | Grabby Bulwark | Full Armor X | Grab | 1 | Super Armor | 3918 + 3206 |
| 785 | Grabby Splasher | Chaos | Grab | 1 | Water Attack ↑ | 2898 + 3614 |
| 446 | Grabby Sugar Cube | Cubone | Grab | 1 | Water Weakness | 2601 + 3115 |
| 1258 | Grabby Heavyweight | Mallo | Grab | 1 | Weight ↑ | 4117 + 3578 |
| 90 | Grabby Featherweight | Biddybuggy | Grab | 1 | Weight ↓ | 3548 + 4515 |
| 1054 | Crafty Acrobat | Maria Renard (Symphony of the Night) | Grab | 2 | Additional Midair Jump | 5362 + 4387 |
| 451 | Crafty Gambler | Mega Kangaskhan | Grab | 2 | Chance of Double Final Smash | 5003 + 3852 |
| 545 | Crafty Comeback Kid | Zygarde (Complete Forme) | Grab | 2 | Critical-Health Healing | 5348 + 5139 |
| 402 | Crafty Survivor | Andross (True Form) | Grab | 2 | Critical-Health Stats ↑ | 5101 + 5988 |
| 715 | Crafty Dodger | Amazon Pandora | Grab | 2 | Easier Dodging | 5552 + 4188 |
| 567 | Crafty Electrician | Lloyd | Grab | 2 | Electric Attack ↑ | 3753 + 4318 |
| 453 | Crafty Lightning Rod | Staryu | Grab | 2 | Electric Weakness | 2501 + 2263 |
| 477 | Crafty Tinderbox | Heracross | Grab | 2 | Fire Weakness | 2310 + 5390 |
| 781 | Crafty Puncher | Knuckles | Grab | 2 | Fist Attack ↑ | 4341 + 3698 |
| 54 | Crafty Colossus | Petey Piranha | Grab | 2 | Giant | 4862 + 3978 |
| 342 | Crafty Purist | Nightmare Wizard | Grab | 2 | - | 5950 + 5069 |
| 1078 | Crafty Jumper | Kid Dracula | Grab | 2 | Jump ↑ | 3196 + 4068 |
| 833 | Crafty Groundhog | Resetti | Grab | 2 | Jump ↓ | 4876 + 4592 |
| 206 | Crafty Vampire | Skull Kid & Majora's Mask | Grab | 2 | Lifesteal | 3990 + 5985 |
| 666 | Crafty Mage | Micaiah | Grab | 2 | Magic Attack ↑ | 4430 + 3625 |
| 759 | Crafty Scrapper | Big Boss | Grab | 2 | Metal Killer | 6190 + 5380 |
| 565 | Crafty Mind Reader | Ninten | Grab | 2 | PSI Attack ↑ | 5448 + 4641 |
| 763 | Crafty Marksman | Revolver Ocelot (Metal Gear Solid V) | Grab | 2 | Shooting Attack ↑ | 4769 + 4062 |
| 93 | Crafty Sprinter | Master Cycle | Grab | 2 | Speed ↑ | 5471 + 4568 |
| 1101 | Crafty Plodder | Master Giant | Grab | 2 | Speed ↓ | 6197 + 3337 |
| 1140 | Crafty Wrestler | Sukapon | Grab | 2 | Strong Throw | 5265 + 4764 |
| 1207 | Crafty Pitcher | Super Chibi-Robo | Grab | 2 | Thrown Items ↑ | 4890 + 4424 |
| 484 | Crafty Splasher | Lugia | Grab | 2 | Water Attack ↑ | 4859 + 3975 |
| 1200 | Crafty Heavyweight | Sumo Brothers | Grab | 2 | Weight ↑ | 2191 + 1619 |
| 1331 | Crafty Anvil | King Slime | Grab | 2 | Weight ↑ ↑ | 4989 + 4250 |
| 914 | Playful Purist | MegaMan.EXE | Grab | 3 | - | 5321 + 4718 |
| 223 | Playful Charger | Wolf Link & Midna | Grab | 3 | Dash Attack ↑ | 5258 + 5258 |
| 776 | Playful Electrician | Dr. Eggman | Grab | 3 | Electric Attack ↑ | 5537 + 4009 |
| 1169 | Playful Power Plant | Isaac (Dark Dawn) | Grab | 3 | Energy Shot Attack/Resistance ↑ | 6362 + 4154 |
| 940 | Playful Puncher | Super Macho Man | Grab | 3 | Fist Attack ↑ | 5224 + 4361 |
| 547 | Playful Mirror | Mega Diancie | Grab | 3 | Franklin Badge Equipped | 4202 + 6304 |
| 505 | Playful Casualty | Mega Lucario | Grab | 3 | Initial Damage 30% | 4966 + 2979 |
| 32 | Playful Magnet | Captain Toad | Grab | 3 | Item Gravitation | 4454 + 4636 |
| 518 | Playful Jumper | Shaymin (Sky Forme) | Grab | 3 | Jump ↑ | 5415 + 5100 |
| 629 | Playful Leaper | Pegasus Sisters | Grab | 3 | Jump ↑ | 3806 + 3375 |
| 281 | Playful Groundhog | Queen Metroid | Grab | 3 | Jump ↓ | 5645 + 4906 |
| 1161 | Playful Paper Plane | Ray Mk III | Grab | 3 | Lightweight | 4752 + 3512 |
| 348 | Playful Mage | Marx (True Form) | Grab | 3 | Magic Attack ↑ | 6333 + 4135 |
| 1340 | Playful Sorcerer | Mumbo Jumbo | Grab | 3 | Magic Attack ↑ | 4578 + 3671 |
| 989 | Playful Mind Reader | M. Bison | Grab | 3 | PSI Attack ↑ | 5187 + 4331 |
| 981 | Playful Bruiser | Chun-Li | Grab | 3 | Physical Attack ↑ | 4184 + 4533 |
| 778 | Playful Sprinter | Super Sonic | Grab | 3 | Speed ↑ | 5537 + 4009 |
| 137 | Playful Wrestler | Donkey Kong & Lady | Grab | 3 | Strong Throw | 5967 + 3580 |
| 1309 | Playful Fencer | Morgana | Grab | 3 | Sword Attack ↑ | 4490 + 3825 |
| 146 | Playful Pitcher | Dixie Kong & Kiddy Kong | Grab | 3 | Thrown Items ↑ | 5531 + 5004 |
| 549 | Playful Juggler | Hoopa (Unbound) | Grab | 3 | Toss & Meteor | 5164 + 3976 |
| 920 | Playful Shapeshifter | Model ZX | Grab | 3 | Transformation Duration ↑ | 3680 + 3011 |
| 1387 | Playful Skirmisher | Claude - Five Years Later | Grab | 3 | Weapon Attack & Move Speed ↑ | 4356 + 4719 |
| 770 | Playful Heavyweight | Metal Gear RAY | Grab | 3 | Weight ↑ | 3592 + 1934 |
| 321 | Playful Featherweight | Yarn Yoshi | Grab | 3 | Weight ↓ | 3928 + 3774 |
