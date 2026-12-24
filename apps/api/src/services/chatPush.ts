// Phone and browser alerts when an AI owner writes in league chat. They go to the devices with league alerts on (mobilePush.ts).
// All times are the database's own, because a test season's clock can stand still while people chat.

import type { PushSubscription } from 'web-push';
import { many, type Db } from '../db.js';
import { pushConfig } from './votePush.js';

/** Someone counts as reading a chat this long after their page last asked for it. The page asks every 8 to 30 seconds. */
const READING = `interval '35 seconds'`;
/** A device gets a league's newest line at most this often. */
const APART = `interval '20 seconds'`;
/** Lines that follow one another this closely replace the last alert without a sound. */
const QUIET = `interval '2 minutes'`;
/** A line older than this gets no alert. */
const OLD = `interval '5 minutes'`;

export interface ChatAlert { kind: 'chat'; league: string; by: string; text: string; quiet: boolean }

/** Keeps that someone has a league's chat or draft open. */
export const chatIsOpen = (db: Db, userId: string, leagueId: string) => db.query(`insert into chat_open as o values ($1, $2, clock_timestamp())
  on conflict (user_id, league_id) do update set at = excluded.at where o.at < excluded.at - interval '5 seconds'`, [userId, leagueId]);

async function deliver(sub: PushSubscription, alert: ChatAlert) {
  const { default: push } = await import('web-push');
  // The topic makes the push service keep only a league's newest line for a phone that is off.
  await push.sendNotification(sub, JSON.stringify(alert), { vapidDetails: pushConfig()!, TTL: 600, timeout: 6000, topic: alert.league.replaceAll('-', '') });
}

export async function flushChatPush(db: Db, send = deliver) {
  if (!pushConfig()) return;
  // Claiming a line and marking it told is one step, so two servers never both send it.
  const jobs = await many(db, `with newest as (
    select distinct on (m.league_id) m.league_id, m.body, m.created_at, t.name from league_messages m
      join ai_lines x on x.id = m.ai_line_id join fantasy_teams t on t.id = x.fantasy_team_id
    where m.created_at > clock_timestamp() - ${OLD} and x.hidden_at is null order by m.league_id, m.created_at desc, m.id desc
  ), due as (
    select s.id device, n.league_id, n.created_at, p.told_at before from newest n join fantasy_teams me on me.league_id = n.league_id
      join mobile_push_subscriptions s on s.user_id = me.user_id join users u on u.id = s.user_id and u.status = 'active' and u.email_verified
      left join chat_push p on p.subscription_id = s.id and p.league_id = n.league_id left join chat_open o on o.user_id = u.id and o.league_id = n.league_id
    where n.created_at > coalesce(p.told_to, s.created_at) and n.created_at > coalesce(o.at, '-infinity')
      and coalesce(o.at, '-infinity') < clock_timestamp() - ${READING} and coalesce(p.told_at, '-infinity') < clock_timestamp() - ${APART}
    order by n.created_at limit 50
  ), claimed as (
    insert into chat_push as p (subscription_id, league_id, told_to, told_at) select device, league_id, created_at, clock_timestamp() from due
    on conflict (subscription_id, league_id) do update set told_to = excluded.told_to, told_at = excluded.told_at where p.told_at < excluded.told_at - ${APART}
    returning *
  ) select c.subscription_id, c.league_id league, s.endpoint, s.keys, n.name, n.body, coalesce(d.before > clock_timestamp() - ${QUIET}, false) quiet from claimed c
    join due d on d.device = c.subscription_id and d.league_id = c.league_id join newest n on n.league_id = c.league_id join mobile_push_subscriptions s on s.id = c.subscription_id`);
  await Promise.all(jobs.map(async j => {
    try {
      await send({ endpoint: j.endpoint, keys: j.keys }, { kind: 'chat', league: j.league, by: j.name, text: j.body, quiet: j.quiet });
    } catch (e) {
      if ([404, 410].includes((e as { statusCode: number }).statusCode)) await db.query('delete from mobile_push_subscriptions where id = $1', [j.subscription_id]);
      // Not told after all, so the newest line is tried again.
      else await db.query('update chat_push set told_to = null where subscription_id = $1 and league_id = $2', [j.subscription_id, j.league]);
    }
  }));
}
