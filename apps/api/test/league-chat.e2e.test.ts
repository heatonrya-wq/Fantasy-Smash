import { test } from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { many, one } from '../src/db.js';

test('league messages, event delivery and per-account read state', { timeout: 120_000 }, async () => {
  const L = await league();
  const { ok, call, season, db: { pool } } = L;
  try {
    const { id } = await ok('POST', '/v1/leagues', 'boss', {
      seasonId: season.id, name: 'Friends', visibility: 'private', maxTeams: 2, teamName: 'North',
    });
    const path = '/v1/leagues/' + id;
    const chat = path + '/messages';
    const inbox = '/v1/me/notifications';
    const messages = () => ok('GET', chat, 'boss');
    const code = (await one(pool, 'select invite_code from leagues where id=$1', [id])).invite_code;
    await ok('POST', path + '/join', 'guest', { teamName: 'South', inviteCode: code });
    assert.equal((await call('POST', chat, 'visitor', { body: 'outsider' })).s, 403);
    assert.equal((await call('GET', chat, 'visitor')).s, 403);
    for (const body of ['  ', 'x'.repeat(1001), {}]) assert.equal((await call('POST', chat, 'guest', { body })).s, 400);
    await ok('POST', chat, 'guest', { body: ' Hello ', kind: 'announcement' });
    const [m] = await messages();
    assert.equal(m.kind, 'chat');
    assert.equal(m.body, 'Hello');
    assert.equal(m.handle, 'guest');
    assert.deepEqual(await ok('GET', inbox, 'guest'), []);
    const [alert] = await ok('GET', inbox, 'boss');
    assert.equal(alert.data.messageId, m.id);
    const read = (user: string) => ok('POST', inbox + '/read', user, { ids: [alert.id] });
    assert.equal((await read('guest')).updated, 0);
    assert.equal((await ok('GET', inbox + '/count', 'boss')).unread, 1);
    assert.equal((await read('boss')).updated, 1);
    assert.equal((await read('boss')).updated, 0);
    assert.equal((await ok('GET', inbox + '/count', 'boss')).unread, 0);
    assert.equal((await call('POST', inbox + '/read', 'boss', { ids: ['bad'] })).s, 400);

    const teams = await many(pool, 'select t.id,u.handle from fantasy_teams t join users u on t.user_id=u.id where league_id=$1 order by u.handle', [id]);
    let draft = await ok('POST', path + '/draft/start', 'boss');
    while (draft.status === 'live') {
      const owner = teams.find(t => t.id === draft.onTheClock.fantasy_team_id)!;
      draft = await ok('POST', path + '/draft/picks', owner.handle, {});
    }
    const [a, b] = teams.map(t => t.id);
    const trade = await one(pool, "insert into owner_trades(league_id,proposer_id,counterparty_id,status) values($1,$2,$3,'proposed') returning id", [id,a,b]);
    await pool.query("update owner_trades set status='completed' where id=$1", [trade.id]);
    const fighter = await one(pool, 'select id from fighters where season_id=$1 limit 1', [season.id]);
    await pool.query(`insert into waiver_claims(league_id,fantasy_team_id,add_fighter_id,week_number,status)
      values ($1,$2,$4,1,'pending'),($1,$3,$4,1,'pending')`, [id,a,b,fighter.id]);
    await pool.query("update waiver_claims set status=case when fantasy_team_id=$2 then 'won' else 'lost' end where league_id=$1", [id,a]);
    for (const points of [15,15,16]) await pool.query('update fantasy_matchups set home_points=$2,away_points=10 where league_id=$1 and week_number=1', [id,points]);
    const events = (await messages()).filter((x: any) => x.kind === 'announcement');
    const bodies = events.map((x: any) => x.body).join('\n');
    for (const re of [/draft is live/, /Pick 1:/, /Draft complete/, /proposed/, /completed/, /Waivers:/, /week 1 final/, /correction/]) assert.match(bodies, re);
    assert.equal(bodies.match(/week 1 final/g)?.length, 1);
    assert.doesNotMatch(bodies, /lost|pending/);
    for (const user of ['guest','boss']) {
      const alerts = await ok('GET', inbox, user);
      assert.equal(alerts.filter((x: any) => x.kind === 'waiver').length, user === 'guest' ? 1 : 0);
      assert.deepEqual(alerts.filter((x: any) => x.kind === 'announcement').map((x: any) => x.data.messageId).sort(),
        events.filter((x: any) => !/^Pick \d+: /.test(x.body)).map((x: any) => x.id).sort(), 'every pick stays in the chat and out of the inbox');
    }
    assert.deepEqual(await ok('GET', inbox, 'visitor'), []);

    // Older unread alerts resurface as batches are read. Removed members lose all previews.
    const other = await ok('POST', '/v1/leagues', 'boss', {
      seasonId: season.id, name: 'Second', visibility: 'private', maxTeams: 2, teamName: 'East',
    });
    const invite = await one(pool, 'select invite_code from leagues where id=$1', [other.id]);
    const url = '/v1/leagues/' + other.id;
    await ok('POST', url + '/join', 'visitor', { teamName: 'West', inviteCode: invite.invite_code });
    const member = await one(pool, 'select id from fantasy_teams where league_id=$1 and name=$2', [other.id,'West']);
    await pool.query(`insert into league_messages(league_id, kind, body)
      select $1,'announcement','Update ' || n from generate_series(1,101) n`, [other.id]);
    const batch = await ok('GET', inbox, 'visitor');
    assert.equal(batch.length, 100);
    await ok('POST', inbox + '/read', 'visitor', { ids: batch.map((row: any) => row.id) });
    assert.equal((await ok('GET', inbox + '/count', 'visitor')).unread, 1);
    assert.equal((await ok('GET', inbox, 'visitor'))[0].read_at, null);
    await ok('DELETE', url + '/teams/' + member.id, 'boss');
    assert.equal((await ok('GET', inbox + '/count', 'visitor')).unread, 0);
    assert.deepEqual(await ok('GET', inbox, 'visitor'), []);
  } finally { await L.close(); }
});
