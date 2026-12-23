// The owner calls and keys of a manager season, and that hidden choices stay hidden (docs/manager-mode.md, step M.5).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOGETHER } from '../src/domain/teamSize.js';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { league } from './league.js';

TOGETHER.set('melee', 3); // so there are homes to leave out, ban and protect

test('a key drafts, plans and trades for two weeks, and nobody else learns a choice before it is played', { timeout: 420_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  // Every address the API answers GET on, so a new one is tested without a change here.
  const routes: string[] = [], probe = buildApp({ pool, devAuth: true, adminToken: 'x' });
  const table = probe.printRoutes({ commonPrefix: false }), path: string[] = [];
  for (const line of table.split('\n')) {
    const m = /^([│ ]*)[├└]── (\S*)(?: \((.*)\))?/.exec(line);
    if (!m) continue;
    path.length = m[1]!.length / 4; path.push(m[2]!);
    if (m[3]?.split(', ').includes('GET')) routes.push(path.join(''));
  }
  await probe.close();
  assert.ok(routes.length > 60 && routes.includes('/v1/manager/week'), `${routes.length} addresses`);
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 3, squads: 2, teamSize: 3, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), join = async (who: string) => (await L.join(l.id, who, { teamName: who, inviteCode: l.invite_code })).id;
    const ann = await join('ann'), bob = await join('bob');

    // Keys.
    assert.equal((await call('POST', `/v1/manager/keys?owner=${ann}`, 'bob', { name: 'x' })).b.error, 'not_your_team');
    const made = await ok('POST', `/v1/manager/keys?owner=${ann}`, 'ann', { name: 'Claude' }), spare = await ok('POST', `/v1/manager/keys?owner=${ann}`, 'ann', { name: 'Old' }), K = { authorization: `Bearer ${made.key}` };
    assert.match(made.key, /^fsk_[\w-]{43}$/);
    assert.ok(!JSON.stringify(await many(pool, 'select * from owner_keys')).includes(made.key));
    assert.ok(!JSON.stringify(await ok('GET', `/v1/manager/keys?owner=${ann}`, 'ann')).includes(made.key));
    const mine = (method: string, url: string, b?: any) => call(method, `/v1/manager${url}`, null, b, K), get = async (method: string, url: string, b?: any) => { const r = await mine(method, url, b); assert.equal(r.s, 200, `${method} ${url} ${JSON.stringify(r.b)}`); return r.b; };
    await ok('DELETE', `/v1/manager/keys/${spare.id}?owner=${ann}`, 'ann');
    assert.equal((await call('GET', '/v1/manager/week', null, undefined, { authorization: `Bearer ${spare.key}` })).s, 401);
    assert.equal((await mine('GET', `/week?key=${made.key}`)).b.error, 'key_in_address');
    for (const [m, u] of [['GET', '/v1/manager/keys'], ['POST', '/v1/manager/keys'], ['GET', '/v1/me'], ['GET', `/admin/seasons/${id}/tools`], ['POST', `/v1/leagues/${l.id}/draft/start`], ['PUT', `/v1/fantasy-teams/${ann}/auto-pick`]] as const) {
      const r = await call(m, u, null, m === 'GET' ? undefined : {}, K);
      assert.ok(r.s >= 400, `${m} ${u} with a key gives ${r.s}`);
    }

    // The draft, with the key alone.
    const start = await get('GET', '/draft');
    assert.deepEqual([start.status, start.free.length], ['waiting', 26]);
    await ok('PUT', `/v1/fantasy-teams/${bob}/auto-pick`, 'bob', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    let d = await get('GET', '/draft');
    const want = d.free.at(-1).id;
    await get('PUT', '/draft/list', { fighters: [want] });
    for (let n = 0; d.status === 'live'; n++) { assert.ok(n < 10 && d.yourTurn); d = await get('POST', '/draft/picks', { fighter: d.free.find((f: any) => f.id === want)?.id ?? d.free[0].id }); }
    assert.ok(d.yours.length === 6 && d.yours.some((f: any) => f.id === want));

    // Marked choices: things only ann's plan says. Everyone owns them openly, so what must not show is where they are.
    const w = await get('GET', '/week'), [A, B] = w.you.teams, F = w.yours.fighters.map((f: any) => f.id), I = w.yours.items.map((x: any) => x.id);
    assert.deepEqual([w.season.week, w.plan.version, w.todo[0].do, w.owners.length, w.free.fighters.length], [1, 0, 'week', 3, 8]);
    const home = w.matches.find((m: any) => m.home), away = w.matches.find((m: any) => !m.home), foe = w.owners.find((o: any) => o.owner === away.against.owner), ban = foe.owns.fighters.map((f: any) => f.home.id).reverse();
    const bad = await mine('PUT', '/week', { week: 1, version: 0, teams: [{ team: A, fighters: [F[0], F[0]], items: [foe.owns.items[0].id] }], matches: [{ id: away.id, version: 0, itemFrequency: 'low' }] });
    assert.deepEqual([bad.s, bad.b.error, bad.b.problems.map((x: any) => x.code)], [400, 'bad_week_plan', ['used_twice', 'not_yours', 'bad_choice']]);
    const plan = { week: 1, version: 0, teams: [{ team: A, fighters: [F[0], F[3], F[4]], items: I.slice(0, 3), homesOut: [F[3]] }, { team: B, fighters: [F[1], F[2], F[5]] }], leftOut: [I[3]],
      matches: [{ id: away.id, version: 0, ban }, ...(home ? [{ id: home.id, version: 0, itemFrequency: 'high', protect: w.yours.fighters[0].home.id }] : [])] };
    assert.equal((await get('PUT', '/week', { ...plan, check: true })).saved, false);
    assert.equal((await get('GET', '/week')).plan.version, 0);
    const saved = await get('PUT', '/week', plan);
    assert.deepEqual([saved.saved, saved.plan.version, saved.plan.unplaced.items], [true, 1, []]);
    assert.equal((await mine('PUT', '/week', plan)).b.error, 'changed_since');

    // The leak test. Two seasons of answers that differ only in ann's choices must be the same for everyone else.
    const ids: Record<string, string[]> = { season: [id], league: [l.id], team: [A, B, foe.teams[0].team], owner: [ann, bob], set: [home?.id, away.id].filter(Boolean), fighter: [F[0]], week: ['1'] };
    const fill = (r: string): string[] => {
      if (!r.includes(':')) return [r];
      const kind = /^\/(?:v1|admin)\/seasons\/:/.test(r) ? 'season' : /leagues\/:/.test(r) ? 'league' : /fantasy-teams\/:/.test(r) ? 'owner' : /teams\/:/.test(r) ? 'team' : /(sets|matches)\/:/.test(r) ? 'set' : /fighters\/:/.test(r) ? 'fighter' : null;
      return kind ? ids[kind]!.map(x => r.replace(/:\w+/, x).replace(/:week\b/, '1').replace(/:\w+/, x)) : [];
    };
    const urls = routes.filter(r => !/manager\/guide|picture|stream|events|\*/.test(r)).flatMap(fill);
    const seen = async () => {
      const out = new Map<string, string>();
      for (const u of urls) for (const [who, headers] of [['bob', {}], [null, {}], ['boss', {}]] as const) {
        const q = u.startsWith('/v1/manager') ? `${u}?owner=${who === 'bob' ? bob : ann}` : `${u}${u.includes('?') ? '&' : '?'}season=${id}&seasonId=${id}`, r = await call(q.startsWith('/') ? 'GET' : 'GET', q, who, undefined, headers).catch(e => ({ s: 0, b: String(e.message).slice(0, 60) }));
        // Clocks move by themselves.
        out.set(`${who} ${u}`, JSON.stringify(r.b)?.replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, '"time"') ?? '');
      }
      return out;
    };
    const differs = (a: Map<string, string>, b: Map<string, string>) => [...a].filter(([k, v]) => b.get(k) !== v).map(([k]) => k);
    const one1 = await seen(), noise = new Set(differs(one1, await seen())); // answers that change by themselves
    assert.ok(noise.size < 12, [...noise].join());
    await get('PUT', '/week', { week: 1, version: 1, teams: [{ team: A, fighters: [F[1], F[2], F[5]], items: [], homesOut: [] }, { team: B, fighters: [F[0], F[3], F[4]], items: I.slice(0, 2) }], leftOut: I.slice(2),
      matches: [{ id: away.id, version: 1, ban: [ban.at(-1)], rival: foe.teams[0].team }] });
    assert.deepEqual(differs(one1, await seen()).filter(k => !noise.has(k)), [], 'before the lock');
    for (const secret of ['week_plans', 'match_choices']) assert.ok([...one1.values()].every(v => !v.includes(secret)));

    // An admin can take an owner's place, and the league hears of it. Nobody else can, and a key can't.
    const stepped = async () => (await many(pool, `select body from league_messages where league_id = $1 and body like 'An admin %' order by created_at`, [l.id])).map(m => m.body);
    for (const [who, headers] of [['bob', {}], [null, K]] as const) assert.ok((await call('GET', `/v1/manager/week?owner=${who ? ann : bob}&stepIn=1`, who, undefined, headers)).b.you?.owner !== (who ? ann : bob));
    assert.deepEqual(await stepped(), []);
    for (let i = 0; i < 2; i++) assert.equal((await ok('GET', `/v1/manager/week?owner=${ann}&stepIn=1`, 'boss')).plan.version, 2);
    assert.equal((await ok('PUT', `/v1/manager/week?owner=${ann}&stepIn=1`, 'boss', { week: 1, check: true })).saved, false);
    assert.deepEqual(await stepped(), ['An admin opened the plan of ann.', 'An admin is making choices for ann.']);

    // The first match locks. Unless it is ann's, her week is fixed and still nobody knows; a choice for a later match stays hidden too.
    let n = 0;
    const lockedSets = () => many(pool, `select s.id, s.home_team_id h, s.away_team_id a from set_locked_settings x join sets s on s.id = x.set_id where s.season_id = $1`, [id]);
    while (!(await lockedSets()).length) { assert.ok(n++ < 8); await edit('POST', `/seasons/${id}/test/jump`, { to: 'next' }); }
    const later = (await get('GET', '/week?week=1')).matches.filter((m: any) => !m.locked), two = await seen(), noise2 = new Set(differs(two, await seen()));
    assert.ok(later.length, 'ann still has a match to come');
    assert.equal((await mine('PUT', '/week', { week: 1, version: 2, teams: [] })).b.error, 'week_locked');
    for (const m of later) await get('PUT', '/week', { week: 1, matches: [{ id: m.id, version: m.version, rival: foe.teams[1].team, ...(m.home ? { itemFrequency: 'low' } : { ban: [ban[0]] }) }] });
    assert.deepEqual(differs(two, await seen()).filter(k => !noise2.has(k)), [], 'after the week’s lock');
    const unseen = [A, B].filter(async t => !(await lockedSets()).some(s => [s.h, s.a].includes(t)));
    for (const t of unseen) if (!(await lockedSets()).some(s => [s.h, s.a].includes(t))) assert.equal((await one(pool, 'select count(*)::int n from cpu_team_memberships where cpu_team_id = $1', [t])).n, 0);
    assert.ok(!JSON.stringify(await edit('GET', `/seasons/${id}/changes`)).includes('leftOut'));

    // A trade and the second week, still with the key alone.
    const other = (await get('GET', '/week')).owners.find((o: any) => o.owner === bob), offer = await get('POST', '/trades', { to: bob, gives: [F[0]], gets: [other.owns.fighters[0].id] });
    const theirs = await ok('GET', `/v1/manager/week?owner=${bob}`, 'bob');
    assert.ok(theirs.todo.some((t: any) => t.do === 'trade' && t.trade === offer.id));
    await ok('POST', `/v1/manager/trades/${offer.id}/accept?owner=${bob}`, 'bob', {});
    while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done);
    const second = await get('GET', '/week');
    assert.equal(second.season.week, 2);
    assert.ok(second.yours.fighters.some((f: any) => f.id === other.owns.fighters[0].id) && second.results.length > 0);
    const place = second.plan.teams.find((t: any) => t.fighters.length < 3);
    await get('PUT', '/week', { week: 2, version: second.plan.version, teams: [{ team: place.team, fighters: [...place.fighters, other.owns.fighters[0].id] }] });
    while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done);
    const done = await get('GET', '/week?week=2');
    assert.ok(done.plan.locked && done.plan.teams.find((t: any) => t.team === place.team).fighters.includes(other.owns.fighters[0].id));
  } finally { await L.close(); }
});
