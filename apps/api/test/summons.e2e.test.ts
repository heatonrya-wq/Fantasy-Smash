// Teams' own Pokémon and Assist Trophies, from the deal to the runner's job (docs/pokemon-assists-plan.md).

import test from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { seedCatalog } from '../src/seed/catalog.js';
import { SUMMONS as brawl } from '../src/seed/summons/brawl.js';
import { OPENED_BY, SUMMONS } from '../src/seed/summons/index.js';
import { SUMMONS as melee } from '../src/seed/summons/melee.js';
import { SUMMONS as remix } from '../src/seed/summons/smash-remix.js';
import { SUMMONS as smash4 } from '../src/seed/summons/smash4.js';
import { SUMMONS as ssb64 } from '../src/seed/summons/ssb64.js';
import { applyWeekly, closeWindow, openWeeklyWindows } from '../src/services/votes.js';
import { league } from './league.js';

type League = Awaited<ReturnType<typeof league>>;
const OUT = [...OPENED_BY.pokemon, ...OPENED_BY.assist, 'master-ball'];
const owned = (L: League, season: string) => many(L.db.pool, `select o.cpu_team_id team, i.id, i.slug, i.kind from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1 and o.to_week is null order by i.slug`, [season]);
const counts = (rows: any[], teams: string[]) => [...new Set(teams.map(t => rows.filter(r => r.team === t).length))];

// The site offers a game only once its battles are proven, so these tests bring their own lists.
const LISTS = { melee, ssb64, 'smash-remix': remix, brawl, smash4 };
const offer = (lists: Partial<typeof LISTS>) => { for (const game of Object.keys(SUMMONS)) delete SUMMONS[game]; Object.assign(SUMMONS, lists); };

test('a game without a list has none of it, and adding its list is enough', async () => {
  offer({});
  const L = await league();
  try {
    const made = async (name: string) => { const { id } = await L.edit('POST', '/seasons/new', { name, gameId: 'melee', test: true }); return { id, config: (await one(L.db.pool, 'select config from seasons where id = $1', [id])).config, have: await owned(L, id) }; };
    const old = await made('Before');
    assert.ok(!('summons' in old.config));
    assert.ok(old.have.every(o => o.kind === 'item'));
    assert.equal((await L.edit('GET', `/seasons/${old.id}/tools`)).summons, null);
    await L.refuse('PATCH', `/seasons/${old.id}/summons`, { pokemon: { on: true } }, 'no_summons');
    assert.equal((await one(L.db.pool, `select count(*)::int n from items where kind <> 'item'`)).n, 0);

    offer({ melee });
    await seedCatalog(L.db.pool);
    await seedCatalog(L.db.pool);
    assert.equal((await one(L.db.pool, `select count(*)::int n from items where kind <> 'item'`)).n, melee.length);
    assert.deepEqual(await owned(L, old.id), old.have, 'a season already made stays as it was');
    assert.equal((await made('After')).config.summons.pokemon.on, true);
  } finally { await L.close(); }
});

test('every game with a list deals each team its own, none twice, and the balls belong to nobody', async () => {
  offer(LISTS);
  const L = await league();
  try {
    for (const [gameId, list] of Object.entries(SUMMONS)) {
      const rows = await many(L.db.pool, `select internal_id, kind, slug, name from items where game_id = $1 and kind <> 'item'`, [gameId]);
      assert.deepEqual(rows.map(r => [r.internal_id, r.kind, r.slug, r.name]).sort((a, b) => a[2].localeCompare(b[2])), [...list].sort((a, b) => a[2].localeCompare(b[2])), gameId);
      assert.ok(list.every(s => s[2].startsWith(`${s[1]}-`)), gameId);

      const { id } = await L.edit('POST', '/seasons/new', { name: `Own ${gameId}`, gameId, test: true });
      const teams = (await many(L.db.pool, 'select id from cpu_teams where season_id = $1', [id])).map(t => t.id), have = await owned(L, id);
      const { config } = await one(L.db.pool, 'select config from seasons where id = $1', [id]), { summons } = await L.edit('GET', `/seasons/${id}/tools`);
      assert.equal(new Set(have.map(o => o.id)).size, have.length, `${gameId}: nothing twice`);
      for (const kind of ['pokemon', 'assist'] as const) {
        const all = list.filter(s => s[1] === kind).length, each = Math.min(2, Math.floor(all / teams.length));
        assert.deepEqual(counts(have.filter(o => o.kind === kind), teams), [each], `${gameId} ${kind}`);
        if (all) assert.deepEqual(config.summons[kind], { on: true, each, leftOut: [] });
        assert.equal(summons.kinds.find((k: any) => k.kind === kind)?.list.length ?? 0, all);
      }
      assert.deepEqual(counts(have.filter(o => o.kind === 'item'), teams), [2], `${gameId} items`);
      assert.ok(!have.some(o => OUT.includes(o.slug)), `${gameId}: balls belong to nobody`);
    }
    const melee = await L.ok('GET', '/v1/games/melee/items', null);
    assert.ok(!melee.some((i: any) => /^(pokemon|assist)-/.test(i.slug)), 'the item list has only items');
  } finally { await L.close(); }
});

