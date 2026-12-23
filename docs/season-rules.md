# What a season's settings can and can't be

The rules live in one file, `apps/api/src/domain/seasonRules.ts`. The API refuses with them and the admin forms show them, so the two can't disagree. It has no imports that run, because the website uses it too. Tests: `apps/api/test/season-rules.test.ts` and `apps/web/test/season-shape.test.ts`.

- A season that already breaks a rule keeps working. `newIssues(before, after)` refuses only what a change breaks.
- A form never changes one setting to make another fit. It offers the numbers that work, keeps the one that was chosen, and says why it can't be saved.
- Messages are one line with the numbers, and appear only when something is wrong (see docs/interface-copy.md).
- Bigger teams are fine in every game: they take turns.

## Refused

| Code | Rule |
| --- | --- |
| `bad_team_count`, `bad_team_size`, `bad_fighter_count` | 4 to 48 teams of 2 to 6, or 12 to 96 fighters without teams |
| `season_too_small` | At least 12 fighters, for fantasy leagues of up to 12 owners |
| `too_few_characters` | Teams × size is at most the characters chosen |
| `too_few_stages`, `too_few_items` | Each team needs a home stage and an item of its own |
| `schedule_does_not_fit` | Matches a week (teams × matches each ÷ 2) fit in match days × match times. A new season gets up to 20 times a day |
| `bad_matches_per_week` | 2, 4, 6, 8, 10 or 12, and each team meets different teams: at most 2 × ⌊(teams − 1) ÷ 2⌋ |
| `bad_weeks`, `bad_days`, `bad_times` | 1 to 30 weeks; at least one day; 1 to 20 different times |
| `bad_date`, `start_in_past`, `start_too_far` | A real date that hasn't passed, with a first week that hasn't begun (Monday, New York), at most 2 years away |
| `match_too_short` | Everyone on a team is sure of a turn: fighters at once × games (only the games needed to win when "everyone plays" is off). Not when only the first ones play |
| `bad_owner_count`, `bad_squad_count`, `bad_places` | Manager seasons: 2 to 12 owners, 1 to 4 teams each, 2 playoff places up to one for each owner. Their rules are in `apps/api/src/domain/managerRules.ts` |
| `same_owner`, `divisions_fixed`, `owners_decide`, `owners_fixed` | Manager seasons: one owner's teams never meet, every owner has a team in each division, owners decide what their teams are made of, and the season sets its league's size |
| `manager_league`, `fighters_locked`, `uneven_trade`, `changed_hands`, `changed_since` | Manager seasons: fantasy lineups, claims and trades aren't used; fighters are fixed after the trade deadline and trade one for one; a trade can't be undone once something in it has moved on; a plan saved from an old version is refused |
| `singles_not_ready` | A season without teams needs a game that can play one against one |
| `division_too_small` | No empty division; playoff places and wildcards fit the conferences; at least 2 teams in the playoffs |
| `handicap_too_high` | Handicap plus the home handicap is at most 9 |
| `too_many_fighters`, `too_many_starters`, `too_many_playoff_teams` | Rosters × owners fit the season's fighters; starters fit the roster; playoff teams fit the league |
| `draft_in_past`, `bad_draft_time` | A league's draft is still to come, on the season's clock, and before the season starts |
| `bad_time`, `time_too_soon`, `outside_season`, `week_final`, `regular_weeks_only`, `playoff_week_fixed`, `same_week_only` | A match starts after there is time to lock it, in a week that isn't final. Regular matches stay in the regular season, playoff matches and replays in their own week |
| `bad_vote_times` | Votes open before they close |
| `bad_show_times` | The shortest pregame isn't longer than the pregame |

Smash 64 only has test seasons, copies included.

## When a season starts

Weeks run Monday to Sunday, New York time, and votes, waivers and holidays follow them. A chosen date counts as the earliest day for a match: week 1 is the first week with no match before it (`firstMatchDate`). `seasons.starts_on` is the day of that first match.

- Melee plays Wednesday to Sunday. A start on Wednesday, December 30 is that Wednesday. A start on Thursday, December 31 is Wednesday, January 6.
- Ultimate plays every night, and its 32 matches need 7 of them. A start on Wednesday, December 30 is Monday, January 4. Sunday's matches after midnight are played as the same week's Monday begins, so week 1 has some at 12:00 AM on January 4.
- A season begins on Monday at midnight, or when its first match's votes open if that is sooner. So a manager season's draft is finished before the first week plans lock.
- Changing the match days before a season has begun can move its first week. After that only the weeks ahead change.
- Seasons made before December 23, 2026 stored the Wednesday of week 1, whatever their match days. They play on as they are. Saving a new first week corrects one that hasn't begun.

## Shown, not refused

These work, but not the way someone may expect.

- Characters who won't play; stages or items shared or fewer per team
- Fewer matches a week, more match times or smaller rosters than the copied season
- A first match later than the chosen date
- Another season with matches at the same time
- A match that can last longer than the time until the next
- 1 or 2 regular season weeks: fantasy playoffs shrink or disappear
- Two matches that start at the same time
- As many stage bans as a team has home stages; a trade deadline after the last week; items chosen for a match whose items are off

`apps/web/lib/season-checks.ts` turns the rules into messages for the forms.
