import test from 'node:test';
import assert from 'node:assert/strict';
import { datedGame, placeWeek } from '../src/domain/schedule.js';
import { calendarIssues, clashNote, cutIssues, draftIssues, firstMatchDate, firstMatchNote, fitRoster, handicapIssues, leagueIssues, lengthNote, matchTimeIssues, mondayOf, mostPerWeek, newIssues, settingsIssues, shapeIssues, startIssues, teamRange, timesIssues, turnIssues, weeksNote, type Issue } from '../src/domain/seasonRules.js';

const texts = (l: Issue[]) => l.map(i => i.text), codes = (l: Issue[]) => l.map(i => i.code);
const room = { size: 2, characters: 26, stages: 29, items: 30 };

test('the number of teams follows characters, stages, items, match days and leagues', () => {
  const most = (r: Partial<typeof room & { days: number; matchesPerWeek: number }>) => teamRange({ ...room, ...r }).max;
  assert.equal(most({}), 13);
  assert.equal(most({ size: 6 }), 4);
  assert.equal(most({ characters: 96 }), 29);
  assert.equal(most({ characters: 96, items: 20 }), 20);
  assert.equal(most({ characters: 96, stages: 60, items: 60 }), 48);
  assert.equal(most({ days: 1, matchesPerWeek: 4 }), 10);
  assert.deepEqual([2, 3, 4].map(size => teamRange({ ...room, size }).min), [6, 4, 4]);
  assert.deepEqual(texts(shapeIssues({ ...room, characters: 21, teams: 11 })), ['Only 21 characters: 10 teams of 2 at most']);
  assert.deepEqual(texts(shapeIssues({ ...room, teams: 5 })), ['Leagues need 12 fighters: 6 teams of 2 at least']);
  assert.deepEqual(codes(shapeIssues({ ...room, teams: 3, size: 4 })), ['bad_team_count']);
  assert.deepEqual(codes(shapeIssues({ ...room, teams: 6, size: 7 })), ['bad_team_size']);
  assert.deepEqual(codes(shapeIssues({ ...room, teams: 4, size: 2, characters: 11 })), ['season_too_small']);
  // Everything in the range works, and the next number doesn't.
  for (const size of [2, 3, 4, 5, 6]) for (const characters of [12, 21, 26, 41, 96]) for (const days of [1, 3, 5]) for (const matchesPerWeek of [2, 6, 12]) {
    const r = { ...room, size, characters, days, matchesPerWeek }, { min, max } = teamRange(r);
    for (let teams = 1; teams <= 50; teams++) assert.equal(shapeIssues({ ...r, teams }).length === 0, teams >= min && teams <= max, JSON.stringify({ ...r, teams, min, max }));
  }
});

test('a season without teams', () => {
  const alone = { ...room, size: 1, characters: 96, teams: 96 };
  assert.deepEqual(shapeIssues(alone), []);
  assert.deepEqual(codes(shapeIssues({ ...alone, singlesReady: false })), ['singles_not_ready']);
  assert.deepEqual(codes(shapeIssues({ ...alone, teams: 11 })), ['bad_fighter_count']);
  assert.deepEqual(codes(shapeIssues({ ...alone, teams: 30, characters: 26 })), ['too_few_characters']);
  assert.deepEqual(codes(shapeIssues({ ...alone, days: 1 })), ['schedule_does_not_fit']);
});

test('everyone on a team gets a turn in a match', () => {
  const t = { atOnce: 2, bestOf: 3, who: 'turns', playAll: true };
  assert.deepEqual(turnIssues(6, t), []);
  assert.deepEqual(texts(turnIssues(6, { ...t, playAll: false })), ['Best of 3: only 4 of a team’s 6 fighters are sure to play']);
  assert.deepEqual(texts(turnIssues(3, { ...t, bestOf: 1 })), ['One game: only 2 of a team’s 3 fighters are sure to play']);
  assert.deepEqual(turnIssues(6, { ...t, bestOf: 1, who: 'first' }), []);
});

test('the first week is a real one that has not begun', () => {
  const now = new Date('2026-12-22T17:00:00Z'), code = (d: unknown) => codes(startIssues(d, now))[0];
  assert.equal(mondayOf('2027-01-06'), '2027-01-04');
  assert.equal(mondayOf('2027-02-30'), null);
  assert.deepEqual(texts(startIssues('2026-12-24', now)), ['That week began on Monday, December 21']);
  assert.equal(code('2026-12-28'), undefined);
  assert.equal(code('2027-02-30'), 'bad_date');
  assert.equal(code(''), 'bad_date');
  assert.equal(code('9998-01-01'), 'start_too_far');
  // Sunday evening in New York is already Monday in UTC.
  assert.deepEqual(startIssues('2026-12-28', new Date('2026-12-28T03:00:00Z')), []);
  assert.equal(codes(startIssues('2026-12-28', new Date('2026-12-28T06:00:00Z')))[0], 'start_in_past');
});

