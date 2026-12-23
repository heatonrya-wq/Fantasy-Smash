'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Composer } from './messages';
import { etTime } from '../lib/format';

export type ChatLine = { id: string; handle: string | null; ai?: string | null; body: string; created_at: string; kind: string };
type Props = {
  leagues: { id: string; name: string }[];
  readAction: (id: string) => Promise<ChatLine[] | null>;
  postAction: (id: string, body: string) => Promise<string | null>;
};

function Thread({ id, readAction, postAction }: Pick<Props,'readAction'|'postAction'> & {id: string}) {
  const [lines, setLines] = useState<ChatLine[]>();
  const [failed, setFailed] = useState(false);
  const [reload, refresh] = useState(0);
  useEffect(() => {
    let active = true, busy = false;
    const read = async () => {
      if (busy || document.hidden || !matchMedia('(max-width:760px)').matches) return;
      busy = true;
      const result = await readAction(id).catch(() => null);
      busy = false;
      if (!active) return;
      setFailed(!result);
      if (result) setLines(result);
    };
    void read();
    const timer = setInterval(read, 8000);
    return () => { active = false; clearInterval(timer); };
  }, [id, readAction, reload]);
  return <div className="messages">
    <Composer post={async body => {
      const error = await postAction(id, body).catch(() => 'Message failed. Try again.');
      if (!error) refresh(n => n + 1);
      return error;
    }} />
    {failed ? <p role="status">Can’t refresh chat. Retrying…</p> : !lines ? <p>Loading chat…</p> : !lines.length && <p>No messages yet.</p>}
    <div aria-live="polite" aria-relevant="additions">
      {lines?.map(m => <article key={m.id} className={m.kind}>
        <div className="message-meta"><b>{m.kind === 'announcement' ? 'League announcement' : m.ai ?? '@' + m.handle}</b>{m.ai && <span className="pill">AI</span>}
          <time dateTime={m.created_at}>{etTime(m.created_at)}</time></div>
        <p>{m.body}</p>
      </article>)}
    </div>
    <Link href={'/leagues/' + id + '/chat'}>Full chat →</Link>
  </div>;
}

export function LiveChat({ leagues, readAction, postAction }: Props) {
  const [selected, select] = useState('');
  const [open, toggle] = useState(false);
  const league = leagues.find(l => l.id === selected) ?? leagues[0];
  return <div className="watch-controls" data-chat={open && !!league}>
    <nav aria-label="Match controls">
      <Link href="/">‹ Home</Link>
      <button aria-pressed={!open || !league} onClick={() => toggle(false)}>Scores</button>
      {league ? <button aria-pressed={open} onClick={() => toggle(true)}>League chat</button> : <Link href="/leagues">Leagues</Link>}
    </nav>
    {open && league && <section aria-label="Live league chat">
      {leagues.length > 1 ? <select aria-label="Chat league" value={league.id} onChange={e => select(e.target.value)}>
        {leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select> : <strong>{league.name}</strong>}
      <p className="small muted">Public league chats are visible to everyone.</p>
      <Thread key={league.id} id={league.id} readAction={readAction} postAction={postAction} />
    </section>}
  </div>;
}
