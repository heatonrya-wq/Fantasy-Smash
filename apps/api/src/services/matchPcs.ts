import { HttpError, many, maybe, one, type Db } from '../db.js';
import { record, type Editor } from './admin.js';

// Serialize election, release, claim and changes of priority in their caller's transaction.
export async function lock(db: Db) {
  await db.query('select pg_advisory_xact_lock(6712301)');
}

export async function list(db: Db, now: Date) {
  return many(db, `select id, name, pc_priority priority, last_heartbeat_at as "lastSeen",
    case when pc_until is null or pc_until <= $1 then 'off' when pc_active then 'active' else 'standby' end as role
    from runners where pc_priority is not null order by pc_priority,name`, [now]);
}

export async function priority(db: Db, by: Editor, id: string, value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 999) throw new HttpError(400,'bad_priority');
  await lock(db);
  const before = await one(db,'select pc_priority priority from runners where id::text=$1 and pc_priority is not null',[id]);
  await db.query('update runners set pc_priority=$2 where id=$1',[id,value]);
  await record(db,by,null,'pc.priority','runner',id,before,{priority:value});
  return {ok:true};
}

const leagueJobs = `j.kind='league_set' and j.status in ('claimed','running') and exists
  (select 1 from sets s join seasons se on se.id=s.season_id where s.id=j.set_id and se.test_now is null)`;

async function release(db: Db, id: string) {
  await db.query(`update runner_jobs j set status='queued',runner_id=null where runner_id=$1 and ${leagueJobs}`,[id]);
  await db.query('update runners set pc_active=false,pc_session=null,pc_until=null where id=$1',[id]);
}

export async function lease(db: Db, r: any, session: unknown, stop: boolean, now: Date) {
  if (typeof session !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(session))
    throw new HttpError(400,'invalid_pc_session');
  await lock(db);
  const pc = await one(db,'select * from runners where id=$1 and api_token_hash=$2 and pc_priority is not null for update',[r.id,r.api_token_hash]);
  if (stop) {
    if (pc.pc_session === session) await release(db,pc.id);
    return {role:'off'};
  }
  if (pc.pc_until > now && pc.pc_session !== session) throw new HttpError(409,'pc_already_enabled');
  const expired = await maybe(db,'select id from runners where pc_active and pc_until <= $1',[now]);
  if (expired) await release(db,expired.id);
  await db.query(`update runners set pc_session=$2,pc_until=$3,last_heartbeat_at=$4,status='online' where id=$1`,
    [pc.id,session,new Date(now.getTime()+60000),now]);
  const preferred = await one(db,'select id from runners where pc_until > $1 order by pc_priority,name limit 1',[now]);
  const active = await maybe(db,'select id from runners where pc_active');
  if (active && active.id !== pc.id) return {role:'standby'};
  if (preferred.id !== pc.id) {
    if (!active) return {role:'standby'};
    if (!await maybe(db,`select 1 from runner_jobs j where runner_id=$1 and ${leagueJobs} limit 1`,[pc.id]))
      return {role:'yield'};
  }
  await db.query('update runners set pc_active=true where id=$1',[pc.id]);
  return {role:'active'};
}

export async function owns(db: Db, r: any, now: Date) {
  return !!await maybe(db,`select 1 from runners where id=$1 and api_token_hash=$2 and pc_active
    and pc_until > $3 and pc_session::text=$4`,[r.id,r.api_token_hash,now,r.session ?? '']);
}

export async function canClaim(db: Db, r: any, now: Date) {
  await lock(db);
  if (r.pc_priority == null) return !await maybe(db,'select 1 from runners where pc_priority is not null');
  if (!await owns(db,r,now)) return false;
  const best = await one(db,'select id from runners where pc_until > $1 order by pc_priority,name limit 1',[now]);
  return best.id === r.id || !!await maybe(db,`select 1 from runner_jobs j where runner_id=$1 and ${leagueJobs} limit 1`,[r.id]);
}
