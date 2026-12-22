// The Fighters list and a fighter's page: totals by game, conference and division, and each game's own line.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many } from '../src/db.js';
import { league } from './league.js';

test('fighters carry game totals, conference and division; a fighter shows each game and who they knock out most', { timeout: 300_000 }, async () => {
  const L = await league();
  try {
    const sets = await many(L.db.pool, `select s.id from sets s join season_weeks w on w.id = s.week_id where w.week_number = 1 and s.kind = 'regular' order by s.scheduled_at limit 4`, []);
    for (const { id } of sets) { await L.lockAt(id); await L.play(); }

    const list = await L.ok('GET', `/v1/seasons/${L.season.id}/fighters`, null);
    const played = list.filter((f: any) => f.games > 0), idle = list.filter((f: any) => !f.games);
    assert.ok(played.length > 0 && idle.length > 0);
    for (const f of list) assert.ok(f.conference && f.division, `${f.name} has a conference and division`);
    for (const f of idle) assert.equal(f.kos, null, 'a fighter who has not played has no totals, not zeros');

    const lines = await many(L.db.pool, `select l.fighter_id, count(*)::int games, sum(l.kos)::int kos, sum(l.damage_dealt)::float dmg from game_stat_lines l group by 1`, []);
    for (const f of played) {
      const want = lines.find(l => l.fighter_id === f.id)!;
      assert.deepEqual([f.games, f.kos, Math.round(f.damage_dealt)], [want.games, want.kos, Math.round(want.dmg)], f.name);
      assert.ok(f.sets >= 1 && f.games >= f.sets && f.games_won <= f.games);
    }
    const pts = await many(L.db.pool, 'select fighter_id, sum(total)::float t from fighter_set_points group by 1', []);
    for (const f of played) assert.ok(Math.abs(f.season_points - pts.find(p => p.fighter_id === f.id)!.t) < 1e-6);

    const top = played[0];
    const one = await L.ok('GET', `/v1/fighters/${top.id}`, null);
    assert.equal(one.totals.games, top.games);
    for (const e of one.log) for (const g of e.games) {
      assert.ok(g.stage, 'each game names its stage');
      assert.equal(typeof g.points, 'number', 'each game has its own points');
      assert.ok('ko_assists' in g && 'damage_taken' in g && 'spike_kos' in g);
    }
    const sum = one.log.reduce((a: number, e: any) => a + e.games.reduce((b: number, g: any) => b + g.points, 0) / e.games.length, 0);
    assert.ok(Math.abs(sum - one.log.reduce((a: number, e: any) => a + e.avg_game_points, 0)) < 0.05, 'game points average to the match average');
    if (one.totals.kos > 0) assert.ok(one.koMost?.times > 0);

    // The shared fighter card: one query for the season, and the same for one fighter.
    const cards = await L.ok('GET', `/v1/seasons/${L.season.id}/fighter-cards`, null);
    assert.equal(cards.length, list.length);
    const teamOf = await many(L.db.pool, 'select fighter_id, cpu_team_id from cpu_team_memberships where to_week is null', []);
    for (const c of cards) {
      const mates = teamOf.filter(m => m.cpu_team_id === c.team.id && m.fighter_id !== c.id).map(m => m.fighter_id).sort();
      assert.deepEqual(c.partners.map((p: any) => p.id).sort(), mates, `${c.name}'s partners`);
      assert.ok(c.team.conference && c.team.division && c.home_stages.length > 0, `${c.name} has a place and home stages`);
      for (const p of c.partners) assert.ok(p.slug && p.level >= 1);
      assert.ok(Array.isArray(c.items) && Array.isArray(c.summons));
      assert.ok(c.items.every((i: any) => !('kind' in i)) && c.summons.every((x: any) => x.kind !== 'item'));
    }
    const card = await L.ok('GET', `/v1/fighters/${top.id}/card`, null);
    assert.deepEqual(card, cards.find((c: any) => c.id === top.id));
    assert.equal(card.games, top.games);
  } finally { await L.close(); }
});