test('every match has a place in the week', () => {
  const c = { regularWeeks: 8, matchDays: [3, 6], slotTimesEt: ['19:00', '25:00'], matchesPerWeek: 2 };
  assert.deepEqual([2, 4, 5, 13, 48].map(mostPerWeek), [0, 2, 4, 12, 12]);
  assert.deepEqual(calendarIssues(4, c), []);
  assert.deepEqual(texts(calendarIssues(6, c)), ['6 matches a week, but room for 4']);
  assert.deepEqual(texts(calendarIssues(4, { ...c, matchesPerWeek: 4 })), ['4 teams: 2 matches a week each at most']);
  assert.deepEqual(codes(timesIssues({ regularWeeks: 31, matchDays: [], slotTimesEt: ['28:00'], matchesPerWeek: 3 })), ['bad_weeks', 'bad_days', 'bad_times', 'bad_matches_per_week']);
  assert.deepEqual(texts(timesIssues({ ...c, slotTimesEt: ['19:00', '19:00'] })), ['Two match times are the same']);
});

test('the playoffs have enough teams in the right places', () => {
  const layout = (...sizes: number[]) => [{ name: 'East', divisions: sizes.map((teams, i) => ({ name: `Division ${i + 1}`, teams })) }];
  const cut = (c: object, l = layout(3, 2)) => texts(cutIssues(c as Parameters<typeof cutIssues>[0], l));
  assert.deepEqual(cut({ from: 'season', teams: 5 }), []);
  assert.deepEqual(cut({ from: 'season', teams: 8 }), ['5 teams, so 8 can’t make the playoffs']);
  assert.deepEqual(cut({ from: 'conferences', perConference: 6 }), ['East has 5 teams, so 6 can’t make the playoffs']);
  assert.deepEqual(cut({ from: 'divisions', wildcards: 3 }), []);
  assert.deepEqual(cut({ from: 'divisions', wildcards: 4 }), ['East has room for 3 wildcards, not 4']);
  assert.deepEqual(cut({ from: 'divisions', wildcards: 0 }, layout(5)), ['Only one team would make the playoffs']);
  assert.deepEqual(cut({ from: 'season', teams: 2 }, layout(3, 0)), ['Division 2 has no teams']);
});

test('settings do not contradict each other', () => {
  const v = { 'gameDayVote.opensMinutesBefore': 60, 'gameDayVote.closesMinutesBefore': 10, 'weeklyVote.opensHoursAfter': 2, 'weeklyVote.closesHoursBefore': 24, 'show.between': 60, 'show.pregame': 300 };
  const code = (more: object, rules?: { baseHandicap: number; homeHandicap: number }) => codes(settingsIssues({ ...v, ...more }, 26, rules));
  assert.deepEqual(code({}), []);
  assert.deepEqual(code({ 'gameDayVote.closesMinutesBefore': 60 }), ['bad_vote_times']);
  assert.deepEqual(code({ 'weeklyVote.closesHoursBefore': 164 }), ['bad_vote_times']);
  assert.deepEqual(code({ 'show.between': 301 }), ['bad_show_times']);
  assert.deepEqual(code({ 'playoffRules.homeHandicap': 5 }, { baseHandicap: 5, homeHandicap: 1 }), ['handicap_too_high']);
  assert.deepEqual(code({ 'fantasy.sizes.4.rosterSize': 7, 'fantasy.sizes.4.starters': 8, 'fantasy.sizes.4.playoffTeams': 5 }), ['too_many_fighters', 'too_many_starters', 'too_many_playoff_teams']);
  assert.deepEqual(handicapIssues(5, 4), []);
  assert.deepEqual(texts(leagueIssues(4, { rosterSize: 7, starters: 2, playoffTeams: 2 }, 26)), ['League of 4: rosters of 7 need 28 fighters, and there are 26']);
  assert.deepEqual([fitRoster(12, 2, 26), fitRoster(12, 2, 12), fitRoster(2, 12, 12)], [12, 5, 1]);
});

test('only what a change breaks is refused', () => {
  const old = handicapIssues(9, 1), worse = handicapIssues(9, 2);
  assert.deepEqual(newIssues(old, old), []);
  assert.deepEqual(newIssues(old, worse), worse);
});

