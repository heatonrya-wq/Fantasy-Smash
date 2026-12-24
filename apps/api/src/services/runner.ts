// Runner API support: registration, job queue, settings hand-off, event log, crash-safe resume.

import { createHash, randomBytes } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { gameHandicap, hostOf, ingestGame, mapParsed, playsAllGames, portAssignment, type IngestEvent, type IngestLine } from './matches.js';
import { parseReplay } from '../parser/slp.js';
import * as pcs from './matchPcs.js';
import { record, type Editor } from './admin.js';
import { startsAt } from './show.js';
import { forMatch, IN_GAME, NEGATIVES } from '../domain/spirits.js';
import { seasonItems } from './spirits.js';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export async function registerRunner(db: Db, input: { name: string; gameId: string; host: string; runtimeBuild: string; gameImageSha256: string }) {
  const token = randomBytes(24).toString('base64url');
  const r = await one(db, `insert into runners (name, game_id, host, runtime_build, game_image_sha256, status, api_token_hash) values ($1,$2,$3,$4,$5,'offline',$6) returning id, name`,
    [input.name, input.gameId, input.host, input.runtimeBuild, input.gameImageSha256, hash(token)]);
  return { ...r, token };
}

export async function connectRunner(db: Db, input: unknown = 'command-center', by?: Editor) {
  const name = typeof input === 'string' ? input.trim() : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name)) throw new HttpError(400,'bad_pc_name');
  await pcs.lock(db);
  const existing = await maybe(db,'select * from runners where name=$1',[name]);
  if (existing && (existing.pc_priority == null || existing.pc_until > (by?.now ?? new Date())))
    throw new HttpError(409,'pc_in_use');
  const token = randomBytes(24).toString('base64url');
  const r = await one(db, `insert into runners (name,game_id,host,runtime_build,game_image_sha256,status,api_token_hash,pc_priority)
    values ($1,'melee','pc','','','offline',$2,(select least(999,coalesce(max(pc_priority),0)+1) from runners))
    on conflict (name) do update set api_token_hash=excluded.api_token_hash returning id,name`, [name,hash(token)]);
  if (by) await record(db,by,null,'pc.pair','runner',r.id,{}, {name});
  return { ...r, token };
}

const STALE_SECONDS = 120;

/** For admins: is the PC there, what is it playing, what is waiting, and what went wrong this week. */
export async function runnerView(db: Db, now: Date) {
  const computers = await pcs.list(db,now);
  const r = await maybe(db, `select id,status,last_heartbeat_at from runners where pc_priority is not null order by pc_active desc,pc_priority,name limit 1`);
  const teams = `h.name home, a.name away, s.kind, s.scheduled_at from runner_jobs j join sets s on s.id = j.set_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id`;
  const seen = r?.last_heartbeat_at && now.getTime() - r.last_heartbeat_at.getTime() < STALE_SECONDS * 1000;
  return {
    computers, status: !r ? 'none' : seen ? r.status : 'offline', lastSeen: r?.last_heartbeat_at ?? null,
    playing: await maybe(db, `select s.id set_id, s.home_games_won home_games, s.away_games_won away_games, ${teams} where j.status in ('claimed','running') order by j.claimed_at desc limit 1`),
    waiting: await many(db, `select s.id set_id, case when j.error like 'The match PC needs%' then j.error end why, ${teams} where j.status = 'queued' order by s.scheduled_at limit 20`),
    problems: await many(db, `select e.at, e.type, e.data->>'error' error, (e.data->>'game')::int game, s.id set_id, ${teams} join runner_events e on e.job_id = j.id
      where e.type in ('game_failed','wrong_settings','crashed') and e.at > $1 order by e.at desc limit 20`, [new Date(now.getTime() - 7 * 86_400_000)]),
  };
}

export async function authRunner(db: Db, token: string | undefined) {
  if (!token) throw new HttpError(401, 'runner_token_required');
  const r = await maybe(db, 'select * from runners where api_token_hash = $1', [hash(token)]);
  if (!r) throw new HttpError(401, 'bad_runner_token');
  return r;
}

export async function heartbeat(db: Db, runnerId: string, status: string, now: Date) {
  await db.query('update runners set status = $2, last_heartbeat_at = $3 where id = $1', [runnerId, status, now]);
  await db.query(`update runner_jobs set heartbeat_at = $2 where runner_id = $1 and status in ('claimed','running')`, [runnerId, now]);
}

