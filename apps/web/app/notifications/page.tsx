import { Alerts } from '../votes/alerts';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { need, send } from '../../lib/api';
import { signedIn } from '../../lib/signed-in';
import { etDay, etTime } from '../../lib/format';
import { PageHead } from '../../components/ui';
import { MarkRead } from '../../components/messages';
import '../messages.css';

type Alert = {
  id: string; created_at: string; read_at: string | null; kind: string;
  data: { team?: string; leagueId?: string; leagueName?: string; messageId?: string; handle?: string; body?: string };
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
  const alerts = await need<Alert[]>('/v1/me/notifications');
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
      <p>Get draft and match reminders, voting deadlines and results. Anyone who uses this device can see alerts, even after sign-out.</p>
      <Alerts mobile publicKey={push?.publicKey ?? null} user={me.id} save={saveAlerts} />
      <p>For new ballots, manage <Link href="/votes">vote alerts</Link> separately.</p>
    </details>
    {!alerts.length ? <p className="notice">You have no notifications yet.</p> :
      <p className="small muted">Unread first · Up to 100 notifications</p>}
    {alerts.map(({ id, kind, data, created_at, read_at }) => {
      const vote = kind === 'vote_open';
      const href = vote ? '/votes' : `/leagues/${data.leagueId}` + (data.messageId ? `/chat#${data.messageId}` : '');
      return <article key={id} className={read_at ? '' : 'unread'}>
        <div className="message-meta">
          {!read_at && <strong className="pill">New</strong>}
          <Link href={href}>{vote ? 'My Votes' : data.leagueName} →</Link>
          <time dateTime={created_at}>{etDay(created_at)} · {etTime(created_at)}</time>
        </div>
        <p>{vote ? `Voting opened for ${data.team}.` : <>{data.handle && <b>@{data.handle} </b>}{data.body}</>}</p>
        {(kind === 'waiver' || kind === 'announcement') && data.leagueId &&
          <Link className="pill" href={`/leagues/${data.leagueId}/roster`}>Manage roster</Link>}
        {!read_at && <MarkRead mark={mark} ids={[id]} />}
      </article>;
    })}
  </div>;
}
