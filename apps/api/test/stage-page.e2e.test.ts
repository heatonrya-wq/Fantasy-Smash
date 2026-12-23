// A stage's page: whose home it is and the games played there, and nothing before a match is over.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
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

test('an owner picks the song on the stage page, in the same choice as the week, and nobody else sees it', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'ultimate', owners: 3, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), join = async (who: string) => (await ok('POST', `/v1/leagues/${l.id}/join`, who, { teamName: who, inviteCode: l.invite_code })).id as string;
    const ann = await join('ann'), bob = await join('bob');
    for (const [who, t] of [['ann', ann], ['bob', bob]] as const) await ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');

    // One of Ann's fighters whose home has several songs, placed with another on a team with a home match in week 1.
    const f = await one(pool, `select f.id, f.home_stage_id stage from roster_entries r join fighters f on f.id = r.fighter_id where r.fantasy_team_id = $1 and (select count(*) from stage_songs s where s.stage_id = f.home_stage_id) > 1 order by f.id limit 1`, [ann]);
    const songs = await many(pool, 'select id from stage_songs where stage_id = $1 order by position', [f.stage]), at = `/v1/seasons/${id}/stages/${f.stage}`, mine = (who: string) => ok('GET', `${at}/mine`, who);
    const week = (o: string, who: string) => ok('GET', `/v1/manager/week?owner=${o}&week=1`, who), save = (body: object) => ok('PUT', `/v1/manager/week?owner=${ann}`, 'ann', body);

    // Not on a team yet: the song goes to the next home match of each team it could be drawn onto.
    const loose = (await mine('ann')).picks.find((p: any) => p.fighters.some((x: any) => x.id === f.id));
    assert.deepEqual([loose.song, loose.locked], [null, false]); assert.ok(loose.matches.length > 0);

    const w = await week(ann, 'ann'), hosts = w.matches.filter((m: any) => m.home), team = hosts[0].team, mate = w.yours.fighters.find((x: any) => x.id !== f.id).id;
    await save({ week: 1, version: w.plan.version, teams: [{ team, fighters: [f.id, mate] }] });
    const pick = (await mine('ann')).picks.find((p: any) => p.fighters.some((x: any) => x.id === f.id)), [m] = pick.matches;
    assert.deepEqual([pick.week, pick.matches.length, m.id, m.team], [1, 1, hosts.find((x: any) => x.team === team).id, team]);
    await save({ week: 1, matches: [{ id: m.id, team, version: m.version, songs: { ...m.songs, [f.stage]: songs[1]!.id } }] });
    assert.equal((await mine('ann')).picks.find((p: any) => p.fighters.some((x: any) => x.id === f.id)).song, songs[1]!.id);
    assert.equal((await week(ann, 'ann')).matches.find((x: any) => x.id === m.id && x.team === team).choices.songs[f.stage], songs[1]!.id, 'the week shows the same pick');

    // Everyone else sees the songs and not the pick.
    const open = await ok('GET', at, null), foe = await mine('bob');
    assert.equal(open.manager, true); assert.equal(open.songs.length, songs.length);
    for (const x of [open.homes, open.games, foe]) assert.ok(!JSON.stringify(x).includes(songs[1]!.id));
    assert.deepEqual(await mine('boss'), {});

    // From the lock on it says so, and saving is refused.
    const early = +new Date(m.locksAt); await pool.query('update seasons set test_now = $2 where id = $1', [id, new Date(early)]);
    const late = (await mine('ann')).picks.find((p: any) => p.fighters.some((x: any) => x.id === f.id));
    assert.deepEqual([late.locked, late.song], [true, songs[1]!.id]);
  } finally { await L.close(); }
});
