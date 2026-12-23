// A manager season from the form: seats, teams, divisions, homes and schedule (docs/manager-mode.md, step M.1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { TOGETHER } from '../src/domain/teamSize.js';
import { league } from './league.js';

test('a manager season is set up for its owners', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, refuse, ok, call } = L, pool = db.pool, base = { mode: 'manager', startsOn: '2027-09-01', test: true }, had = [...TOGETHER];
  try {
    await refuse('POST', '/seasons/new', { ...base, name: 'Real', test: false, gameId: 'ultimate', owners: 4, squads: 2, teamSize: 2 }, 'manager_tests_only');
    await refuse('POST', '/seasons/new', { ...base, name: 'Trios', gameId: 'ultimate', owners: 8, squads: 4, teamSize: 3 }, 'bad_team_size');
    await refuse('POST', '/seasons/new', { ...base, name: 'Big', gameId: 'melee', owners: 8, squads: 4, teamSize: 2 }, 'too_few_characters');
    TOGETHER.set('ultimate', 3);
    for (const [gameId, owners, squads, teamSize, regularWeeks] of [['ultimate', 8, 4, 3, 3], ['melee', 5, 2, 2, 4], ['melee', 7, 1, 2, 4], ['smash-remix', 3, 3, 2, 4], ['ssb64', 2, 2, 1, 4]] as const) {
      const { id } = await edit('POST', '/seasons/new', { ...base, name: `${gameId} ${owners}x${squads}`, gameId, owners, squads, teamSize, regularWeeks }), at = `${gameId} ${owners} x ${squads}`;
      const season = await one(pool, 'select * from seasons where id = $1', [id]);
      assert.equal(season.mode, 'manager');
      const teams = await many(pool, 'select * from cpu_teams where season_id = $1', [id]);
      assert.equal(teams.length, owners * squads, at);
      const divisions = await many(pool, 'select d.conference_id c, count(*)::int n, count(distinct t.seat)::int seats from cpu_teams t join divisions d on d.id = t.division_id where t.season_id = $1 group by d.id, d.conference_id', [id]);
      assert.ok(divisions.every(d => d.n === d.seats), `${at}: no owner has two teams in a division`);
      if (gameId === 'ultimate') {
        assert.deepEqual([divisions.length, new Set(divisions.map(d => d.c)).size, ...new Set(divisions.map(d => d.n))], [8, 2, 4], at);
        assert.deepEqual((await many(pool, 'select count(distinct t.seat)::int seats from cpu_teams t join divisions d on d.id = t.division_id where t.season_id = $1 group by d.conference_id', [id])).map(c => c.seats), [4, 4]);
      }
      const sets = await many(pool, 'select h.seat hs, a.seat vs from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.season_id = $1', [id]);
      assert.equal(sets.length, owners * squads * season.config.matchesPerWeek / 2 * regularWeeks, at);
      assert.ok(sets.every(s => s.hs !== s.vs), at);
      const f = await one(pool, 'select count(*)::int n, count(home_stage_id)::int homes, count(distinct home_stage_id)::int different, (select count(*)::int from stages where game_id = $2 and internal_id is not null) stages from fighters where season_id = $1', [id, gameId]);
      assert.deepEqual([f.homes, f.different], [f.n, Math.min(f.n, f.stages)], `${at}: every fighter has a home`);
      const l = await one(pool, 'select * from leagues where season_id = $1', [id]);
      assert.deepEqual([l.max_teams, l.roster_size, l.trade_veto, l.trade_deadline_week], [owners, squads * teamSize, false, regularWeeks - 2]);
      for (const page of ['', '/standings', '/schedule']) assert.ok((await call('GET', `/v1/seasons/${id}${page}`, 'boss')).s < 500, `${at} ${page}`);
      for (const page of ['editor', 'tools']) await edit('GET', `/seasons/${id}/${page}`);
    }

    const { id } = await edit('POST', '/seasons/new', { ...base, name: 'Four', gameId: 'melee', owners: 4, squads: 3, teamSize: 2, regularWeeks: 4 }), T = `/seasons/${id}`;
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]);

    // People take seats in order, and one who leaves frees theirs.
    const seat = async (who: string) => (await one(pool, 'select t.seat from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 and u.handle = $2', [l.id, who]))?.seat;
    for (const who of ['ann', 'bob', 'cat']) await ok('POST', `/v1/leagues/${l.id}/join`, who, { teamName: `${who}s`, inviteCode: l.invite_code });
    assert.deepEqual([await seat('ann'), await seat('bob'), await seat('cat')], [1, 2, 3]);
    // The website learns which team runs in which season, and an admin reads nothing about votes.
    const me = (await ok('GET', '/v1/me', 'ann')).teams.find((t: any) => t.league_id === l.id);
    assert.deepEqual([me.season_id, me.manager], [id, true]);
    assert.equal((await ok('GET', '/v1/seasons', 'boss')).find((s: any) => s.id === id).mode, 'manager');
    const shown = (await edit('GET', `${T}/tools`)).settings, said = shown.map((s: any) => `${s.group}: ${s.label}`).join('\n');
    assert.doesNotMatch(said, /\bvot(e|es|ing)\b/i); assert.match(said, /Matches: Matches lock \(minutes before\)/);
    await edit('PATCH', `${T}/settings`, { 'gameDayVote.closesMinutesBefore': 20 }); // later than votes would open, which doesn't matter here
    await edit('PATCH', `${T}/settings`, { 'gameDayVote.closesMinutesBefore': 2 });
    assert.doesNotMatch(JSON.stringify((await edit('GET', `${T}/test`)).upcoming), /vote/i);
    const bob = await one(pool, 'select t.id from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 and u.handle = $2', [l.id, 'bob']);
    await ok('DELETE', `/v1/leagues/${l.id}/teams/${bob.id}`, 'bob');
    await ok('POST', `/v1/leagues/${l.id}/join`, 'dan', { teamName: 'dans', inviteCode: l.invite_code });
    assert.equal(await seat('dan'), 2);
    assert.equal((await call('POST', '/v1/leagues', 'ann', { seasonId: id, name: 'Second', visibility: 'public', maxTeams: 4, teamName: 'x' })).b.error, 'one_league');

    // What an admin can't do: seat an owner against themselves, move teams between divisions, or build teams for owners.
    const teams = await many(pool, 'select * from cpu_teams where season_id = $1 order by seat, squad', [id]), set = await one(pool, `select * from sets where season_id = $1 order by scheduled_at desc limit 1`, [id]);
    await refuse('PATCH', `/sets/${set.id}`, { homeTeamId: teams[0].id, awayTeamId: teams[1].id }, 'same_owner');
    await refuse('PATCH', `/cpu-teams/${teams[0].id}`, { divisionId: teams[1].division_id }, 'divisions_fixed');
    await refuse('PATCH', `${T}/teams`, { pairs: { [teams[0].id]: [] } }, 'owners_decide');

    // A new calendar makes a new schedule with the same promises.
    await edit('PATCH', `${T}/calendar`, { matchesPerWeek: 4, regularWeeks: 5, matchDays: [0, 1, 2, 3, 4, 5, 6], slotTimesEt: ['19:00', '19:30', '20:00', '20:30'] });
    const after = await one(pool, 'select count(*)::int n, count(*) filter (where h.seat = a.seat)::int own from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.season_id = $1', [id]);
    assert.deepEqual(after, { n: 12 * 2 * 5, own: 0 });

    // A real season stays hidden until an admin opens it. Then people join and draft.
    const real = (await edit('POST', '/seasons/new', { ...base, name: 'Real', test: false, gameId: 'melee', owners: 4, squads: 2, teamSize: 2, regularWeeks: 4 })).id, now = () => one(pool, 'select phase, test_now from seasons where id = $1', [real]);
    assert.deepEqual(await now(), { phase: 'setup', test_now: null });
    await edit('POST', `/seasons/${real}/open`);
    assert.deepEqual(await now(), { phase: 'drafting', test_now: null });
    const rl = await one(pool, 'select * from leagues where season_id = $1', [real]);
    await ok('POST', `/v1/leagues/${rl.id}/join`, 'ann', { teamName: 'ann', inviteCode: rl.invite_code });
    await ok('POST', `/v1/leagues/${rl.id}/draft/start`, 'boss');
    assert.equal((await one(pool, 'select count(*)::int n from fantasy_teams where league_id = $1', [rl.id])).n, 4);

    // A copy is a manager season of the same size. A fantasy season still sets up as before.
    const copy = await edit('POST', '/seasons/new', { name: 'Again', fromSeason: id, startsOn: '2027-09-01', test: true });
    assert.deepEqual(await one(pool, `select mode, (select count(*)::int from cpu_teams t where t.season_id = s.id) teams from seasons s where id = $1`, [copy.id]), { mode: 'manager', teams: 12 });
    const old = await edit('POST', '/seasons/new', { name: 'Fantasy', gameId: 'melee', startsOn: '2027-09-01', test: true });
    assert.deepEqual(await one(pool, `select mode, (select count(*)::int from cpu_teams t where t.season_id = s.id and t.seat is null) teams,
      (select count(*)::int from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = s.id) placed from seasons s where id = $1`, [old.id]), { mode: 'fantasy', teams: 13, placed: 26 });
  } finally {
    TOGETHER.clear();
    for (const [g, n] of had) TOGETHER.set(g, n);
    await L.close();
  }
});
