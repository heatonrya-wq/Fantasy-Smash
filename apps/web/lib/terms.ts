// Short meanings for words the site uses, shown when someone points at them. Each links to the How to Play page that explains it.
// Written from components/guide.tsx: when a rule changes there, change it here too. The guide's "Words on the site" table is built from GLOSSARY.

export interface Term { word: string; meaning: string; page: string }

/** Words with their own place in the guide. */
export const TERMS = {
  level: { word: 'Level', meaning: 'A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays. It doesn’t change during the season, except while a new pair is settling in.', page: 'chemistry' },
  chemistry: { word: 'Chemistry', meaning: 'Partners who stay together earn a small boost: half chemistry after 4 matches and full chemistry after 8. A new pair after a trade or swap plays one level lower for its first 4 matches.', page: 'chemistry' },
  homeStages: { word: 'Home stages', meaning: 'In the regular season every game is on one of the home team’s stages, drawn at random. The visitors vote to ban one and the home team votes to protect one.', page: 'stages-items' },
  teamItems: { word: 'Team items', meaning: 'Each team owns its own items. Only the team that owns an item can pick it up and use it, but it can still hit anyone.', page: 'stages-items' },
  rival: { word: 'Rival', meaning: 'A team from the same division that shareholders named as a rival. It adds to the story on match nights and doesn’t change the match.', page: 'voting' },
  starter: { word: 'Starter', meaning: 'Only starters score. A fighter locks when their first match of the week starts, and you can’t start or bench them again until next week.', page: 'your-week' },
  bench: { word: 'Bench', meaning: 'Points on your bench don’t count. Bench fighters still give you a share in their team’s votes.', page: 'your-week' },
  locked: { word: 'Locked', meaning: 'This fighter’s first match of the week has started, so they stay where they are until next week. Your other fighters stay open.', page: 'your-week' },
  average: { word: 'Average', meaning: 'A fighter’s match points are the average of their games, so a longer match isn’t worth more by itself.', page: 'scoring' },
  bonus: { word: 'Bonus', meaning: 'The fighters on the team that wins the match get a bonus on top of their average.', page: 'scoring' },
  homeBoost: { word: 'Home boost', meaning: 'Home fighters send opponents a little farther and fly a little less far themselves. It is a small step of the game’s handicap, and adds to chemistry.', page: 'stages-items' },
  itemFrequency: { word: 'Items appear', meaning: 'How often items come out in a match. The home team’s shareholders can vote on it for their match.', page: 'stages-items' },
  bestOf: { word: 'Match length', meaning: 'How many games a match has. The first team to win more than half of them wins the match.', page: 'fighter-league' },
  stageVotes: { word: 'Stage bans and protects', meaning: 'Before each match the visitors vote to ban a home stage and the home team votes to protect one. A protected stage can’t be banned.', page: 'stages-items' },
  matchVote: { word: 'Match votes', meaning: 'Votes for the two teams playing, open for a short time before each match. When they close, the match’s settings lock.', page: 'voting' },
  weeklyVote: { word: 'Weekly votes', meaning: 'Votes on trades, swaps, items and rivals, open during the week and settled when it ends.', page: 'voting' },
  blindSwap: { word: 'Blind swap', meaning: 'A team’s shareholders can put one fighter into a pool. If two or more teams do, the fighters are shuffled so no team gets its own back.', page: 'voting' },
  teamTrade: { word: 'Team trades', meaning: 'A trade of fighters between two CPU teams. Both teams’ shareholders must approve, and it changes the team for every league.', page: 'voting' },
  whoPlays: { word: 'Who plays', meaning: 'Some teams have more fighters than one game takes. They take turns, or the first in the team’s order play every game.', page: 'fighter-league' },
  smashBalls: { word: 'Smash Balls', meaning: 'Nobody owns them, and they come as often as the match’s item setting says. The home team can vote to turn them off for its match.', page: 'stages-items' },
  playoffCut: { word: 'Who gets in', meaning: 'Which CPU teams make the fighter playoffs: division winners and wildcards, the best of each conference, or the best of the season.', page: 'playoffs' },
  wildcard: { word: 'Wildcard', meaning: 'A playoff place for a team that didn’t win its division, given to the best record left in its conference.', page: 'playoffs' },
  tiebreak: { word: 'Tiebreakers', meaning: 'How teams with the same number of wins are ranked, such as results between them or games won minus games lost.', page: 'fighter-league' },
  draftClock: { word: 'Pick clock', meaning: 'How long each owner has to pick. When it runs out, the pick is made from their list, or for them.', page: 'getting-started' },
  tradeDeadline: { word: 'Trade deadline', meaning: 'The last week owners can trade fighters with each other. Waivers stay open after it.', page: 'roster-moves' },
  veto: { word: 'Veto', meaning: 'After a trade is accepted, the other owners have a set time to object. The trade is blocked if enough of them do, normally more than half.', page: 'roster-moves' },
  rosterSize: { word: 'Roster', meaning: 'How many fighters each owner keeps, starters and bench together.', page: 'getting-started' },
  fantasyPlayoffs: { word: 'Fantasy playoffs', meaning: 'At the end of the season the best owners in a league meet head to head. How many get in depends on the league’s size.', page: 'playoffs' },
  waiverOrder: { word: 'Waiver priority', meaning: 'If two owners claim the same fighter, the one higher in the waiver order gets them. Winning a claim moves you to the back.', page: 'roster-moves' },
} satisfies Record<string, Term>;
export type TermKey = keyof typeof TERMS;

