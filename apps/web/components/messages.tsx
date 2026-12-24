'use client';
import { useState, useTransition } from 'react';

export function Composer({ post, short = false }: { post: (text: string) => Promise<string | null>; short?: boolean }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  return <form className="composer" onSubmit={event => {
    event.preventDefault();
    run(async () => {
      const problem = await post(text.trim());
      setError(problem);
      if (!problem) setText('');
    });
  }}>
    <textarea aria-label="League message" placeholder="Write to your league…" rows={short ? 1 : 2} maxLength={1000}
      value={text} disabled={busy} onChange={event => setText(event.target.value)} />
    {!short && <span className="small muted">{text.length}/1000</span>}
    <button className="btn" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function MarkRead({ mark, ids, batch }: {
  mark: (ids: string[]) => Promise<string | null>; ids: string[]; batch?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  return <div>
    <button disabled={busy} onClick={() => run(async () => setError(await mark(ids)))}>
      {batch ? `Mark shown as read (${ids.length})` : 'Mark as read'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
