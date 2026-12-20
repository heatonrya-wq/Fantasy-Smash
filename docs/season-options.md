# Season options for the other Smash games

December 20, 2026 · Proposal for Ryan to review. Melee stays as designed. No rules have changed.

Use the [season decisions](design-spec.md#10-multi-game-support) and the [runner plan's provisional counts](multi-game-plan.md#steps). A club is a CPU team in the standings. Owners still draft individual fighters for free fantasy leagues. Original Smash 64 uses singles in this proposal. Remix is an alternative for that slot.

| Game | Recommended clubs | Regular season | Sets per week | Games per week | Fighter playoffs |
| --- | --- | --- | ---: | ---: | --- |
| Smash 64 | 12 singles | 11 weeks, 132 sets | 12 | 24–36 | Top 6, first two get byes |
| Smash Remix alternative | 15 pairs | 14 weeks, 210 sets | 15 | 30–45 | Top 6, first two get byes |
| Brawl | 13 trios | 12 weeks, 156 sets | 13 | 39 | Top 6, first two get byes |
| Smash 4 | 29 pairs across one league | 12 weeks, 348 sets | 29 | 58–87 | Top 8 |
| Ultimate | 29 trios and 1 pair | 12 weeks, 360 sets | 30 | 90 | Top 8 |

Except in original Smash 64 singles, every club plays once at home and once away each week on different days. Use one table per game, rank by set wins and break ties by head-to-head where comparable, then game differential and a published preseason draw. Seed single elimination high against low, reseeding after each round. Fantasy finishes in the last regular week. Keep fighter playoffs on separate dates.

## Smash 64 or Smash Remix

Ryan ruled out six pairs. Choose between a singles championship for the original cast and a larger doubles league with a deeper draft. Both proposals use each eligible fighter once, best of three in the regular season and best of five in the playoffs.

**Original Smash 64 singles.** Each fighter is a franchise. Play all 11 opponents once, then reverse the venues in the same order. Pair consecutive rounds into weeks on two separate days. Everyone gets 11 home and 11 away sets, with occasional two-home or two-away weeks. Give each fighter one signature stage, using all nine before repeating three. The top two earn byes. Third plays sixth and fourth plays fifth.

Keep home advantage, stage and item votes, fantasy trades and waivers. Remove team-only scoring and CPU partner swaps. Singles needs an explicit exception to the chemistry rule. Test without a partner bonus before considering any solo progression. Verify two active ports, individual victory detection and scoring before scheduling. The larger standings table still leaves only 12 draft picks available across a fantasy league.

**Smash Remix doubles.** [SmashWiki's roster breakdown](https://www.ssbwiki.com/Smash_Remix) lists 12 originals plus 18 regular additions for version 2.0.1. Propose the 30 main fighters as the eligible roster, with bonus characters reserved for exhibitions pending approval. This gives 15 permanent pairs, two more than Melee, and keeps partner chemistry, CPU trades and team voting. Give each pair two stages per partner. Number clubs 0–14 and host the club k places ahead modulo 15, visiting the club k places behind. Use offsets 1–7, then 9–14, then 8. Each opponent visits once. Split weekly cycles across up to three dates.

**Shorter Remix option.** For 12 weeks use offsets 1–7 then 10–14. All clubs face ten rivals twice and four once for 180 sets. Rotate the single meetings next season. Use the same six-team playoff.

Treat Remix as a separate build. Verify its roster IDs, CPU behavior, stage and item settings, results and trace accuracy independently before relying on the original game's runner. Keep records separate across builds. Neither proposal changes the existing G.1 doubles tests.

## Brawl

**Pick 13 trios and play all three games.** Each club plays everyone twice, once at each venue. Number clubs 0 through 12 after a seeded shuffle. For each offset k in the order 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 7, club i hosts i+k, wrapping at 13. Each club also visits i−k. Split each week's cycles across up to three dates so nobody plays twice a day.

For a trio of A, B and C, field AB, BC and CA in order. A 2–0 lead clinches the set, but game three still counts for fighter stats and game differential. Each fighter plays four games a week, 48 in the regular season. Rotate the order between sets so the same fighter does not always miss game one. Publish both lineups before fantasy locks.

| Alternative | What changes | Trade-off |
| --- | --- | --- |
| Rotate by set | Same calendar, conventional best of three. Cycle AB, BC, CA across 24 sets. Each fighter starts 16 sets. | Fewer games, but one or two starts per week. Average active sets for fantasy. |
| Three divisions | Split 13 trios into groups of 5, 4 and 4. Play a single round robin plus 12 divisional sets, three per rival in the five and four in each four. Division winners and three wildcards advance. | More rivalries, uneven opponent strength. Check dates and venue balance before adopting. |

Confirm the planned 39 identities can start and stay separately attributable, especially transformations and Pokémon Trainer. Resolve any mismatch before drawing clubs. Give each trio three signature stages and track chemistry for each of its three pairs.

## Smash 4

**Pick a single-platform launch with 29 fixed pairs.** Use whichever platform first passes the full season checks. With 58 fighters, everyone can have a permanent partner. Shuffle clubs onto a ring of 29. Run offsets 1 through 12 as in Brawl. Each club faces 24 distinct opponents and misses four. Keep the ring for a return season, prioritize the missing opponents and reverse repeated fixtures where possible. A ring of clubs does not require the same fighters to stay together next season.

| Alternative | What changes | Trade-off |
| --- | --- | --- |
| Full round robin | Add offsets 13 and 14. Fourteen weeks, 406 sets, 14 home and 14 away. | Everyone meets. Costs two extra broadcast weeks and needs a later fantasy final. |
| Two conferences | Groups of 15 and 14. Home and away within each group over 14 weeks. Smaller group plays 26 sets with two idle rounds. Top four per group cross over in playoffs. | Strong rivalries, but unequal fantasy opportunities and no regular crossover. |

### Platform choices for either calendar with equal weekly workloads

- **Wii U only** uses Wii U stage pools throughout. Prefer it if both pass together and the broadcast trial favors its capture. The project still lists the dump as outstanding.
- **3DS only** uses 3DS pools throughout. It can launch independently after the game is playable and the match trace and broadcast layout pass review.
- **Both** use odd weeks on Wii U and even weeks on 3DS, one platform per entire set. Over 12 weeks every club gets six home and six away on each platform. Give each club two stages per platform. Use only verified common fighters and owned items. Publish the playoff platform by round before drafting and alternate the finals platform next season. Postpone a failed set on its assigned platform.

Before mixing, compare mirrored fixtures on common stages with the same levels, items and home assignments. Check win rates, scoring distributions and missing stats by platform. Keep one draft, one standings table and one champion. If platform differences materially change draft rankings, stay on one platform.

## Ultimate

**Pick 30 clubs if the count stays at 89.** Use Brawl's three-game rotation for 29 trios. The remaining pair plays all three games. Draw that club by seed before the fantasy draft. The pair has six games a week versus four for everyone else. It also gets more practice together. Normalize scoring and chemistry as described below and check that the pair has no persistent advantage in trial seasons. This is the main risk of the proposal.

Use offsets 1 through 12 on a ring of 30. Each club misses five opponents. Spread the 90 weekly games across broadcast blocks. Measure elapsed time including loading and retries before promising a slot. At an illustrative six minutes per game this takes nine hours a week before breaks.

| Alternative | What changes | Trade-off |
| --- | --- | --- |
| Short season | Same clubs and rotations, eight offsets over eight weeks, 240 sets. Top eight advance. | Cuts total runtime by a third, leaves weekly demand unchanged. |
| Large squads | 21 squads of four and one of five. Eleven weeks of two sets per club, 242 sets. Use offsets 1–10 then repeat offset 1 with venues reversed. Play three games per set. | 66 games per week. Rotate 12 weekly starting slots evenly, three per fighter on fours and two or three on the five. More lineup and chemistry tracking. |
| Full opponent coverage | Same 30 clubs, 29 round-robin rounds plus one reverse rivalry round. Fifteen weeks, 450 sets. | Every opponent appears, but the longest calendar and one repeat rival. |

Verify DLC, alternate forms and separate draft identities before locking 89. If the verified count changes, recalculate clubs without removing anyone. Keep the league save separate from the personal save. Keep league spirits at level 1 and leave spirit effects off for the initial balance baseline.

## Shared season setup

1. **Freeze the catalog.** Pin builds and verify each draftable identity, stage, item and measured stat on every selected platform. Start trials at levels 5–9, four stocks, eight minutes and team attack on. Roll levels once and reveal them before the draft. Shuffle fighters by seed into clubs, distributing the highest levels across clubs first using a snake order within descending level bands.
2. **Assign home pools and items.** Draw from the host's pool at game load. Start Ultimate with one stage per member plus a fourth shared choice, filling the pair's extra slot too. Test two exclusive items per club with at least two left on waivers. If supply is short, test one each. If ownership cannot be enforced, review an items-off pilot before launch.
3. **Set series rules.** Fixed pairs play best of three and best of five in playoffs. Rotation leagues play three games even in playoffs, higher seed hosting games one and three. In best of five the higher seed also hosts game five. Regular hosts keep all games. Give one voting share per rostered fighter, keep swaps one-for-one and preserve club size.
4. **Calibrate each game.** Target the [existing balance goals](design-spec.md#4-chemistry-levels-and-balance-targets). Award at most one chemistry appearance per active pair per set, even for Ultimate's two-person club. Test half and full chemistry after four and eight appearances. Reset only newly formed pairs after trades. Score only verified stats and tune weights independently.
5. **Run a mock draft and season.** Use the fantasy defaults below. Check locks, waivers, trades, tie cases, playoff qualification and the live schedule. Run a sample broadcast with retries. Stagger overlapping leagues on one Match PC unless measured demand requires another.

| Game | Suggested owners | Roster / start | Free agents | Fantasy finish |
| --- | ---: | ---: | ---: | --- |
| Smash 64 singles | 4 | 2 / 1 | 4 | Top two in week 11 |
| Remix doubles | 6 | 4 / 3 | 6 | Top two in week 14 (week 12 for shorter option) |
| Brawl | 6 | 6 / 4 | 3 | Top two in week 12 |
| Smash 4 | 8 | 6 / 4 | 10 | Top three in weeks 11–12, first gets a bye |
| Ultimate | 12 | 7 / 5 | 5 | Top four in weeks 11–12 |

Use weekly head-to-head and a snake draft. For other league sizes, cap rosters at the whole number of fighters per owner after reserving at least two free agents. Offer only sizes with at least one starter per owner. In rotation leagues average each fighter's games played within a set, add the set bonus once, then sum the two sets. For example, game scores of 8 and 12 earn the same average as 8, 10 and 12. Keep the same lineup lock at the fighter's first set.

## Review before implementation

The first choices are original singles versus Remix doubles, whether a clinched Brawl set should still play game three, the launch platform for Smash 4 and whether Ultimate's one permanent pair is acceptable. These are planning options only. A schedule solver still needs to validate dated fixtures, broadcast windows and alternative formats. No numbered step starts here.

**Planning check, December 20, 2026.** Verified fixture counts, opponent coverage, home totals and no consecutive-week rematches for singles and both Remix calendars. Earlier checks covered Brawl, Smash 4 and Ultimate with 12, 24 and 24 distinct opponents respectively. Gameplay balance and runner compatibility remain unverified.
