// Manager seasons of several sizes to their champion (docs/manager-mode.md, step M.6).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { league } from './league.js';

for (const [owners, squads, teamSize, places] of [[2, 2, 2, 2], [3, 2, 2, 2], [8, 3, 1, 6], [12, 2, 1, 8]] as const) test(`${owners} owners play to a champion`, { timeout: 480_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners, squads, teamSize, regularWeeks: 3, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]);
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss'); // computers only
    for (let i = 0; !(await edit('POST', `/seasons/${id}/test/jump`, { to: 'end' })).done; i++) assert.ok(i < 60); // a long jump goes in parts
    assert.deepEqual([(await one(pool, 'select phase from seasons where id = $1', [id])).phase, (await one(pool, 'select status from leagues where id = $1', [l.id])).status], ['complete', 'complete']);

    const seeds = await many(pool, 'select b.seed, b.cpu_team_id team, t.seat from playoff_bracket_slots b join cpu_teams t on t.id = b.cpu_team_id where b.season_id = $1 and b.round = 0 order by b.seed', [id]);
    assert.deepEqual([seeds.length, new Set(seeds.map(s => s.seat)).size], [places, places], 'nobody is in twice');
    const table = await ok('GET', `/v1/seasons/${id}/standings`, null), best = new Map<number, string>(), seat = new Map((await many(pool, 'select id, seat from cpu_teams where season_id = $1', [id])).map(t => [t.id, t.seat]));
    for (const r of table) if (!best.has(seat.get(r.id))) best.set(seat.get(r.id), r.id);
    assert.ok(seeds.every(s => best.get(s.seat) === s.team), 'their best team');
    assert.ok(table.every((r: any, i: number) => !i || table[i - 1].wins > r.wins || (table[i - 1].wins === r.wins && table[i - 1].points >= r.points)), 'wins, then points');
    const ranks = await ok('GET', `/v1/seasons/${id}/owners`, null);
    assert.equal(ranks.length, owners);
    assert.ok(ranks.every((o: any) => o.wins === table.filter((r: any) => o.teams.includes(r.id)).reduce((n: number, r: any) => n + r.wins, 0)));

    const played = await many(pool, `select s.kind, h.seat hs, a.seat as2, s.winner_team_id w, l.home_fighters hf, l.away_fighters af, s.home_team_id h, s.away_team_id a from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and s.kind <> 'exhibition'`, [id]);
    assert.ok(played.every(s => s.hs !== s.as2 && s.w));
    const { rounds } = await one(pool, 'select playoff_rounds rounds from seasons where id = $1', [id]);
    assert.equal(played.filter(s => s.kind === 'playoff').length, places - 1);
    assert.ok(rounds >= 1);
    // Teams go in as they are: the same fighters in every match of the playoffs, and from the week after the deadline.
    const last = await many(pool, `select w.week_number n, s.home_team_id h, s.away_team_id a, l.home_fighters hf, l.away_fighters af from sets s join season_weeks w on w.id = s.week_id join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and w.week_number > $2`, [id, l.trade_deadline_week]), of = new Map<string, string>();
    for (const m of last) for (const [t, f] of [[m.h, m.hf], [m.a, m.af]]) { const now = [...f].sort().join(); assert.equal(of.get(t) ?? now, now); of.set(t, now); }
  } finally { await L.close(); }
});
