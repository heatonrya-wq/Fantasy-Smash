// An admin steps into votes, drafts, trades, waivers, points, chat and leagues (services/stepIn.ts).

import test from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { league } from './league.js';

const HOUR = 3_600_000;

test('an admin sets, times and reopens votes', { timeout: 300_000 }, async () => {
  const L = await league();
  try {
    const s = await one(L.db.pool, `select * from sets where season_id = $1 order by scheduled_at, id limit 1`, [L.season.id]);
    const { config } = await one(L.db.pool, 'select config from seasons where id = $1', [L.season.id]);
    await L.tickAt(+s.scheduled_at - config.gameDayVote.opensMinutesBefore * 60_000 + 1000);
    const votes = async () => (await L.edit('GET', `/seasons/${L.season.id}/votes`)).windows as any[];
    const ofMatch = async () => (await votes()).filter(v => v.setId === s.id);
    assert.equal((await L.call('GET', `/admin/seasons/${L.season.id}/votes`, 'guest')).b.error, 'admin_only');

    const ban = (await ofMatch()).flatMap(v => v.questions.map((q: any) => ({ ...q, window: v }))).find(q => q.type === 'stage_ban');
    assert.ok(ban && ban.window.status === 'open');
    await L.refuse('PUT', `/votes/${ban.id}/result`, { optionIds: [L.season.id] }, 'bad_vote_choice');
    await L.edit('PUT', `/votes/${ban.id}/result`, { optionIds: [ban.options[0].id] });

    // Closing early uses the admin's choice although nobody voted, and it can be opened again until the match locks.
    await L.edit('PATCH', `/vote-windows/${ban.window.id}`, { close: true });
    const now = async () => (await ofMatch()).find(v => v.id === ban.window.id);
    assert.equal((await now()).status, 'closed');
    assert.deepEqual((await now()).questions.find((q: any) => q.id === ban.id).winners, [ban.options[0].id]);
    await L.refuse('PATCH', `/vote-windows/${ban.window.id}`, { closesAt: new Date(+new Date(ban.window.latest) + 1000).toISOString() }, 'bad_vote_end');
    await L.edit('PATCH', `/vote-windows/${ban.window.id}`, { closesAt: ban.window.latest });
    assert.equal((await now()).status, 'open');

    // The match locks with the choice, and a later choice locks it again.
    const banned = async () => {
      const { stage_pool } = await one(L.db.pool, 'select stage_pool from set_locked_settings where set_id = $1', [s.id]);
      const stage = async (o: string) => (await one(L.db.pool, 'select value from vote_options where id = $1', [o])).value.stageId;
      return { first: !stage_pool.games[1].includes(await stage(ban.options[0].id)), second: !stage_pool.games[1].includes(await stage(ban.options[1].id)) };
    };
    await L.lockAt(s.id);
    assert.deepEqual(await banned(), { first: true, second: false });
    assert.equal((await now()).locked, true); // still on the page, so it can be changed
    await L.edit('PUT', `/votes/${ban.id}/result`, { optionIds: [ban.options[1].id] });
    assert.deepEqual(await banned(), { first: false, second: true });
    await L.refuse('PATCH', `/vote-windows/${ban.window.id}`, { close: true }, 'vote_applied');

    await L.play();
    await L.refuse('PUT', `/votes/${ban.id}/result`, { optionIds: [] }, 'vote_applied');
  } finally { await L.close(); }
});

