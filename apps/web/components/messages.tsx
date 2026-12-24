'use client';
import { useRef, useState, useTransition } from 'react';

/** `short` is one line, where Enter sends and Shift+Enter starts a new line. */
export function Composer({ post, short = false }: { post: (text: string) => Promise<string | null>; short?: boolean }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  return <form className="composer" onSubmit={event => {
    event.preventDefault();
    if (busy || !text.trim()) return;
    run(async () => {
      const problem = await post(text.trim());
      setError(problem);
      if (!problem) setText('');
      if (short) box.current?.focus({ preventScroll: true });
    });
  }}>
    <textarea ref={box} onKeyDown={event => {
      if (!short || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }} aria-label="League message" placeholder="Write to your league…" rows={short ? 1 : 2} maxLength={1000}
      value={text} readOnly={busy} onChange={event => setText(event.target.value)} />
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
