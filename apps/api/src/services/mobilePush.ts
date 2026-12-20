import type { PushSubscription } from 'web-push';
import { many, type Db } from '../db.js';
import { pushConfig } from './votePush.js';

async function deliver(sub: PushSubscription, kind: string, ttl: number) {
  const { default: push } = await import('web-push');
  await push.sendNotification(sub, kind, { vapidDetails: pushConfig()!, TTL: ttl, timeout: 6000 });
}

// Recheck eligibility at each attempt. The upsert leases jobs across workers and
// keeps successful deliveries until the event can no longer be selected.
export async function flushMobilePush(db: Db, now: Date, send = deliver) {
  if (!pushConfig()) return;
  await db.query('delete from mobile_push_delivery where expires_at <= $1', [now]);
  const jobs = await many(db, `with devices as (
    select s.* from mobile_push_subscriptions s join users u on u.id=s.user_id
    where u.status='active' and u.email_verified
  ), memberships as (
    select d.id device, d.created_at, l.season_id, l.id league, l.status, l.draft_at
    from devices d join fantasy_teams t on t.user_id=d.user_id join leagues l on l.id=t.league_id
    join seasons se on se.id=l.season_id where se.test_now is null and se.paused_at is null
  ), events as (
    select device,'draft' kind,league event_id,draft_at expires from memberships
    where status='forming' and draft_at > $1 and draft_at <= $1::timestamptz + interval '15 minutes'
    union
    select m.device,'match',s.id,s.scheduled_at from memberships m join sets s on s.season_id=m.season_id
    where s.kind<>'exhibition' and s.status in ('scheduled','voting','locked')
      and s.scheduled_at > $1 and s.scheduled_at <= $1::timestamptz + interval '10 minutes'
    union
    select m.device,'result',s.id,s.completed_at + interval '30 minutes' from memberships m join sets s on s.season_id=m.season_id
    where s.kind<>'exhibition' and s.status='complete' and s.completed_at between m.created_at and $1
      and s.completed_at > $1::timestamptz - interval '30 minutes'
    union
    select d.id,'deadline',w.id,w.closes_at from devices d join vote_eligibility e on e.user_id=d.user_id
      join vote_windows w on w.id=e.window_id join seasons se on se.id=w.season_id
    where e.shares>0 and se.test_now is null and se.paused_at is null and w.status='open'
      and w.opens_at <= $1 and w.closes_at > $1 and w.closes_at <= $1::timestamptz + interval '15 minutes'
      and exists (select 1 from vote_questions q where q.window_id=w.id and not exists
        (select 1 from ballots b where b.question_id=q.id and b.user_id=d.user_id))
  ), claimed as (
    insert into mobile_push_delivery as sent(subscription_id,kind,event_id,next_attempt,expires_at)
    select device,e.kind,e.event_id,$1::timestamptz + interval '2 minutes',expires from events e
    left join mobile_push_delivery p on p.subscription_id=e.device and p.kind=e.kind and p.event_id=e.event_id
    where p.subscription_id is null or (not p.sent and p.attempts<5 and p.next_attempt <= $1)
    order by expires,device,e.kind,e.event_id limit 20
    on conflict (subscription_id,kind,event_id) do update
      set attempts=sent.attempts+1,next_attempt=excluded.next_attempt,expires_at=excluded.expires_at
      where not sent.sent and sent.attempts<5 and sent.next_attempt <= $1
    returning *
  ) select c.*,d.endpoint,d.keys from claimed c join devices d on d.id=c.subscription_id`, [now]);
  await Promise.all(jobs.map(async job => {
    try {
      await send({ endpoint: job.endpoint, keys: job.keys }, job.kind, Math.max(1, Math.floor((+job.expires_at - +now)/1000)));
    } catch (error) {
      if ([404,410].includes((error as { statusCode: number }).statusCode)) {
        await db.query('delete from mobile_push_subscriptions where id=$1', [job.subscription_id]);
      }
      return;
    }
    await db.query('update mobile_push_delivery set sent=true where subscription_id=$1 and kind=$2 and event_id=$3',
      [job.subscription_id, job.kind, job.event_id]);
  }));
}