/** The guide's table of words. Each also opens as a hover card where the site uses it. */
export const GLOSSARY = {
  cpu: { word: 'CPU', meaning: 'A fighter controlled by the game', page: 'faq' },
  stock: { word: 'Stock', meaning: 'One life. A fighter is out of the game after losing them all', page: 'faq' },
  set: { word: 'Set', meaning: 'A whole match: best of three or best of five games', page: 'faq' },
  sd: { word: 'Self-destruct (SD)', meaning: 'Losing a stock with no opponent to blame', page: 'faq' },
  tk: { word: 'Team kill (TK)', meaning: 'Knocking out your own partner', page: 'faq' },
  spike: { word: 'Spike or meteor', meaning: 'A hit that sends someone downwards', page: 'faq' },
  handicap: { word: 'Handicap', meaning: 'The game’s setting for sending opponents farther and flying less far. Home field and chemistry use small steps of it', page: 'faq' },
  share: { word: 'Share', meaning: 'One vote on a fighter’s matches, from owning that fighter or a teammate', page: 'faq' },
  shareholder: { word: 'Shareholder', meaning: 'Anyone who owns a fighter from that team, in any league', page: 'faq' },
  waivers: { word: 'Waivers', meaning: 'Where fighters or items without an owner wait to be claimed', page: 'faq' },
  commissioner: { word: 'Commissioner', meaning: 'The owner who created the league', page: 'faq' },
  seed: { word: 'Seed', meaning: 'A team’s rank going into the playoffs', page: 'faq' },
  bye: { word: 'Bye', meaning: 'A round or week without an opponent', page: 'faq' },
} satisfies Record<string, Term>;
export type GlossaryKey = keyof typeof GLOSSARY;

export const term = (k: TermKey | GlossaryKey): Term => (TERMS as Record<string, Term>)[k] ?? (GLOSSARY as Record<string, Term>)[k]!;
/** A glossary meaning as a sentence, for the hover card. */
export const sentence = (t: Term) => (/[.!?]$/.test(t.meaning) ? t.meaning : `${t.meaning}.`);

/** The rule word for an admin setting, by its key (apps/api/src/services/settings.ts), or none. */
export function settingTerm(key: string): TermKey | GlossaryKey | null {
  const rules: Array<[RegExp, TermKey | GlossaryKey]> = [
    [/^chemistry\./, 'chemistry'], [/homeHandicap/, 'homeBoost'], [/Handicap$|baseHandicap/, 'handicap'], [/itemFrequency/, 'itemFrequency'],
    [/^votes\.(stageBan|bans|stageProtect|protects)$/, 'stageVotes'], [/^votes\.blindSwap$/, 'blindSwap'], [/^votes\.trades$/, 'teamTrade'], [/^votes\.rivals$/, 'rival'],
    [/^votes\.music$/, 'homeStages'], [/smashBall/i, 'smashBalls'], [/^gameDayVote\./, 'matchVote'], [/^weeklyVote\./, 'weeklyVote'], [/^votes\.liveGameDayTallies$/, 'matchVote'],
    [/^lineup\./, 'whoPlays'], [/^playoffs\.(from|perConference|teams)$/, 'playoffCut'], [/^playoffs\.(seeding|bracket)$/, 'seed'], [/^wildcards/, 'wildcard'],
    [/^standings\.tiebreak$/, 'tiebreak'], [/^fantasy\.pickSeconds$/, 'draftClock'], [/^fantasy\.waiverOrder$/, 'waiverOrder'], [/^fantasy\.tradeDeadlineWeek$/, 'tradeDeadline'],
    [/^fantasy\.veto(es|Hours)$/, 'veto'], [/^fantasy\.waiver(s|Hour)$/, 'waivers'], [/\.rosterSize$/, 'rosterSize'], [/\.starters$/, 'starter'], [/\.playoffTeams$/, 'fantasyPlayoffs'], [/stocks$/i, 'stock'], [/bestOf/, 'bestOf'],
  ];
  return rules.find(([re]) => re.test(key))?.[1] ?? null;
}