export async function queueSetJob(db: Db, setId: string) {
  const existing = await maybe(db, `select id from runner_jobs where set_id = $1 and status in ('queued','claimed','running')`, [setId]);
  if (existing) return existing;
  return one(db, `insert into runner_jobs (kind, set_id, status) values ('league_set',$1,'queued') returning *`, [setId]);
}

/** Claim the next job. A job this runner already holds (after a crash) comes back first, with games already played. */
/** Claim the next job. `games` lists the games this PC can play (Melee, Smash 64, Smash Remix); it is only offered those.
 *  `traits` lists the negative traits its mod can give: a match with another one waits for a PC that can, instead of being played without it.
 *  A PC that lists none at all (null) has an app from when a fighter had 3 extra traits at most, so a match with more waits as well. */
export async function claim(db: Db, runner: any, now: Date, rehearsalSet: string | null = null, games: string[] | null = null, traits: number[] | null = null) {
  if (!rehearsalSet && !await pcs.canClaim(db,runner,now)) {
    const practice = await maybe(db,`select * from runner_jobs where runner_id=$1 and kind='exhibition' and status in ('claimed','running') limit 1`,[runner.id]);
    if (!practice) return {kind:'idle' as const};
    return {kind:practice.kind,job:practice,...await jobSettings(db,practice.set_id)};
  }
  let job = await maybe(db, `select j.* from runner_jobs j left join sets s on s.id=j.set_id left join seasons se on se.id=s.season_id
    where j.runner_id = $1 and j.status in ('claimed','running') and
    (case when $2::uuid is null then se.test_now is null else s.id=$2 and se.test_now is not null end)
    order by j.claimed_at limit 1`, [runner.id,rehearsalSet]);
  if (!job) {
    job = await maybe(db, `update runner_jobs set runner_id = $1, status = 'claimed', claimed_at = $2, heartbeat_at = $2, attempts = attempts + 1
      where id = (select j.id from runner_jobs j left join sets s on s.id = j.set_id left join seasons se on se.id = s.season_id where j.status = 'queued' and j.kind <> 'exhibition' and se.paused_at is null and (case when $3::uuid is null then se.test_now is null else s.id=$3 and se.test_now is not null end)
        and ($4::text[] is null or se.game_id = any($4))
        and not exists (select 1 from set_locked_settings l, jsonb_each(l.spirits) held, jsonb_array_elements_text(held.value->'supports') extra where l.set_id = j.set_id and extra::int = any($5))
        and ($6::int is null or not exists (select 1 from set_locked_settings l, jsonb_each(l.spirits) held where l.set_id = j.set_id and jsonb_array_length(held.value->'supports') > $6))
        order by (j.kind = 'league_set') desc, s.scheduled_at nulls last limit 1 for update of j skip locked) returning *`, [runner.id, now,rehearsalSet,games,IN_GAME.filter(id => !traits?.includes(id)), traits ? null : OLD_APP]);
  }
  if (!rehearsalSet) await sayWhy(db, traits);
  if (!job) return { kind: 'idle' as const };
  await db.query(`update runners set status = 'busy', last_heartbeat_at = $2 where id = $1`, [runner.id, now]);
  return { kind: job.kind, job, ...(job.set_id ? await jobSettings(db, job.set_id) : {}) };
}

const OLD_APP = 3;
/** Tells admins why a match waits: its traits are none this PC's mod can give, or more than its app can. */
async function sayWhy(db: Db, traits: number[] | null) {
  const unknown = IN_GAME.filter(id => !traits?.includes(id));
  const waiting = await many(db, `select j.id, j.error, array(select distinct extra::int from jsonb_each(l.spirits) h, jsonb_array_elements_text(h.value->'supports') extra where extra::int = any($1) order by 1) held,
      exists (select 1 from jsonb_each(l.spirits) h where jsonb_array_length(h.value->'supports') > $2) many
    from runner_jobs j join sets s on s.id = j.set_id join seasons se on se.id = s.season_id and se.test_now is null join set_locked_settings l on l.set_id = j.set_id where j.status = 'queued'`, [unknown, traits ? null : OLD_APP]);
  for (const j of waiting) {
    if (!j.held.length && !j.many) continue;
    const why = `The match PC needs a newer app for ${[...j.held.map((id: number) => NEGATIVES.get(id)!.trait), ...(j.many ? [`more than ${OLD_APP} extra traits`] : [])].join(', ')}`.slice(0, 300);
    if (j.error !== why) await db.query('update runner_jobs set error = $2 where id = $1', [j.id, why]);
  }
}

