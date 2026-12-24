// Alerts when an AI owner writes in league chat, in a test season with a person in it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { flushChatPush, type ChatAlert } from '../src/services/chatPush.js';
import { league } from './league.js';

test('an AI owner’s line reaches the people of its league once, unless they are reading the chat', { timeout: 170_000 }, async () => {
  const keys = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'], saved = keys.map(k => process.env[k]);
  keys.forEach(k => { process.env[k] = 'test-only'; });
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 6, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), ann = (await L.join(l.id, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const [bot] = await many(pool, `select t.name from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 and a.kind = 'computer' order by t.seat`, [l.id]);
    const device = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { auth: Buffer.alloc(16).toString('base64url'), p256dh: Buffer.alloc(65).toString('base64url') } });
    await ok('PUT', '/v1/me/mobile-push', 'ann', device(1));
    await ok('GET', '/v1/me', 'zed'); // not in the league
    await ok('PUT', '/v1/me/mobile-push', 'zed', device(2));

    const sent: Array<ChatAlert & { to: string }> = [], send = async (sub: { endpoint: string }, a: ChatAlert) => { sent.push({ ...a, to: sub.endpoint }); };
    const name = () => ok('POST', `/v1/leagues/${l.id}/messages`, 'ann', { body: `${bot.name.split(' ').at(-1)}?` });
    const chat = () => ok('GET', `/v1/leagues/${l.id}/messages`, 'ann') as Promise<any[]>, later = (s: number) => pool.query(`update chat_push set told_at = told_at - make_interval(secs => $1)`, [s]);
    const away = () => pool.query(`update chat_open set at = at - interval '10 minutes'`);

    await ok('POST', `/v1/leagues/${l.id}/messages`, 'ann', { body: 'Hello all.' });
    await flushChatPush(pool, send);
    assert.equal(sent.length, 0, 'what people write sends nothing');
    await name();
    await Promise.all([flushChatPush(pool, send), flushChatPush(pool, send)]);
    const [line] = await chat();
    await away();
    assert.deepEqual(sent, [{ to: device(1).endpoint, kind: 'chat', league: l.id, by: bot.name, text: line.body, quiet: false }]);
    await flushChatPush(pool, send);
    assert.equal(sent.length, 1);

    // Quick lines wait and become one quiet alert with the newest. A while later it makes a sound again.
    await name(); await name();
    await flushChatPush(pool, send);
    assert.equal(sent.length, 1);
    await later(30);
    await flushChatPush(pool, send);
    const newest = (await chat())[0].body;
    await away();
    assert.deepEqual([sent.length, sent[1]!.quiet, sent[1]!.text], [2, true, newest]);
    await name(); await later(300);
    await flushChatPush(pool, send);
    assert.deepEqual([sent.length, sent[2]!.quiet], [3, false]);

    // Nobody gets an alert about a chat or a draft they have open, or about what they read there.
    for (const page of ['messages', 'draft']) {
      await name(); await later(300);
      await ok('GET', `/v1/leagues/${l.id}/${page}`, 'ann');
      await flushChatPush(pool, send);
      await pool.query(`update chat_open set at = at - interval '1 minute'`);
      await pool.query(`update league_messages set created_at = created_at - interval '2 minutes'`);
      await flushChatPush(pool, send);
      assert.equal(sent.length, 3, page);
    }

    // One that didn't arrive is tried again, and a device that is gone is forgotten.
    await away(); await name(); await later(300);
    await flushChatPush(pool, async () => { throw { statusCode: 503 }; });
    await later(30);
    await flushChatPush(pool, send);
    assert.equal(sent.length, 4);
    await name(); await later(300);
    await flushChatPush(pool, async () => { throw { statusCode: 410 }; });
    assert.equal((await one(pool, 'select count(*)::int n from mobile_push_subscriptions')).n, 1);
  } finally {
    keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
    await L.close();
  }
});
