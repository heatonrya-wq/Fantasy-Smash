import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { getLeague, need, send, viewer } from '../../../../lib/api';
import { etDay, etTime } from '../../../../lib/format';
import { PageHead } from '../../../../components/ui';
import { Composer } from '../../../../components/messages';
import { Alerts } from '../../../votes/alerts';
import { saveAlerts } from '../../../notifications/actions';
import { TraitText } from '../../../../components/trait-card';
import { SPIRITS } from '../../../../../api/src/domain/spiritCatalog';
import { TRAIT_TYPES } from '../../../../../api/src/domain/traitTypes';
import '../../../messages.css';

type Message = { id: string; kind: 'announcement' | 'chat'; handle: string | null; ai?: string | null; body: string; created_at: string };
export const metadata = { title: 'League chat' };
/** Every main trait's name, to mark those that AI owners write about. */
const MAIN = [...SPIRITS.values()].filter(s => s.role === 'primary' && s.trait).map(s => ({ id: s.id, name: s.trait!, type: TRAIT_TYPES[s.type ?? 0]! }));

export default async function Chat({ params }: { params: Promise<{ id: string }> }) {
  const league = await getLeague((await params).id);
  const path = `/leagues/${league.id}`;
  const endpoint = `/v1${path}/messages`;
  const [messages, me] = await Promise.all([need<Message[]>(endpoint), viewer()]);
  const member = me?.teams.some(t => t.league_id === league.id);
  const push = member ? await need<{ publicKey: string | null }>('/v1/me/votes/push').catch(() => null) : null;
  async function post(body: string) {
    'use server';
    const result = await send('POST', endpoint, { body });
    if (!result.error) revalidatePath(path + '/chat');
    return result.error ?? null;
  }
  return <div className="page messages">
    <Link className="back" href={path}>{league.name}</Link>
    <PageHead title="League chat">{league.visibility === 'public' && <span className="small muted">Anyone can read this chat.</span>}</PageHead>
    {member && push?.publicKey && <div className="device-alerts"><Alerts mobile publicKey={push.publicKey} user={me!.id} save={saveAlerts} /></div>}
    {member ? <Composer post={post} /> : <p className="notice">Join this league to send messages.</p>}
    {!messages.length && <p className="notice">No messages yet.</p>}
    <div aria-live="polite" aria-relevant="additions">
      {messages.map(m => <article id={m.id} key={m.id} className={m.kind}>
        <div className="message-meta">
          {m.kind === 'announcement' ? <strong className="pill">League announcement</strong> : m.ai ? <><b>{m.ai}</b><span className="pill">AI</span></> : <b>@{m.handle}</b>}
          <time dateTime={m.created_at}>{etDay(m.created_at)} · {etTime(m.created_at)}</time>
        </div>
        <p>{m.ai ? <TraitText text={m.body} traits={MAIN.filter(t => m.body.includes(t.name))} /> : m.body}</p>
      </article>)}
    </div>
  </div>;
}