test('a season without them works as before', async () => {
  offer(LISTS);
  const L = await league();
  try {
    const have = await owned(L, L.season.id);
    assert.equal(have.length, 26);
    assert.ok(have.every(o => o.kind === 'item'));
    assert.equal((await one(L.db.pool, 'select config from seasons where id = $1', [L.season.id])).config.summons, undefined);
    const set = await one(L.db.pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [L.season.id]);
    await L.lockAt(set.id);
    const locked = await one(L.db.pool, 'select * from set_locked_settings where set_id = $1', [set.id]);
    assert.deepEqual(locked.summons, []);
    assert.deepEqual([...locked.item_ids].sort(), have.filter(o => [set.home_team_id, set.away_team_id].includes(o.team)).map(o => o.id).sort());
    assert.ok(!('summons' in await L.play(0)));
    assert.deepEqual((await L.ok('GET', `/v1/sets/${set.id}`, null)).summons, []);
    const board = await L.ok('GET', `/v1/cpu-teams/${set.home_team_id}/item-votes`, 'boss');
    assert.ok(board.items.every((i: any) => i.kind === 'item'));
    assert.ok(board.items.some((i: any) => /Pok/.test(i.name)), 'the Poké Ball is an ordinary item');
  } finally { await L.close(); }
});

test('an admin turns them on, moves them, deals again and leaves some out until the first match locks', async () => {
  offer(LISTS);
  const L = await league(), pool = L.db.pool, S = L.season.id;
  try {
    const teams = (await many(pool, 'select id from cpu_teams where season_id = $1 order by name', [S])).map(t => t.id as string);
    const before = await owned(L, S), mons = async () => (await owned(L, S)).filter(o => o.kind === 'pokemon');
    await L.refuse('PATCH', `/seasons/${S}/summons`, { pokemon: { on: true, each: 99 } }, 'too_few_summons');
    for (const bad of [{ berries: {} }, { pokemon: { on: 'yes' } }, { pokemon: { on: true, each: 0 } }, { pokemon: { on: true, leftOut: ['pokemon-nobody'] } }]) await L.refuse('PATCH', `/seasons/${S}/summons`, bad, 'bad_summons');
    assert.equal((await L.call('PATCH', `/admin/seasons/${S}/summons`, 'pal', { pokemon: { on: true } })).b.error, 'admin_only');

    // Turned on: two each, and whoever had the Poké Ball has another item.
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { on: true } });
    let now = await owned(L, S);
    assert.deepEqual(counts(now.filter(o => o.kind === 'pokemon'), teams), [2]);
    assert.deepEqual(counts(now.filter(o => o.kind === 'item'), teams), [2]);
    assert.ok(!now.some(o => OUT.includes(o.slug)));
    // Undo puts everything back as it was, and it can be turned on again.
    await L.edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.deepEqual(await owned(L, S), before);
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { on: true } });

    // One team takes another's and gives the one it dropped.
    const [a, b] = teams as [string, string], of = (rows: any[], t: string) => rows.filter(o => o.team === t).map(o => o.id as string);
    let have = await mons();
    const [a1, a2] = of(have, a), [b1, b2] = of(have, b), free = (await L.edit('GET', `/seasons/${S}/tools`)).summons.kinds[0].list.map((s: any) => s.id).filter((i: string) => !have.some(h => h.id === i));
    await L.edit('PATCH', `/cpu-teams/${a}`, { summonIds: [b1, a2] });
    have = await mons();
    assert.deepEqual([of(have, a).sort(), of(have, b).sort()], [[b1, a2].sort(), [a1, b2].sort()]);
    assert.deepEqual((await L.view()).teams.find((t: any) => t.id === a).summonIds.sort(), [b1, a2].sort());
    await L.edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.deepEqual(of(await mons(), a).sort(), [a1, a2].sort());
    // To waivers, but never the last one. An item is not a Pokémon.
    await L.edit('PATCH', `/cpu-teams/${a}`, { summonIds: [a1] });
    assert.ok(!(await mons()).some(o => o.id === a2));
    await L.refuse('PATCH', `/cpu-teams/${a}`, { summonIds: [] }, 'team_needs_summon');
    await L.refuse('PATCH', `/cpu-teams/${a}`, { summonIds: [a1, a1] }, 'bad_items');
    await L.refuse('PATCH', `/cpu-teams/${a}`, { summonIds: [a1, (await owned(L, S)).find(o => o.kind === 'item')!.id] }, 'bad_items');
    await L.refuse('PATCH', `/cpu-teams/${a}`, { itemIds: [a1] }, 'bad_items');
    await L.edit('PATCH', `/cpu-teams/${a}`, { summonIds: [a1, free[0]] });
    // The all-teams page moves them too.
    await L.edit('PATCH', `/seasons/${S}/teams`, { owners: { [a1!]: b, [b1!]: a } });
    have = await mons();
    assert.ok(of(have, a).includes(b1!) && of(have, b).includes(a1!));

    // Leaving one out replaces only that one. Dealing again and a new number deal them all.
    const gone = have.find(o => o.team === b)!, was = have;
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { leftOut: [gone.slug] } });
    have = await mons();
    assert.ok(!have.some(o => o.slug === gone.slug));
    assert.deepEqual(counts(have, teams), [2]);
    assert.equal(have.filter(o => !was.some(w => w.id === o.id && w.team === o.team)).length, 1);
    await L.refuse('PATCH', `/cpu-teams/${a}`, { summonIds: [gone.id] }, 'bad_items');
    await L.edit('PATCH', `/seasons/${S}/summons`, { redeal: true });
    assert.notDeepEqual(await mons(), have);
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { each: 1 } });
    assert.deepEqual(counts(await mons(), teams), [1]);

    // A copy and a preset keep who has what.
    const copy = await L.edit('POST', '/seasons/new', { name: 'Copy', fromSeason: S, test: true });
    const names = (id: string) => many(pool, `select t.name, i.slug from item_ownerships o join items i on i.id = o.item_id join cpu_teams t on t.id = o.cpu_team_id where o.season_id = $1 and o.to_week is null and i.kind = 'pokemon' order by 1, 2`, [id]);
    assert.deepEqual(await names(copy.id), await names(S));

    // One match with its own picks, then the lock: the season's settings are final, but moves still work.
    const set = await one(pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [S]), all = (await L.edit('GET', `/seasons/${S}/tools`)).summons.kinds[0].list.filter((s: any) => s.slug !== gone.slug);
    const picks = { home: [all[0].id, all[1].id].sort(), away: [all[2].id] };
    for (const bad of [{ pokemon: { home: [], away: [all[0].id] } }, { pokemon: { home: [all[0].id], away: [all[0].id] } }, { assist: picks }]) await L.refuse('PATCH', `/sets/${set.id}`, { overrides: { summons: bad } }, 'bad_match_summons');
    await L.edit('PATCH', `/sets/${set.id}`, { overrides: { summons: { pokemon: picks } } });
    const shown = await L.ok('GET', `/v1/sets/${set.id}`, null);
    assert.deepEqual(shown.summons.filter((s: any) => s.owner === 'home').map((s: any) => s.id).sort(), picks.home);
    await L.lockAt(set.id);
    await L.refuse('PATCH', `/seasons/${S}/summons`, { redeal: true }, 'season_has_started');
    await L.refuse('PATCH', `/seasons/${S}/summons`, { pokemon: { on: false } }, 'season_has_started');
    assert.equal((await L.edit('GET', `/seasons/${S}/tools`)).summons.locked, true);
    const job = await L.play(0);
    assert.deepEqual(job.summons.filter((s: any) => s.owner === 'home').map((s: any) => s.slug).sort(), [all[0].slug, all[1].slug].sort());
    assert.deepEqual(job.summons.filter((s: any) => s.owner === 'away').map((s: any) => s.slug), [all[2].slug]);
    have = await mons();
    await L.edit('PATCH', `/seasons/${S}/teams`, { owners: { [of(have, a)[0]!]: b, [of(have, b)[0]!]: a } });
  } finally { await L.close(); }
});

