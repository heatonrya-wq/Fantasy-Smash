import { cutIssues, matchTimeIssues, newIssues, settingsIssues, turnIssues, type Issue, type Turns } from '../../api/src/domain/seasonRules';
import { CHEMISTRY_EFFECTS, hasChemistry } from '../../api/src/domain/cpuLeague';
import { seasonAtOnce } from '../../api/src/domain/teamSize';
import type { Editor, ScheduledSet, Tools } from './types';

type Values = Record<string, any>;
/** What the forms need to know about a season to check a change to it. */
export type Checked = { data: Editor; tools: Tools };

/** Whether playing together does anything, by these settings. */
export const chemistryOn = (v: Values) => hasChemistry(Object.fromEntries(Object.keys(CHEMISTRY_EFFECTS).map(k => [k, v[`chemistry.${k}`]])));
export const settingValues = (tools: Tools): Values => Object.fromEntries(tools.settings.map(s => [s.key, s.value]));
const texts = (before: Issue[], after: Issue[]) => newIssues(before, after).map(i => i.text);

const biggestTeam = ({ data }: Checked) => Math.max(...data.teams.map(t => data.fighters.filter(f => f.teamId === t.id).length));
const turns = ({ data }: Checked, v: Values, bestOf: number): Turns =>
  ({ atOnce: seasonAtOnce({ lineup: { together: v['lineup.together'] } }, data.fighters[0]?.game ?? ''), bestOf, who: v['lineup.who'], playAll: v['lineup.playAll'] });
/** Which match lengths give everyone on a team a turn. */
export const lengthsFor = (c: Checked) => c.data.limits.bestOf.filter(n => !turnIssues(biggestTeam(c), turns(c, settingValues(c.tools), n)).length);

const cutOf = (v: Values) => ({ from: v['playoffs.from'], wildcards: v.wildcardsPerConference, perConference: v['playoffs.perConference'], teams: v['playoffs.teams'], seeding: v['playoffs.seeding'] });
type Placed = Array<{ name: string; divisions: Array<{ name: string; teams: number }> }>;
const layoutOf = (tools: Tools): Placed => tools.conferences.map(c => ({ name: c.name, divisions: c.divisions.map(d => ({ name: d.name, teams: d.teamIds.length })) }));

/** What a change to the settings would break. */
export function settingStops(c: Checked, next: Values): string[] {
  const all = (v: Values) => [...settingsIssues(v, c.data.fighters.length, c.data.rules), ...cutIssues(cutOf(v), layoutOf(c.tools)), ...turnIssues(biggestTeam(c), turns(c, v, c.data.rules.bestOfRegular))];
  return texts(all(settingValues(c.tools)), all(next));
}

/** The highest a setting can go here, for those that depend on the season. */
export function settingMost({ data, tools }: Checked, key: string, v: Values): number | undefined {
  const sizes = layoutOf(tools).map(c => ({ teams: c.divisions.reduce((n, d) => n + d.teams, 0), divisions: c.divisions.length })), [, n, what] = key.match(/^fantasy\.sizes\.(\d+)\.(rosterSize|starters)$/) ?? [];
  if (what === 'rosterSize') return Math.floor(data.fighters.length / Number(n));
  if (what === 'starters') return v[`fantasy.sizes.${n}.rosterSize`];
  if (key === 'wildcardsPerConference') return Math.min(...sizes.map(c => c.teams - c.divisions));
  if (key === 'playoffs.perConference') return Math.min(...sizes.map(c => c.teams));
  if (key === 'playoffs.teams') return data.teams.length;
}

/** What works, but may not be what was meant. Only for what changed. */
export function settingNotes({ data, tools }: Checked, changes: Values, v: Values): string[] {
  const fewest = Math.min(...data.teams.map(t => t.stageIds.length)), weeks = tools.calendar.regularWeeks, out: string[] = [];
  if (changes['votes.bans'] !== undefined && v['votes.bans'] >= fewest) out.push(`Some teams have only ${fewest} home stage${fewest === 1 ? '' : 's'}`);
  if (changes['fantasy.tradeDeadlineWeek'] !== undefined && v['fantasy.tradeDeadlineWeek'] > weeks) out.push(`The regular season has only ${weeks} weeks`);
  return out;
}

