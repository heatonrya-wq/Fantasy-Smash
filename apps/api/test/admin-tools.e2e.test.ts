// Season-wide admin tools: settings, teams in bulk, divisions, the calendar, presets, new seasons, pausing and people.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { makeSchedule } from '../src/domain/schedule.js';
import { bracketShape, roundPairs } from '../src/domain/cpuLeague.js';
import { rng } from '../src/domain/odds.js';
import { createPlayoffRound } from '../src/services/matches.js';
import { league, MINUTE } from './league.js';

const HOUR = 60 * MINUTE;

test('schedules fit their days, are even at home and away, and meet everyone', () => {
  for (const [weeks, perWeek, days, slots] of [[12, 2, [2, 3, 4, 5, 6], 3], [6, 4, [0, 1, 2, 3, 4, 5, 6], 4], [1, 2, [6], 13], [30, 6, [0, 1, 2, 3, 4, 5, 6], 6]] as const) {
    const games = makeSchedule(13, weeks, perWeek, [...days], slots, rng(weeks))!;
    assert.equal(games.length, weeks * 13 * perWeek / 2);
    assert.equal(new Set(games.map(g => `${g.week}:${g.day}:${g.slot}`)).size, games.length, 'one match at a time');
    for (let w = 1; w <= weeks; w++) for (let t = 0; t < 13; t++) {
      const mine = games.filter(g => g.week === w && (g.home === t || g.away === t));
      assert.equal(mine.length, perWeek);
      assert.equal(mine.filter(g => g.home === t).length, perWeek / 2);
      assert.equal(new Set(mine.map(g => (g.home === t ? g.away : g.home))).size, perWeek, 'different opponents');
    }
    if (weeks === 12) for (let a = 0; a < 13; a++) for (let b = 0; b < 13; b++) if (a !== b) assert.equal(games.filter(g => g.home === a && g.away === b).length, 1, 'home and away once each');
  }
  assert.equal(makeSchedule(13, 12, 4, [2, 3, 4, 5, 6], 3, rng(1)), null, '26 matches don’t fit 15 slots');
});

test('brackets work for any number of teams', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 13].map(n => Object.values(bracketShape(n))), [[1, 0], [2, 1], [2, 0], [3, 3], [3, 2], [3, 1], [3, 0], [4, 3]]);
  assert.deepEqual(roundPairs([3, 4, 5, 6]), [[3, 6], [4, 5]]);
});

