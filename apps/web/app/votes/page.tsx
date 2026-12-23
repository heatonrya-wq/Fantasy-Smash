import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentSeason, managePath, myOwner, need, send } from '../../lib/api';
import { signedIn } from '../../lib/signed-in';
import { Inbox, type VotingWindow, type Decision } from './inbox';
import { Alerts } from './alerts';
import './votes.css';

export const metadata = { title: 'My Votes' };

/** Nobody votes in a manager season. `?inbox` is a link from an alert about another season's vote. */
export default async function VotesPage({ searchParams }: { searchParams: Promise<{ inbox?: string }> }) {
  const me = await signedIn('/votes'), season = (await searchParams).inbox === undefined ? await currentSeason() : null;
  if (season?.config.manager) { const own = await myOwner(season.id); redirect(own ? managePath(own.league_id) : '/leagues'); }
  const [windows, history, push] = await Promise.all([
    need<VotingWindow[]>('/v1/vote-windows'),
    need<Decision[]>('/v1/me/votes/history'),
    need<{ publicKey: string | null }>('/v1/me/votes/push'),
  ]);
  async function cast(question: string, optionId: string) {
    'use server';
    const result = await send('PUT', `/v1/vote-questions/${encodeURIComponent(question)}/ballot`, { optionId });
    revalidatePath('/votes');
    return result.error ?? null;
  }
  async function propose(from: string, toTeamId: string, give: string, get: string) {
    'use server';
    const result = await send('POST', `/v1/cpu-teams/${encodeURIComponent(from)}/trade-proposals`, { toTeamId, give, get });
    revalidatePath('/votes');
    return result.error ?? null;
  }
  async function alerts(enabled: boolean, subscription: PushSubscriptionJSON) {
    'use server';
    const result = await send(enabled ? 'PUT' : 'DELETE', '/v1/me/votes/push', subscription);
    return result.error ?? null;
  }
  return <div className="page votes">
    <div className="vote-head"><h1>My Votes</h1>
      <Alerts publicKey={push.publicKey} save={alerts} user={me.id} />
    </div>
    <Inbox key={me.id} windows={windows} history={history} cast={cast} propose={propose} />
  </div>;
}