test('the lock and the runner’s job name each team’s own, and the rest as nobody’s', async () => {
  offer(LISTS);
  const L = await league(), pool = L.db.pool, S = L.season.id;
  try {
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { on: true } });
    const set = await one(pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [S]), have = (await owned(L, S)).filter(o => o.kind === 'pokemon');
    const of = (team: string) => have.filter(o => o.team === team).map(o => o.slug).sort();
    await L.lockAt(set.id);
    const job = await L.play(0), side = (owner: string | null) => job.summons.filter((s: any) => s.owner === owner).map((s: any) => s.slug).sort();
    assert.deepEqual([side('home'), side('away')], [of(set.home_team_id), of(set.away_team_id)]);
    // Everything nobody in the league has, and nothing of the other teams'.
    assert.deepEqual(side(null), melee.map(s => s[2]).filter(s => !have.some(o => o.slug === s)).sort());
    const listed = new Map(melee.map(s => [s[2], s]));
    for (const s of job.summons) {
      assert.deepEqual(Object.keys(s).sort(), ['internal_id', 'kind', 'name', 'owner', 'slug']);
      assert.deepEqual([s.internal_id, s.kind, s.slug, s.name], listed.get(s.slug));
    }
    // The ball is on, belongs to nobody, and is on top of the teams' four items.
    const items = await many(pool, 'select i.slug, l.item_owners ->> i.id::text owner from set_locked_settings l join items i on l.item_ids ? i.id::text where l.set_id = $1', [set.id]);
    assert.equal(items.length, 5);
    assert.deepEqual(items.filter(i => OUT.includes(i.slug)).map(i => i.owner), [null]);
    // The live page and the match page show both teams' own.
    const names = (team: string) => have.filter(o => o.team === team).map(o => listed.get(o.slug)![3]).sort();
    const live = await L.ok('GET', '/v1/live', null), page = await L.ok('GET', `/v1/sets/${set.id}`, null);
    assert.deepEqual(live.home.summons.map((s: any) => s.name).sort(), names(set.home_team_id));
    assert.deepEqual(page.summons.filter((s: any) => s.owner === 'away').map((s: any) => s.name).sort(), names(set.away_team_id));
    assert.deepEqual((await L.ok('GET', `/v1/cpu-teams/${set.home_team_id}`, null)).summons.map((s: any) => s.name).sort(), names(set.home_team_id));
  } finally { await L.close(); }
});