test('an admin runs a draft, rules on trades and claims, changes points, looks after chat and deletes a league', { timeout: 300_000 }, async () => {
  const L = await league();
  try {
    for (const who of ['ann', 'bea', 'cat']) await L.ok('GET', '/v1/me', who);
    const made = await L.edit('POST', `/seasons/${L.season.id}/leagues`, { name: 'Office', visibility: 'private', maxTeams: 3, teamName: 'Anns', commissioner: 'ann' });
    const url = `/leagues/${made.id}`, look = () => L.edit('GET', url), step = (b: object) => L.edit('POST', `${url}/draft`, b);
    const code = (await look()).inviteCode;
    await L.edit('POST', `${url}/invite`);
    assert.notEqual((await look()).inviteCode, code);
    for (const who of ['bea', 'cat']) await L.edit('POST', `${url}/teams`, { name: `${who}s`, owner: who });

    // A chosen order, a pick for whoever is on the clock, taking it back, a new clock, and starting over.
    const order = (await look()).teams.map((t: any) => t.id).reverse();
    await L.refuse('POST', `${url}/draft`, { action: 'start', order: order.slice(1) }, 'bad_draft_order');
    await step({ action: 'start', order });
    let now = await look();
    assert.deepEqual(now.draft.picks.slice(0, 3).map((p: any) => p.teamId), order);
    const wanted = (await one(L.db.pool, 'select id from fighters where season_id = $1 order by id desc limit 1', [L.season.id])).id;
    await step({ action: 'pick', fighterId: wanted });
    assert.equal((await look()).draft.picks[0].fighterId, wanted);
    await L.refuse('POST', `${url}/draft`, { action: 'pick', fighterId: wanted }, 'fighter_unavailable');
    await step({ action: 'undo' });
    now = await look();
    assert.deepEqual([now.draft.currentPick, now.draft.picks[0].fighterId, now.teams.flatMap((t: any) => t.roster).length], [1, null, 0]);
    await step({ action: 'clock', seconds: 30 });
    assert.equal((await look()).draft.pickSeconds, 30);
    await step({ action: 'pick' });
    await step({ action: 'restart' });
    now = await look();
    assert.deepEqual([now.status, now.draft, now.teams.length], ['forming', null, 3]);
    await step({ action: 'start', order });
    while ((await look()).draft.status === 'live') await step({ action: 'pick' });
    now = await look();
    assert.equal(now.status, 'active');

    // Trades: approved past the veto time, reversed, and blocked.
    const team = (o: string) => now.teams.find((t: any) => t.owner === o), offer = async () => {
      now = await look();
      const t = await L.ok('POST', `/v1${url}/trades`, 'ann', { toTeamId: team('bea').id, give: [team('ann').roster[0]], get: [team('bea').roster[0]] });
      return t.id as string;
    };
    const first = await offer(), [a, b] = [team('ann').roster[0], team('bea').roster[0]];
    await L.refuse('POST', `/trades/${first}`, { action: 'finish' }, 'trade_not_accepted');
    await L.ok('POST', `/v1/trades/${first}/accept`, 'bea');
    if ((await one(L.db.pool, 'select status from owner_trades where id = $1', [first])).status === 'accepted') await L.edit('POST', `/trades/${first}`, { action: 'finish' });
    now = await look();
    assert.ok(team('ann').roster.includes(b) && team('bea').roster.includes(a));
    await L.edit('POST', `/trades/${first}`, { action: 'reverse' });
    now = await look();
    assert.ok(team('ann').roster.includes(a) && team('bea').roster.includes(b));
    assert.equal(now.trades.find((t: any) => t.id === first).status, 'cancelled');
    const second = await offer();
    await L.edit('POST', `/trades/${second}`, { action: 'block' });
    await L.refuse('POST', `/trades/${second}`, { action: 'block' }, 'trade_is_over');

    // Claims: one approved ahead of the order, one cancelled, the rest settled early.
    now = await look();
    const owned = now.teams.flatMap((t: any) => t.roster), free = (await many(L.db.pool, 'select id from fighters where season_id = $1 order by id', [L.season.id])).map(f => f.id).filter(f => !owned.includes(f));
    const claim = async (o: string, add: string) => (await one(L.db.pool, `insert into waiver_claims (league_id, fantasy_team_id, add_fighter_id, drop_fighter_id, week_number, status) values ($1,$2,$3,$4,1,'pending') returning id`,
      [made.id, team(o).id, add, team(o).roster.at(-1)])).id;
    await L.refuse('POST', `${url}/waivers`, {}, 'no_claims');
    if (free.length) {
      await L.edit('POST', `/waiver-claims/${await claim('cat', free[0]!)}`, { action: 'cancel' });
      await L.edit('POST', `/waiver-claims/${await claim('cat', free[0]!)}`, { action: 'approve' });
      now = await look();
      assert.ok(team('cat').roster.includes(free[0]));
    }
    if (free.length > 1) {
      await claim('ann', free[1]!);
      await L.edit('POST', `${url}/waivers`);
      now = await look();
      assert.ok(team('ann').roster.includes(free[1]) && !now.claims.length);
    }

    // Extra points show in the week's score.
    const matchup = now.matchups[0], score = async () => (await L.ok('GET', `/v1${url}/matchups?week=1`, 'ann')).find((m: any) => m.id === matchup.id);
    L.setNow(new Date(+(await one(L.db.pool, 'select starts_at from season_weeks where season_id = $1 and week_number = 1', [L.season.id])).starts_at + HOUR));
    const before = Number((await score()).home_points);
    await L.edit('PUT', `/fantasy-teams/${matchup.homeTeamId}/adjustments/1`, { points: 12.5 });
    assert.equal(Number((await score()).home_points), before + 12.5);
    await L.refuse('PUT', `/fantasy-teams/${matchup.homeTeamId}/adjustments/1`, { points: 'lots' }, 'bad_extra_points');

    // Chat: a notice, a deleted message that also leaves inboxes, and someone who is muted.
    await L.edit('POST', `${url}/messages`, { body: 'Be nice' });
    await L.ok('POST', `/v1${url}/messages`, 'bea', { body: 'something rude' });
    now = await look();
    assert.ok(now.messages.some((m: any) => m.body === 'From an admin: Be nice'));
    const rude = now.messages.find((m: any) => m.body === 'something rude');
    await L.edit('DELETE', `/messages/${rude.id}`);
    assert.ok(!(await look()).messages.some((m: any) => m.id === rude.id));
    assert.equal((await many(L.db.pool, `select 1 from notifications where data->>'messageId' = $1`, [rude.id])).length, 0);
    await L.edit('PATCH', `/users/${rude.userId}`, { muted: true });
    assert.equal((await L.call('POST', `/v1${url}/messages`, 'bea', { body: 'again' })).b.error, 'muted');
    await L.edit('PATCH', `/users/${rude.userId}`, { muted: false });
    await L.ok('POST', `/v1${url}/messages`, 'bea', { body: 'sorry' });

    await L.refuse('POST', `${url}/delete`, { name: 'Offise' }, 'wrong_name');
    await L.edit('POST', `${url}/delete`, { name: 'Office' });
    assert.equal((await many(L.db.pool, 'select 1 from leagues where id = $1', [made.id])).length, 0);
    assert.equal((await L.lastChange()).action, 'league.delete');
  } finally { await L.close(); }
});
