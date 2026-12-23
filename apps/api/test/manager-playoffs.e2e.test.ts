// Manager seasons of several sizes to their champion (docs/manager-mode.md, step M.6).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { league } from './league.js';

for (const [owners, squads, teamSize, places] of [[2, 2, 2, 3], [3, 2, 2, 4], [8, 3, 1, 8], [12, 2, 1, 6]] as const) test(`${owners} owners play to a champion`, { timeout: 480_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners, squads, teamSize, regularWeeks: 3, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]);
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss'); // computers only
    for (let i = 0; !(await edit('POST', `/seasons/${id}/test/jump`, { to: 'end' })).done; i++) assert.ok(i < 60); // a long jump goes in parts
    assert.deepEqual([(await one(pool, 'select phase from seasons where id = $1', [id])).phase, (await one(pool, 'select status from leagues where id = $1', [l.id])).status], ['complete', 'complete']);

    const seeds = await many(pool, 'select b.seed, b.cpu_team_id team, t.seat from playoff_bracket_slots b join cpu_teams t on t.id = b.cpu_team_id where b.season_id = $1 and b.round = 0 order by b.seed', [id]);
    assert.equal(seeds.length, places);
    const table = await ok('GET', `/v1/seasons/${id}/standings`, null), winners = table.filter((r: any) => r.divisionRank === 1).map((r: any) => r.id);
    assert.deepEqual(seeds.slice(0, winners.length).map(s => s.team), winners, 'division winners first, by record');
    for (const c of new Set(table.map((r: any) => r.conference))) assert.ok(seeds.some(s => s.team === table.find((r: any) => r.conference === c && r.divisionRank !== 1).id), 'and the best of the rest in each conference');
    if (places > owners) assert.ok(new Set(seeds.map(s => s.seat)).size < places, 'an owner is in with several teams');
    assert.ok(table.every((r: any, i: number) => !i || table[i - 1].wins > r.wins || (table[i - 1].wins === r.wins && table[i - 1].points >= r.points)), 'wins, then points');
    const ranks = await ok('GET', `/v1/seasons/${id}/owners`, null);
    assert.equal(ranks.length, owners);
    assert.ok(ranks.every((o: any) => o.wins === table.filter((r: any) => o.teams.includes(r.id)).reduce((n: number, r: any) => n + r.wins, 0)));

    const played = await many(pool, `select s.kind, h.seat hs, a.seat as2, s.winner_team_id w, l.home_fighters hf, l.away_fighters af, s.home_team_id h, s.away_team_id a from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and s.kind <> 'exhibition'`, [id]);
    assert.ok(played.every(s => s.w && (s.kind === 'playoff' || s.hs !== s.as2)));
    const { rounds } = await one(pool, 'select playoff_rounds rounds from seasons where id = $1', [id]);
    assert.equal(played.filter(s => s.kind === 'playoff').length, places - 1);
    assert.ok(rounds >= 1);
    // Teams go in as they are: the same fighters in every match of the playoffs, and from the week after the deadline.
    const last = await many(pool, `select w.week_number n, s.home_team_id h, s.away_team_id a, l.home_fighters hf, l.away_fighters af from sets s join season_weeks w on w.id = s.week_id join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and w.week_number > $2`, [id, l.trade_deadline_week]), of = new Map<string, string>();
    for (const m of last) for (const [t, f] of [[m.h, m.hf], [m.a, m.af]]) { const now = [...f].sort().join(); assert.equal(of.get(t) ?? now, now); of.set(t, now); }
  } finally { await L.close(); }
});

test('two teams of one owner meet in the playoffs, and the owner chooses for each', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 2, squads: 2, teamSize: 2, regularWeeks: 3, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), ann = (await ok('POST', `/v1/leagues/${l.id}/join`, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const [a, b] = (await many(pool, 'select c.id from cpu_teams c join fantasy_teams t on t.seat = c.seat where c.season_id = $1 and t.id = $2 order by c.squad', [id, ann])).map(t => t.id), week = `/v1/manager/week?owner=${ann}`;
    const [set] = await many(pool, `select s.id, w.week_number week from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 order by s.scheduled_at limit 1`, [id]);
    // The bracket could bring them together. Here a match of the first week stands for that one.
    await pool.query(`update sets set kind = 'playoff', playoff_round = 1, home_team_id = $2, away_team_id = $3 where id = $1`, [set.id, a, b]);
    const both = (await ok('GET', `${week}&week=${set.week}`, 'ann')).matches.filter((m: any) => m.id === set.id);
    assert.deepEqual(both.map((m: any) => [m.team, m.home, m.against.owner]), [[a, true, ann], [b, false, ann]]);
    assert.equal((await call('PUT', week, 'ann', { week: set.week, matches: [{ id: set.id, version: 0, itemFrequency: 'low' }] })).b.problems[0].code, 'which_team');
    const saved = (await ok('PUT', week, 'ann', { week: set.week, matches: [{ id: set.id, team: a, version: 0, itemFrequency: 'low' }, { id: set.id, team: b, version: 0, rival: null }] })).matches.filter((m: any) => m.id === set.id);
    assert.deepEqual([saved[0].choices.itemFrequency, saved[1].choices.itemFrequency, saved[0].version, saved[1].version], ['low', undefined, 1, 1]);
  } finally { await L.close(); }
});
