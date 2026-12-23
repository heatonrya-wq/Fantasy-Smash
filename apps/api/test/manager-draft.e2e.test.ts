// The draft and the deal of a manager season (docs/manager-mode.md, step M.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { TOGETHER } from '../src/domain/teamSize.js';
import { tickDrafts } from '../src/services/fantasy.js';
import { league } from './league.js';

test('owners, an absent one and computers draft to the end, and everyone is dealt the same', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, refuse, ok, call } = L, pool = db.pool, had = [...TOGETHER];
  const make = async (x: object) => { const { id } = await edit('POST', '/seasons/new', { mode: 'manager', startsOn: '2027-09-01', test: true, regularWeeks: 1, name: 'M', ...x }); return { id, l: await one(pool, 'select * from leagues where season_id = $1', [id]) }; };
  const join = async (l: any, who: string) => (await ok('POST', `/v1/leagues/${l.id}/join`, who, { teamName: who, inviteCode: l.invite_code })).id as string;
  const dealt = async (l: any, owners: number) => {
    for (const kind of ['item', 'pokemon', 'assist']) {
      const n = (await many(pool, `select t.id, count(i.id)::int n from fantasy_teams t left join holdings h on h.fantasy_team_id = t.id left join items i on i.id = h.item_id and i.kind = $2 where t.league_id = $1 group by t.id`, [l.id, kind])).map(r => r.n);
      assert.equal(n.length, owners);
      assert.equal(new Set(n).size, 1, `${kind}: ${n}`);
      if (kind === 'item') assert.ok(n[0]! > 0);
    }
    const r = await one(pool, 'select count(*)::int n, count(distinct item_id)::int different from holdings where league_id = $1', [l.id]);
    assert.equal(r.n, r.different);
  };
  try {
    // 8 owners, 12 fighters each: two people, one of them absent, and six computers.
    TOGETHER.set('ultimate', 3);
    const big = await make({ gameId: 'ultimate', owners: 8, squads: 4, teamSize: 3 });
    await join(big.l, 'boss'); await join(big.l, 'gone');
    let s = await ok('POST', `/v1/leagues/${big.l.id}/draft/start`, 'boss'), now = +new Date(s.started_at), auto = 0;
    assert.equal(s.picks.length, 96);
    assert.equal((await one(pool, 'select count(*)::int n from fantasy_teams where league_id = $1 and computer', [big.l.id])).n, 6);
    for (let i = 0; s.status === 'live'; i++) {
      assert.ok(i < 40);
      const who = (await one(pool, 'select u.handle from fantasy_teams t join users u on u.id = t.user_id where t.id = $1', [s.onTheClock.fantasy_team_id])).handle;
      assert.ok(['boss', 'gone'].includes(who), 'computers have picked at once');
      assert.equal(+new Date(s.pick_deadline) - now, s.onTheClock.round <= 3 ? 45_000 : 20_000);
      if (who === 'boss') {
        const [free] = await many(pool, 'select id from fighters where season_id = $1 and id not in (select fighter_id from roster_entries where league_id = $2) order by random() limit 1', [big.id, big.l.id]);
        s = await ok('POST', `/v1/leagues/${big.l.id}/draft/picks`, 'boss', { fighterId: free!.id });
      } else {
        now = +new Date(s.pick_deadline); auto++;
        await pool.query('update seasons set test_now = $2 where id = $1', [big.id, new Date(now)]);
        await tickDrafts(pool, new Date(now), m => assert.fail(m), big.id);
        s = await ok('GET', `/v1/leagues/${big.l.id}/draft`, 'boss');
      }
    }
    assert.equal(auto, 12);
    const rosters = await many(pool, 'select count(*)::int n from roster_entries where league_id = $1 group by fantasy_team_id', [big.l.id]);
    assert.deepEqual(rosters.map(r => r.n), Array(8).fill(12));
    assert.equal((await one(pool, 'select count(distinct fighter_id)::int n from roster_entries where league_id = $1', [big.l.id])).n, 96);
    await dealt(big.l, 8);

    // "Pick for me" takes the owner's list first. A restart empties the computers' seats again.
    const small = await make({ gameId: 'melee', owners: 3, squads: 2, teamSize: 2 }), mine = await join(small.l, 'ann'), other = await join(small.l, 'bob');
    const wish = (await many(pool, 'select id from fighters where season_id = $1 order by level, id limit 2', [small.id])).map(f => f.id); // no computer wants these
    await ok('PUT', `/v1/fantasy-teams/${mine}/draft-queue`, 'ann', { fighterIds: wish });
    assert.equal((await call('PUT', `/v1/fantasy-teams/${mine}/auto-pick`, 'bob', { on: true })).b.error, 'not_your_team');
    for (const [team, who] of [[mine, 'ann'], [other, 'bob']] as const) await ok('PUT', `/v1/fantasy-teams/${team}/auto-pick`, who, { on: true });
    s = await ok('POST', `/v1/leagues/${small.l.id}/draft/start`, 'boss');
    assert.equal(s.status, 'complete', 'nobody left to wait for');
    const last = (await many(pool, `select body from league_messages where league_id = $1 and body like 'Draft complete%'`, [big.l.id])).map(m => m.body);
    assert.deepEqual(last, ['Draft complete. Plan your first week.'], 'owners have no lineup to set');
    assert.deepEqual((await many(pool, 'select fighter_id from draft_picks where fantasy_team_id = $1 order by pick_number limit 2', [mine])).map(x => x.fighter_id), wish);
    await dealt(small.l, 3);
    await edit('POST', `/leagues/${small.l.id}/draft`, { action: 'restart' });
    assert.deepEqual(await one(pool, `select (select count(*)::int from fantasy_teams where league_id = $1) teams, (select count(*)::int from holdings where league_id = $1) things, (select count(*)::int from users where auth_subject like 'cpu:' || $1 || '%') accounts`, [small.l.id]), { teams: 2, things: 0, accounts: 0 });
    await join(small.l, 'cat');
    assert.ok(!(await edit('GET', '/users?q=cpu_')).users.length, 'computers aren’t listed as people');

    // The clock is one of the season's settings, and a season with a draft in it can be deleted.
    const tools = await edit('GET', `/seasons/${small.id}/tools`);
    assert.ok(tools.settings.some((x: any) => x.key === 'managerDraft.earlySeconds') && !tools.settings.some((x: any) => x.key === 'fantasy.pickSeconds'));
    await edit('POST', `/seasons/${big.id}/delete`, { name: 'M' });
    assert.equal((await one(pool, 'select count(*)::int n from holdings where league_id = $1', [big.l.id])).n, 0);
  } finally {
    TOGETHER.clear();
    for (const [g, n] of had) TOGETHER.set(g, n);
    await L.close();
  }
});