test('settings and one match’s own rules reach the match', { timeout: 120_000 }, async () => {
  const L = await league(), { db, season, edit, refuse } = L, S = `/seasons/${season.id}`;
  try {
    const get = async () => Object.fromEntries((await edit('GET', `${S}/tools`)).settings.map((s: any) => [s.key, s.value]));
    for (const b of [{ nope: 1 }, { constructor: 1 }, { 'votes.bans': 0 }, { 'votes.bans': 1.5 }, { 'votes.rivals': 'yes' }, { 'votes.rivals': null }, { 'playoffRules.itemFrequencyDefault': 'lots' }, { 'playoffRules.baseHandicap': 5.1 }]) await refuse('PATCH', `${S}/settings`, b, 'bad_setting');
    await refuse('PATCH', `${S}/settings`, { 'gameDayVote.opensMinutesBefore': 2 }, 'bad_vote_times');
    await refuse('PATCH', `${S}/settings`, { 'weeklyVote.opensHoursAfter': 100, 'weeklyVote.closesHoursBefore': 100 }, 'bad_vote_times');
    await refuse('PATCH', `${S}/settings`, { 'fantasy.sizes.6.rosterSize': 5 }, 'too_many_fighters');
    await refuse('PATCH', `${S}/settings`, { 'fantasy.sizes.6.starters': 5 }, 'too_many_starters');
    for (const who of [null, 'someone']) for (const path of ['settings', 'calendar', 'teams', 'scoring']) assert.equal((await L.call('PATCH', `/admin${S}/${path}`, who, {})).b.error, 'admin_only');

    await edit('PATCH', `${S}/settings`, { 'votes.stageProtect': false, 'votes.itemFrequency': false, 'votes.bans': 2, 'chemistry.halfHandicap': 0.5, 'votes.rivals': false });
    assert.equal((await get())['votes.bans'], 2);
    // Game rules and settings share the chemistry numbers without overwriting each other.
    await edit('PATCH', `${S}/rules`, { chemistry: { halfAtSets: 3 } });
    assert.equal((await get())['chemistry.halfHandicap'], 0.5);
    assert.deepEqual((await L.lastChange()).after, { chemistry: { halfAtSets: 3, fullAtSets: 8, penaltySets: 4 } });

    const [m] = await many(db.pool, 'select * from sets where season_id = $1 order by scheduled_at', [season.id]), all = await L.view();
    // Four home stages, so two can be banned.
    await edit('PATCH', `/cpu-teams/${m.home_team_id}`, { stageIds: all.stages.slice(0, 4).map((s: any) => s.id) });
    const v = await L.view();
    const home = v.teams.find((t: any) => t.id === m.home_team_id), away = v.teams.find((t: any) => t.id === m.away_team_id), item = v.items.find((i: any) => !home.itemIds.includes(i.id) && !away.itemIds.includes(i.id)).id;
    const stage = v.stages.find((s: any) => !home.stageIds.includes(s.id)).id;
    for (const [o, code] of [[{ stocks: 0 }, 'bad_rule'], [{ nope: 1 }, 'bad_rule'], [{ itemIds: ['x'] }, 'bad_items'], [{ stages: { 4: stage } }, 'bad_game_number'], [{ stages: { 1: m.id } }, 'bad_stages']] as const) await refuse('PATCH', `/sets/${m.id}`, { overrides: o }, code);
    await edit('PATCH', `/sets/${m.id}`, { overrides: { stocks: 2, timerMinutes: 5, teamAttack: false, itemFrequencyDefault: 'very_high', bestOf: 5, itemIds: [item], stages: { 2: stage, 5: stage } } });
    await edit('PATCH', `/cpu-teams/${home.id}`, { chemistryMatches: 3 });
    await edit('PATCH', `/cpu-teams/${away.id}`, { chemistryMatches: 8 });

    // Only the visitors have something to vote on, and both of their top two stages are banned.
    await edit('GET', `${S}/tools`);
    await L.tickAt(+m.scheduled_at - 14 * MINUTE);
    const windows = await many(db.pool, 'select * from vote_windows where set_id = $1', [m.id]);
    assert.deepEqual(windows.map(w => w.cpu_team_id), [away.id]);
    const q = await one(db.pool, 'select * from vote_questions where window_id = $1', [windows[0].id]), options = await many(db.pool, 'select * from vote_options where question_id = $1 order by position', [q.id]);
    for (const [i, o] of [options[1], options[1], options[3]].entries()) {
      const u = await one(db.pool, `insert into users (auth_subject, handle, display_name) values ($1,$1,$1) returning id`, [`voter${i}`]);
      await db.pool.query('insert into ballots (question_id, user_id, option_id, weight) values ($1,$2,$3,1)', [q.id, u.id, o.id]);
    }
    await L.lockAt(m.id);
    const job = await L.play(0), ls = await one(db.pool, 'select * from set_locked_settings where set_id = $1', [m.id]);
    assert.equal(job.set.id, m.id);
    assert.deepEqual([job.rules, job.set.bestOf, job.items.map((i: any) => i.id)], [{ stocks: 2, timerMinutes: 5, teamAttack: false, itemFrequency: 'very_high' }, 5, [item]]);
    const banned = [options[1].value.stageId, options[3].value.stageId];
    assert.deepEqual(job.stagePoolByGame[1].sort(), home.stageIds.filter((s: string) => !banned.includes(s)).sort());
    assert.deepEqual([job.stagePoolByGame[2], job.stagePoolByGame[5]], [[stage], [stage]]);
    for (const f of ls.home_fighters) assert.deepEqual([ls.fighter_mods[f].chemistry, ls.fighter_mods[f].handicap], ['half', 5.5]);
    for (const f of ls.away_fighters) assert.equal(ls.fighter_mods[f].chemistry, 'full');

    // Paused: the next match neither votes nor locks, and the runner gets nothing new.
    await L.play();
    const [next] = await many(db.pool, `select * from sets where season_id = $1 and status = 'scheduled' order by scheduled_at`, [season.id]);
    await edit('POST', `${S}/pause`, { paused: true });
    await L.lockAt(next.id);
    assert.equal((await L.set(next.id)).status, 'scheduled');
    assert.equal((await L.play()).kind, 'idle');
    await edit('POST', `${S}/pause`, { paused: false });
    await L.tickAt(L.at());
    assert.equal((await L.set(next.id)).status, 'locked');
    assert.equal((await L.play()).set.id, next.id);

    // Undo.
    const settings = (await edit('GET', `${S}/changes`)).find((c: any) => c.action === 'season.settings');
    await edit('POST', `/changes/${settings.id}/undo`);
    assert.equal((await get())['votes.bans'], 1);
    assert.equal((await get())['votes.rivals'], true);
  } finally { await L.close(); }
});

