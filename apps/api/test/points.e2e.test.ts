// What every fantasy point was for, on set pages and fantasy team pages: the parts add up to the score shown.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many } from '../src/db.js';
import { V1_SET_WIN_BONUS, V1_WEIGHTS } from '../src/domain/scoring.js';
import { league } from './league.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
// The weight behind each breakdown key, for keys counted in whole things.
const PER: Record<string, number> = {
  game_win: V1_WEIGHTS.game_win, kos: V1_WEIGHTS.ko, ko_assists: V1_WEIGHTS.ko_assist, stocks_lost: V1_WEIGHTS.stock_lost, sds: V1_WEIGHTS.sd,
  team_kills: V1_WEIGHTS.team_kill, stocks_remaining: V1_WEIGHTS.stock_remaining, spike_kos: V1_WEIGHTS.spike_ko, item_kos: V1_WEIGHTS.item_ko,
  shutout: V1_WEIGHTS.shutout, comeback: V1_WEIGHTS.comeback, last_standing: V1_WEIGHTS.last_standing,
};

test('point breakdowns add up to the scores shown', { timeout: 300_000 }, async () => {
  const L = await league();
  try {
    const l = await L.ok('POST', '/v1/leagues', 'u1', { seasonId: L.season.id, name: 'Pts', visibility: 'public', maxTeams: 2, teamName: 'T1' });
    await L.ok('POST', `/v1/leagues/${l.id}/join`, 'u2', { teamName: 'T2' });
    let d = await L.ok('POST', `/v1/leagues/${l.id}/draft/start`, 'u1');
    const teams = await many(L.db.pool, 'select t.id, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1', [l.id]);
    while (d.status === 'live') d = await L.ok('POST', `/v1/leagues/${l.id}/draft/picks`, teams.find(t => t.id === d.onTheClock.fantasy_team_id)!.handle, {});

    const sets = await many(L.db.pool, `select s.id from sets s join season_weeks w on w.id = s.week_id where w.week_number = 1 and s.kind = 'regular' order by s.scheduled_at`, []);
    let checked = 0, starterSets = 0;
    for (const { id } of sets) {
      await L.lockAt(id);
      await L.play();
      const s = await L.ok('GET', `/v1/sets/${id}`, null);
      assert.equal(s.status, 'complete');
      assert.equal(s.points.length, 4, 'every fighter has points');
      for (const p of s.points) {
        assert.equal(p.games.length, s.games.length, 'one entry per game');
        for (const g of p.games) {
          assert.equal(r2(g.items.reduce((a: number, i: any) => a + i.points, 0)), g.total, 'items add up to the game');
          const line = s.games.find((x: any) => x.game_number === g.game).lines.find((x: any) => x.fighter_id === p.fighter_id);
          for (const i of g.items) {
            assert.equal(typeof i.count, 'number', i.key);
            if (i.key in PER) assert.equal(i.points, i.count * PER[i.key]!, `${i.key} is count times weight`);
          }
          const kos = g.items.find((i: any) => i.key === 'kos');
          assert.equal(kos?.count ?? 0, line.kos, 'KO count matches the stat line');
          const damage = g.items.find((i: any) => i.key === 'damage_dealt');
          if (damage) assert.equal(damage.count, line.damage_dealt, 'damage in percent');
          checked++;
        }
        assert.equal(p.avg_game_points, r2(p.games.reduce((a: number, g: any) => a + g.total, 0) / p.games.length), 'averaged over the games');
        assert.equal(p.total, r2(p.avg_game_points + p.set_win_bonus));
        assert.ok([0, V1_SET_WIN_BONUS].includes(p.set_win_bonus));
      }
      // A fantasy team's week points per starter are the sum of the sets behind them.
      for (const t of teams) {
        const ft = await L.ok('GET', `/v1/fantasy-teams/${t.id}`, null);
        for (const r of ft.roster) {
          if (r.weekPoints === null) { assert.deepEqual(r.weekSets, [], 'bench fighters have no sets'); continue; }
          assert.equal(r2(r.weekSets.reduce((a: number, x: any) => a + x.total, 0)), r.weekPoints, `${r.name}'s sets add up`);
          for (const x of r.weekSets) {
            assert.ok(x.home_name && x.away_name && x.scheduled_at && typeof x.home === 'boolean');
            assert.deepEqual(x.games, s.points.find((p: any) => p.fighter_id === r.fighter_id && x.set_id === id)?.games ?? x.games);
          }
          starterSets += r.weekSets.length;
        }
      }
      if (starterSets && checked > 20) break;
    }
    assert.ok(checked > 20 && starterSets > 0, `checked ${checked} games, ${starterSets} starter sets`);
  } finally {
    await L.close();
  }
});
