// Admin editor (B.17): every edit is saved, reaches the next match the runner is given, leaves locked matches alone,
// is refused when Melee couldn't run it, and can be undone. Only admins can do any of it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, maybe, one, tx } from '../src/db.js';
import { rng } from '../src/domain/odds.js';
import { createPlayoffRound, teamChemistry } from '../src/services/matches.js';
import { lockedFighters } from '../src/services/fantasy.js';
import { applyWeekly } from '../src/services/votes.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const MINUTE = 60_000;

async function league() {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const open = () => buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  let app = open();
  const call = async (method: string, url: string, as: string | null, payload?: any, headers: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...headers }, payload });
    return { s: r.statusCode, b: r.body ? JSON.parse(r.body) : null };
  };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.ok(r.s < 300, `${a[0]} ${a[1]} -> ${r.s} ${JSON.stringify(r.b)}`); return r.b; };
  const token = { 'x-admin-token': 'adm' };
  const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, token);
  await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, token);
  await ok('GET', '/v1/me', 'boss');
  await ok('POST', '/admin/users/boss/admin', null, {}, token);
  const runner = await ok('POST', '/admin/runners', null, { name: 'r', gameId: 'melee', host: 'h', runtimeBuild: 'b', gameImageSha256: 's' }, token);
  const run = { authorization: `Bearer ${runner.token}` };
  const rand = rng(5);
  const edit = (method: string, url: string, b?: any) => ok(method, `/admin${url}`, 'boss', b);
  const refuse = async (method: string, url: string, b: any, code: string) => assert.equal((await call(method, `/admin${url}`, 'boss', b)).b.error, code, `${method} ${url} ${JSON.stringify(b)}`);
  const view = () => edit('GET', `/seasons/${season.id}/editor`);
  const lastChange = async () => (await edit('GET', `/seasons/${season.id}/changes`))[0];
  const tickAt = async (t: number | Date) => { now = new Date(t); await ok('POST', '/admin/tick', null, {}, token); };
  const set = (id: string) => one(db.pool, 'select * from sets where id = $1', [id]);
  const lockAt = async (id: string) => tickAt((await set(id)).scheduled_at.getTime() - MINUTE);
  /** Plays games of the runner's current job until the set ends, or only `games` of them. */
  const play = async (games = 9) => {
    const job = await ok('POST', '/runner/jobs/claim', null, {}, run);
    if (job.kind === 'idle') return job;
    const side = (t: string) => Object.values<any>(job.ports).filter(p => p.team === t).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
    for (let n = job.set.gamesPlayed.length + 1, done = false; games-- > 0 && !done; n++) {
      await ok('POST', `/runner/jobs/${job.job.id}/events`, null, { type: 'game_started' }, run);
      const g = mockGame(side('home'), side('away'), rand, {});
      done = (await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, run)).setComplete;
    }
    return job;
  };
  return { db, season, call, ok, edit, refuse, view, lastChange, tickAt, lockAt, play, set, run, token, setNow: (d: Date) => { now = d; }, at: () => now,
    restart: async () => { await app.close(); app = open(); }, close: async () => { await app.close(); await db.drop(); } };
}

