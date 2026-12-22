import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS } from '../../api/src/services/settings';
import { divisionStops, lengthsFor, matchNote, matchStops, movedStops, nameStops, sharedName, settingMost, settingNotes, settingStops, settingValues, type Checked } from '../lib/season-checks';
import type { ScheduledSet } from '../lib/types';

/** Two divisions of three teams, each with `size` fighters. */
const season = (size = 2, change: Record<string, unknown> = {}): Checked => {
  const teams = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, name: `Team ${id}`, shortName: `T${id}`, stageIds: ['1', '2'], divisionId: id < 'd' ? 'x' : 'y' }));
  return {
    data: { teams, fighters: teams.flatMap(t => Array.from({ length: size }, (_, i) => ({ id: `${t.id}${i}`, teamId: t.id, game: 'melee' }))), limits: { bestOf: [1, 3, 5, 7] }, rules: { bestOfRegular: 3, baseHandicap: 5, homeHandicap: 0 } },
    tools: { settings: Object.entries(SETTINGS).map(([key, s]) => ({ key, ...s, value: key in change ? change[key] : key.startsWith('fantasy.sizes.') ? (key.endsWith('playoffTeams') ? 0 : 1) : s.value })), calendar: { regularWeeks: 12 },
      conferences: [{ id: '1', name: 'East', divisions: [{ id: 'x', name: 'North', teamIds: ['a', 'b', 'c'] }, { id: 'y', name: 'South', teamIds: ['d', 'e', 'f'] }] }] },
  } as unknown as Checked;
};
const stops = (c: Checked, change: Record<string, unknown>) => settingStops(c, { ...settingValues(c.tools), ...change });

test('settings are refused only for what a change breaks', () => {
  assert.deepEqual(stops(season(), {}), []);
  assert.deepEqual(stops(season(), { wildcardsPerConference: 5 }), ['East has room for 4 wildcards, not 5']);
  assert.deepEqual(stops(season(2, { wildcardsPerConference: 5 }), { 'show.break': 30 }), []);
  assert.deepEqual(stops(season(), { 'playoffs.from': 'season', 'playoffs.teams': 8 }), ['6 teams, so 8 can’t make the playoffs']);
  assert.deepEqual(stops(season(6), { 'lineup.playAll': false }), ['Best of 3: only 4 of a team’s 6 fighters are sure to play']);
  assert.deepEqual(stops(season(), { 'playoffRules.homeHandicap': 5 }), ['Playoffs: Handicap 5 and 5 at home is over 9, the most there is']);
  assert.deepEqual(stops(season(), { 'fantasy.sizes.4.rosterSize': 4 }), ['League of 4: rosters of 4 need 16 fighters, and there are 12']);
});

test('choices stop at what fits the season', () => {
  const c = season(), v = settingValues(c.tools), most = (key: string) => settingMost(c, key, v);
  assert.deepEqual(['fantasy.sizes.4.rosterSize', 'fantasy.sizes.4.starters', 'wildcardsPerConference', 'playoffs.perConference', 'playoffs.teams', 'show.break'].map(most), [3, 1, 4, 6, 6, undefined]);
  assert.deepEqual(lengthsFor(season(2)), [1, 3, 5, 7]);
  assert.deepEqual(lengthsFor(season(6)), [3, 5, 7]);
  assert.equal(settingNotes(c, { 'votes.bans': 2 }, { ...v, 'votes.bans': 2 }).length, 1);
  assert.equal(settingNotes(c, {}, { ...v, 'votes.bans': 2 }).length, 0);
  assert.deepEqual(settingNotes(c, { 'fantasy.tradeDeadlineWeek': 15 }, { ...v, 'fantasy.tradeDeadlineWeek': 15 }), ['The regular season has only 12 weeks']);
});

test('divisions keep enough teams, and names stay apart', () => {
  const { tools, data } = season(), place = Object.fromEntries(data.teams.map(t => [t.id, t.divisionId]));
  assert.deepEqual(movedStops(tools, { ...place, a: 'y', d: 'x' }), []);
  assert.deepEqual(movedStops(tools, { ...place, a: 'y', b: 'y', c: 'y' }), ['North has no teams']);
  assert.deepEqual(divisionStops(tools, [{ name: 'East', divisions: [{ name: 'North', teams: 6 }] }]), []);
  assert.deepEqual(nameStops(data.teams, data.teams.map((t, i) => (i ? t : { ...t, name: 'team B ' }))), ['Two teams are called Team b']);
  assert.deepEqual(nameStops(data.teams, data.teams.map((t, i) => (i ? t : { ...t, shortName: 'A-' }))), ['Short names use 2 to 4 letters or numbers']);
  assert.equal(sharedName([{ name: 'East', divisions: [{ name: 'One' }] }, { name: 'West', divisions: [{ name: 'one' }] }]), 'Two are called one');
  assert.equal(sharedName(tools.conferences), null);
  const old = data.teams.map(t => ({ ...t, shortName: 'Q' }));
  assert.deepEqual(nameStops(old, old.map((t, i) => (i ? t : { ...t, name: 'New' }))), []);
});

test('match times', () => {
  const clock = { lockMinutes: 2, testNow: '2027-01-04T06:00:00Z', weeks: [{ number: 1, phase: 'regular' as const, startsAt: '2027-01-04T05:00:00Z', endsAt: '2027-01-11T04:59:59Z', final: false }] };
  const at = '2027-01-06T00:00:00Z', sets = [{ id: '1', status: 'scheduled', scheduled_at: at, home_team_id: 'a', home_name: 'Team a', away_team_id: 'b', away_name: 'Team b' }] as ScheduledSet[];
  assert.deepEqual(matchStops(clock, { at, home: 'c', away: 'c' }, sets), ['Choose two different teams']);
  assert.deepEqual(matchStops(clock, { at, home: 'c', away: 'b' }, sets), ['Team b already has a match then']);
  assert.deepEqual(matchStops(clock, { id: '1', at, home: 'a', away: 'b' }, sets), []);
  assert.deepEqual(matchStops(clock, { at: '2027-02-06T00:00:00Z', home: 'c', away: 'd' }, sets), ['That’s outside the season']);
  assert.equal(matchNote({ at }, sets), 'Team b at Team a starts then too, so one will start late');
  assert.equal(matchNote({ id: '1', at }, sets), null);
});