test('weekly votes swap a Pokémon for a Pokémon, with another team or from waivers', async () => {
  offer(LISTS);
  const L = await league(), pool = L.db.pool, S = L.season.id;
  try {
    await L.edit('PATCH', `/seasons/${S}/summons`, { pokemon: { on: true } });
    const week = await one(pool, 'select * from season_weeks where season_id = $1 and week_number = 1', [S]);
    L.setNow(new Date(+week.starts_at + 3_600_000));
    const windows = await openWeeklyWindows(pool, S, 1, L.at(), week.ends_at), [a, b, c] = windows.map(w => w.cpu_team_id as string) as [string, string, string];
    for (const [who, team] of [['ann', a], ['ben', b], ['cat', c]] as const) {
      const u = await one(pool, 'insert into users (auth_subject, handle, display_name, email_verified) values ($1,$1,$1,true) returning id', [who]);
      await pool.query('insert into vote_eligibility values ($1,$2,$3)', [windows.find(w => w.cpu_team_id === team)!.id, u.id, 1]);
    }
    const path = (t: string) => `/v1/cpu-teams/${t}/item-votes`, board = (t: string, who: string) => L.ok('GET', path(t), who);
    const { items } = await board(a, 'ann'), of = (team: string | null, kind = 'pokemon') => items.filter((i: any) => i.owner === team && i.kind === kind).map((i: any) => i.id as string);
    assert.ok(!items.some((i: any) => /Poké Ball/.test(i.name)), 'nobody can claim the ball itself');
    const yes = async (team: string, who: string, id: string) => {
      const q = (await board(team, who)).questions.find((v: any) => v.id === id);
      await L.ok('PUT', `/v1/vote-questions/${id}/ballot`, who, { optionId: q.options[1].id });
    };
    for (const [give, get] of [[of(a)[0], of(b, 'item')[0]], [of(a, 'item')[0], of(null)[0]]]) assert.equal((await L.call('POST', path(a), 'ann', { give, get })).b.error, 'different_kind');
    const trade = await L.ok('POST', path(a), 'ann', { give: of(a)[0], get: of(b)[0] });
    await yes(a, 'ann', trade.questionId);
    await yes(b, 'ben', (await board(b, 'ben')).questions[0].id);
    const claim = await L.ok('POST', path(c), 'cat', { give: of(c)[0], get: of(null)[0] });
    await yes(c, 'cat', claim.questionId);
    L.setNow(week.ends_at);
    for (const w of windows) await closeWindow(pool, w.id, () => 0.5);
    await tx(pool, client => applyWeekly(client, S, 1));
    const after = new Map((await owned(L, S)).map(o => [o.id, o.team]));
    assert.deepEqual([of(a)[0]!, of(b)[0]!, of(null)[0]!, of(c)[0]!].map(i => after.get(i)), [b, a, c, undefined]);
    assert.equal((await owned(L, S)).filter(o => o.kind === 'pokemon').length, 26);
  } finally { await L.close(); }
});