test('fighters, teams and rules reach the next match and nothing already locked', { timeout: 120_000 }, async () => {
  const L = await league();
  const { db, season, edit, refuse, view } = L;
  try {
    // Only admins.
    const v = await view();
    const [f1] = v.fighters, [t1] = v.teams, [m1] = await many(db.pool, 'select id from sets order by scheduled_at');
    for (const [method, url] of [['GET', `/seasons/${season.id}/editor`], ['GET', `/seasons/${season.id}/changes`], ['PATCH', `/seasons/${season.id}/rules`], ['PATCH', `/fighters/${f1.id}`],
      ['POST', `/fighters/${f1.id}/swap`], ['PATCH', `/cpu-teams/${t1.id}`], ['POST', `/seasons/${season.id}/sets`], ['PATCH', `/sets/${m1.id}`], ['POST', `/sets/${m1.id}/void`],
      ['POST', `/sets/${m1.id}/replay`], ['POST', `/sets/${m1.id}/relock`], ['POST', '/changes/1/undo']] as const) {
      for (const who of [null, 'someone']) assert.equal((await L.call(method, `/admin${url}`, who, method === 'GET' ? undefined : { level: 1 })).b.error, 'admin_only', `${who} ${method} ${url}`);
    }

    // The first match of the season, edited before it locks.
    const sets = await many(db.pool, `select * from sets where season_id = $1 order by scheduled_at, id`, [season.id]);
    const first = sets[0], home = first.home_team_id, away = first.away_team_id;
    const on = (x: any, t: string) => x.fighters.filter((f: any) => f.teamId === t);
    const [h1, h2] = on(v, home), [a1] = on(v, away);
    const other = v.fighters.find((f: any) => ![home, away].includes(f.teamId));

    for (const level of [0, 12, 5.5, '7', null]) await refuse('PATCH', `/fighters/${h1.id}`, { level }, 'bad_level');
    await edit('PATCH', `/fighters/${h1.id}`, { level: 2 });
    await edit('PATCH', `/fighters/${h1.id}`, { characterId: other.characterId });
    await refuse('PATCH', `/fighters/${h1.id}`, { characterId: first.id }, 'bad_character');
    const traded = await view();
    assert.equal(traded.fighters.find((f: any) => f.id === h1.id).name, other.name);
    assert.equal(traded.fighters.find((f: any) => f.id === other.id).name, h1.name, 'the other fighter takes the old character');

    await refuse('POST', `/fighters/${h2.id}/swap`, { with: h1.id }, 'same_team');
    await refuse('POST', `/fighters/${h2.id}/swap`, {}, 'bad_fighter');
    await edit('POST', `/fighters/${h2.id}/swap`, { with: a1.id });
    const swapped = await view();
    for (const t of swapped.teams) assert.equal(on(swapped, t.id).length, 2);

    const pool = v.teams.find((t: any) => t.id === home).stageIds, newStages = [...pool.slice(0, 2), ...v.stages.map((s: any) => s.id).filter((s: string) => !pool.includes(s)).slice(0, 2)];
    for (const stageIds of [[], [pool[0], pool[0], pool[1], pool[2]], [...pool.slice(0, 3), first.id], 'x']) await refuse('PATCH', `/cpu-teams/${home}`, { stageIds }, 'bad_stages');
    await edit('PATCH', `/cpu-teams/${home}`, { stageIds: newStages });

    // Taking another team's item hands them the one it replaces.
    const mine = v.teams.find((t: any) => t.id === home).itemIds, theirs = v.teams.find((t: any) => t.id === away).itemIds;
    for (const itemIds of ['x', [mine[0], mine[0]], [mine[0], first.id]]) await refuse('PATCH', `/cpu-teams/${home}`, { itemIds }, 'bad_items');
    await edit('PATCH', `/cpu-teams/${home}`, { itemIds: [mine[0], theirs[1]] });
    assert.deepEqual((await view()).teams.find((t: any) => t.id === away).itemIds.sort(), [theirs[0], mine[1]].sort());

    for (const b of [{ stocks: 0 }, { stocks: 100 }, { timerMinutes: 0 }, { teamAttack: 'no' }, { itemFrequencyDefault: 'lots' }, { baseHandicap: 10 }, { homeHandicap: -1 }, { homeHandicap: 0.3 }, { bestOfRegular: 4 }, { bestOfPlayoff: 9 }]) {
      await refuse('PATCH', `/seasons/${season.id}/rules`, b, 'bad_rule');
    }
    await refuse('PATCH', `/seasons/${season.id}/rules`, { chemistry: { halfAtSets: 9, fullAtSets: 8 } }, 'bad_chemistry');
    await edit('PATCH', `/seasons/${season.id}/rules`, { stocks: 3, timerMinutes: 6, teamAttack: false, itemFrequencyDefault: 'high', baseHandicap: 4, homeHandicap: 0.75, bestOfRegular: 5 });

    const spare = v.teams.find((t: any) => t.divisionId !== v.teams.find((x: any) => x.id === home).divisionId);
    for (const [b, code] of [[{ name: ' ' }, 'bad_team_name'], [{ shortName: 'TOOLONG' }, 'bad_short_name'], [{ color: 'red' }, 'bad_color'], [{ logoUrl: 'http://x.y/z.png' }, 'bad_logo'],
      [{ logoUrl: 'javascript:alert(1)' }, 'bad_logo'], [{ name: spare.name.toUpperCase() }, 'team_name_taken'], [{ divisionId: first.id }, 'bad_division']] as const) await refuse('PATCH', `/cpu-teams/${home}`, b, code);
    await edit('PATCH', `/cpu-teams/${home}`, { name: 'Renamed', shortName: 'ren', color: '#123456', logoUrl: 'https://example.com/a.png' });

    // Saved: a fresh server still has it all.
    await L.restart();
    const kept = (await view()).teams.find((t: any) => t.id === home);
    assert.deepEqual([kept.name, kept.shortName, kept.color, kept.logoUrl, [...kept.stageIds].sort()], ['Renamed', 'REN', '#123456', 'https://example.com/a.png', [...newStages].sort()]);

    // The runner is given exactly the edited match.
    await L.lockAt(first.id);
    const job = await L.ok('POST', '/runner/jobs/claim', null, {}, L.run);
    assert.equal(job.set.id, first.id);
    assert.equal(job.set.bestOf, 5);
    assert.deepEqual(job.rules, { stocks: 3, timerMinutes: 6, teamAttack: false, itemFrequency: 'high' });
    const ports = Object.values<any>(job.ports), homePorts = ports.filter(p => p.team === 'home');
    assert.deepEqual(homePorts.map(p => p.fighterId).sort(), [h1.id, a1.id].sort());
    const p1 = ports.find(p => p.fighterId === h1.id);
    assert.deepEqual([p1.effectiveLevel, p1.character, p1.handicap], [2, other.slug, 4.75]);
    assert.equal(ports.find(p => p.fighterId === h2.id).handicap, 4);
    assert.deepEqual([...job.stagePoolByGame['1']].sort(), [...newStages].sort());
    assert.deepEqual(job.items.filter((i: any) => i.owner === 'home').map((i: any) => i.id).sort(), [mine[0], theirs[1]].sort());
    assert.ok(ports.every(p => p.chemistry === 'neutral'), 'no new-pair penalty before anyone has played');

    // A match the runner has taken keeps its settings, whatever is edited now.
    await refuse('POST', `/sets/${first.id}/relock`, {}, 'match_started');
    await refuse('PATCH', `/sets/${first.id}`, { scheduledAt: '2026-11-20T00:00:00Z' }, 'match_started');
    await L.play(1);
    await edit('PATCH', `/fighters/${h1.id}`, { level: 9 });
    await edit('PATCH', `/seasons/${season.id}/rules`, { stocks: 1, bestOfRegular: 3 });
    await edit('POST', `/fighters/${h1.id}/swap`, { with: other.id });
    await refuse('PATCH', `/fighters/${h1.id}`, { characterId: h1.characterId }, 'character_has_played');
    const same = await L.ok('POST', '/runner/jobs/claim', null, {}, L.run);
    assert.deepEqual([same.rules, same.set.bestOf], [job.rules, 5]);
    assert.deepEqual(Object.values<any>(same.ports).map(p => [p.fighterId, p.effectiveLevel, p.character]), ports.map(p => [p.fighterId, p.effectiveLevel, p.character]));
    await L.play();
    assert.equal((await L.set(first.id)).status, 'complete');

    // Moved after playing: still locked for fantasy this week, and the new pair starts with the penalty.
    assert.ok((await lockedFighters(db.pool, season.id, 1, L.at())).has(h1.id));
    const cfg = (await one(db.pool, 'select config from seasons where id = $1', [season.id])).config;
    assert.equal((await teamChemistry(db.pool, home, 1, cfg))[0]!.state, 'penalty');

    // Undo brings the old pair back with the match they played together.
    const changes = await edit('GET', `/seasons/${season.id}/changes`);
    const swap = changes.find((c: any) => c.action === 'fighter.swap'), level = changes.find((c: any) => c.action === 'fighter.level');
    assert.deepEqual([swap.by, level.before, level.after], ['boss', { level: 2 }, { level: 9 }]);
    await edit('POST', `/changes/${swap.id}/undo`);
    const back = await teamChemistry(db.pool, home, 1, { ...cfg, chemistry: { halfAtSets: 1, fullAtSets: 8, penaltySets: 4 } });
    assert.deepEqual([back.map(f => f.fighterId).sort(), back[0]!.state], [[h1.id, a1.id].sort(), 'half']);
    await refuse('POST', `/changes/${swap.id}/undo`, {}, 'already_undone');
    const older = changes.filter((c: any) => c.action === 'fighter.level')[1];
    await refuse('POST', `/changes/${older.id}/undo`, {}, 'changed_since');
    for (const c of changes.filter((c: any) => ['team.edit', 'team.items', 'team.stages', 'season.rules'].includes(c.action))) await edit('POST', `/changes/${c.id}/undo`);
    const undone = await view(), t = undone.teams.find((x: any) => x.id === home), t0 = v.teams.find((x: any) => x.id === home);
    assert.deepEqual([t.name, t.shortName, [...t.stageIds].sort(), [...t.itemIds].sort(), undone.rules], [t0.name, t0.shortName, [...pool].sort(), [...mine].sort(), v.rules]);
    assert.deepEqual(undone.teams.find((x: any) => x.id === away).itemIds.sort(), [...theirs].sort());

    // Saving without changing anything leaves no entry.
    const n = (await edit('GET', `/seasons/${season.id}/changes`)).length;
    await edit('PATCH', `/cpu-teams/${home}`, { name: t.name, stageIds: t.stageIds, itemIds: t.itemIds });
    assert.equal((await edit('GET', `/seasons/${season.id}/changes`)).length, n);

    // Divisions: teams can move until one would be left too small for the playoffs.
    const small = v.divisions.map((d: any) => ({ ...d, teams: v.teams.filter((x: any) => x.divisionId === d.id) })).sort((x: any, y: any) => x.teams.length - y.teams.length)[0];
    const dest = v.divisions.find((d: any) => d.conference !== small.conference);
    const results = [];
    for (const x of small.teams) results.push((await L.call('PATCH', `/admin/cpu-teams/${x.id}`, 'boss', { divisionId: dest.id })).b.error ?? 'ok');
    assert.equal(results[0], 'ok');
    assert.equal(results.at(-1), 'division_too_small');
    assert.equal((await L.ok('GET', `/v1/seasons/${season.id}/standings`, null)).length, 13);
  } finally { await L.close(); }
});

