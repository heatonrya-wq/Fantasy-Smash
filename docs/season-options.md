# Season options for the other Smash games

December 20, 2026 · Ryan approved the Brawl, Smash 4 and Ultimate season formats below. Ryan chose Smash Remix doubles for Smash 64. Bonus eligibility remains open. Melee stays as designed. These are planning decisions only.

Use the [season decisions](design-spec.md#10-multi-game-support) and the [runner plan's provisional counts](multi-game-plan.md#steps). A club is a CPU team in the standings. Owners still draft individual fighters for free fantasy leagues. Remix uses a separate roster from the original Smash 64 runner.

| Game | Recommended clubs | Regular season | Sets per week | Games per week | Fighter playoffs |
| --- | --- | --- | ---: | ---: | --- |
| Smash Remix (base plan) | 15 pairs | 14 weeks, 210 sets | 15 | 30–45 | Top 6, first two get byes |
| Brawl | 13 voter-managed trios | 12 weeks, 156 sets | 13 | 26–39 | Top 6, first two get byes |
| Smash 4 | 29 pairs across one league | 12 weeks, 348 sets | 29 | 58–87 | Top 8 |
| Ultimate | 32 trios | 12 weeks, 384 sets | 32 | 96 | Top 8 |

Every club plays once at home and once away each week on different days. Use one table per game except Ultimate, rank by set wins and break ties by head-to-head where comparable, then game differential and a published preseason draw. Seed single elimination high against low, reseeding after each round. Fantasy finishes in the last regular week. Keep fighter playoffs on separate dates.

## Smash 64 — Smash Remix doubles

Ryan chose Remix doubles over original singles. Use each eligible fighter once, best of three in the regular season and best of five in the playoffs.

**Smash Remix doubles.** [SmashWiki's roster breakdown](https://www.ssbwiki.com/Smash_Remix) lists 12 originals plus 18 regular additions for version 2.0.1. The baseline below uses the 30 main fighters. This gives 15 permanent pairs, two more than Melee, and keeps partner chemistry, CPU trades and team voting. Give each pair two stages per partner. Number clubs 0–14 and host the club k places ahead modulo 15, visiting the club k places behind. Use offsets 1–7, then 9–14, then 8. Each opponent visits once. Split weekly cycles across up to three dates.

**Shorter Remix option.** For 12 weeks use offsets 1–7 then 10–14. All clubs face ten rivals twice and four once for 180 sets. Rotate the single meetings next season. Use the same six-team playoff.

Treat Remix as a separate build. Verify its roster IDs, CPU behavior, stage and item settings, results and trace accuracy independently before relying on the original game's runner. Keep records separate across builds. The existing G.1 doubles tests remain unchanged.

**Ryan's decision, December 20, 2026: 39 fighters in 13 trios.** The 30 main fighters plus Lucas, Dark Samus, Roy, Lanky Kong, Peppy, Slippy, Dr. Luigi, Dragon King and Ebisumaru. This replaces the 36-fighter pairs choice made earlier the same day. Clubs are trios, as in the Brawl format: each set is three doubles games, AB, BC and CA, so every fighter plays two games per set. The season copies Melee's (design spec section 2), which also has 13 clubs: the same conferences and divisions (A1 4 clubs; A2, B1, B2 3 each), the same 12-week regular season with 2 sets per club per week and no byes (24 sets per club, 12 home and 12 away, 156 sets in all), the solver schedule already confirmed for Melee, and the same 6-club playoff with byes for the top 2 seeds. A regular-season set is the three trio games (468 games in all; each fighter plays 48). A playoff set is best of five, continuing the rotation AB, BC, CA, AB, BC. Ryan chose this over a round-robin. Other bonus entries (J and E variants, Metal, Giant and Giga characters, Super Sonic, Mad Piano, Polygons, Sandbag, Master Hand) stay out. Ryan expects to revisit the pool as Remix adds fighters. IDs: `LEAGUE_POOL` in `tools/runner/remix_catalog.py`.

### Bonus eligibility for review

[SmashWiki lists 16 bonus entries](https://www.ssbwiki.com/Smash_Remix), grouping Polygon Fighters together. Lucas and Dark Samus were main fighters until 2.0.0 moved them for debut-era reasons. That makes them the first candidates to test. Their current CPU balance is unverified.

| Option | Draft pool | Pairs | Schedule |
| --- | ---: | ---: | --- |
| Main roster only | 30 | 15 | 14 weeks, 210 sets |
| Add Lucas and Dark Samus (recommended for testing) | 32 | 16 | 12 weeks, 192 sets |
| Also add Roy, Lanky Kong, Peppy and Slippy | 36 | 18 | 12 weeks, 216 sets |

For 16 pairs, shuffle clubs onto a ring. Use offsets 1–7, 10–13, then 9. Each club faces 14 rivals, ten twice and four once, missing the opposite club. Keep six playoff places. Six fantasy owners could draft five each, start three and leave two on waivers. For 18 pairs use offsets 1–8 then 11–14.

Also trial Dr. Luigi, Dragon King and Ebisumaru as alternatives. Choose the eligible pool before drafting. Compare each candidate with regular fighters at matched CPU levels, swapping partners, ports and venues. Check recovery, damage, self-destructs, win rates and stat attribution. Give every admitted fighter a season slot.

Reserve Metal Mario, Metal Luigi, Giant Donkey Kong, Giga Bowser, Super Sonic, Mad Piano and Polygon variants for unscored exhibitions. Exclude hidden Master Hand from standard stock sets because the wiki reports crashes on knockout with multiple stocks.

## Brawl

**Let shareholders choose the starting two from each trio.** Each club plays everyone twice, once at each venue. Number clubs 0 through 12 after a seeded shuffle. For each offset k in the order 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 7, club i hosts i+k, wrapping at 13. Each club also visits i−k. Split each week's cycles across up to three dates so nobody plays twice a day.

Ryan approved two lineup votes per week and at least one appearance per fighter per season. The ballot mechanics below are proposed.

- Hold two votes per club each week, one per opponent. Each shareholder picks AB, AC or BC with one vote per share. Highest total wins the whole best-of-three set. The same pair can win both votes. Repeat per playoff series, best of five. Only the selected pair earns chemistry.
- Close both ballots after roster moves and publish results before fantasy locks. Break ties by seeded draw among leaders. Retain the last eligible pair on an empty ballot, drawing by seed if none exists.
- To meet the existing all-fighters-play rule, reserve a start in the final regular week for anyone still unused. Limit that ballot to eligible pairs and let voters choose the partner. Flag unused fighters before late trades and reject a swap if it makes coverage impossible.
- Show projected starts (0, 1 or 2). A bench appearance earns no points or set bonus. Sum actual starts. With only 26 guaranteed weekly starters across 13 clubs, trial three fantasy starters per owner and check how often owners lack three active picks. The bench risk is real even with advance notice.

Confirm the planned 39 identities can start and stay separately attributable, especially transformations and Pokémon Trainer. Resolve any mismatch before drawing clubs. Give each trio three signature stages and track chemistry for each of its three pairs.

## Smash 4

**The founding roster determines the home version.** With 58 fighters, everyone can have a permanent partner. Shuffle within platform groups and alternate Wii U and 3DS clubs around a ring of 29, starting and ending with Wii U. Run offsets 1 through 12 as in Brawl. Each club faces 24 distinct opponents and misses four. Keep the ring for a return season, prioritize the missing opponents and reverse repeated fixtures where possible. A ring of clubs does not require the same fighters to stay together next season.

| Alternative | What changes | Trade-off |
| --- | --- | --- |
| Full round robin | Add offsets 13 and 14. Fourteen weeks, 406 sets, 14 home and 14 away. | Everyone meets. Costs two extra broadcast weeks and needs a later fantasy final. |
| Two conferences | Groups of 15 and 14. Home and away within each group over 14 weeks. Smaller group plays 26 sets with two idle rounds. Top four per group cross over in playoffs. | Strong rivalries, but unequal fantasy opportunities and no regular crossover. |

### Assigning the home version

Ryan wants console debuts on Wii U and handheld debuts on 3DS. The [58-fighter roster](https://www.ssbwiki.com/Smash_4) gives the following proposed split using the fighter's origin, not the first Smash appearance unless that was the actual debut.

| Home | Count | Fighters |
| --- | ---: | --- |
| 3DS | 16 | Kirby, King Dedede, Wario, Mr. Game & Watch, Zero Suit Samus, Lucas, Dark Pit, Robin, Lucina, Corrin, Pikachu, Jigglypuff, Charizard, Mewtwo, Lucario, Greninja |
| Wii U | 42 | Mario, Luigi, Peach, Bowser, Dr. Mario, Yoshi, Donkey Kong, Diddy Kong, Link, Zelda, Sheik, Ganondorf, Toon Link, Samus, Meta Knight, Fox, Falco, Captain Falcon, Ness, Marth, Roy, Ike, Pit, Olimar, R.O.B., Sonic, Rosalina & Luma, Bowser Jr., Palutena, Villager, Wii Fit Trainer, Little Mac, Shulk, Duck Hunt, Mega Man, Pac-Man, Ryu, Cloud, Bayonetta, Mii Brawler, Mii Swordfighter, Mii Gunner |

Count arcade as console, [Miis](https://www.ssbwiki.com/Mii) by Wii origin, [Roy](https://www.ssbwiki.com/Roy) by Melee, [Toon Link](https://www.ssbwiki.com/Toon_Link) by the Hero of Winds and [Dr. Mario](https://www.mariowiki.com/Dr._Mario_%28game%29) on the console side of a dual release. Count [Zero Suit Samus](https://www.ssbwiki.com/Zero_Suit_Samus) by Zero Mission, [Mr. Game & Watch](https://www.ssbwiki.com/Mr_Game_%26_Watch) by Ball and [Lucario](https://www.ssbwiki.com/Lucario) by game origin. These are proposed rulings.

**Approved mixed-pair rule.** Form two handheld pairs, 12 mixed pairs and 15 console pairs. A handheld founder hosts for each mixed pair. This gives 14 3DS clubs and 15 Wii U clubs, or 168 and 180 home sets. Balance CPU levels within these constraints. Freeze each club's platform through trades. If one fighter moves to the console column, use one handheld pair and 13 mixed pairs instead.

**Alternatives.** Strict same-origin pairs yield eight 3DS and 21 Wii U clubs. Splitting a mixed club's home dates equally between partners gives the same 96 versus 252 sets regardless of pairings. With unrestricted random pairing and handheld priority, expected 3DS clubs are 16 minus 120/57, about 13.9. Constrained pairing guarantees the split.

Use the host's stage pool and platform for the entire regular set. In playoffs let the higher seed host the whole series on its platform and alternate stage pools by game, using approved equivalents for missing stages. This avoids switching systems mid-series. This ring gives each club five or six away sets on 3DS and six or seven on Wii U. Require both builds to pass before launch.

Before mixing, compare mirrored fixtures on common stages with the same levels, items and home assignments. Check win rates, scoring distributions and missing stats by platform. Keep one draft, one standings table and one champion. If platform differences materially change draft rankings, stay on one platform.

## Ultimate

**Approved format with 96 fighters and 32 equal trios.** Split the clubs into two conferences of 16, each with four divisions of four. **Roster.** The [89 count](https://www.ssbwiki.com/Ultimate) already includes Brawler, Swordfighter and Gunner, counts the Trainer's three Pokémon individually and separates Pyra and Mythra. Keep the original three Miis and add seven named costume entries. Each gets an independent draft slot, stats and a locked build. Check [costume availability](https://www.ssbwiki.com/Alternate_costume_%28SSBU%29/Mii_Fighter) on the league save first.

| Class | Proposed special selections |
| --- | --- |
| Brawler | Original 1111, Bomberman 1322, Shantae 2233 |
| Swordfighter | Original 1122, Dante 2313, Dragonborn 3231 |
| Gunner | Original 1133, Sans 2222, Cuphead 3311, Doom Slayer 1232 |

Digits select neutral, side, up and down specials, in that order. [Three options per slot](https://www.ssbwiki.com/Mii) give 81 combinations per class. These examples distinguish special loadouts. Normal attacks remain shared within a class. Verify CPU use, balance and reliable identification of two same-class Miis before drafting.

Use offsets 1–12 on a ring of 32 for 24 opponents per club. Play three games per set with AB, BC and CA once each, even after a sweep is clinched. Each fighter gets four games weekly. At six minutes per game, 96 games require 9 hours 36 minutes before breaks. Voter selection is currently a Brawl preference only.

| Alternative | Clubs | Weekly workload |
| --- | --- | --- |
| Add one guest, 90 fighters | 30 trios | 30 sets, 90 games |
| Add seven guests, 96 fighters | 48 fixed pairs | 48 sets, 96–144 games |
| Add eleven guests, 100 fighters | 50 fixed pairs | 50 sets, 100–150 games |

Verify DLC, alternate forms and separate draft identities before locking the count. If the verified count changes, recalculate clubs without removing anyone. Keep the league save separate from the personal save. Keep league spirits at level 1 and leave spirit effects off for the initial balance baseline.

**Ultimate Season 1 decisions, December 21, 2026.** Ryan confirmed trios and the Mii plan above. The catalog has exactly 96 fighters: the 89 (FIGHTER_KIND numbers, with the Trainer's Pokémon as PZENIGAME, PFUSHIGISOU and PLIZARDON, Pyra as EFLAME and Mythra as ELIGHT) plus the seven named builds (IDs 1001–1023). All 115 VS stages are home stages, and 75 items from the item switch (no containers), with the Smash Ball in every match unless the home fans vote it off, as in Brawl. The playoffs take the eight division winners, best against worst, reseeded each round. Fantasy defaults for 12 owners: roster 7, start 5, 12 free agents, playoffs for four in weeks 11–12 (other league sizes: roster = 84 ÷ owners rounded down, at most 13, starters five-sevenths of it).

**Ultimate schedule, December 21, 2026 (changeable).** One match PC plays every game, and Brawl's last match is at 11:00 pm ET (Melee 7:00–8:00, Remix 8:30–9:30, Brawl 10:00–11:00, Wednesday to Sunday). Ultimate plays after it in 30-minute slots: 11:30 pm, 12:00, 12:30, 1:00 and 1:30 am, on all seven nights. 32 matches a week need 32 slots. With five slots on seven nights (35), filling the earliest slots first gives 11:30 pm to 1:00 am every night (28) and 1:30 am on four nights (Monday to Thursday). No match is later than 1:30 am, which also stays clear of the March clock change at 2:00 am. A Sunday night's matches after midnight are the Monday morning that begins the week, so every match stays inside its week and no team plays twice in one night. Playoff rounds play Friday from 11:30 pm. The times and nights are `ULTIMATE_SLOT_TIMES` and `ULTIMATE_MATCH_DAYS` in `apps/api/src/seed/teams.ts`; admins can also change them for a season in the app before it starts (times from 24:00 mean after midnight). An alternative is to play Monday and Tuesday nights from 7:00 pm, when nothing else is on, which would end most nights by 12:30 am.

## Shared season setup

1. **Freeze the catalog.** Pin builds and verify each draftable identity, stage, item and measured stat on every selected platform. Start trials at levels 5–9, four stocks, eight minutes and team attack on. Roll levels once and reveal them before the draft. Shuffle fighters by seed into clubs, distributing the highest levels across clubs first using a snake order within descending level bands.
2. **Assign home pools and items.** Draw from the host's pool at game load. Start Ultimate with one stage per member plus a fourth shared choice. Test two exclusive items per club with at least two left on waivers. If supply is short, test one each. If ownership cannot be enforced, review an items-off pilot before launch.
3. **Set series rules.** Fixed pairs play best of three and best of five in playoffs. Rotation leagues play three games even in playoffs, higher seed hosting games one and three. In best of five the higher seed also hosts game five. Regular hosts keep all games. Give one voting share per rostered fighter, keep swaps one-for-one and preserve club size.
4. **Calibrate each game.** Target the [existing balance goals](design-spec.md#4-chemistry-levels-and-balance-targets). Award at most one chemistry appearance per active pair per set. Test half and full chemistry after four and eight appearances. Reset only newly formed pairs after trades. Score only verified stats and tune weights independently.
5. **Run a mock draft and season.** Use the fantasy defaults below. Check locks, waivers, trades, tie cases, playoff qualification and the live schedule. Run a sample broadcast with retries. Stagger overlapping leagues on one Match PC unless measured demand requires another.

| Game | Suggested owners | Roster / start | Free agents | Fantasy finish |
| --- | ---: | ---: | ---: | --- |
| Remix doubles | 6 | 4 / 3 | 6 | Top two in week 14 (week 12 for shorter option) |
| Brawl | 6 | 6 / 3 | 3 | Top two in week 12 |
| Smash 4 | 8 | 6 / 4 | 10 | Top three in weeks 11–12, first gets a bye |
| Ultimate | 12 | 7 / 5 | 12 | Top four in weeks 11–12 |

Use weekly head-to-head and a snake draft. For other league sizes, cap rosters at the whole number of fighters per owner after reserving at least two free agents. Offer only sizes with at least one starter per owner. In rotation leagues average each fighter's games played within a set, add the set bonus once, then sum the two sets. For example, game scores of 8 and 12 earn the same average as 8, 10 and 12. Keep the same lineup lock at the fighter's first set.

## Review before implementation

Set the Remix bonus pool. Confirm individual debut rulings, test guest loadouts and decide how Ultimate divisions affect scheduling and playoff qualification. No numbered implementation step starts here.

**Planning check, December 20, 2026.** Earlier fixture checks covered singles and Remix. Rechecked recommended Brawl, Smash 4 and Ultimate opponent coverage, set totals and the proposed Smash 4 platform allocation. Gameplay balance, actual DLC access, calendar dates and runner compatibility remain unverified.