test('no match is before the date a season starts', () => {
  const every = [0, 1, 2, 3, 4, 5, 6], late = ['23:30', '24:00', '24:30', '25:00', '25:30'], weekend = { matchDays: [2, 3, 4, 5, 6], slotTimesEt: ['19:00', '19:30', '20:00'] };
  assert.equal(firstMatchDate('2026-12-30', weekend, 13), '2026-12-30', 'a Wednesday with matches');
  assert.equal(firstMatchDate('2026-12-28', weekend, 13), '2026-12-30', 'the Monday before them');
  assert.equal(firstMatchDate('2026-12-31', weekend, 13), '2027-01-06', 'too late for that week');
  assert.equal(firstMatchDate('2026-12-30', { matchDays: every, slotTimesEt: late }, 32), '2027-01-04', 'Ultimate plays every night');
  assert.equal(firstMatchDate('2026-02-30', weekend, 13), null);
  assert.equal(firstMatchNote('2026-12-30', '2027-01-04'), 'First match: Monday, January 4');
  assert.equal(firstMatchNote('2027-01-04', '2027-01-04'), null);
  // It is the day the schedule really begins, for every start, with and without matches after midnight.
  for (const matchDays of [every, [2, 3, 4, 5, 6], [6], [0, 3]]) for (const slotTimesEt of [late, ['19:00', '24:30'], ['20:00', '19:00'], ['24:00']]) for (let matches = 1; matches <= matchDays.length * slotTimesEt.length; matches++) for (let d = 20; d <= 27; d++) {
    const asked = `2027-10-${d}`, first = firstMatchDate(asked, { matchDays, slotTimesEt }, matches)!, times = [...slotTimesEt].sort();
    const dates = placeWeek(Array.from({ length: matches }, (_, i) => [2 * i, 2 * i + 1]), 1, matchDays, times, new Set(), () => 0.5)!.map(g => datedGame(first, g, times).date).sort();
    assert.equal(dates[0], first, JSON.stringify({ matchDays, slotTimesEt, matches, asked }));
    assert.ok(first >= asked && +new Date(first) - +new Date(asked) < 7 * 86_400_000 + 1);
  }
  // A date later in a week that has begun starts the next one.
  const now = new Date('2026-12-23T12:00:00Z');
  assert.deepEqual(startIssues('2026-12-28', now, '2026-12-25'), []);
  assert.deepEqual(texts(startIssues('2026-12-30', now, '2026-12-22')), ['Tuesday, December 22 has passed']);
});

test('what works but may surprise', () => {
  const mine = { startsOn: '2027-01-06', regularWeeks: 4, matchDays: [3], slotTimesEt: ['19:00'] };
  assert.equal(clashNote(mine, [{ ...mine, name: 'Season 1' }]), 'Season 1 also has matches at 7:00 PM, so some will start late');
  for (const other of [{ startsOn: '2027-02-03' }, { matchDays: [4] }, { slotTimesEt: ['20:00'] }]) assert.equal(clashNote(mine, [{ ...mine, name: 'Season 1', ...other }]), null);
  const length = { bestOf: 3, timerMinutes: 8, breakSeconds: 60, betweenSeconds: 120 };
  assert.equal(lengthNote(['19:00', '19:15'], length), 'A match can last 28 minutes, and they start 15 apart');
  assert.equal(lengthNote(['19:00', '19:30'], length), null);
  assert.deepEqual([1, 2, 3].map(w => !!weeksNote(w)), [true, true, false]);
});

test('a match starts in a week that is open, with time to lock first', () => {
  const weeks = [{ number: 1, phase: 'regular', final: true }, { number: 2, phase: 'regular', final: false }, { number: 3, phase: 'playoffs', final: false }]
    .map((w, i) => ({ ...w, startsAt: `2027-01-${String(4 + 7 * i).padStart(2, '0')}T05:00:00Z`, endsAt: new Date(`2027-01-${String(11 + 7 * i).padStart(2, '0')}T04:59:59Z`) }));
  const code = (at: unknown, more: object = {}) => codes(matchTimeIssues(at, { now: new Date('2027-01-05T00:00:00Z'), lockMinutes: 2, weeks, ...more }))[0];
  assert.equal(code('2027-01-13T00:00:00Z'), undefined);
  assert.equal(code(''), 'bad_time');
  assert.equal(code('2027-01-05T00:02:00Z'), 'time_too_soon');
  assert.equal(code('2027-01-07T00:00:00Z'), 'week_final');
  assert.equal(code('2027-01-20T00:00:00Z'), 'regular_weeks_only');
  assert.equal(code('2027-03-01T00:00:00Z'), 'outside_season');
  assert.equal(code('2027-01-20T00:00:00Z', { stay: { week: 3, code: 'playoff_week_fixed' } }), undefined);
  assert.equal(code('2027-01-13T00:00:00Z', { stay: { week: 3, code: 'playoff_week_fixed' } }), 'playoff_week_fixed');
});

test('a draft is still to come and ends up before the season', () => {
  const code = (at: string | null, now?: string) => codes(draftIssues(at, '2027-01-04T05:00:00Z', now ? new Date(now) : undefined))[0];
  assert.equal(code(null), undefined);
  assert.equal(code('2027-01-03T00:00:00Z', '2027-01-01T00:00:00Z'), undefined);
  assert.equal(code('2027-01-04T05:00:00Z'), 'bad_draft_time');
  assert.equal(code('2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'), 'draft_in_past');
  assert.equal(code('2027-01-01T00:00:00Z'), undefined);
});
