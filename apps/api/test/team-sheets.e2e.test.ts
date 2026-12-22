import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many } from '../src/db.js';
import { league, MINUTE } from './league.js';

test('team sheets agree with the team pages, and follow lineups, chemistry and last season', async () => {
  const l = await league();
  try {
    const url = `/v1/seasons/${l.season.id}/team-sheets`, sheets = () => l.ok('GET', url, null);
    const [list, schedule] = [await sheets(), await l.ok('GET', `/v1/seasons/${l.season.id}/schedule`, null)];
    assert.equal(list.length, 13);
    const names = (x: any[]) => x.map(y => y.name).sort();
    for (const t of list) {
      const page = await l.ok('GET', `/v1/cpu-teams/${t.id}`, null), own = schedule.filter((s: any) => [s.home_team_id, s.away_team_id].includes(t.id));
      assert.deepEqual([names(t.fighters), names(t.stages), names(t.items), names(t.summons), t.division, t.chemistry.state], [names(page.fighters), names(page.homePool), names(page.items), names(page.summons), page.division, page.fighters[0].chemistry.state]);
      assert.deepEqual([t.sets, t.homeSets], [own.length, own.filter((s: any) => s.home_team_id === t.id).length]);
      assert.deepEqual(t.next.map((n: any) => [n.id, n.opponentId]), own.slice(0, 3).map((s: any) => [s.id, s.home_team_id === t.id ? s.away_team_id : s.home_team_id]));
      assert.ok(t.fighters.every((f: any) => f.plays === 'all' && f.playsAt === f.level && f.last === null));
    }
    assert.deepEqual(await l.ok('GET', `${url}?team=${list[4].id}`, null), [list[4]]);
    assert.equal((await l.call('GET', '/v1/seasons/00000000-0000-0000-0000-000000000000/team-sheets', null)).s, 404);

    // A match played together counts, and a swapped pair plays a level lower.
    const first = schedule[0]; await l.lockAt(first.id); await l.play(); await l.tickAt(+l.at() + MINUTE);
    const home = (await sheets()).find((t: any) => t.id === first.home_team_id);
    assert.equal(home.chemistry.setsTogether, 1); assert.ok(!home.next.some((n: any) => n.id === first.id));
    const [a, b] = await sheets();
    await l.edit('POST', `/fighters/${a.fighters[0].id}/swap`, { with: b.fighters[0].id });
    const after = (await sheets()).find((t: any) => t.id === a.id), page = await l.ok('GET', `/v1/cpu-teams/${a.id}`, null);
    for (const f of after.fighters) assert.equal(f.playsAt, page.fighters.find((x: any) => x.id === f.id).chemistry.effectiveLevel);
    assert.equal(after.chemistry.state, page.fighters[0].chemistry.state);

    // The next season sees this one's average per game, by character.
    const token = { 'x-admin-token': 'adm' }, { scheduleFile, TEAM_SPECS } = await import('./helpers.js');
    const next = await l.ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 2, name: 'S2', startsOn: '2027-06-02' }, token);
    await l.ok('POST', `/admin/seasons/${next.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 4 } }, token);
    const last = (await l.ok('GET', `/v1/seasons/${next.id}/team-sheets`, null)).flatMap((t: any) => t.fighters).filter((f: any) => f.last), was = await many(l.db.pool, `select c.slug, p.total, (select count(*)::int from match_games g where g.set_id = p.set_id) games
      from fighter_set_points p join fighters f on f.id = p.fighter_id join characters c on c.id = f.character_id where f.season_id = $1`, [l.season.id]);
    assert.equal(last.length, 4);
    for (const f of last) { const w = was.find(x => x.slug === f.slug)!; assert.equal(f.last.games, w.games); assert.ok(Math.abs(f.last.points - Number(w.total) / w.games) < 0.001); assert.equal(f.last.season, 'S1'); }
  } finally { await l.close(); }
});
