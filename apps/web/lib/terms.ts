// Short meanings for words the site uses, shown when someone points at them. Each links to the How to Play page that explains it.
// Written from components/guide.tsx: when a rule changes there, change it here too. The guide's "Words on the site" table is built from GLOSSARY.

export interface Term { word: string; meaning: string; page: string }

/** Words with their own place in the guide. */
export const TERMS = {
  level: { word: 'Level', meaning: 'How well the computer plays this fighter, from 1 to 9.', page: 'chemistry' },
  chemistry: { word: 'Chemistry', meaning: 'In seasons that use it, partners get a small boost after 4 matches together and a bigger one after 8. A new pair plays one level lower for its first 4.', page: 'chemistry' },
  homeStages: { word: 'Home stages', meaning: 'Every regular season game is on one of the home team’s stages, drawn at random.', page: 'stages-items' },
  teamItems: { word: 'Team items', meaning: 'Only the team that owns an item can pick it up.', page: 'stages-items' },
  rival: { word: 'Rival', meaning: 'A team from the same division that shareholders voted for.', page: 'voting' },
  starter: { word: 'Starter', meaning: 'Only starters score. You can’t change a fighter after their first match of the week starts.', page: 'your-week' },
  bench: { word: 'Bench', meaning: 'Bench fighters don’t score, but you can still vote on their team’s matches.', page: 'your-week' },
  locked: { word: 'Locked', meaning: 'This fighter’s first match of the week has started, so they stay where they are until next week.', page: 'your-week' },
  average: { word: 'Average', meaning: 'A fighter’s match points are the average of their games.', page: 'scoring' },
  bonus: { word: 'Bonus', meaning: 'The fighters on the team that wins the match get a bonus on top of their average.', page: 'scoring' },
  homeBoost: { word: 'Home boost', meaning: 'Home fighters hit a little harder and fly a little less far.', page: 'stages-items' },
  itemFrequency: { word: 'Items appear', meaning: 'How often items come out in a match.', page: 'stages-items' },
  bestOf: { word: 'Match length', meaning: 'The first team to win more than half of the games wins the match.', page: 'fighter-league' },
  stageVotes: { word: 'Stage bans and protects', meaning: 'Before each match the visitors vote to ban a home stage and the home team votes to protect one.', page: 'stages-items' },
  matchVote: { word: 'Match votes', meaning: 'Votes for the two teams playing, open for a short time before each match.', page: 'voting' },
  weeklyVote: { word: 'Weekly votes', meaning: 'Votes on trades, swaps, items and rivals, open during the week and settled when it ends.', page: 'voting' },
  blindSwap: { word: 'Blind swap', meaning: 'Teams put one fighter each into a pool and get another team’s back at random.', page: 'voting' },
  teamTrade: { word: 'Team trades', meaning: 'A trade of fighters between two CPU teams, for every league. Both teams’ shareholders must approve.', page: 'voting' },
  whoPlays: { word: 'Who plays', meaning: 'Who plays when a team has more fighters than one game takes.', page: 'fighter-league' },
  smashBalls: { word: 'Smash Balls', meaning: 'Any team can use them. The home team can vote to turn them off.', page: 'stages-items' },
  playoffCut: { word: 'Who gets in', meaning: 'Which CPU teams make the fighter playoffs.', page: 'playoffs' },
  wildcard: { word: 'Wildcard', meaning: 'A playoff place for a team that didn’t win its division, given to the best record left in its conference.', page: 'playoffs' },
  tiebreak: { word: 'Tiebreakers', meaning: 'How teams with the same number of wins are ranked.', page: 'fighter-league' },
  draftClock: { word: 'Pick clock', meaning: 'How long each owner has to pick. Then the site picks for them.', page: 'getting-started' },
  tradeDeadline: { word: 'Trade deadline', meaning: 'The last week owners can trade fighters with each other.', page: 'roster-moves' },
  veto: { word: 'Veto', meaning: 'An accepted trade is blocked if enough of the other owners object in time, normally more than half.', page: 'roster-moves' },
  rosterSize: { word: 'Roster', meaning: 'How many fighters each owner keeps, starters and bench together.', page: 'getting-started' },
  fantasyPlayoffs: { word: 'Fantasy playoffs', meaning: 'The best owners in a league meet head to head at the end of the season.', page: 'playoffs' },
  waiverOrder: { word: 'Waiver priority', meaning: 'If two owners claim the same fighter, the one higher in this order gets them and moves to the back.', page: 'roster-moves' },
} satisfies Record<string, Term>;
export type TermKey = keyof typeof TERMS;

/** The guide's table of words. Each also opens as a hover card where the site uses it. */
export const GLOSSARY = {
  cpu: { word: 'CPU', meaning: 'A fighter controlled by the game', page: 'faq' },
  stock: { word: 'Stock', meaning: 'One life. A fighter is out of the game after losing them all', page: 'faq' },
  set: { word: 'Set', meaning: 'A whole match: best of three or best of five games', page: 'faq' },
  sd: { word: 'Self-destruct (SD)', meaning: 'Losing a stock with no opponent to blame', page: 'faq' },
  tk: { word: 'Team kill (TK)', meaning: 'Knocking out a teammate', page: 'faq' },
  spike: { word: 'Spike or meteor', meaning: 'A hit that sends someone downwards', page: 'faq' },
  handicap: { word: 'Handicap', meaning: 'A higher handicap hits harder and flies less far', page: 'faq' },
  share: { word: 'Share', meaning: 'One vote on a fighter’s matches, from owning that fighter or a teammate', page: 'faq' },
  shareholder: { word: 'Shareholder', meaning: 'Anyone who owns a fighter from that team, in any league', page: 'faq' },
  waivers: { word: 'Waivers', meaning: 'Where fighters or items without an owner wait to be claimed', page: 'faq' },
  commissioner: { word: 'Commissioner', meaning: 'The owner who created the league', page: 'faq' },
  seed: { word: 'Seed', meaning: 'A team’s rank going into the playoffs', page: 'faq' },
  bye: { word: 'Bye', meaning: 'A round or week without an opponent', page: 'faq' },
} satisfies Record<string, Term>;
export type GlossaryKey = keyof typeof GLOSSARY;

/** The words that mean something else in a manager season, where owners choose and nobody votes. */
const MANAGED: Partial<Record<TermKey | GlossaryKey, Term>> = {
  rival: { word: 'Rival', meaning: 'A team this team’s owner named. It changes nothing in the match.', page: 'your-week' },
  bench: { word: 'Bench', meaning: 'Bench fighters don’t score.', page: 'your-week' },
  stageVotes: { word: 'Stage bans and protects', meaning: 'Before each match the visitors’ owner bans a home stage and the home owner protects one.', page: 'your-week' },
  matchVote: { word: 'Match lock', meaning: 'From then on, owners can’t change their choices for the match.', page: 'your-week' },
  smashBalls: { word: 'Smash Balls', meaning: 'Any team can use them. The home team’s owner can turn them off.', page: 'your-week' },
};

export const term = (k: TermKey | GlossaryKey, managed = false): Term => (managed ? MANAGED[k] : undefined) ?? (TERMS as Record<string, Term>)[k] ?? (GLOSSARY as Record<string, Term>)[k]!;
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