export async function jobSettings(db: Db, setId: string) {
  const s = await one(db, `select s.id, s.season_id, s.best_of, s.home_games_won, s.away_games_won, s.kind, s.scheduled_at, se.config, se.game_id from sets s join seasons se on se.id = s.season_id where s.id = $1`, [setId]);
  const ls = await one(db, 'select * from set_locked_settings where set_id = $1', [setId]);
  const fighters: any[] = ls.characters ? Object.entries<any>(ls.characters).map(([id, c]) => ({ id, slug: c.slug, internal_id: c.internalId })) : await many(db, `select f.id, c.slug, c.internal_id from fighters f join characters c on c.id = f.character_id where f.id = any($1)`,
    [[...ls.home_fighters, ...ls.away_fighters]]);
  const stages = await many(db, `select id, slug, internal_id from stages where id = any($1)`, [Object.values(ls.stage_pool.games).flat()]);
  const songs = new Map((await many(db, 'select id, internal_id, name from stage_songs where id = any($1)', [Object.values<any>(ls.songs).flatMap(x => Object.values(x))]))
    .map(x => [x.id, { id: x.id as string, internalId: x.internal_id as string, name: x.name as string }]));
  const items = await many(db, `select id, slug, internal_id from items where id = any($1)`, [ls.item_ids]);
  const summons = new Map((await many(db, 'select id, kind, internal_id, slug, name from items where id = any($1)', [ls.summons.map((s: any) => s.id)])).map(({ id, ...i }) => [id, i]));
  const played = await many(db, 'select game_number from match_games where set_id = $1 order by game_number', [setId]);
  const ports = await portAssignment(db, setId, played.length + 1); // the next game's lineup
  const host = hostOf(s.kind, played.length + 1); // of the next game
  const rules = ls.rules ?? s.config; // sets locked before rules were copied use the season's
  return {
    game: s.game_id as string, // which emulator plays it
    set: { id: s.id, kind: s.kind, scheduledAt: s.scheduled_at, startsAt: await startsAt(db, s as any), bestOf: s.best_of, score: [s.home_games_won, s.away_games_won], gamesPlayed: played.map(p => p.game_number),
      playAll: playsAllGames(s.kind, ls.home_fighters, ls.away_fighters, ls.lineup) },
    rules: { stocks: rules.stocks, timerMinutes: rules.timerMinutes, teamAttack: rules.teamAttack, itemFrequency: ls.item_frequency },
    ports: Object.fromEntries(Object.entries(ports).map(([port, f]) => {
      const fi = fighters.find(x => x.id === f)!;
      const team = ls.home_fighters.includes(f) ? 'home' : 'away';
      const mods = ls.fighter_mods[f], spirit = ls.spirits[f], { supports, ...given } = forMatch(spirit ?? { supports: [] }, rules.stocks);
      return [port, { fighterId: f, character: fi.slug, characterInternalId: fi.internal_id, team, ...mods, ...(spirit ? { ...given, spirit: { id: spirit.id, level: spirit.level, supports } } : {}),
        ...(mods.injury || mods.age ? { startPercent: (given.startPercent ?? 0) + (mods.injury ?? 0) + (mods.age ?? 0) } : {}),
        handicap: gameHandicap(mods.handicap, team === host, ls.home_handicap) }];
    })),
    stagePoolByGame: ls.stage_pool.games,
    songsByGame: Object.fromEntries(Object.entries<any>(ls.songs).map(([g, by]) => [g, Object.fromEntries(Object.entries<string>(by).map(([stage, id]) => [stage, songs.get(id)!]))])) as Record<string, Record<string, { id: string; internalId: string; name: string }>>,
    stages, items: items.map(i => ({ ...i, owner: ls.item_owners[i.id] ?? null })),
    // What comes out of Poké Balls and Assist Trophies, by team. Nobody's are for when a team's own can't appear. Left out in a season without them.
    ...(ls.summons.length ? { summons: ls.summons.map((s: any) => ({ ...summons.get(s.id)!, owner: s.owner })) } : {}),
    // A spirit may bring any item on the season's list, also one neither team has in this match.
    ...(Object.keys(ls.spirits).length ? { seasonItems: [...await seasonItems(db, s.game_id, s.config)] } : {}), rngDelayFrames: ls.rng_delay_frames,
  };
}

