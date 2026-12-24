# Loopholes: how someone could game the league

December 23, 2026. Ryan asked for every unexpected way players can game the system. This is a report: no rule or code was changed. Manager seasons come first. What Ryan decided since, and what is built, is under [Decisions for Ryan](#decisions-for-ryan); the texts above it describe the game before that.

**How sure each one is:**
- **Proven:** a small script ran our real rule functions and it worked. No battle was played and no database was used.
- **In the code:** read in the code at the lines given, not run.
- **Suspicion:** the rules allow it, but whether it pays depends on fights nobody has measured yet.

**How bad:** *breaks the season*, *unfair*, or *just funny*.

## The ten that matter most

### 1. Print traits, buy better fighters from computer owners

**How:** Pick "Friendly Tinderbox" as a new main trait for all 12 of your fighters, every week. Each pick makes a new copy, and there is no limit. Two matches lift a copy to level 26, because it is the quickest trait to level. A computer counts that copy as worth 13, more than a fighter's whole level (10). Then offer your level 5 plus a few old copies for its level 8.

**Gain:** about 156 points of trade money a week, equal to more than 15 fighter levels. The only cost is that your fighters never carry a well-levelled trait while you do it.

| Trading with this one computer for four weeks | Your 12 fighters' average level |
|---|---|
| Mr. Finley | 7.0 to 8.0 |
| Jinx | 7.0 to 7.8 |
| Professor Quill | 7.1 to 7.7 |
| Vivienne Applause | 6.9 to 7.5 |
| Nana Brisket | 7.0 to 7.4 |
| Inspector Moth | 6.9 to 7.2 |
| Captain Reef, Dottie Crumb | 0.1 or less |

Averages of 60 made-up rosters with levels 5 to 9. The computers' limit on bad trades doesn't help, because it uses the same prices. A computer without a character (only from the ninth on) is easier still: a level 5 and four copies buys a level 9 every time.

- **Allowed today:** yes, proven. New copies: [spirits.ts:28](../apps/api/src/services/spirits.ts#L28). Prices: [computerOwner.ts:22](../apps/api/src/domain/computerOwner.ts#L22). The limit: [aiOwners.ts:120](../apps/api/src/services/aiOwners.ts#L120).
- **Who finds it:** likely. The guide for Claude owners prints the price list.
- **How bad:** breaks the season when several owners are computers.
- **Smallest fix:** computers count a trait copy as 0. **Fun lost:** you can't sell them a trait you really built up.

### 2. Give everything to a friend

**How:** You are out of the playoffs. Send your friend all your items, Pokémon, Assist Trophies and level 99 traits, and ask for nothing. Do it after any playoff round and it counts in the next one. During the season, two friends can lend a pile back and forth every week.

**Gain:** one finalist plays with two owners' things. Whoever has the most friends out of the race wins.

- **Allowed today:** yes, in the code. An offer only needs something on one side: [managerTrades.ts:46](../apps/api/src/services/managerTrades.ts#L46). Trades stay open in the playoffs ([line 18](../apps/api/src/services/managerTrades.ts#L18)), and only fighters lock.
- **Undoing it is patchy.** Undo is refused if anything in the trade has moved on ([line 96](../apps/api/src/services/managerTrades.ts#L96)), so the later trades must be undone first. After the deadline it is refused if a fighter was in it ([line 97](../apps/api/src/services/managerTrades.ts#L97)). An admin can still move fighters by hand then, but has no such page for things or traits. A match already played stays played.
- **Who finds it:** almost certain.
- **How bad:** breaks the playoffs.
- **Smallest fix:** once an owner has no team left in the playoffs, they can't trade. **Fun lost:** very little. Gifts during the season can stay, since everyone sees them and an admin can undo them.

### 3. Take two seats

**How:** Sign up again with a second email and join the same league. The league now has two of "you". Draft for both, then trade the best of the second to the first. There is no veto.

**Gain:** two drafts, two piles of things and up to eight teams.

- **Allowed today:** yes, in the code. The only check is one seat per account: [001_init.sql:339](../db/migrations/001_init.sql#L339). In fantasy seasons the same trick gives extra votes.
- **Who finds it:** easy to think of, but a friend would have to lie about it.
- **How bad:** breaks the season.
- **Smallest fix:** the league's admin approves who joins, or simply knows everyone. **Fun lost:** none.

### 4. Take downsides that never happen

**How:** "Flammable" gives a point and only hurts against fire. "Afraid of Water" and "Bad Wiring" do the same for water and electricity. You see who owns every fighter and item, so take the ones your opponents can hardly use. "Lightweight" even pays you a point while making the fighter 1.4 times as fast on the ground.

**Gain today:** two free points, which buys "Great in a Crisis" or any other 2-point trait. The limit of three extra traits, downsides included, stops more. **With no limit:** the five mildest downsides give 5 points and all nine give 15. Every fighter would then carry the same ones.

- **Allowed today:** yes, proven for the rule check. Prices: [traitPoints.json](../apps/api/src/domain/traitPoints.json). How much each one hurts is still a suspicion.
- **Who finds it:** certain. It is the first thing anyone tries.
- **How bad:** unfair to whoever doesn't, and dull once everyone does.
- **Smallest fix:** the three "takes more damage from" downsides give points only as a set: all three for 1 point. Price Lightweight at 0 until it is tested. **Fun lost:** a little guessing about the opponent.

**Since then (December 23, 2026):** levels, percent, being launched further and stocks are payments (docs/manager-mode.md, Payments). They hurt in every match, and a level 1 fighter has no level to give. Some still cost less than they pay: percent and being launched further hurt a fighter with fewer stocks less, and a trait that heals or protects by itself doesn't care about the CPU level. The trait tests have these on their list below.

### 5. Turn a downside into a strength

**How:** "Battered" starts every stock at 60% damage and gives 3 points. "Miracle Healer" costs exactly 3 and heals all the time. The healing pays back the damage. Or start at 60% on purpose with traits that work when badly hurt, such as "Great in a Crisis" or "Back From the Brink".

**Gain:** you are paid for a weakness you wanted. In one hidden test battle, two fighters with healing got back 93% and 99% damage.

- **Allowed today:** the pair passes the rule check (proven). That it wins more is a suspicion.
- **Who finds it:** likely.
- **How bad:** unfair if the tests confirm it.
- **Smallest fix:** wait for the trait tests, then raise the price of the traits that pair too well. **Fun lost:** this is the best kind of puzzle in the game, so don't ban pairs.

### 6. Bring items that aren't yours

**How:** 45 traits hand the fighter an item, such as "Hot Bouquet" (Fire Flower) or "Really Big Club". Give each fighter up to three. It doesn't matter that a rival owns the Fire Flower, or that the home owner chose low items.

**Gain:** you skip the item deal, the trades and the home owner's choice. Only your own team can pick yours up.

- **Allowed today:** yes. The code checks that the season has the item, not who owns it: [spirits.ts:37](../apps/api/src/domain/spirits.ts#L37). The item came in a real battle with every item switched off. In the one test with three items on a fighter, only two came.
- **Who finds it:** likely.
- **How bad:** unfair. It makes owning items worth much less.
- **Smallest fix:** you need to own the item to use the trait that brings it. **Fun lost:** fewer item traits to choose from, but items become worth trading for.

### 7. Lose on purpose

**How:** One of your four teams is out of the race and plays your friend's team, which needs a win. Give your fighters "Short-Lived", "Battered" and "Slowpoke", and keep all your items out. Your friend's rival can do nothing about it.

**Gain:** you choose who makes the playoffs. Losing also puts you first in line for free fighters and things, and can pick a softer place in the bracket.

- **Allowed today:** yes, in the code. Nothing sets a lowest standard for a team, and things can be left out: [weekPlan.ts:9](../apps/api/src/domain/weekPlan.ts#L9). The worst record claims first: [managerTrades.ts:147](../apps/api/src/services/managerTrades.ts#L147).
- **Who finds it:** likely in the last two weeks.
- **How bad:** unfair, and it starts real arguments.
- **Smallest fix:** give the owner table its own prize, so every win counts until the end. **Fun lost:** none. A rule against weak line-ups would be hard to judge and would forbid honest experiments.

### 8. One stage, and the ban does nothing

**How:** Leave out two of your three home stages. The visitor bans the one that is left. The game never leaves a home team without a stage, so the ban is ignored. Every home game is on your stage, with your item frequency and your Smash Ball choice.

**Gain:** half of your season on one stage you built the whole team around.

- **Allowed today:** yes, proven that one stage is accepted. The ban is dropped here: [matches.ts:86](../apps/api/src/services/matches.ts#L86). With two stages, protecting one does nearly the same.
- **Who finds it:** likely.
- **How bad:** unfair on stages where falls decide. Otherwise it is just a good fortress.
- **Smallest fix:** at least two stages stay in the pool of a team with two or more. **Fun lost:** the pure one-stage fortress.

### 9. Read the opponent's cards before the second match

**How:** Each team plays twice a week with the same plan. Once an opponent's first match locks, everyone sees that team's fighters, items, homes and traits. If you meet it in its second match, you can still set your ban or item frequency until 2 minutes before.

There is a second leak. When the week locks, every owner's new traits appear in their list at once, before most of them have played.

**Gain:** you choose with full knowledge while the other side guessed. The schedule decides who gets this.

- **Allowed today:** yes, in the code. Teams shown: [managerWeek.ts:206](../apps/api/src/services/managerWeek.ts#L206). Late choices: [managerWeek.ts:165](../apps/api/src/services/managerWeek.ts#L165). New traits listed: [spirits.ts:49](../apps/api/src/services/spirits.ts#L49).
- **Who finds it:** the first half within weeks, the second only by someone who checks the page.
- **How bad:** slightly unfair. The trait leak also breaks our own promise that nobody sees what you will play.
- **Smallest fix:** hide new traits until that owner's fighter has played. Keep the rest, because scouting is fun. **Fun lost:** none.

### 10. Fantasy seasons: one person runs a team nobody watches

**How:** Own one fighter of a team whose other fans don't vote. Your single vote decides its stage ban, item frequency and trades. If you own a fighter on a second quiet team too, propose a trade between them just before voting closes and approve it on both sides.

**Gain:** you strengthen the team your fighters are on, or wreck the one you face this week. Joining more leagues with different fighters gives you more teams to vote in.

- **Allowed today:** yes. One vote deciding is proven: [voting.ts:18](../apps/api/src/domain/voting.ts#L18). Late proposals: [votes.ts:198](../apps/api/src/services/votes.ts#L198). Items work the same way: [itemVotes.ts:44](../apps/api/src/services/itemVotes.ts#L44).
- **Who finds it:** likely in a small group, where most teams have few voters.
- **How bad:** unfair. It can spoil a team for everyone.
- **Smallest fix:** trades must be proposed a day before voting closes and need yes votes from two people on each side. **Fun lost:** fewer trades in very small seasons.

## The rest

| What someone does | What they gain | Sure? | How bad | Smallest fix |
|---|---|---|---|---|
| Swap your worst item for a computer's best. All items are worth 5 to them | Jinx takes any item for any item. Two level 4 trait copies on top won over Mr. Finley every time, and the others 25% to 75% of the time | Proven | Unfair | Give items three price groups once their strength is known |
| Pile your best things on a level 8, let its points soar, then trade it for a level 9 | A computer without a character always took it (30 average points against 15). Jinx did 22% of the time, and the other characters never sold their level 9 in my test | Proven | Slightly unfair | Leave it: talking up a star is fun |
| Send a computer offer after offer until one is accepted. It answers at once | You learn its exact limit. Only an offer under half the value annoys it | In the code | Just funny | None needed |
| Trade minutes before the deadline or the week's lock | Nobody has time to object, and the admin may be asleep | In the code | Unfair | Let undo work on fighters after the deadline |
| Use a script with an owner key to claim, answer and offer | It never forgets and is always first to answer. Claims are settled by record, so speed doesn't help there | In the code | Just funny | None needed |
| Sit on Pokémon and items you never use | Rivals don't get them. A team with no Pokémon still gets a spare one, so this hurts them little | In the code | Just funny | Keep |
| Heal and stall until the 8 minutes are up | With equal stocks, less damage wins. Healing also makes the fight longer | Suspicion | Unfair if common | Watch in the trait tests |
| Play long, messy games even when losing | Points break ties. In my example a lost game went from 4.5 to 12 points | Proven for the points, suspicion that you can force it | Slightly unfair | Break ties by head to head first |
| Give one best trait to every fighter on all your teams | No main trait costs anything yet, so everyone may end up with the same one | In the code | Dull | Set main trait prices after the tests |
| Tell your two playoff teams to let the better one win | You choose for both sides, so you pick who goes on | In the code | Just funny | Keep: you earned both places |
| Be the admin and an owner | You can open a rival's hidden plan. The chat says so, but only once a day | In the code | Unfair if abused | An admin who owns a team can't step in for a rival in their own league |
| Fantasy: trade a fighter away and still vote for its old team | Votes are handed out when voting opens | In the code | Slightly unfair | Check again when the vote is cast |
| Fantasy: vote badly for a team your opponent has fighters on | Your opponent's fighters play worse | In the code | Slightly unfair | Keep: it needs you to own a fighter there |
| Fantasy: make a lopsided trade in a league of 2 or 3 | Leagues that small have no veto. In a league of 4, both others must object | In the code | Unfair | The admin decides |
| Fantasy: see early results, then swap in a fighter who plays later | You take risks only when you are behind | In the code | Just funny | Keep: normal in fantasy sports |
| Fantasy: if blind swaps are switched on, two teams enter alone | The "blind" swap becomes a sure trade | Proven | Just funny | Need three teams. It is off by default |

## Good cheese to keep

- **Every item on one team.** Your other teams pay for it.
- **All your stars on one team.** It can win the title but costs you the owner table, where every win counts.
- **Moving everything each week to your own team that is still alive in the playoffs.**
- **Leaving a team bare in a week it can't win anyway,** to load up another.
- **Building a team around one home stage,** if two stages stay in the pool.
- **Scouting an opponent's first match.**
- **Clever pairs of traits,** once prices are tested.

## What the trait tests should watch

1. **Battered or Bruised with healing:** Miracle Healer, Feeds on Victory, Soothing Shield, Back From the Brink.
2. **Battered or Bruised with traits for badly hurt fighters:** Great in a Crisis, Cornered Animal, Hard to Finish, Grows When Hurt, Metal Comeback. Does 60% already switch them on?
3. **What each downside really costs,** above all Lightweight, Flammable, Afraid of Water and Bad Wiring. Test against ordinary opponents and against ones with that kind of attack.
4. **The same effect five times.** Compare it with five different effects of the same price.
5. **Three item traits on every fighter,** with the match's items on low and on high.
6. **How often time runs out** with healing traits, and who wins then.
7. **Traits that help computer fighters more than people would expect,** such as armor, automatic healing, or anything that works without being aimed. I found no measurements of this yet.
8. **Weakest and strongest fighters separately.** Short-Lived may cost a level 5 much less than a level 9.
9. **What each CPU level is worth**, step by step (9 to 8, and also 4 to 3): one price for every level is only fair if they are close. The tests deal levels 5 to 9, and an owner can go down to 1. Levels 1 to 4, and points 11 to 13, are not in the running matches.
10. **Ten percent at the start, at 10 to 20 and at 50 to 60**, for the same reason, and apart for fighters with fewer stocks.
11. **Being launched 20% to 60% further**, alone, for light and heavy fighters, with percent, and with armor (Unshakable, Slow and Steady, Walking Fortress), which may cancel it.
12. **A stock fewer**, alone and with percent or being launched further on the same fighter.
13. **A low CPU level with traits that need no skill:** healing, armor, attack and defense from a high main trait level.

## Decisions for Ryan

**Decided (December 23, 2026).** Built on branch `loophole-rules`: 1, 2, 3, 6 and 10, for manager seasons (docs/manager-mode.md has the rules). 5 is built too, as one trait, Bad With Elements. Ryan said **no** to 4 and 13: a trait may bring an item its owner doesn't own, and there is no limit on the points a fighter gets from payments.

| # | Question | What I'd do | Decided |
|---|---|---|---|
| 1 | What are trait copies worth to computer owners? | Nothing. Do this before the next season with computers and traits | Yes, built |
| 2 | Can an owner who is out of the playoffs still trade? | No | Yes, built. Claims too, in both kinds of season |
| 3 | Can an admin undo any trade, also with fighters after the deadline? | Yes | Yes, built |
| 4 | Do you need to own an item to use the trait that brings it? | Yes | **No** |
| 5 | Do weaknesses to fire, water and electricity give points one by one? | No, 1 point for all three together. Decide this before the limit on extra traits goes | Yes, as one trait, built |
| 6 | Must at least two home stages stay in the pool? | Yes | Yes, built |
| 7 | Do an owner's new traits stay hidden until they are played? | Yes. This keeps a promise the rules already make | Yes, built |
| 8 | Do wins still matter for an owner whose teams are out? | Yes, give the owner table its own prize | |
| 9 | What breaks ties in manager seasons? | Head to head first, then fantasy points | |
| 10 | Who may join a manager season? | Only people the admin approves | Yes, built |
| 11 | In fantasy seasons, what does a trade between teams need? | Proposed a day ahead, with two people in favor on each side | |
| 12 | May an admin who owns a team open a rival's plan? | No, another admin does it | |
| 13 | Is there a most points a fighter can get by giving things up? | Yes, about 15 at test prices, which is three levels. A level 9 can sell itself down to level 1 for 40 points today. The limit of three extra traits hides this; decide before that limit goes | **No** |
| 14 | May an owner give things up and buy nothing with it? | No, unused points of a payment make no sense except to lose on purpose (loophole 7). The form could ask for it back, up to the smallest step. Bad traits and empty teams still allow losing, so this helps only a little | |

## How this was checked

Read: the season, trade, vote and scoring code, the trait lists and the design documents. Run: four short scripts on the real functions for computers' trades, trait levels, trait rules, week plans, votes and points. They were temporary and are not in the project. The four-week trading test used made-up rosters and always asked for the best fighter it could get, so a real season will differ.
