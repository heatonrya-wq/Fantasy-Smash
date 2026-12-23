// Spirits through a manager season: begun, levelled, traded, and right after a corrected result (docs/manager-mode.md, step M.8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { levelAt, SPIRITS } from '../src/domain/spirits.js';
import { scoreSet } from '../src/services/matches.js';
import { teamsOf } from '../src/services/managerWeek.js';
import { answerTrade, offerTrade } from '../src/services/managerTrades.js';
import { saveWeek, weekView } from '../src/services/managerView.js';
import { jobSettings } from '../src/services/runner.js';
import { spiritList } from '../src/services/spirits.js';
import { league } from './league.js';

test('a spirit earns XP once a match, keeps it through a trade, and loses what a cancelled match gave', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'S', gameId: 'ultimate', owners: 3, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), join = async (who: string) => (await ok('POST', `/v1/leagues/${l.id}/join`, who, { teamName: who, inviteCode: l.invite_code })).id as string;
    const ann = await join('ann'), bob = await join('bob');
    for (const [who, t] of [['ann', ann], ['bob', bob]] as const) await ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const clock = async () => (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date;
    const view = async (o: string) => weekView(pool, o, null, await clock()) as Promise<any>, save = async (o: string, x: object) => saveWeek(pool, o, x, await clock()), refuses = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: any) => { assert.equal(e.code, code); return true; });

    // Ann picks a new spirit with supports for one fighter, and none for another.
    const list = await spiritList(pool, ann), primary = list.primaries.find(p => p.slots === 2)!, support = list.supports.find(s => s.cost === 1)!;
    assert.ok(list.on && list.xpPerMatch === 250);
    const w1 = await view(ann), [f1, f2, f3, f4] = w1.yours.fighters.map((f: any) => f.id), [A, B] = await teamsOf(pool, ann), teams = [{ team: A, fighters: [f1, f2] }, { team: B, fighters: [f3, f4] }];
    assert.deepEqual([w1.plan.spirits, w1.yours.spirits], [[], []]);
    await refuses(save(ann, { week: 1, version: 0, spirits: [{ fighter: f1, spirit: primary.id, supports: list.supports.filter(s => s.cost === 1).slice(0, 3).map(s => s.id) }] }), 'no_slots');
    await save(ann, { week: 1, version: 0, teams, spirits: [{ fighter: f1, spirit: primary.id, supports: [support.id] }, { fighter: f2, spirit: null }] });
    assert.equal((await one(pool, 'select count(*)::int n from spirit_copies')).n, 0, 'a copy begins when it is played');
    assert.equal((await view(bob)).owners.find((o: any) => o.owner === ann).owns.spirits.length, 0, 'and nobody sees it before');

    const jump = async () => { while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done); };
    await jump();
    const w2 = await view(ann), mine = w2.yours.spirits.find((s: any) => s.spirit === primary.id), rows = await many(pool, `select s.id, l.spirits, l.home_fighters h, l.away_fighters a from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1 order by s.scheduled_at`, [id]);
    const played = rows.filter(r => r.spirits[f1]);
    assert.ok(played.length >= 2);
    assert.ok(rows.every(r => [...r.h, ...r.a].every((f: string) => f === f2 || r.spirits[f]?.level >= 1)), 'everyone else got one, computers too');
    assert.ok(rows.every(r => !r.spirits[f2]));
    assert.deepEqual(played[0]!.spirits[f1], { copy: mine.id, id: primary.id, level: 1, supports: [support.id] });
    assert.equal(played[1]!.spirits[f1].level, levelAt(primary.id, 250), 'the next match has the new level');
    assert.deepEqual([mine.xp, mine.level], [250 * played.length, levelAt(primary.id, 250 * played.length)]);
    assert.deepEqual(w2.plan.spirits.find((p: any) => p.fighter === f1), { fighter: f1, spirit: mine.id, supports: [support.id] }, 'it carries on');
    const job: any = await jobSettings(pool, played[0]!.id), port: any = Object.values(job.ports).find((p: any) => p.fighterId === f1);
    assert.deepEqual([port.spirit, job.seasonItems.length > 0], [{ id: primary.id, level: 1, supports: [support.id] }, true]);
    assert.equal((await ok('GET', `/v1/sets/${played[0]!.id}`, null)).settings.spirits[f1].name, SPIRITS.get(primary.id)!.name);

    // Scored again it gives nothing twice; cancelled, it takes its XP back.
    const xp = async (o: string) => (await view(o)).yours.spirits.find((s: any) => s.id === mine.id)?.xp;
    await pool.query(`update seasons set config = jsonb_set(config, '{spirits}', '{"xp": 999}') where id = $1`, [id]);
    await tx(pool, c => scoreSet(c, played[0]!.id));
    assert.equal(await xp(ann), mine.xp);
    await pool.query(`update sets set status = 'void' where id = $1`, [played[0]!.id]);
    assert.equal(await xp(ann), mine.xp - 250);
    await pool.query(`update sets set status = 'complete' where id = $1`, [played[0]!.id]);

    // Traded, it keeps its level, leaves Ann's plan and plays for Bob.
    const at = await clock(), t = await tx(pool, c => offerTrade(c, ann, { to: bob, gives: [mine.id], gets: [] }, at));
    await tx(pool, c => answerTrade(c, bob, t.id, 'accept', at));
    assert.deepEqual([await xp(ann), await xp(bob)], [undefined, mine.xp]);
    const after = await view(ann), theirs = await view(bob), holder = theirs.yours.fighters[0].id;
    assert.ok(!after.plan.spirits.some((p: any) => p.spirit === mine.id));
    await refuses(save(ann, { week: after.season.week, version: after.plan.version, spirits: [{ fighter: f1, spirit: mine.id }] }), 'not_yours');
    await save(bob, { week: theirs.season.week, version: theirs.plan.version, spirits: [{ fighter: holder, spirit: mine.id, supports: [] }] });
    await jump();
    assert.ok(await xp(bob) > mine.xp, 'and earns more there');
  } finally { await L.close(); }
});
