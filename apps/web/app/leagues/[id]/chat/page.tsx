import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { getLeague, need, send, viewer } from '../../../../lib/api';
import { etDay, etTime } from '../../../../lib/format';
import { PageHead } from '../../../../components/ui';
import { Composer } from '../../../../components/messages';
import '../../../messages.css';

type Message = { id: string; kind: 'announcement' | 'chat'; handle: string | null; body: string; created_at: string };
export const metadata = { title: 'League chat' };

export default async function Chat({ params }: { params: Promise<{ id: string }> }) {
  const league = await getLeague((await params).id);
  const path = `/leagues/${league.id}`;
  const endpoint = `/v1${path}/messages`;
  const [messages, me] = await Promise.all([need<Message[]>(endpoint), viewer()]);
  const member = me?.teams.some(t => t.league_id === league.id);
  async function post(body: string) {
    'use server';
    const result = await send('POST', endpoint, { body });
    if (!result.error) revalidatePath(path + '/chat');
    return result.error ?? null;
  }
  return <div className="page messages">
    <Link className="back" href={path}>{league.name}</Link>
    <PageHead title="League chat"><span className="small muted">
      {league.visibility === 'public' ? 'Anyone can read this chat.' : 'Only league members can read this chat.'}
    </span></PageHead>
    {member ? <Composer post={post} /> : <p className="notice">Join this league to send messages.</p>}
    <p className="small muted">Newest first · Updates every 8 seconds while open</p>
    {!messages.length && <p className="notice">Messages and league announcements will appear here.</p>}
    <div aria-live="polite" aria-relevant="additions">
      {messages.map(m => <article id={m.id} key={m.id} className={m.kind}>
        <div className="message-meta">
          {m.kind === 'announcement' ? <strong className="pill">League announcement</strong> : <b>@{m.handle}</b>}
          <time dateTime={m.created_at}>{etDay(m.created_at)} · {etTime(m.created_at)}</time>
        </div>
        <p>{m.body}</p>
      </article>)}
    </div>
  </div>;
}