test('playoffs use their own rules and any number of wildcards', { timeout: 120_000 }, async () => {
  const L = await league(), { db, season, edit, refuse } = L, S = `/seasons/${season.id}`;
  try {
    await refuse('PATCH', `${S}/settings`, { wildcardsPerConference: 5 }, 'division_too_small');
    await edit('PATCH', `${S}/settings`, { wildcardsPerConference: 3, 'playoffRules.stocks': 6, 'playoffRules.teamAttack': false, 'playoffRules.baseHandicap': 4 });
    assert.equal((await one(db.pool, 'select playoff_rounds n from seasons where id = $1', [season.id])).n, 4, 'ten teams need four rounds');
    assert.equal((await L.view()).weeks.filter((w: any) => w.phase === 'playoffs').length, 4);
    // The rounds are made here directly, so the weeks before them are marked final for the worker.
    const finish = (week: number) => db.pool.query('update season_weeks set finalized_at = ends_at where season_id = $1 and week_number <= $2', [season.id, week]);
    await finish(12);
    await db.pool.query(`update sets set status = 'complete', home_games_won = 2, winner_team_id = home_team_id where season_id = $1`, [season.id]);
    await tx(db.pool, c => createPlayoffRound(c, season.id, 1));
    const round = async (n: number) => many(db.pool, 'select b.*, s.home_team_id, s.away_team_id, s.scheduled_at, s.best_of from playoff_bracket_slots b left join sets s on s.id = b.set_id where b.season_id = $1 and b.round = $2 order by slot', [season.id, n]);
    const seed = new Map((await round(0)).map(s => [s.cpu_team_id, s.seed]));
    assert.equal(seed.size, 10);
    const seeds = async (n: number) => (await round(n)).map(s => [seed.get(s.home_team_id), seed.get(s.away_team_id)]);
    assert.deepEqual(await seeds(1), [[7, 10], [8, 9]], 'six byes');
    const win = async (n: number, side: 'home' | 'away') => db.pool.query(`update sets set status = 'complete', winner_team_id = ${side}_team_id where season_id = $1 and playoff_round = $2`, [season.id, n]);
    await win(1, 'away');
    await finish(13);
    await tx(db.pool, c => createPlayoffRound(c, season.id, 2));
    assert.deepEqual(await seeds(2), [[1, 10], [2, 9], [3, 6], [4, 5]]);
    const quarter = await round(2);
    assert.equal(new Set(quarter.map(s => +s.scheduled_at)).size, 4, 'one match at a time');
    await L.lockAt(quarter[0].set_id);
    const ls = await one(db.pool, 'select rules, fighter_mods from set_locked_settings where set_id = $1', [quarter[0].set_id]);
    assert.deepEqual(ls.rules, { stocks: 6, timerMinutes: 8, teamAttack: false });
    assert.ok(Object.values<any>(ls.fighter_mods).every(f => f.handicap >= 4 && f.handicap < 5 + 2));
    await refuse('PATCH', `${S}/settings`, { wildcardsPerConference: 1 }, 'divisions_final');
  } finally { await L.close(); }
});

