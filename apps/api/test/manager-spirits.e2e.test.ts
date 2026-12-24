// Spirits through a manager season: begun, levelled, traded, and right after a corrected result (docs/manager-mode.md, step M.8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { levelAt, SPIRITS, xpNeeded } from '../src/domain/spirits.js';
import { measured, ON } from '../src/domain/traitPoints.js';
import { lockSettings, scoreSet } from '../src/services/matches.js';
import { lockWeek, secretsOf, teamsOf } from '../src/services/managerWeek.js';
import { answerTrade, offerTrade } from '../src/services/managerTrades.js';
import { saveWeek, saveWeekIn, weekView } from '../src/services/managerView.js';
import { setDetail } from '../src/services/queries.js';
import { jobSettings } from '../src/services/runner.js';
import { details } from '../src/services/show.js';
import { copyCards, heldIn, injured, ownedSpirits, spiritList } from '../src/services/spirits.js';
import { league } from './league.js';

test('a spirit earns XP once a match, keeps it through a trade, and loses what a cancelled match gave', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'S', gameId: 'ultimate', owners: 3, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), join = async (who: string) => (await L.join(l.id, who, { teamName: who, inviteCode: l.invite_code })).id as string;
    const ann = await join('ann'), bob = await join('bob');
    for (const [who, t] of [['ann', ann], ['bob', bob]] as const) await ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const clock = async () => (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date;
    const view = async (o: string) => weekView(pool, o, null, await clock()) as Promise<any>, save = async (o: string, x: object) => saveWeek(pool, o, x, await clock()), refuses = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: any) => { assert.equal(e.code, code); return true; });

    const season = (await one(pool, 'select config from seasons where id = $1', [id])).config.traitPoints;
    assert.deepEqual(season, JSON.parse(JSON.stringify(measured())), 'it keeps the points it was made with');
    const offer = await spiritList(pool, ann);
    assert.ok(offer.main.length === 50 && [...offer.main, ...offer.extra].every(x => ON.has(x.id)), 'only the traits that are tested');
    // Ann picks a new spirit with supports for one fighter, and none for another.
    const list = await spiritList(pool, ann), primary = list.main.find(p => !p.item)!, support = list.extra.find(s => s.price > 0 && !s.item)!, /** None while they are all off. */ hurt = list.extra.filter(s => s.price < 0).slice(0, 1).map(s => s.id);
    assert.ok(list.on && list.xpPerMatch === 250);
    // The two main traits played here cost nothing: this is about levels, not prices.
    await pool.query(`update seasons set config = jsonb_set(config, '{traitPoints}', $2::jsonb) where id = $1`, [id, JSON.stringify({ ...season, on: undefined, prices: { ...season.prices, [primary.id]: 0, 750: 0 } })]);
    const w1 = await view(ann), [f1, f2, f3, f4] = w1.yours.fighters.map((f: any) => f.id), own = w1.yours.fighters[0].level as number, pay = { levels: Math.min(2, own - 1), percent: 30, launched: 20, stocks: 1 }, [A, B] = await teamsOf(pool, ann), teams = [{ team: A, fighters: [f1, f2] }, { team: B, fighters: [f3, f4] }];
    assert.deepEqual([w1.plan.traits, w1.yours.traits], [[], []]);
    await refuses(save(ann, { week: 1, version: 0, traits: [{ fighter: f1, main: primary.id, extras: [support.id] }] }), 'no_points');
    await refuses(save(ann, { week: 1, version: 0, traits: [{ fighter: f1, main: primary.id, pay: { levels: own } }] }), 'bad_payment');
    await save(ann, { week: 1, version: 0, teams, traits: [{ fighter: f1, main: primary.id, extras: [support.id, ...hurt], pay }, { fighter: f2, main: null }] });
    assert.equal((await one(pool, 'select count(*)::int n from spirit_copies')).n, 0, 'a copy begins when it is played');
    assert.equal((await view(bob)).owners.find((o: any) => o.owner === ann).owns.traits.length, 0, 'and nobody sees it before');

    // What an AI owner may not name: a locked week's traits until the team's first match, also when next week's plan drops them. Taken back after.
    const undo = new Error('undo');
    await assert.rejects(tx(pool, async c => {
      const at = await clock(), none = [f1, f2, f3, f4].map(fighter => ({ fighter, main: null }));
      await saveWeekIn(c, ann, { week: 1, version: 1, traits: none.slice(1) }, at);
      await lockWeek(c, l.id, 1, at);
      await saveWeekIn(c, ann, { week: 2, version: 0, traits: none }, at);
      const secret = async () => [...new Set((await secretsOf(c, ann, at)).spirits)].sort((a, b) => a - b);
      assert.deepEqual(await secret(), [primary.id, support.id, ...hurt].sort((a, b) => a - b));
      const first = async (t: string) => (await one(c, `select s.id from sets s join season_weeks w on w.id = s.week_id where $1 in (s.home_team_id, s.away_team_id) and w.week_number = 1 order by s.scheduled_at, s.id limit 1`, [t])).id;
      await lockSettings(c, await first(B!), at);
      assert.equal((await secret()).length, 2 + hurt.length, 'her other team’s match shows nothing of this one');
      assert.deepEqual((await secretsOf(c, ann, at)).paying.includes(f1), true, 'nor that a fighter of this one gives something up');
      await lockSettings(c, await first(A!), at);
      assert.deepEqual(await secret(), [], 'once shown, no secret');
      assert.equal((await secretsOf(c, ann, at)).paying.includes(f1), false);
      throw undo;
    }), (e: any) => { if (e !== undo) throw e; return true; });

    // A copy of a main trait that left the list is the one without an effect now, with the level it had, and can be played.
    await assert.rejects(tx(pool, async c => {
      const at = await clock(), old = (await one(c, 'insert into spirit_copies (league_id, fantasy_team_id, spirit, created_at) values ($1,$2,505,$3) returning id', [l.id, ann, at])).id as string;
      const done = (await one(c, `update sets set status = 'complete' where id = (select s.id from sets s where s.season_id = $1 order by s.scheduled_at, s.id limit 1) returning id`, [id])).id;
      await c.query('insert into spirit_xp (copy_id, set_id, xp) values ($1,$2,$3)', [old, done, xpNeeded(505, 50)]);
      const card = (await copyCards(c, l.id, ann)).get(ann)!.find(x => x.id === old)!;
      assert.deepEqual([card.trait, card.name, card.type, card.level], [750, 'Grabby Purist', 'grab', 50]);
      const held = (await heldIn(c, [{ fighter: f1, main: old, extras: [] }], [f1]))[f1]!;
      assert.deepEqual([held.id, held.level], [750, 50]);
      await saveWeekIn(c, ann, { week: 1, version: 1, traits: [{ fighter: f1, main: old, extras: [] }] }, at);
      throw undo;
    }), (e: any) => { if (e !== undo) throw e; return true; });

    // The week locks for everyone before Ann's match shows anything: only she sees the new trait, and it can't change hands.
    await tx(pool, async c => lockWeek(c, l.id, 1, await clock()));
    const fresh = (await view(ann)).yours.traits.find((s: any) => s.trait === primary.id);
    assert.equal(fresh.unseen, true);
    assert.deepEqual((await view(bob)).owners.find((o: any) => o.owner === ann).owns.traits, []);
    await refuses(tx(pool, async c => offerTrade(c, ann, { to: bob, gives: [fresh.id], gets: [] }, await clock())), 'not_shown_yet');
    await refuses(tx(pool, async c => offerTrade(c, bob, { to: ann, gives: [], gets: [fresh.id] }, await clock())), 'not_on_roster');

    const jump = async () => { while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done); };
    await jump();
    const w2 = await view(ann), mine = w2.yours.traits.find((s: any) => s.trait === primary.id), rows = await many(pool, `select s.id, l.spirits, l.home_fighters h, l.away_fighters a from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1 order by s.scheduled_at`, [id]);
    const played = rows.filter(r => r.spirits[f1]);
    assert.ok(played.length >= 2);
    const people = new Set((await many(pool, 'select fighter_id f from roster_entries where fantasy_team_id = any($1)', [[ann, bob]])).map(r => r.f)), [bot] = await many(pool, 'select id from fantasy_teams where league_id = $1 and computer', [l.id]);
    assert.ok(rows.every(r => Object.keys(r.spirits).every(f => f === f1 || !people.has(f))), 'nobody has a trait their owner didn’t choose');
    // The computer owner chose for some of its fighters, legally, and keeps to it the week after, now with its own copies.
    const bots = (await one(pool, 'select played from week_plans where fantasy_team_id = $1 and week = 1', [bot.id])).played.traits as any[], chosen = bots.filter(p => p.main);
    assert.ok(chosen.length > 0 && rows.some(r => Object.keys(r.spirits).some(f => chosen.some(p => p.fighter === f))));
    await assert.rejects(tx(pool, async c => {
      await lockWeek(c, l.id, 2, await clock());
      assert.deepEqual((await one(c, 'select played from week_plans where fantasy_team_id = $1 and week = 2', [bot.id])).played.traits.filter((p: any) => p.main).sort((a: any, b: any) => a.fighter.localeCompare(b.fighter)), chosen.sort((a, b) => a.fighter.localeCompare(b.fighter)));
      throw undo;
    }), (e: any) => { if (e !== undo) throw e; return true; });
    assert.deepEqual(played[0]!.spirits[f1], { copy: mine.id, id: primary.id, level: 1, supports: [support.id, ...hurt], pay });
    assert.equal(played[1]!.spirits[f1].level, levelAt(primary.id, 250), 'the next match has the new level');
    assert.equal(mine.unseen, undefined);
    assert.ok((await view(bob)).owners.find((o: any) => o.owner === ann).owns.traits.some((s: any) => s.id === mine.id), 'once played, everyone sees it');
    // The type of a main trait: with the owner's copy, in a locked match, and on the show before it.
    const locked = await setDetail(pool, played[0]!.id), night = await one(pool, 'select s.*, w.week_number, se.config from sets s join seasons se on se.id = s.season_id join season_weeks w on w.id = s.week_id where s.id = $1', [played[0]!.id]);
    const cards = (await details(pool, { screen: 'pregame', set: night, until: null, night: [night] }, () => {}) as any).cards, shownTypes = [...cards.home.types, ...cards.away.types];
    assert.deepEqual([mine.type, locked.settings.traits[f1].type], [primary.type, primary.type]);
    assert.deepEqual(shownTypes.map((t: any) => t.type).sort(), Object.values(locked.settings.traits).map((t: any) => t.type).sort());
    assert.ok(shownTypes.every((t: any) => t.fighter && Array.isArray(t.over)));
    // What Bob sees of Ann: the types in her locked matches, each fighter once a week, and nothing of the week that is still open.
    const scouted = (await view(bob)).owners.find((o: any) => o.owner === ann).typesPlayed, annTeams = await teamsOf(pool, ann);
    const held = await many(pool, `select distinct x.key, x.value->>'id' id from set_locked_settings l join sets s on s.id = l.set_id join cpu_teams c on c.id in (s.home_team_id, s.away_team_id), jsonb_each(l.spirits) x where c.id = any($1) and (case when c.id = s.home_team_id then l.home_fighters else l.away_fighters end) ? x.key`, [annTeams]);
    assert.deepEqual(scouted.map((w: any) => w.week), [1]);
    assert.equal(Object.values(scouted[0].types as Record<string, number>).reduce((n, x) => n + x, 0), held.length);
    assert.ok(scouted[0].types[primary.type!] >= 1);
    assert.deepEqual([mine.xp, mine.level], [250 * played.length, levelAt(primary.id, 250 * played.length)]);
    assert.deepEqual(w2.plan.traits.find((p: any) => p.fighter === f1), { fighter: f1, main: mine.id, extras: [support.id, ...hurt], pay }, 'it carries on');
    // A saved plan with a negative trait that is off now loses it and its points, and its extra traits if they then cost too much.
    await assert.rejects(tx(pool, async c => {
      const at = await clock(), item = (extras: number[], more: object = {}) => ({ fighter: f1, main: mine.id, extras, ...more });
      const saved = async (t: object) => {
        await c.query("update week_plans set plan = jsonb_set(plan, '{traits}', $2::jsonb) where fantasy_team_id = $1 and week = 2", [ann, JSON.stringify([t])]);
        return ((await weekView(c, ann, 2, at)) as any).plan.traits.find((x: any) => x.fighter === f1);
      };
      await saveWeekIn(c, ann, { week: 2, version: w2.plan.version, traits: [item([])] }, at);
      assert.deepEqual(await saved(item([10001, support.id], { pay })), item([support.id], { pay }), 'the rest stays when it fits');
      assert.deepEqual(await saved(item([10001, 10002, support.id])), { fighter: f1, main: mine.id }, 'too dear without them');
      await assert.rejects(saveWeekIn(c, ann, { week: 2, version: w2.plan.version + 1, traits: [item([10001])] }, at), (e: any) => e.code === 'bad_trait');
      await lockWeek(c, l.id, 2, at);
      const got = (await one(c, 'select played from week_plans where fantasy_team_id = $1 and week = 2', [ann])).played.traits;
      assert.ok(got.length && got.every((x: any) => !(x.extras ?? []).some((n: number) => n === 10001 || n === 10002)));
      throw undo;
    }), (e: any) => { if (e !== undo) throw e; return true; });
    const job: any = await jobSettings(pool, played[0]!.id), port: any = Object.values(job.ports).find((p: any) => p.fighterId === f1);
    assert.deepEqual([port.startPercent, port.launched, port.stocks, port.effectiveLevel, port.spirit.supports.length, job.seasonItems.length > 0], [30, 20, job.rules.stocks - 1, own - pay.levels, 1 + hurt.length, true]);
    assert.ok(Object.values<any>(job.ports).every(p => p.fighterId === f1 || !people.has(p.fighterId) || (!('spirit' in p) && p.startPercent === undefined && p.stocks === undefined)), 'one without a trait plays as in the tests: no spirit, nothing given up');
    assert.equal((await one(pool, 'select level from fighters where id = $1', [f1])).level, own, 'the fighter keeps its own level');
    assert.equal((await ok('GET', `/v1/sets/${played[0]!.id}`, null)).settings.traits[f1].name, SPIRITS.get(primary.id)!.trait);
    assert.deepEqual((await ok('GET', `/v1/sets/${played[0]!.id}`, null)).settings.traits[f1].pay, pay);

    // Scored again it gives nothing twice; cancelled, it takes its XP back.
    const xp = async (o: string) => (await view(o)).yours.traits.find((s: any) => s.id === mine.id)?.xp;
    await pool.query(`update seasons set config = jsonb_set(config, '{spirits}', '{"xp": 999}') where id = $1`, [id]);
    await tx(pool, c => scoreSet(c, played[0]!.id));
    assert.equal(await xp(ann), mine.xp);
    await pool.query(`update sets set status = 'void' where id = $1`, [played[0]!.id]);
    assert.equal(await xp(ann), mine.xp - 250);
    await pool.query(`update sets set status = 'complete' where id = $1`, [played[0]!.id]);

    // The traits the site does itself: half the XP, and an injury from a match lost without a win, until the next one is played. Taken back after.
    await assert.rejects(tx(pool, async c => {
      const last = (await one(c, `select s.id from sets s join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and s.status = 'complete' and s.kind <> 'exhibition' and l.spirits ? $2 order by s.completed_at desc limit 1`, [id, f1])).id;
      const holds = (extras: number[]) => c.query(`update set_locked_settings set spirits = jsonb_set(spirits, array[$2, 'supports'], $3::jsonb) where set_id = $1`, [last, f1, JSON.stringify(extras)]);
      const won = (n: number) => c.query('update sets set home_games_won = $2, away_games_won = $2 where id = $1', [last, n]);
      await holds([10502]);
      await c.query('delete from spirit_xp where set_id = $1', [last]);
      await scoreSet(c, last);
      assert.equal((await one(c, 'select xp from spirit_xp where set_id = $1 and copy_id = $2', [last, mine.id])).xp, 499, 'a slow learner');
      await won(0);
      assert.deepEqual(await injured(c, id, [f1]), {}, 'only with the trait');
      await holds([10504]);
      assert.deepEqual(await injured(c, id, [f1]), { [f1]: 30 });
      await won(1);
      assert.deepEqual(await injured(c, id, [f1]), {}, 'not after a win');
      await won(0);
      // Another match of the week that locked before the loss came in doesn't use the injury up. The first to lock after it does, unless it is cancelled.
      const other = (await one(c, `select s.id from sets s join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and s.id <> $2 and s.kind <> 'exhibition' and l.fighter_mods ? $3 limit 1`, [id, last, f1])).id;
      const locks = (sooner: string, more: object) => c.query(`update set_locked_settings set locked_at = (select completed_at from sets where id = $2) + $3::interval, fighter_mods = jsonb_set(fighter_mods, array[$4], fighter_mods->$4 || $5::jsonb) where set_id = $1`, [other, last, sooner, f1, JSON.stringify(more)]);
      await locks('-1 minute', {});
      assert.deepEqual(await injured(c, id, [f1]), { [f1]: 30 }, 'it waits');
      await locks('1 minute', { injury: 30 });
      assert.deepEqual(await injured(c, id, [f1]), {}, 'once');
      await c.query(`update sets set status = 'void' where id = $1`, [other]);
      assert.deepEqual(await injured(c, id, [f1]), { [f1]: 30 }, 'a cancelled match uses nothing up');
      const week = async (w: number) => (await ownedSpirits(c, ann, w)).spirits!.week!;
      assert.equal((await week(1)).more, true);
      assert.equal((await week((await one(c, 'select regular_weeks + playoff_rounds n from seasons where id = $1', [id])).n)).more, false);
      throw undo;
    }), (e: any) => { if (e !== undo) throw e; return true; });

    // Traded, it keeps its level, leaves Ann's plan and plays for Bob.
    const at = await clock(), t = await tx(pool, c => offerTrade(c, ann, { to: bob, gives: [mine.id], gets: [] }, at));
    await tx(pool, c => answerTrade(c, bob, t.id, 'accept', at));
    assert.deepEqual([await xp(ann), await xp(bob)], [undefined, mine.xp]);
    const after = await view(ann), theirs = await view(bob), holder = theirs.yours.fighters[0].id;
    assert.ok(!after.plan.traits.some((p: any) => p.main === mine.id));
    await refuses(save(ann, { week: after.season.week, version: after.plan.version, traits: [{ fighter: f1, main: mine.id }] }), 'not_yours');
    await save(bob, { week: theirs.season.week, version: theirs.plan.version, traits: [{ fighter: holder, main: mine.id, extras: [] }] });
    await jump();
    assert.ok(await xp(bob) > mine.xp, 'and earns more there');
  } finally { await L.close(); }
});