export async function logEvent(db: Db, runner: any, jobId: string, type: string, data: object, now: Date) {
  const job = await one(db, 'select * from runner_jobs where id = $1 for update', [jobId]);
  if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
  if (runner.pc_priority != null && job.kind === 'league_set' && !await testJob(db,jobId) && !await pcs.owns(db,runner,now))
    throw new HttpError(403,'not_active_pc');
  if (type === 'game_started' && await testJob(db,jobId)) {
    const at = await gameClock(db,jobId,now);
    const { game, stageId } = data as { game:number; stageId:string };
    await db.query('update seasons set test_game=$2 where id=(select season_id from sets where id=$1) and test_now is not null',
      [job.set_id,{ setId:job.set_id, game, stageId, startedAt:at }]);
  }
  if (type === 'game_started' && job.status === 'claimed') await db.query(`update runner_jobs set status = 'running' where id = $1`, [jobId]);
  if (type === 'game_started' && job.set_id) await db.query(`update sets set status = 'live' where id = $1 and status = 'locked'`, [job.set_id]);
  await db.query('insert into runner_events (job_id, at, type, data) values ($1,$2,$3,$4)', [jobId, now, type, data]);
}

export async function completeGameFromReplay(db: Db, runner: any, jobId: string, gameNumber: number, stageId: string, replay: Buffer, now: Date, songId?: string) {
  const job = await one(db, 'select * from runner_jobs where id = $1 for update', [jobId]);
  if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
  if (runner.pc_priority != null && job.kind === 'league_set' && !await testJob(db,jobId) && !await pcs.owns(db,runner,now))
    throw new HttpError(403,'not_active_pc');
  const parsed = parseReplay(replay);
  // A recording without the game's own ending was cut off, for example by closing its window. Whoever was ahead has not won.
  if (['no_contest', 'unknown'].includes(parsed.endReason) || parsed.winnerTeam === null) throw new HttpError(422, 'no_result', 'the game was not played to its end; replay the game');
  const { lines, events } = mapParsed(parsed, await portAssignment(db, job.set_id, gameNumber));
  const gameEnd = await gameClock(db,jobId,now,parsed.durationFrames);
  const sha = createHash('sha256').update(replay).digest('hex');
  const r = await ingestGame(db, job.set_id, {
    gameNumber, stageId, songId, durationFrames: parsed.durationFrames, endReason: parsed.endReason === 'time' ? 'time' : 'stocks',
    lines, events, source: 'slp', replayKey: `replays/${job.set_id}/${gameNumber}.slp`, replaySha256: sha, parserVersion: 'fs-1',
  }, gameEnd);
  await db.query('insert into runner_events (job_id, at, type, data) values ($1,$2,$3,$4)', [jobId, now, 'replay_uploaded', { gameNumber, sha }]);
  if (r.setComplete) await finishJob(db, jobId, now);
  return r;
}

/** A game read from emulator memory (Smash 64, Smash Remix): the runner's match trace, already turned into stat lines and knockouts
 * in the replay parser's shape (tools/runner/match_trace.py). Player i played on port i + 1 of this game's lineup. */
export async function completeGameFromTrace(db: Db, runner: any, jobId: string, gameNumber: number, stageId: string, stats: any, now: Date, songId?: string) {
  const job = await one(db, 'select * from runner_jobs where id = $1 for update', [jobId]);
  if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
  if (runner.pc_priority != null && job.kind === 'league_set' && !await testJob(db,jobId) && !await pcs.owns(db,runner,now))
    throw new HttpError(403,'not_active_pc');
  if (!Array.isArray(stats?.lines) || !Array.isArray(stats?.events) || !Number.isInteger(stats?.durationFrames)) throw new HttpError(400, 'bad_trace');
  if (['no_contest', 'unknown'].includes(stats.endReason) || stats.winnerTeam === null) throw new HttpError(422, 'no_result', 'the game was not played to its end; replay the game');
  const ZONES = ['top', 'side', 'bottom', 'star', 'other'];
  const parsed = {
    ...stats, lines: stats.lines.map((l: any) => ({ ...l, port: l.playerIndex + 1 })),
    events: stats.events.map((e: any) => ({ ...e, blastZone: ZONES.includes(e.blastZone) ? e.blastZone : null, spike: !!e.spike, killMove: e.killMove ?? null })),
  };
  const { lines, events } = mapParsed(parsed, await portAssignment(db, job.set_id, gameNumber));
  const r = await ingestGame(db, job.set_id, {
    gameNumber, stageId, songId, durationFrames: stats.durationFrames, endReason: stats.endReason === 'time' ? 'time' : 'stocks',
    lines, events, source: 'memory', parserVersion: 'trace-1',
  }, await gameClock(db,jobId,now,stats.durationFrames));
  await db.query('insert into runner_events (job_id, at, type, data) values ($1,$2,$3,$4)', [jobId, now, 'trace_uploaded', { gameNumber }]);
  if (r.setComplete) await finishJob(db, jobId, now);
  return r;
}

