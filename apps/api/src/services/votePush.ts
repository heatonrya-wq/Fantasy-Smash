import type { PushSubscription } from 'web-push';
import { HttpError, many, one, type Db } from '../db.js';

export function pushConfig() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

// Only send to known HTTPS browser push services, never arbitrary client URLs.
function provider(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && !u.hash &&
      ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(u.hostname);
  } catch { return false; }
}

export async function subscribe(db: Db, user: string, sub: PushSubscription, mobile = false) {
  const table = mobile ? 'mobile_push_subscriptions' : 'vote_push_subscriptions';
  if (!pushConfig()) throw new HttpError(409, 'push_unavailable');
  const { endpoint, keys } = sub;
  const valid = (v: unknown, size: number) => typeof v === 'string' && /^[\w-]+={0,2}$/.test(v) && Buffer.from(v,'base64url').length === size;
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !provider(endpoint) ||
      !valid(keys?.p256dh,65) || !valid(keys?.auth,16)) throw new HttpError(400,'invalid_subscription');
  await db.query('select id from users where id=$1 for update',[user]);
  const { count } = await one(db,`select count(*) from ${table} where user_id=$1 and endpoint<>$2`,[user,endpoint]);
  if (count >= 8) throw new HttpError(409,'too_many_devices');
  // Rebinding this device must discard the previous user's pending notifications.
  await db.query(`delete from ${table} where endpoint=$1 and user_id<>$2`,[endpoint,user]);
  await db.query(`insert into ${table}(user_id,endpoint,keys) values ($1,$2,$3)
    on conflict(endpoint) do update set keys=excluded.keys where ${table}.user_id=excluded.user_id`,
    [user,endpoint,{ auth: keys.auth, p256dh: keys.p256dh }]);
  return { enabled: true };
}

async function deliver(sub: PushSubscription, ttl: number) {
  const { default: push } = await import('web-push');
  await push.sendNotification(sub, 'Vote open', { vapidDetails: pushConfig()!, TTL: ttl, timeout: 6000 });
}

// Run independently of match scheduling. A lease allows retry after a worker restart.
export async function flushVotePush(db: Db, now: Date, send = deliver) {
  if (!pushConfig()) return;
  await db.query(`delete from vote_push_queue q using vote_windows w
    where w.id=q.window_id and (w.status<>'open' or w.closes_at <= $1 or q.attempts>=5)`, [now]);
  const jobs = await many(db,`with due as (
    select q.* from vote_push_queue q join vote_windows w on w.id=q.window_id
      join vote_push_subscriptions s on s.id=q.subscription_id join users u on u.id=s.user_id
      join notifications n on n.id=q.notification_id and n.user_id=u.id
    where q.next_attempt <= $1 and w.opens_at <= $1 and w.closes_at > $1 and w.status='open'
      and u.status='active' and u.email_verified and n.read_at is null
    order by q.next_attempt limit 20 for update of q skip locked
  )
  update vote_push_queue q set attempts=q.attempts+1, next_attempt=$1::timestamptz+interval '2 minutes'
    from due d, vote_push_subscriptions s, vote_windows w
    where q.subscription_id=d.subscription_id and q.notification_id=d.notification_id
      and s.id=d.subscription_id and w.id=d.window_id
    returning q.subscription_id,q.notification_id,s.endpoint,s.keys,w.closes_at`,[now]);
  await Promise.all(jobs.map(async job => {
    try {
      await send({ endpoint: job.endpoint, keys: job.keys }, Math.max(1, Math.floor((+job.closes_at - +now)/1000)));
    } catch (e) {
      const code = (e as {statusCode?: number}).statusCode;
      if (code === 404 || code === 410) await db.query('delete from vote_push_subscriptions where id=$1',[job.subscription_id]);
      return;
    }
    await db.query('delete from vote_push_queue where subscription_id=$1 and notification_id=$2',[job.subscription_id,job.notification_id]);
  }));
}