test('the schedule: move, change, add, cancel, replay and re-lock', { timeout: 120_000 }, async () => {
  const L = await league();
  const { db, season, edit, refuse } = L;
  try {
    const sets = await many(db.pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 order by s.scheduled_at, s.id`, [season.id]);
    const [a, b] = sets, teams = (await L.view()).teams.map((t: any) => t.id);
    const idle = teams.filter((t: string) => ![a.home_team_id, a.away_team_id].includes(t));

    // Moving to another week counts there. Each refusal leaves the match alone.
    const untouched = await L.set(a.id);
    const wk2 = new Date(a.scheduled_at.getTime() + 7 * 86400_000 + 5 * MINUTE).toISOString();
    for (const [change, code] of [[{ scheduledAt: '2026-11-01T00:00:00Z' }, 'time_too_soon'], [{ scheduledAt: 'soon' }, 'bad_time'], [{ scheduledAt: '2028-01-01T00:00:00Z' }, 'outside_season'],
      [{ scheduledAt: '2027-02-20T00:00:00Z' }, 'regular_weeks_only'], [{ homeTeamId: a.away_team_id }, 'bad_teams'], [{ awayTeamId: a.id }, 'bad_teams'],
      [{ scheduledAt: b.scheduled_at.toISOString(), homeTeamId: b.home_team_id }, 'team_busy']] as const) await refuse('PATCH', `/sets/${a.id}`, change, code);
    assert.deepEqual(await L.set(a.id), untouched);
    await edit('PATCH', `/sets/${a.id}`, { scheduledAt: wk2 });
    assert.equal((await one(db.pool, 'select w.week_number n from sets s join season_weeks w on w.id = s.week_id where s.id = $1', [a.id])).n, 2);
    await edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.equal((await L.set(a.id)).scheduled_at.getTime(), a.scheduled_at.getTime());

    // Changing teams returns open predictions and lets people pick again.
    const predict = (teamId: string, stake: number) => L.ok('POST', `/v1/sets/${a.id}/predictions`, 'fan', { teamId, stake });
    await predict(a.home_team_id, 100);
    await edit('PATCH', `/sets/${a.id}`, { homeTeamId: idle[0] });
    const bal = async () => (await one(db.pool, `select balance from prediction_balances b join users u on u.id = b.user_id where u.handle = 'fan'`)).balance;
    assert.equal(await bal(), 1000);
    await predict(idle[0], 50);

    // Votes opened before a change don't carry over.
    await L.tickAt(a.scheduled_at.getTime() - 10 * MINUTE);
    assert.equal((await L.set(a.id)).status, 'voting');
    await edit('PATCH', `/sets/${a.id}`, { scheduledAt: new Date(a.scheduled_at.getTime() + 2 * MINUTE).toISOString() });
    assert.equal((await L.set(a.id)).status, 'scheduled');
    assert.deepEqual((await many(db.pool, 'select distinct status from vote_windows where set_id = $1', [a.id])).map(r => r.status), ['cancelled']);

    // Locked but not started: re-lock picks up new settings, and moving it takes it off the runner's queue.
    await refuse('POST', `/sets/${a.id}/relock`, {}, 'not_locked');
    await L.lockAt(a.id);
    const [f] = (await L.view()).fighters.filter((x: any) => x.teamId === idle[0]);
    await edit('PATCH', `/fighters/${f.id}`, { level: 1 });
    await edit('PATCH', `/seasons/${season.id}/rules`, { stocks: 2, bestOfRegular: 5 });
    const locked = () => one(db.pool, 'select * from set_locked_settings where set_id = $1', [a.id]);
    assert.notEqual((await locked()).fighter_mods[f.id].level, 1);
    await edit('POST', `/sets/${a.id}/relock`);
    assert.deepEqual([(await locked()).fighter_mods[f.id].level, (await locked()).rules.stocks, (await L.set(a.id)).best_of], [1, 2, 5]);
    await edit('PATCH', `/sets/${a.id}`, { scheduledAt: new Date(a.scheduled_at.getTime() + 5 * MINUTE).toISOString() });
    assert.equal((await L.ok('POST', '/runner/jobs/claim', null, {}, L.run)).kind, 'idle');
    await L.lockAt(a.id);
    const job = await L.play(1);
    assert.deepEqual([job.set.id, job.rules.stocks], [a.id, 2]);

    // Cancelling a match that is being played stops it, and the runner moves on.
    await edit('POST', `/sets/${a.id}/void`);
    assert.equal((await L.call('POST', `/runner/jobs/${job.job.id}/games/2`, null, { stageId: job.stagePoolByGame[2][0], durationFrames: 1, endReason: 'stocks', lines: [], events: [] }, L.run)).b.error, 'set_not_running');
    await L.ok('POST', `/runner/jobs/${job.job.id}/fail`, null, { error: 'x' }, L.run);
    assert.equal((await one(db.pool, 'select status from runner_jobs where id = $1', [job.job.id])).status, 'cancelled', 'a cancelled match never goes back in the queue');
    assert.equal((await L.lastChange()).canUndo, false);
    await refuse('PATCH', `/sets/${a.id}`, { scheduledAt: wk2 }, 'match_cancelled');

    // Cancel and bring back a match nobody has played.
    const later = sets.find(s => s.week_number === 1 && s.scheduled_at > L.at() && s.id !== a.id && s.id !== b.id);
    await edit('POST', `/sets/${later.id}/void`);
    await edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    assert.equal((await L.set(later.id)).status, 'scheduled');

    // Replay: the first result stops counting and the new match does.
    await refuse('POST', `/sets/${later.id}/replay`, { scheduledAt: wk2 }, 'not_played_yet');
    await L.lockAt(later.id);
    while ((await L.play()).kind !== 'idle');
    const points = async (id: string) => (await one(db.pool, 'select count(*)::int n from fighter_set_points where set_id = $1', [id])).n;
    assert.equal(await points(later.id), 4);
    await refuse('POST', `/sets/${later.id}/replay`, { scheduledAt: wk2 }, 'same_week_only');
    const soon = new Date(L.at().getTime() + 7 * MINUTE).toISOString();
    const { setId } = await edit('POST', `/sets/${later.id}/replay`, { scheduledAt: soon });
    assert.deepEqual([await points(later.id), (await L.set(later.id)).status, (await one(db.pool, 'select count(*)::int n from match_games where set_id = $1', [later.id])).n > 0], [0, 'void', true]);
    const wins = async () => (await L.ok('GET', `/v1/seasons/${season.id}/standings`, null)).reduce((n: number, r: any) => n + r.wins, 0);
    const before = await wins();
    await L.lockAt(setId);
    while ((await L.play()).kind !== 'idle');
    assert.deepEqual([await wins(), await points(setId)], [before + 1, 4]);

    // Adding a match, then taking it back.
    const time = new Date(L.at().getTime() + 20 * MINUTE + 1000).toISOString();
    const added = await edit('POST', `/seasons/${season.id}/sets`, { homeTeamId: idle[1], awayTeamId: idle[2], scheduledAt: time });
    assert.equal((await L.ok('GET', `/v1/sets/${added.setId}`, null)).best_of, 5);
    await refuse('POST', `/seasons/${season.id}/sets`, { homeTeamId: idle[1], awayTeamId: idle[3], scheduledAt: time }, 'team_busy');
    await edit('POST', `/changes/${added.id}/undo`);
    assert.equal((await L.set(added.setId)).status, 'void');

    // An edit and a lock at the same moment: the match locks entirely before or entirely after the edit.
    const next = await one(db.pool, `select * from sets where season_id = $1 and status = 'scheduled' and scheduled_at > $2 order by scheduled_at limit 1`, [season.id, L.at()]);
    L.setNow(new Date(next.scheduled_at.getTime() - MINUTE));
    await Promise.all([L.ok('POST', '/admin/tick', null, {}, L.token), edit('PATCH', `/seasons/${season.id}/rules`, { stocks: 7, baseHandicap: 3 })]);
    const r = await one(db.pool, 'select rules, fighter_mods from set_locked_settings where set_id = $1', [next.id]);
    const handicap = Math.min(...Object.values<any>(r.fighter_mods).map(m => m.handicap));
    assert.ok((r.rules.stocks === 7 && handicap === 3) || (r.rules.stocks === 2 && handicap === 5), JSON.stringify(r));

    // A finished week can't be reopened here.
    await db.pool.query(`update season_weeks set finalized_at = now() where season_id = $1 and week_number = 1`, [season.id]);
    await refuse('POST', `/sets/${setId}/void`, {}, 'week_final');
  } finally { await L.close(); }
});

test('playoff matches and votes stay consistent with edited teams', { timeout: 120_000 }, async () => {
  const L = await league();
  const { db, season, edit, refuse, view } = L;
  try {
    // A blind swap vote for a fighter who has since been moved must not leave a team with three.
    const v = await view(), [x, y, z] = [v.teams[0], v.teams[1], v.teams[2]].map((t: any) => v.fighters.find((f: any) => f.teamId === t.id));
    await L.tickAt(new Date('2026-11-17T12:00:00Z'));
    for (const f of [x, y]) {
      const q = await one(db.pool, `select q.id from vote_questions q join vote_windows w on w.id = q.window_id where w.cpu_team_id = $1 and q.type = 'blind_swap_entry'`, [f.teamId]);
      await db.pool.query('update vote_questions set result = $2 where id = $1', [q.id, { value: { fighterId: f.id } }]);
    }
    await db.pool.query(`update vote_windows set status = 'closed' where cadence = 'weekly'`);
    await edit('POST', `/fighters/${x.id}/swap`, { with: z.id });
    await tx(db.pool, c => applyWeekly(c, season.id, 1));
    const sizes = await many(db.pool, 'select count(*)::int n from cpu_team_memberships where to_week is null group by cpu_team_id');
    assert.deepEqual(sizes.map(s => s.n), Array(13).fill(2));

    // Playoffs. Give every team a record, then change who plays whom in the first round.
    await db.pool.query(`update sets set status = 'complete', winner_team_id = home_team_id, home_games_won = 2 where season_id = $1`, [season.id]);
    await db.pool.query(`update season_weeks set finalized_at = now() where season_id = $1 and phase = 'regular'`, [season.id]);
    await tx(db.pool, c => createPlayoffRound(c, season.id, 1));
    const [p1, p2] = await many(db.pool, `select * from sets where kind = 'playoff' order by scheduled_at`);
    const seeded = new Set((await many(db.pool, 'select cpu_team_id id from playoff_bracket_slots where round = 0')).map(r => r.id));
    const out = v.teams.map((t: any) => t.id).find((t: string) => !seeded.has(t));
    await refuse('POST', `/sets/${p1.id}/void`, {}, 'playoff_needs_winner');
    await refuse('PATCH', `/sets/${p1.id}`, { awayTeamId: out }, 'not_in_bracket');
    await edit('PATCH', `/sets/${p1.id}`, { awayTeamId: p2.home_team_id });
    const [q1, q2] = [await L.set(p1.id), await L.set(p2.id)];
    assert.deepEqual([q1.home_team_id, q1.away_team_id, q2.home_team_id, q2.away_team_id], [p1.home_team_id, p2.home_team_id, p1.away_team_id, p2.away_team_id]);
    assert.equal((await one(db.pool, 'select cpu_team_id t from playoff_bracket_slots where set_id = $1', [p2.id])).t, p1.away_team_id);
    await refuse('PATCH', `/cpu-teams/${out}`, { divisionId: v.divisions.find((d: any) => d.id !== v.teams.find((t: any) => t.id === out).divisionId).id }, 'divisions_final');
    await edit('PATCH', `/seasons/${season.id}/rules`, { bestOfPlayoff: 7 });
    assert.equal((await L.set(p1.id)).best_of, 7);

    // Replaying a playoff match keeps it in the bracket.
    await L.lockAt(p1.id);
    await L.play();
    const { setId } = await edit('POST', `/sets/${p1.id}/replay`, { scheduledAt: new Date(L.at().getTime() + 8 * MINUTE).toISOString() });
    assert.ok(await maybe(db.pool, 'select 1 from playoff_bracket_slots where round = 1 and set_id = $1', [setId]));
    assert.equal(await maybe(db.pool, 'select 1 from playoff_bracket_slots where set_id = $1', [p1.id]), null);
  } finally { await L.close(); }
});

test('teams can have different numbers of items and home stages', { timeout: 120_000 }, async () => {
  const L = await league();
  const { db, edit, refuse, view } = L;
  try {
    const v = await view(), first = await one(db.pool, 'select * from sets order by scheduled_at, id limit 1');
    const [home, away] = [first.home_team_id, first.away_team_id].map(id => v.teams.find((t: any) => t.id === id)), other = v.teams.find((t: any) => t.id !== home.id && t.id !== away.id);
    const teamNow = async (id: string) => { const t = (await view()).teams.find((x: any) => x.id === id); return { items: [...t.itemIds].sort(), stages: [...t.stageIds].sort() }; };
    const sorted = (a: string[]) => [...a].sort();
    const free = v.items.map((i: any) => i.id).filter((i: string) => !v.teams.some((t: any) => t.itemIds.includes(i)));

    // Three more: one nobody had, and one each from two teams. The one given up goes to only one of them.
    const more = [home.itemIds[0], free[0], away.itemIds[0], other.itemIds[0]];
    await edit('PATCH', `/cpu-teams/${home.id}`, { itemIds: more });
    const change = await L.lastChange();
    assert.deepEqual((await teamNow(home.id)).items, sorted(more));
    assert.deepEqual(sorted([(await teamNow(away.id)).items.length, (await teamNow(other.id)).items.length] as any), [1, 2]);
    const all = (await view()).teams.flatMap((t: any) => t.itemIds);
    assert.equal(new Set(all).size, all.length, 'no item has two owners');

    // Undo returns each item to the team it came from, unless one has moved on since.
    const lost = (await teamNow(away.id)).items.length === 1 ? away : other;
    await edit('PATCH', `/cpu-teams/${lost.id}`, { itemIds: lost.itemIds });
    await refuse('POST', `/changes/${change.id}/undo`, {}, 'changed_since');
    await edit('POST', `/changes/${(await L.lastChange()).id}/undo`);
    await edit('POST', `/changes/${change.id}/undo`);
    for (const t of [home, away, other]) assert.deepEqual((await teamNow(t.id)).items, sorted(t.itemIds), t.name);

    // No items for one team, many for the other, one home stage, and seven for the visitors.
    const many7 = v.stages.slice(0, 7).map((s: any) => s.id);
    await edit('PATCH', `/cpu-teams/${home.id}`, { itemIds: free.slice(0, 6), stageIds: [home.stageIds[0]] });
    await edit('PATCH', `/cpu-teams/${away.id}`, { itemIds: [], stageIds: many7 });
    assert.deepEqual([(await teamNow(away.id)).items, (await teamNow(away.id)).stages], [[], sorted(many7)]);
    await L.tickAt(first.scheduled_at.getTime() - 10 * MINUTE); // opens the stage votes
    const questions = await many(db.pool, `select q.type, count(*)::int n from vote_questions q join vote_windows w on w.id = q.window_id join vote_options o on o.question_id = q.id where w.set_id = $1 group by 1 order by 1`, [first.id]);
    assert.deepEqual(questions.filter((q: any) => q.type !== 'item_frequency').map((q: any) => q.n), [1, 1]);
    await L.restart();
    await L.lockAt(first.id);
    const job = await L.play();
    assert.equal(job.set.id, first.id);
    assert.deepEqual(job.stagePoolByGame['1'], [home.stageIds[0]]);
    assert.deepEqual([sorted(job.items.map((i: any) => i.id)), [...new Set(job.items.map((i: any) => i.owner))]], [sorted(free.slice(0, 6)), ['home']]);
    assert.equal((await L.set(first.id)).status, 'complete');
  } finally { await L.close(); }
});
