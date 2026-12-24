// Season settings beyond the basic game rules. One table says what exists, its limits and how the site labels it,
// so adding a setting here is enough for the API to check it and for the admin page to show it.

import { HttpError, RuleError } from '../db.js';
import { CHEMISTRY_EFFECTS, CUT, cutFor, TIEBREAKS } from '../domain/cpuLeague.js';
import { MODELS } from './claudeCall.js';
import { leagueIssues, newIssues, settingsIssues, type Issue } from '../domain/seasonRules.js';

export type Setting = { label: string; group: string; note?: string; value: unknown } & (
  | { type: 'number'; min: number; max: number; step?: number; optional?: boolean }
  | { type: 'switch'; optional?: boolean }
  | { type: 'text'; max: number; optional: true }
  | { type: 'choice'; options: Array<[string | number, string]>; optional?: boolean });

const FREQUENCY: Array<[string, string]> = [['off', 'Off'], ['very_low', 'Very low'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['very_high', 'Very high']];
const ROSTER: Record<number, [number, number, number]> = {
  2: [12, 6, 0], 3: [8, 5, 0], 4: [6, 4, 2], 5: [4, 3, 2], 6: [4, 3, 2], 7: [3, 2, 3], 8: [3, 2, 3], 9: [2, 2, 3], 10: [2, 2, 4], 11: [2, 2, 4], 12: [2, 2, 4],
};

const TIE: Record<string, string> = { h2h: 'Head to head', diff: 'Game difference', won: 'Games won' };

export const SETTINGS: Record<string, Setting> = {
  // Blank means the same as the regular season.
  'playoffRules.stocks': { group: 'Playoffs', label: 'Stocks', type: 'number', min: 1, max: 99, optional: true, value: null },
  'playoffRules.timerMinutes': { group: 'Playoffs', label: 'Timer (minutes)', type: 'number', min: 1, max: 99, optional: true, value: null },
  'playoffRules.teamAttack': { group: 'Playoffs', label: 'Partners can hit each other', type: 'switch', optional: true, value: null },
  'playoffRules.itemFrequencyDefault': { group: 'Playoffs', label: 'Items appear', type: 'choice', options: FREQUENCY, optional: true, value: null },
  'playoffRules.baseHandicap': { group: 'Playoffs', label: 'Handicap', type: 'number', min: 1, max: 9, step: 0.0625, optional: true, value: null },
  'playoffRules.homeHandicap': { group: 'Playoffs', label: 'Extra handicap at home', type: 'number', min: 0, max: 8, step: 0.0625, optional: true, value: null },
  'playoffs.from': { group: 'Playoffs', label: 'Who gets in', type: 'choice', options: [['divisions', 'Division winners and wildcards'], ['conferences', 'The best teams of each conference'], ['season', 'The best teams of the whole season']], value: CUT.from },
  'playoffs.perConference': { group: 'Playoffs', label: 'Best teams from each conference', type: 'number', min: 1, max: 16, value: CUT.perConference },
  'playoffs.teams': { group: 'Playoffs', label: 'Best teams from the whole season', type: 'number', min: 2, max: 32, value: CUT.teams },
  'playoffs.seeding': { group: 'Playoffs', label: 'Seeds', type: 'choice', options: [['winners', 'Division winners first, then the others'], ['record', 'By record only']], value: CUT.seeding },
  'playoffs.bracket': { group: 'Playoffs', label: 'After each round', type: 'choice', options: [['reseed', 'The best seed left plays the worst'], ['fixed', 'Teams stay in their part of the bracket']], value: 'reseed' },
  'standings.tiebreak': { group: 'Playoffs', label: 'When teams have the same number of wins', type: 'choice', options: TIEBREAKS.map(t => [t, t.split(',').map((k, i) => (i ? TIE[k]!.toLowerCase() : TIE[k])).join(', then ')] as [string, string]), value: TIEBREAKS[0]! },
  'wildcardsPerConference': { group: 'Playoffs', label: 'Wildcards in each conference (with division winners)', type: 'number', min: 0, max: 5, value: 1 },

  'chemistry.penaltyLevels': { group: 'Chemistry', label: 'Levels a new pair loses', type: 'number', min: 0, max: 8, value: CHEMISTRY_EFFECTS.penaltyLevels },
  'chemistry.halfHandicap': { group: 'Chemistry', label: 'Handicap for half chemistry', type: 'number', min: 0, max: 8, step: 0.0625, value: CHEMISTRY_EFFECTS.halfHandicap },
  'chemistry.fullHandicap': { group: 'Chemistry', label: 'Handicap for full chemistry', type: 'number', min: 0, max: 8, step: 0.0625, value: CHEMISTRY_EFFECTS.fullHandicap },
  'chemistry.fullLevels': { group: 'Chemistry', label: 'Levels full chemistry adds', type: 'number', min: 0, max: 8, value: CHEMISTRY_EFFECTS.fullLevels },

  'votes.liveGameDayTallies': { group: 'Voting', label: 'Show live game-day totals to eligible voters', type: 'switch', value: false },
  'votes.stageBan': { group: 'Voting', label: 'Visitors ban a stage', type: 'switch', value: true },
  'votes.bans': { group: 'Voting', label: 'Stages banned', type: 'number', min: 1, max: 10, value: 1 },
  'votes.stageProtect': { group: 'Voting', label: 'Home team protects a stage', type: 'switch', value: true },
  'votes.protects': { group: 'Voting', label: 'Stages protected', type: 'number', min: 1, max: 10, value: 1 },
  'votes.itemFrequency': { group: 'Voting', label: 'Home team picks how often items appear', type: 'switch', value: true },
  'votes.blindSwap': { group: 'Voting', label: 'Blind swaps', type: 'switch', value: false },
  'votes.trades': { group: 'Voting', label: 'Trades between CPU teams', type: 'switch', value: true },
  'votes.rivals': { group: 'Voting', label: 'Rivals', type: 'switch', value: true },
  'votes.music': { group: 'Voting', label: 'Songs on home stages', type: 'switch', value: true },
  'votes.smashBall': { group: 'Voting', label: 'Home team can turn Smash Balls off', type: 'switch', value: true },
  'gameDayVote.opensMinutesBefore': { group: 'Voting', label: 'Match votes open (minutes before)', type: 'number', min: 1, max: 1440, value: 15 },
  'gameDayVote.closesMinutesBefore': { group: 'Voting', label: 'Match votes close and settings lock (minutes before)', type: 'number', min: 1, max: 120, value: 2 },
  'weeklyVote.opensHoursAfter': { group: 'Voting', label: 'Weekly votes open (hours after Monday starts)', type: 'number', min: 0, max: 160, value: 0 },
  'weeklyVote.closesHoursBefore': { group: 'Voting', label: 'Weekly votes close (hours before Sunday ends)', type: 'number', min: 0, max: 160, value: 0 },

  'lineup.who': { group: 'Matches', label: 'Who plays when a team is too big for one game', type: 'choice', options: [['turns', 'They take turns, so everyone plays'], ['first', 'The first in the order play every game']], value: 'turns', note: 'Fighters who never play score no fantasy points.' },
  'lineup.together': { group: 'Matches', label: 'More than two of a team fight at once', type: 'switch', value: false, note: 'Off means two a side.' },
  'lineup.playAll': { group: 'Matches', label: 'Teams that take turns play every game of a regular match', type: 'switch', value: true },
  'smashBalls': { group: 'Matches', label: 'Smash Balls in matches', type: 'switch', value: true },

  'spirits.on': { group: 'Traits', label: 'Fighters have traits', type: 'switch', value: true },
  'spirits.xp': { group: 'Traits', label: 'XP for each match played', type: 'number', min: 0, max: 40000, value: 250, note: 'At 250, the slowest traits reach level 50 after about 18 matches.' },

  'aiTalk.offers': { group: 'AI owners', label: 'They say something with trade offers and answers', type: 'switch', value: true },
  'aiTalk.show': { group: 'AI owners', label: 'They say something on the show', type: 'switch', value: true },
  'aiTalk.chat': { group: 'AI owners', label: 'They write in the league’s chat', type: 'switch', value: true },

  'aiTalk.draft': { group: 'AI owners', label: 'They talk during the draft', type: 'switch', value: true },
  'aiVoice.on': { group: 'AI owners', label: 'Claude writes what they say in the draft', type: 'switch', value: true, note: 'Off, or without a key, they use written lines.' },
  'aiVoice.model': { group: 'AI owners', label: 'Claude model', type: 'choice', options: MODELS, value: MODELS[0]![0] },
  'aiVoice.draftDollars': { group: 'AI owners', label: 'Most Claude may cost in one draft (dollars)', type: 'number', min: 0, max: 100, step: 0.5, value: 3 },
  'aiVoice.monthDollars': { group: 'AI owners', label: 'Most Claude may cost in a month, all seasons together (dollars)', type: 'number', min: 0, max: 1000, value: 20 },
  'managerDraft.aiSeconds': { group: 'Draft', label: 'Seconds before an AI owner picks', type: 'number', min: 0, max: 15, value: 5 },

  'show.opening': { group: 'Show', label: 'Opening before the first match (seconds)', type: 'number', min: 60, max: 3600, value: 600 },
  'show.pregame': { group: 'Show', label: 'Pregame before a match (seconds)', type: 'number', min: 60, max: 1800, value: 300 },
  'show.break': { group: 'Show', label: 'Break between games (seconds)', type: 'number', min: 10, max: 600, value: 60, note: 'The next game takes about a minute to load, so a shorter break can end late.' },
  'show.postgame': { group: 'Show', label: 'After a match (seconds)', type: 'number', min: 15, max: 1200, value: 150 },
  'show.between': { group: 'Show', label: 'Shortest pregame when a night runs late (seconds)', type: 'number', min: 10, max: 900, value: 60 },
  'show.wrapup': { group: 'Show', label: 'End of the night (seconds)', type: 'number', min: 0, max: 1800, value: 180 },
  'show.message': { group: 'Show', label: 'Message on screen when no game is on', type: 'text', max: 120, optional: true, value: null },
  'show.cards': { group: 'Show', label: 'Records and form before a match', type: 'switch', value: true },
  'show.votes': { group: 'Show', label: 'Votes before a match', type: 'switch', value: true },
  'show.standings': { group: 'Show', label: 'Standings at the start and end of the night', type: 'switch', value: true },
  'show.storiesPregame': { group: 'Show', label: 'Storylines before a match', type: 'number', min: 0, max: 3, value: 3 },
  'show.storiesGame': { group: 'Show', label: 'Storylines between games', type: 'number', min: 0, max: 2, value: 1 },
  'show.storiesWrapup': { group: 'Show', label: 'Storylines at the end of the night', type: 'number', min: 0, max: 2, value: 1 },
  'show.topFighters': { group: 'Show', label: 'Best fighters at the end of the night', type: 'number', min: 0, max: 5, value: 3 },

  'managerPlan.teamSwaps': { group: 'Matches', label: 'Team swaps a week', type: 'number', min: 0, max: 24, value: 1 },
  'managerDraft.earlyRounds': { group: 'Draft', label: 'Draft rounds with a longer clock', type: 'number', min: 0, max: 13, value: 3 },
  'managerDraft.earlySeconds': { group: 'Draft', label: 'Seconds for a pick in those rounds', type: 'number', min: 10, max: 32000, value: 45 },
  'managerDraft.laterSeconds': { group: 'Draft', label: 'Seconds for a pick after that', type: 'number', min: 10, max: 32000, value: 20 },
  'fantasy.pickSeconds': { group: 'Fantasy', label: 'Seconds for each draft pick', type: 'number', min: 10, max: 86400, value: 90 },
  'fantasy.waiverOrder': { group: 'Fantasy', label: 'Waiver order', type: 'choice', options: [['rolling', 'Rolling: a winning claim goes to the back'], ['standings', 'Worst record first, every week']], value: 'rolling' },
  'fantasy.waivers': { group: 'Fantasy', label: 'Waiver claims run', type: 'choice', options: [['week', 'When the week ends'], ['day', 'Every day, and when the week ends']], value: 'week' },
  'fantasy.waiverHour': { group: 'Fantasy', label: 'Hour of the daily claims (0 to 23, ET)', type: 'number', min: 0, max: 23, value: 10 },
  'fantasy.tradeDeadlineWeek': { group: 'Fantasy', label: 'Last week for trades (0 for none)', type: 'number', min: 0, max: 30, value: 8 },
  'fantasy.vetoHours': { group: 'Fantasy', label: 'Hours to veto a trade (0 for no vetoes)', type: 'number', min: 0, max: 168, value: 24 },
  'fantasy.vetoes': { group: 'Fantasy', label: 'Vetoes that block a trade (blank for more than half)', type: 'number', min: 1, max: 10, optional: true, value: null },
  ...Object.fromEntries(Object.entries(ROSTER).flatMap(([n, [rosterSize, starters, playoffTeams]]) => [
    [`fantasy.sizes.${n}.rosterSize`, { group: 'League sizes', label: `${n} teams: roster`, type: 'number', min: 1, max: 13, value: rosterSize }],
    [`fantasy.sizes.${n}.starters`, { group: 'League sizes', label: `${n} teams: starters`, type: 'number', min: 1, max: 13, value: starters }],
    [`fantasy.sizes.${n}.playoffTeams`, { group: 'League sizes', label: `${n} teams: playoff teams`, type: 'choice', options: [[0, 'None'], [2, '2'], [3, '3'], [4, '4']], value: playoffTeams }],
  ] as Array<[string, Setting]>)),
};

/** Settings about votes. In a manager season the owners choose and nobody votes. */
const VOTES = /^(votes|weeklyVote)\.|^gameDayVote\.opens|^show\.votes$/;
export const managerSetting = (key: string, s: Setting): Setting | null => (VOTES.test(key) ? null
  : key === 'gameDayVote.closesMinutesBefore' ? { ...s, group: 'Matches', label: 'Matches lock (minutes before)' } : s);

const read = (config: any, key: string) => key.split('.').reduce((o, k) => o?.[k], config);

/** One setting, with its default for seasons saved before it existed. */
export const setting = (config: any, key: string): any => read(config, key) ?? SETTINGS[key]!.value;
export const allSettings = (config: any) => Object.fromEntries(Object.keys(SETTINGS).map(k => [k, setting(config, k)]));

export { cutFor };
/** Settings that change the table or the bracket. */
export const TABLE_SETTINGS = ['playoffs.from', 'playoffs.perConference', 'playoffs.teams', 'playoffs.seeding', 'playoffs.bracket', 'standings.tiebreak', 'wildcardsPerConference'];

/** Puts flat settings into a copy of a season's config. */
export function withSettings(config: any, flat: Record<string, unknown>) {
  const out = structuredClone(config);
  for (const [key, value] of Object.entries(flat)) {
    const path = key.split('.'), last = path.pop()!;
    let at = out;
    for (const k of path) at = at[k] ??= {};
    at[last] = value;
  }
  return out;
}

const refuse = (key: string) => { throw new HttpError(400, 'bad_setting', SETTINGS[key]?.label ?? key); };

/** Refuses a change that breaks a season rule. What was already broken `before` it doesn't count, so an older season can still change the rest. */
export function refuseIssues(after: Issue[], before: Issue[] = []) {
  const [first] = newIssues(before, after);
  if (first) throw new RuleError(400, first.code, first.text);
}

/** Refuses unknown settings, values out of range and combinations that can't work. `fighters` is how many the season has. */
export function checkSettings(config: any, change: Record<string, unknown>, fighters: number) {
  for (const [key, v] of Object.entries(change)) {
    const s = Object.hasOwn(SETTINGS, key) ? SETTINGS[key]! : refuse(key);
    if (v === null && s.optional) continue;
    const ok = s.type === 'number' ? typeof v === 'number' && v >= s.min && v <= s.max && Number.isInteger(v / (s.step ?? 1))
      : s.type === 'switch' ? typeof v === 'boolean' : s.type === 'text' ? typeof v === 'string' && v.trim() !== '' && v.length <= s.max : s.options.some(([o]) => o === v);
    if (!ok) refuse(key);
  }
  refuseIssues(settingsIssues(allSettings(withSettings(config, change)), fighters, config), settingsIssues(allSettings(config), fighters, config));
}

export const checkLeagueSizes = (owners: number, rosterSize: number, starters: number, playoffTeams: number, fighters: number, old: { maxTeams: number; rosterSize: number; starters: number; playoffTeams: number }) =>
  refuseIssues(leagueIssues(owners, { rosterSize, starters, playoffTeams }, fighters), leagueIssues(old.maxTeams, old, fighters));

export const sizesFor = (config: any, teams: number) => ({
  rosterSize: setting(config, `fantasy.sizes.${teams}.rosterSize`) as number, starters: setting(config, `fantasy.sizes.${teams}.starters`) as number,
  playoffTeams: setting(config, `fantasy.sizes.${teams}.playoffTeams`) as number,
});

/** The game rules one match uses: the season's, then the playoffs' own, then the match's own. */
export function matchRules(config: any, set: { kind: string; overrides?: any }) {
  const own = set.overrides ?? {};
  const pick = (key: string) => own[key] ?? (set.kind === 'playoff' ? setting(config, `playoffRules.${key}`) : null) ?? config[key];
  return {
    stocks: pick('stocks') as number, timerMinutes: pick('timerMinutes') as number, teamAttack: pick('teamAttack') as boolean,
    itemFrequency: pick('itemFrequencyDefault') as string, baseHandicap: pick('baseHandicap') as number, homeHandicap: (pick('homeHandicap') ?? 0) as number,
  };
}
export const matchLength = (config: any, set: { kind: string; overrides?: any }): number => set.overrides?.bestOf ?? (set.kind === 'playoff' ? config.bestOfPlayoff : config.bestOfRegular);