export async function completeGameFromLines(db: Db, runner: any, jobId: string, input: {
  gameNumber: number; stageId: string; songId?: string; durationFrames: number; endReason: 'stocks' | 'time'; lines: IngestLine[]; events: IngestEvent[]; source?: 'mock' | 'manual';
}, now: Date) {
  const job = await one(db, 'select * from runner_jobs where id = $1 for update', [jobId]);
  if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
  if (runner.pc_priority != null && job.kind === 'league_set' && !await testJob(db,jobId) && !await pcs.owns(db,runner,now))
    throw new HttpError(403,'not_active_pc');
  const r = await ingestGame(db, job.set_id, { ...input, source: input.source ?? 'mock' }, await gameClock(db,jobId,now,input.durationFrames));
  if (r.setComplete) await finishJob(db, jobId, now);
  return r;
}

async function finishJob(db: Db, jobId: string, now: Date) {
  await db.query(`update runner_jobs set status = 'complete', finished_at = $2 where id = $1`, [jobId, now]);
}

export async function failJob(db: Db, runner: any, jobId: string, error: string, now: Date) {
  const job = await one(db, 'select * from runner_jobs where id = $1 for update', [jobId]);
  if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
  if (runner.pc_priority != null && job.kind === 'league_set' && !await testJob(db,jobId) && !await pcs.owns(db,runner,now))
    throw new HttpError(403,'not_active_pc');
  // Back in the queue; completed games are kept so the next claim resumes mid-set.
  await db.query(`update runner_jobs set status = 'queued', runner_id = null, error = $2 where id = $1 and status in ('claimed','running')`, [jobId, error]);
  await db.query('insert into runner_events (job_id, at, type, data) values ($1,$2,$3,$4)', [jobId, now, 'crashed', { error }]);
}

/** Watchdog: jobs whose runner stopped heartbeating go back in the queue. */
export async function requeueStale(db: Db, now: Date, staleSeconds = STALE_SECONDS) {
  await db.query(`with abandoned as (
    update runner_jobs set status='cancelled' where kind='exhibition'
      and (status='queued' or (status in ('claimed','running') and heartbeat_at < $1)) returning set_id)
    update sets set status='void' where id in (select set_id from abandoned) and status <> 'complete'`,
    [new Date(now.getTime() - staleSeconds * 1000)]);
  const r = await db.query(`update runner_jobs set status = 'queued', runner_id = null, error = 'stale heartbeat'
    where status in ('claimed','running') and heartbeat_at < $1 returning id`, [new Date(now.getTime() - staleSeconds * 1000)]);
  await db.query(`update runners set status = 'offline' where last_heartbeat_at < $1`, [new Date(now.getTime() - staleSeconds * 1000)]);
  return r.rowCount;
}

/** Real-world leases and heartbeat times must never follow the season clock. */
export async function gameClock(db: Db, job: string, now: Date, frames?: number) {
  const s = await maybe(db, `select se.id,se.test_now,b.ready_set from runner_jobs j join sets s on s.id=j.set_id
    join seasons se on se.id=s.season_id left join test_broadcasts b on b.season_id=se.id and b.runner_id=j.runner_id
      and b.ready_set=s.id and b.expires_at>now()
    where j.id=$1 and se.test_now is not null for update of se`,[job]);
  if (!s) return now;
  if (!s.ready_set) throw new HttpError(409,'rehearsal_inactive');
  if (frames === undefined) return s.test_now;
  const at = new Date(+s.test_now + Math.round(frames * 1000 / 60));
  await db.query('update seasons set test_now=$2,test_game=null where id=$1',[s.id,at]);
  await db.query('update test_broadcasts set ready_set=null where season_id=$1',[s.id]);
  return at;
}

export async function testJob(db: Db, job: string) {
  return !!await maybe(db, `select 1 from runner_jobs j join sets s on s.id=j.set_id join seasons se on se.id=s.season_id
    where j.id=$1 and se.test_now is not null`, [job]);
}
