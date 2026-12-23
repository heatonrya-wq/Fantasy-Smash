import { Alerts } from '../votes/alerts';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { currentSeason, need, send } from '../../lib/api';
import { signedIn } from '../../lib/signed-in';
import { etDay, etTime } from '../../lib/format';
import { PageHead } from '../../components/ui';
import { MarkRead } from '../../components/messages';
import '../messages.css';

type Alert = {
  id: string; created_at: string; read_at: string | null; kind: string;
  data: { team?: string; leagueId?: string; leagueName?: string; messageId?: string; handle?: string; body?: string; seasonId?: string };
};
export const metadata = { title: 'Inbox' };

export default async function Inbox() {
  const me = await signedIn('/notifications');
  const push = await need<{ publicKey: string | null }>('/v1/me/votes/push').catch(() => null);
  async function saveAlerts(enabled: boolean, subscription: PushSubscriptionJSON) {
    'use server';
    const result = await send(enabled ? 'PUT' : 'DELETE', '/v1/me/mobile-push', subscription);
    return result.error ?? null;
  }
  const alerts = await need<Alert[]>('/v1/me/notifications'), managed = !!(await currentSeason().catch(() => null))?.config.manager, runs = new Set(me.teams.filter(t => t.manager).map(t => t.league_id));
  const unread = alerts.filter(a => !a.read_at).map(a => a.id);
  async function mark(ids: string[]) {
    'use server';
    const result = await send('POST', '/v1/me/notifications/read', { ids });
    if (!result.error) revalidatePath('/notifications');
    return result.error ?? null;
  }
  return <div className="page messages">
    <PageHead title="Inbox">{!!unread.length && <MarkRead mark={mark} ids={unread} batch />}</PageHead>
    <details className="device-alerts">
      <summary>League alerts on this device</summary>
      <p>Anyone who uses this device can see alerts, even after sign-out.</p>
      <Alerts mobile publicKey={push?.publicKey ?? null} user={me.id} save={saveAlerts} />
      {!managed && <p><Link href="/votes">Vote alerts</Link></p>}
    </details>
    {!alerts.length && <p className="notice">No notifications yet.</p>}
    {alerts.map(({ id, kind, data, created_at, read_at }) => {
      const vote = kind === 'vote_open', ask = kind === 'join_ask';
      const href = vote ? '/votes?inbox=1' : ask ? `/admin/leagues?season=${data.seasonId}&league=${data.leagueId}` : !data.leagueId ? '/leagues' : `/leagues/${data.leagueId}` + (data.messageId ? `/chat#${data.messageId}` : '');
      return <article key={id} className={read_at ? '' : 'unread'}>
        <div className="message-meta">
          {!read_at && <strong className="pill">New</strong>}
          <Link href={href}>{vote ? 'My Votes' : data.leagueName} →</Link>
          <time dateTime={created_at}>{etDay(created_at)} · {etTime(created_at)}</time>
        </div>
        <p>{vote ? `Voting opened for ${data.team}.` : <>{data.handle && <b>@{data.handle} </b>}{data.body}</>}</p>
        {(kind === 'waiver' || kind === 'announcement') && data.leagueId &&
          <Link className="pill" href={`/leagues/${data.leagueId}/${runs.has(data.leagueId) ? 'manage' : 'roster'}`}>{runs.has(data.leagueId) ? 'Manage teams' : 'Manage roster'}</Link>}
        {!read_at && <MarkRead mark={mark} ids={[id]} />}
      </article>;
    })}
  </div>;
}