/** What putting teams in other divisions would break. */
export const divisionStops = (tools: Tools, next: Placed): string[] => texts(cutIssues(cutOf(settingValues(tools)), layoutOf(tools)), cutIssues(cutOf(settingValues(tools)), next));
/** Standings are grouped by name, so no two can share one. */
export function sharedName(conferences: Array<{ name: string; divisions: Array<{ name: string }> }>): string | null {
  for (const names of [conferences.map(c => c.name.trim()), conferences.flatMap(c => c.divisions.map(d => d.name.trim()))]) {
    const twice = names.find((n, i) => n && names.findIndex(x => x.toLowerCase() === n.toLowerCase()) < i);
    if (twice) return `Two are called ${twice}`;
  }
  return null;
}
/** The same when only the teams move. `place` is each team's division. */
export const movedStops = (tools: Tools, place: Record<string, string>): string[] =>
  divisionStops(tools, tools.conferences.map(c => ({ name: c.name, divisions: c.divisions.map(d => ({ name: d.name, teams: Object.values(place).filter(x => x === d.id).length })) })));

type Named = Array<{ name: string; shortName: string }>;
/** Names that can't be used, or that two teams would share, unless they were there before. */
export const nameStops = (before: Named, after: Named): string[] => { const old = badNames(before); return badNames(after).filter(t => !old.includes(t)); };
function badNames(teams: Named): string[] {
  const out: string[] = [];
  for (const key of ['name', 'shortName'] as const) {
    const all = teams.map(t => t[key].trim().toLowerCase()), twice = teams.find((_, i) => all[i] && all.indexOf(all[i]!) < i);
    if (teams.some((_, i) => !all[i])) out.push(key === 'name' ? 'Every team needs a name' : 'Every team needs a short name');
    if (twice) out.push(`Two teams are called ${twice[key].trim()}`);
  }
  if (teams.some(t => t.shortName.trim() && !/^[A-Za-z0-9]{2,4}$/.test(t.shortName.trim()))) out.push('Short names use 2 to 4 letters or numbers');
  return out;
}

export interface Clock { weeks: Editor['weeks']; lockMinutes: number; testNow: string | null }
export const clockOf = (data: Editor): Clock => ({ weeks: data.weeks, lockMinutes: data.lockMinutes, testNow: data.season.testNow });
export const nowIn = (c: { testNow: string | null }) => new Date(c.testNow ?? Date.now());

/** What is wrong with a match at a time between two teams, as far as the week on the page shows. */
export function matchStops(c: Clock, m: { id?: string; at: string; home?: string; away?: string; stay?: Parameters<typeof matchTimeIssues>[1]['stay'] }, sets: ScheduledSet[]): string[] {
  if (m.home && m.home === m.away) return ['Choose two different teams'];
  if (!m.at) return [];
  const out = matchTimeIssues(m.at, { now: nowIn(c), lockMinutes: c.lockMinutes, weeks: c.weeks, stay: m.stay }).map(i => i.text);
  const busy = sameTime(m, sets).flatMap(s => [[s.home_team_id, s.home_name], [s.away_team_id, s.away_name]] as const).find(([id]) => id === m.home || id === m.away);
  return busy ? [...out, `${busy[1]} already has a match then`] : out;
}
const sameTime = (m: { id?: string; at: string }, sets: ScheduledSet[]) => sets.filter(s => s.id !== m.id && s.status !== 'void' && +new Date(s.scheduled_at) === +new Date(m.at));
/** One PC plays every match, one after another. */
export const matchNote = (m: { id?: string; at: string }, sets: ScheduledSet[]): string | null => {
  const [s] = m.at ? sameTime(m, sets) : [];
  return s ? `${s.away_name} at ${s.home_name} starts then too, so one will start late` : null;
};
