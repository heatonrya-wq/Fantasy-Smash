# Types of main traits

Every main trait in Ultimate has a type: attack, shield, grab or neutral. Ryan asked on December 23, 2026 for this rock-paper-scissors to be reflected. Ryan said yes to scouting and to a mark and a card for every trait the same day. Favorite types for AI owners and the spare trait still wait for Ryan.

## What is true

| Question | Answer | Where from |
| --- | --- | --- |
| How strong is it? | A hit does **1.3 times** the damage when the attacker's type beats the type of the fighter it hits, and **0.85 times** the other way round | The game's file `fighter/common/param/spirits.prc`: `attribute_weak_damage_mul` 1.3 and `attribute_strong_damage_mul` 0.85. [SmashWiki](https://www.ssbwiki.com/Spirit) has the same numbers |
| Who beats whom? | Attack beats grab, grab beats shield, shield beats attack | `0x6c6990` and SmashWiki |
| Dealt or taken? | It is worked out once for a hit, from the two fighters in it. So a fighter with the better type deals more to that opponent and takes less from it | `0x6c6990` gets both fighters and returns one number |
| In 3v3? | Every pair counts by itself. A fighter can be ahead against one opponent and behind against another | Same |
| Trait level? | Not part of it. The bonus is the same at level 1 and level 99 | Same: only the two types are read |
| Neutral? | Always 1: nothing gained or lost, against anyone | Same: any type other than 1 to 3 gives 1 |
| Shots and other weapons? | They take their owner's type | `0x893650` copies it |

**Measured on December 23, 2026: the bonus is on, and it ran backwards.** `tools/runner/type_check.py` compares single attacks that hit two fighters on one frame. In the first 28 recorded trait matches the sizes were the game's own, but every pair was the wrong way round: attack hit shield x1.31 and grab x0.85, shield hit grab x1.30 and attack x0.85, grab hit attack x1.30 and shield x0.85.

**Why:** the menus count attack 1, shield 2, grab 3. A battle counts attack 1, grab 2, shield 3. The game turns one into the other as it fills a fighter's block (`0x17889f4`), and we gave it the menus' numbers. `ultimate_spirits.py` now does the same (`BATTLE_TYPE`), so matches follow real Smash and the site. The game's reverse switch (`0x6c6a38`) has nothing to do with it.

**Proven the same day on the first 10 matches with the fix:** attack hits grab x1.30, shield hits attack x1.32, grab hits shield x1.31, shield hits grab x0.85, grab hits attack x0.85 (8 to 48 double hits each). Attack on shield had only 5 double hits, from 0.85 to 1.78 with other traits in play, so that pair is not measured by itself yet. It follows from the same rule in the game. The trait tests' report counts the type advantage of the older matches the other way round, which it sees from the number the game held. Not checked: thrown items, Assist Trophies, Final Smashes.

### How the 143 main traits are spread

| Type | Traits | Attack + defense at level 99: lowest, middle, highest | Strongest |
| --- | --- | --- | --- |
| Attack | 35 | 6,035, 9,537, 13,235 | Savage Purist |
| Shield | 37 | 6,041, 9,509, 12,132 | Ironclad Fencer |
| Grab | 38 | 5,716, 9,540, 11,570 | Crafty Scrapper |
| Neutral | 33 | 4,762, 9,107, 12,400 | Lone Lamplighter, Lone Candle Snuffer |

No type is rare and none is clearly stronger. Attack traits lean to attack and shield traits to defense.

### Next to a trait's strength

Worked out from attack, defense and type with SmashWiki's formulas (damage x (1 + attack x 0.0004), divided by 1 + defense x 0.0006). It leaves out what the traits' effects do.

- Of all pairs where the weaker trait has the better type, at the same level, the weaker one comes out ahead in 73% at level 1 and 78% at level 99.
- Savage Purist is the strongest of all. The best shield trait, Ironclad Fencer, beats it by a good margin (1.4 to 1 in damage dealt against damage taken).

### When the trait matches will know

`spirit_stats.py` has one value for it, "type advantage", for each pair of opponents. After the 12 matches looked at here it says nothing. With traits dealt at random the two sides differ by about 1.9 pairs, so after 1,000 matches the value should be known to within about 0.07 on the report's scale. That is an estimate from the plan, not a result. The site shows no strength.

## Where the site shows it

One sign for each type (`apps/web/components/trait-type.tsx`): a sword, a shield, a claw or a ring. The word is beside it, or read out by a screen reader where the sign stands alone in a chat message, so nothing depends on colour. **Extra and negative traits have no type:** none of the 600 extra ones has one in the game's data. They get a plus or a minus.

**One card for a trait** (`trait-card.tsx`), by pointer, keyboard or tap: name, type, level where a copy has one, what it does, what it hits harder and weaker, and points once prices are final. It loads from `/tips/trait/<number>`, which only knows what the Traits page shows. It says nothing about who owns a trait, so it can't give away a hidden one. An option in a dropdown can't hold a card.

**The numbers are on** (`SHOW_NUMBERS` in `traitTypes.ts`): the site says "30% harder" and "15% weaker".

**Scouting:** `owners[].typesPlayed` in the owner's view counts main traits by type and week, from locked matches only, each fighter once a week. `types-played.tsx` shows it. `trait-rivals.tsx` puts it in the week plan, with the types the opponents own. In the traits form, each chosen trait is a name that opens its card, under the list for the main trait and with its own × for the others.


- **Traits page:** in the table, and in the rule about who hits whom harder. "Show" already filters by type.
- **Owner's page:** next to each fighter's main trait, in the list of main traits, and above the traits what this week's opponents own and have played. The page only gets the copies the API sends, and those leave out what no match has shown yet.
- **Trades:** next to every main trait, in offers and in the form, with its card.
- **Match page and the show before a match:** each fighter's type and one line such as "Hits Kirby harder, and Mario weaker". Both read the locked match, so there is nothing before the lock.
- **League chat:** main traits named by AI owners get their sign and card. What people write is left as it is.
- **How to Play:** the triangle, and that a team with one of each is never ahead or behind.

Who beats whom is in one place: `apps/api/src/domain/traitTypes.ts`.

## As a game

**Is it a choice today? Half.** The team part is real: a team with one attack, one shield and one grab is always even on types, whatever it meets, because every opponent is ahead of one of them and behind another. Three of one type is a gamble: up to 9 pairs ahead or 9 behind. But an owner has little to guess from, so many will just take the strongest trait.

| Idea | Fun | Abuse | Match PC | Cost |
| --- | --- | --- | --- | --- |
| **1. Scouting:** the types an owner played in locked matches, week by week | You read a person: "he always brings two grabs" | None: all of it is public already. Bluffing is part of it | Nothing | Small, display only |
| **2. AI owners with a favorite type,** which fits their character and shows in what they say | A riddle new players can solve and win with | A known favorite can be farmed. Keep it at about two picks in three, and never say the week's plan | Nothing | Small: a weight in how they pick |
| **3. A spare:** one more main trait for each team in the week plan. Until 2 minutes before a match, its owner may put it in for one fighter. The other side sees it at the lock | The guess right before a match, and a bluff | Helps owners who are awake, so AI owners and absent ones need a fair default (keep the plan). A spare must be one of the plan's hidden choices, or it tells what is coming | Nothing: the match is locked after it | Medium: plan, API, page, AI owners |
| 4. Prices by how common a type is | Pushes against everyone taking the same | Prices move under owners' feet, and the four types are about even already | Nothing | Medium. **Not worth it** |
| 5. A bonus for a mix of types on a team | Rewards planning | A mix is already the safe choice, so it would become the only one | Nothing | Small. **Would harm the game** |
| 6. A line on the show: "Riptide brought three grabs into three shields" | Teaches newcomers | None | Nothing | Small, good after 1 |

**Ryan approved 1. Recommended next: 2, then 3** once a few weeks show whether people read each other. 6 can go with 1. For Ryan: 2 and 3 change how the league plays and need a yes.
