import type pg from 'pg';
import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import { dropPractice } from './live.js';
import { claim, queueSetJob } from './runner.js';
import { advanceShow } from './testSeason.js';

const lease = "now() + interval '2 minutes'";

export function choices(db: Db) {
  return many(db, `select id,name,test_now as "now" from seasons where test_now is not null
    and paused_at is null and phase not in ('setup','complete') order by number desc`);
}

export async function begin(db: Db, runner: string, season: string) {
  const s = await maybe(db, `select id, game_id from seasons where id=$1 and test_now is not null and paused_at is null
    and phase not in ('setup','complete') for update`, [season]);
  if (!s) throw new HttpError(409, 'choose_an_active_test_season');
  // This PC plays one thing at a time, so a practice match it still holds was cut off. Practice never makes a rehearsal wait.
  await dropPractice(db, { id: runner });
  if (await maybe(db, `select 1 from runner_jobs j join sets s on s.id=j.set_id join seasons se on se.id=s.season_id
    where j.kind<>'exhibition' and se.test_now is null and se.paused_at is null and j.status in ('claimed','running','queued') limit 1`))
    throw new HttpError(409, 'real_match_pending');
  await db.query('delete from test_broadcasts where expires_at<=now()');
  const b = await maybe(db, `insert into test_broadcasts(season_id,runner_id,expires_at) values ($1,$2,${lease})
    on conflict do nothing returning ticket`, [season, runner]);
  if (!b) throw new HttpError(409, 'rehearsal_active');
  return { ...b, game: s.game_id as string };
}

export async function session(db: Db, runner: string, ticket: string) {
  const b = await maybe(db, `update test_broadcasts b set expires_at=${lease} from seasons s
    where b.season_id=s.id and s.test_now is not null and b.runner_id=$1 and b.ticket=$2 and b.expires_at>now()
    returning b.*,s.paused_at`, [runner,ticket]);
  if (!b) throw new HttpError(409, 'rehearsal_expired');
  return b;
}

export async function end(db: Db, runner: string, season: string) {
  const old = await maybe(db,'delete from test_broadcasts where runner_id=$1 and season_id=$2 returning ready_set', [runner,season]);
  if (!old) return { ok:true };
  if (old.ready_set) await db.query('update seasons set test_game=null where id=$1 and test_now is not null',[season]);
  await db.query(`update runner_jobs j set status='queued',runner_id=null from sets s join seasons se on se.id=s.season_id
    where j.set_id=s.id and s.season_id=$2 and se.test_now is not null and j.runner_id=$1 and j.status in ('running','claimed')`, [runner,season]);
  return { ok: true };
}

/** Moves the clock on while a claimed game is being launched, before it has started. */
export async function wait(db: Db, runner: any, input: any) {
  const b = await session(db, runner.id, input.ticket);
  if (b.ready_set && !b.paused_at) await db.query('update seasons set test_now=test_now+make_interval(secs => $2) where id=$1 and test_now is not null and test_game is null',
    [b.season_id, Math.min(10, Math.max(0, Number(input.elapsed) || 0))]);
  return { ok: true };
}

export async function drive(pool: pg.Pool, runner: any, input: any, now: Date) {
  const b = await session(pool, runner.id, input.ticket);
  if (b.paused_at) return { kind:'idle', label:'Season paused' };
  // Hand the PC back between matches when a real league night needs it.
  if (!b.ready_set && await maybe(pool, `select 1 from runner_jobs j join sets s on s.id=j.set_id join seasons se on se.id=s.season_id
    where j.kind<>'exhibition' and se.test_now is null and se.paused_at is null and j.status='queued'
    and not exists (select 1 from sets where season_id=$1 and status='live') limit 1`,[b.season_id]))
    throw new HttpError(409,'real_match_pending');
  let id = b.ready_set, startsIn = 0;
  // A large automatic run owns the clock. It only needs the PC for the matches chosen to be played for real.
  const run = id ? null : await maybe(pool, 'select status, waiting_set from test_runs where season_id=$1', [b.season_id]);
  if (run) {
    if (['complete','stopped','failed'].includes(run.status)) return { kind:'idle', finished:true };
    if (!run.waiting_set) return { kind:'idle', label:'Waiting for the next match to play for real' };
    if (await maybe(pool, "select 1 from sets where id=$1 and status in ('complete','void')", [run.waiting_set])) return { kind:'idle', label:'The run is carrying on' };
    id = run.waiting_set;
  }
  if (!id) {
    const step = await advanceShow(pool,b.season_id, Math.min(10, Math.max(0, Number(input.elapsed) || 0)), input.skip === true, Math.min(300, Math.max(0, Number(input.lead) || 0)));
    if (!step.setId) return { kind:'idle', ...step };
    id = step.setId;
    startsIn = step.startsIn;
  }
  return tx(pool, async c => {
    const active = await session(c,runner.id,input.ticket);
    if (active.paused_at) throw new HttpError(409,'season_paused');
    const set = await maybe(c, "select id from sets where id=$1 and season_id=$2 and status in ('locked','live') for update", [id,b.season_id]);
    if (!set) throw new HttpError(409,'match_not_ready');
    await c.query('update test_broadcasts set ready_set=$1 where ticket=$2',[id,input.ticket]);
    await queueSetJob(c,id);
    return { ...await claim(c,runner,now,id,null,Array.isArray(input.traits) ? input.traits : null), startsIn };
  });
}