test('all teams at once, divisions, the calendar, presets and new seasons', { timeout: 180_000 }, async () => {
  const L = await league(), { db, season, edit, refuse } = L, S = `/seasons/${season.id}`;
  try {
    const v = await L.view(), on = (x: any, t: string) => x.fighters.filter((f: any) => f.teamId === t).map((f: any) => f.id), [a, b, c] = v.teams;
    const A = on(v, a.id), B = on(v, b.id), C = on(v, c.id);

    // Three teams trade names and fighters in one save. A clash anywhere saves nothing.
    const before = await L.view();
    await refuse('PATCH', `${S}/teams`, { teams: { [a.id]: { name: b.name } } }, 'team_name_taken');
    await refuse('PATCH', `${S}/teams`, { teams: { [a.id]: { name: 'New name' } }, pairs: { [a.id]: [A[0], B[0]], [b.id]: [B[0], A[1]] } }, 'fighter_used_twice');
    await refuse('PATCH', `${S}/teams`, { teams: { [a.id]: { name: 'New name' } }, levels: { [A[0]]: 12 } }, 'bad_level');
    assert.deepEqual(await L.view(), before);
    await edit('PATCH', `${S}/teams`, {
      teams: { [a.id]: { name: b.name, shortName: b.shortName }, [b.id]: { name: a.name, shortName: a.shortName } }, pairs: { [a.id]: [B[0], C[0]], [b.id]: [A[0], C[1]], [c.id]: [A[1], B[1]] },
      levels: { [A[0]]: 1, [B[0]]: 9 }, chemistry: { [c.id]: 5 }, stages: { [a.id]: b.stageIds }, owners: { [a.itemIds[0]]: b.id, [b.itemIds[0]]: a.id, [c.itemIds[0]]: null },
    });
    const n = await L.view(), team = (x: any, id: string) => x.teams.find((t: any) => t.id === id);
    assert.deepEqual([team(n, a.id).name, team(n, b.id).name], [b.name, a.name]);
    for (const [t, pair] of [[a, [B[0], C[0]]], [b, [A[0], C[1]]], [c, [A[1], B[1]]]] as const) assert.deepEqual(on(n, t.id).sort(), [...pair].sort());
    for (const t of n.teams) assert.equal(on(n, t.id).length, 2);
    assert.deepEqual(team(n, a.id).itemIds.sort(), [a.itemIds[1], b.itemIds[0]].sort());
    assert.deepEqual(team(n, c.id).itemIds, [c.itemIds[1]]);
    assert.equal((await edit('GET', `${S}/tools`)).chemistry[c.id].matches, 5);

    // Levels for everyone, and back.
    const levels = async () => Object.fromEntries((await L.view()).fighters.map((f: any) => [f.id, f.level])), old = await levels();
    await edit('POST', `${S}/levels`, { how: 'balance', from: 3, to: 8 });
    const now = await L.view();
    for (const t of now.teams) assert.equal(now.fighters.filter((f: any) => f.teamId === t.id).reduce((x: number, f: any) => x + f.level, 0), 11);
    await edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.deepEqual(await levels(), old);

    // Nicknames, pictures and which partner a stage belongs to.
    await refuse('PATCH', `/fighters/${A[0]}`, { nickname: v.fighters.find((f: any) => f.id === A[1]).name }, 'nickname_taken');
    await refuse('PATCH', `/fighters/${A[0]}`, { pictureUrl: 'http://x.y/z.png' }, 'bad_picture');
    await edit('PATCH', `/fighters/${A[0]}`, { nickname: 'The Boss', pictureUrl: 'https://example.com/a.png' });
    assert.equal((await L.ok('GET', `/v1/fighters/${A[0]}`, null)).name, 'The Boss');
    await refuse('PATCH', `/cpu-teams/${b.id}`, { partners: { [b.stageIds[0]]: B[0] } }, 'bad_partner');
    await edit('PATCH', `/cpu-teams/${b.id}`, { partners: { [b.stageIds[0]]: A[0], [b.stageIds[1]]: null } });

    // Divisions: one conference of three, then undone with the same IDs.
    const layout = (await edit('GET', `${S}/tools`)).conferences, ids = v.teams.map((t: any) => t.id);
    const three = [{ name: 'All', divisions: [{ id: layout[0].divisions[0].id, name: 'One', teamIds: ids.slice(0, 5) }, { name: 'Two', teamIds: ids.slice(5, 9) }, { name: 'Three', teamIds: ids.slice(9) }] }];
    const spoil = (change: (x: any) => void) => { const x = structuredClone(three); change(x); return { conferences: x }; };
    await refuse('PUT', `${S}/divisions`, spoil(x => { x[0].divisions[1].name = 'one'; }), 'division_name_taken');
    await refuse('PUT', `${S}/divisions`, spoil(x => { x[0].divisions[1].teamIds.pop(); }), 'teams_not_placed');
    await refuse('PUT', `${S}/divisions`, spoil(x => { x[0].divisions[2].teamIds.push(...x[0].divisions[1].teamIds.splice(0)); }), 'division_too_small');
    await refuse('PUT', `${S}/divisions`, spoil(x => { x[0].divisions[1].id = ids[0]; }), 'bad_divisions');
    await edit('PUT', `${S}/divisions`, { conferences: three });
    assert.deepEqual([...new Set((await L.ok('GET', `/v1/seasons/${season.id}/standings`, null)).map((r: any) => r.division))].sort(), ['One', 'Three', 'Two']);
    assert.equal((await one(db.pool, 'select playoff_rounds n from seasons where id = $1', [season.id])).n, 2, 'four teams need two rounds');
    await edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.deepEqual((await edit('GET', `${S}/tools`)).conferences, layout);
    assert.equal((await one(db.pool, 'select playoff_rounds n from seasons where id = $1', [season.id])).n, 3);

    // The calendar. A new start alone keeps the matches. Both sides of a clock change, 7 PM stays 7 PM.
    const times = () => many(db.pool, `select home_team_id, away_team_id, to_char(scheduled_at at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI') at from sets where season_id = $1 order by id`, [season.id]);
    const was = await times();
    for (const [x, code] of [[{ startsOn: '2026-11-03' }, 'start_in_past'], [{ startsOn: 'soon' }, 'bad_date'], [{ regularWeeks: 0 }, 'bad_weeks'], [{ matchDays: [7] }, 'bad_days'], [{ slotTimesEt: ['28:00'] }, 'bad_times'], [{ matchesPerWeek: 3 }, 'bad_matches_per_week'], [{ matchesPerWeek: 4 }, 'schedule_does_not_fit']] as const) await refuse('PATCH', `${S}/calendar`, x, code);
    await edit('PATCH', `${S}/calendar`, { startsOn: '2027-03-01' });
    const moved = await times(), days = (+new Date('2027-03-03') - +new Date('2026-11-18')) / 86_400_000;
    for (const [i, m] of moved.entries()) {
      assert.equal(m.home_team_id, was[i]!.home_team_id);
      assert.equal(+new Date(`${m.at.replace(' ', 'T')}Z`) - +new Date(`${was[i]!.at.replace(' ', 'T')}Z`), days * 24 * HOUR);
    }
    await edit('PATCH', `${S}/calendar`, { regularWeeks: 8, matchDays: [0, 5, 6], slotTimesEt: ['20:00', '18:30', '21:15', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'], matchesPerWeek: 4 });
    const fresh = await times();
    assert.equal(fresh.length, 8 * 26);
    // The season started on Wednesday, March 3, the day of its first match. Mondays now have matches, so the first week with none before that day is the next one.
    assert.equal(fresh.map(m => m.at).sort()[0], '2027-03-08 12:00');
    assert.ok(fresh.every(m => [0, 1, 6].includes(new Date(`${m.at.slice(0, 10)}T00:00:00Z`).getUTCDay())));
    assert.equal((await L.view()).weeks.length, 11);

    // A preset brings back settings and teams after both were changed.
    const look = async () => { const x = await L.view(); return { rules: x.rules, teams: x.teams.map((t: any) => ({ ...t, stageIds: [...t.stageIds].sort(), itemIds: [...t.itemIds].sort() })), fighters: x.fighters.map(({ played, ...f }: any) => f).sort((p: any, q: any) => p.id.localeCompare(q.id)) }; };
    await edit('PATCH', `${S}/scoring`, { weights: { ko: 7 }, setWinBonus: 9 });
    const saved = await look(), preset = await edit('POST', `${S}/presets`, { name: 'Mine' });
    await edit('PATCH', `${S}/rules`, { stocks: 1 });
    await edit('PATCH', `${S}/settings`, { 'votes.bans': 3 });
    await edit('PATCH', `${S}/scoring`, { weights: { ko: 1 } });
    await edit('POST', `${S}/levels`, { how: 'reroll' });
    await edit('PATCH', `/fighters/${A[0]}`, { nickname: '' });
    await edit('PATCH', `${S}/teams`, { teams: { [a.id]: { name: 'Renamed' } }, pairs: { [a.id]: [A[0], A[1]] }, owners: { [a.itemIds[1]]: null } });
    await edit('POST', `${S}/presets/${preset.id}/load`, { settings: true, teams: true });
    assert.deepEqual(await look(), saved);
    const tools = await edit('GET', `${S}/tools`);
    assert.deepEqual([tools.scoring.weights.ko, tools.scoring.setWinBonus, tools.settings.find((s: any) => s.key === 'votes.bans').value], [7, 9, 1]);

    // A new season copies all of it, stays hidden until it's opened, and leaves the first one alone.
    await refuse('POST', '/seasons/new', { name: 'S2', startsOn: '2026-11-01' }, 'start_in_past');
    const two = await edit('POST', '/seasons/new', { name: 'S2', startsOn: '2027-06-02', fromSeason: season.id });
    const copy = await edit('GET', `/seasons/${two.id}/editor`), names = (x: any) => x.teams.map((t: any) => [t.name, x.fighters.filter((f: any) => f.teamId === t.id).map((f: any) => `${f.name} ${f.level}`).sort(), t.itemIds.length]);
    assert.deepEqual(names(copy), names(await L.view()));
    assert.equal(copy.season.phase, 'setup');
    assert.deepEqual((await edit('GET', `/seasons/${two.id}/tools`)).scoring, tools.scoring);
    await edit('POST', `/seasons/${two.id}/open`);
    assert.equal((await edit('GET', `/seasons/${two.id}/editor`)).season.phase, 'drafting');
    const blank = await edit('POST', '/seasons/new', { name: 'S3', startsOn: '2027-09-01', fromPreset: preset.id, keepTeams: false, regularWeeks: 4 });
    assert.equal((await many(db.pool, 'select id from sets where season_id = $1', [blank.id])).length, 4 * 26);
    // The original Smash 64 only gets a test season: its 12 fighters in 6 pairs.
    await refuse('POST', '/seasons/new', { name: 'N64', gameId: 'ssb64', startsOn: '2027-09-01' }, 'bad_game');
    const n64 = await edit('GET', `/seasons/${(await edit('POST', '/seasons/new', { name: 'N64', gameId: 'ssb64', test: true, regularWeeks: 4 })).id}/editor`);
    assert.deepEqual([n64.teams.length, n64.fighters.length, new Set(n64.teams.map((t: any) => t.divisionId)).size], [6, 12, 2]);
    // Every game can start fresh, with its own team sizes, Smash Balls and times that don't clash on the one match PC.
    for (const [gameId, size, first, balls] of [['melee', 2, '19:00', false], ['smash-remix', 3, '20:30', false], ['brawl', 3, '22:00', true], ['smash4', 3, '17:30', true], ['smash4-3ds', 3, '16:00', true]] as const) {
      const { id } = await edit('POST', '/seasons/new', { name: `Fresh ${gameId}`, gameId, startsOn: '2027-09-01' });
      const fresh = await one(db.pool, `select config, game_id from seasons where id = $1`, [id]);
      const [match] = await many(db.pool, `select to_char(min(scheduled_at at time zone 'America/New_York')::time, 'HH24:MI') "at", count(*)::int n from sets where season_id = $1`, [id]);
      const teams = await many(db.pool, `select count(*)::int n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 group by t.id`, [id]);
      assert.deepEqual([fresh.game_id, fresh.config.slotTimesEt[0], (fresh.config.alwaysItems ?? []).includes('smash-ball')], [gameId, first, balls]);
      assert.deepEqual([match.n, teams.map((t: any) => t.n)], [156, Array(13).fill(size)], gameId);
    }
    await refuse('POST', '/seasons/new', { name: 'X', gameId: 'fake', startsOn: '2027-09-01' }, 'bad_game');
    assert.deepEqual(await look(), saved);

    // Once a match has locked, the start is fixed. The weeks ahead can still change (season-structure.e2e.test.ts).
    const [m] = await many(db.pool, 'select id from sets where season_id = $1 order by scheduled_at', [season.id]);
    await L.lockAt(m.id);
    await refuse('PATCH', `${S}/calendar`, { startsOn: '2027-01-06' }, 'season_has_started');
  } finally { await L.close(); }
});

test('admins manage people and the announcement', { timeout: 60_000 }, async () => {
  const L = await league(), { edit, refuse, call } = L;
  try {
    const me = await L.ok('GET', '/v1/me', 'boss'), pal = await L.ok('GET', '/v1/me', 'pal');
    for (const who of [null, 'pal']) for (const [method, url] of [['GET', '/admin/users'], ['GET', '/admin/announcement'], ['PATCH', `/admin/users/${me.id}`], ['PUT', '/admin/announcement'], ['POST', '/admin/seasons/new']]) assert.equal((await call(method!, url!, who)).b.error, 'admin_only');
    assert.deepEqual((await edit('GET', '/users?q=PA')).users.map((u: any) => u.handle), ['pal']);
    await refuse('PATCH', `/users/${me.id}`, { isAdmin: false }, 'not_yourself');
    await refuse('PATCH', `/users/${me.id}`, { status: 'suspended' }, 'not_yourself');
    await refuse('PATCH', `/users/${pal.id}`, { handle: 'BOSS' }, 'handle_taken');
    await refuse('PATCH', `/users/${pal.id}`, { status: 'deleted' }, 'bad_setting');
    await edit('PATCH', `/users/${pal.id}`, { isAdmin: true });
    assert.equal((await call('GET', '/admin/users', 'pal')).s, 200);
    await edit('PATCH', `/users/${pal.id}`, { status: 'suspended' });
    assert.equal((await call('GET', '/v1/me', 'pal')).b.error, 'account_suspended');
    assert.equal((await call('GET', '/admin/users', 'pal')).b.error, 'account_suspended');
    await edit('PATCH', `/users/${pal.id}`, { status: 'active', isAdmin: false, handle: 'buddy', displayName: 'Buddy' });
    assert.equal((await call('GET', '/admin/users', 'buddy')).b.error, 'admin_only');

    const shown = async () => (await L.ok('GET', '/v1/announcement', null)).announcement?.text ?? null;
    assert.equal(await shown(), null);
    await edit('PUT', '/announcement', { text: ' Draft night is Friday ', until: new Date(+L.at() + HOUR).toISOString() });
    assert.equal(await shown(), 'Draft night is Friday');
    L.setNow(new Date(+L.at() + 2 * HOUR));
    assert.equal(await shown(), null);
    await refuse('PUT', '/announcement', { text: 'x'.repeat(301) }, 'bad_announcement');
    // One can wait for its time, and it can link to a page. Only admins see it before then.
    const later = (h: number) => new Date(+L.at() + h * HOUR).toISOString();
    for (const link of ['//evil.example', 'javascript:alert(1)', 'http://example.com', '/\\evil.example']) await refuse('PUT', '/announcement', { text: 'Hi', link }, 'bad_link');
    await refuse('PUT', '/announcement', { text: 'Hi', from: later(3), until: later(2) }, 'bad_time');
    await edit('PUT', '/announcement', { text: 'Finals tonight', link: '/schedule', from: later(1), until: later(2) });
    assert.equal(await shown(), null);
    assert.deepEqual(await edit('GET', '/announcement'), { text: 'Finals tonight', link: '/schedule', from: later(1), until: later(2) });
    const start = L.at();
    L.setNow(new Date(+start + 1.5 * HOUR));
    assert.equal((await L.ok('GET', '/v1/announcement', null)).announcement.link, '/schedule');
    L.setNow(start);
    assert.equal((await edit('GET', '/users')).changes.length, 5);
  } finally { await L.close(); }
});
