// A stage's page: whose home it is and the games played there, and nothing before a match is over.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many } from '../src/db.js';
import { league } from './league.js';

test('a stage page names its home fighter and lists every game played there, newest first', { timeout: 300_000 }, async () => {
  const L = await league();
  try {
    const page = (id: string) => L.ok('GET', `/v1/seasons/${L.season.id}/stages/${id}`, null);
    const pools = await many(L.db.pool, 'select distinct p.stage_id, p.cpu_team_id, p.source_fighter_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1 and p.to_week is null', [L.season.id]);
    const first = pools[0]!, before = await page(first.stage_id);
    // Pages that know only a stage's name open it by its slug.
    assert.deepEqual(await page(before.slug), before);
    assert.deepEqual(before.games, []);
    assert.ok(before.homes.some((h: any) => h.team_id === first.cpu_team_id && h.fighter?.id === first.source_fighter_id && h.fighter.slug));

    const sets = await many(L.db.pool, `select s.id from sets s join season_weeks w on w.id = s.week_id where w.week_number = 1 and s.kind = 'regular' order by s.scheduled_at limit 3`, []);
    for (const { id } of sets) { await L.lockAt(id); await L.play(); }
    const played = await many(L.db.pool, `select g.*, s.home_team_id, s.away_team_id from match_games g join sets s on s.id = g.set_id where s.status = 'complete'`, []);
    assert.ok(played.length > 0);
    for (const stage of new Set(played.map(g => g.stage_id))) {
      const { games } = await page(stage), here = played.filter(g => g.stage_id === stage);
      assert.deepEqual(games.map((g: any) => g.id).sort(), here.map(g => g.id).sort());
      const times = games.map((g: any) => +new Date(g.scheduled_at)); assert.deepEqual(times, [...times].sort((a, b) => b - a));
      for (const g of games) {
        assert.ok(g.home.length && g.away.length && g.week === 1);
        const left = (side: any[]) => side.reduce((n, f) => n + f.stocks, 0), won = g.winner_team_id === g.home_team_id;
        assert.ok(won ? left(g.home) >= left(g.away) : left(g.away) >= left(g.home), 'the winner has at least as many stocks left');
      }
    }

    // A match that is not over gives nothing away.
    const one = played[0]!; await L.db.pool.query(`update sets set status = 'live' where id = $1`, [one.set_id]);
    assert.ok((await page(one.stage_id)).games.every((g: any) => g.set_id !== one.set_id));

    // The fighter leaves: the stage stays with the team, under nobody's name.
    if (first.source_fighter_id) {
      await L.db.pool.query('delete from cpu_team_memberships where fighter_id = $1', [first.source_fighter_id]);
      assert.equal((await page(first.stage_id)).homes.find((h: any) => h.team_id === first.cpu_team_id).fighter, null);
    }
  } finally { await L.close(); }
});
