// The AI owners at a live draft: the one who spoke last as a large portrait beside its line, and the draft's chat (docs/ai-owners.md, step M.13).

import type { ReactNode } from 'react';
import { MOODS, portrait, type Mood } from '../lib/portraits';
import type { Draft, LeagueMessage } from '../lib/types';
import { Composer } from './messages';

/** `close` shows only the face, for small sizes. */
export function Portrait({ character, mood = 'calm', close = false }: { character: string; mood?: string; close?: boolean }) {
  const p = portrait(character, MOODS.includes(mood as Mood) ? mood as Mood : 'calm', close);
  return p ? <svg className="portrait" viewBox={p.box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: p.svg }} /> : <span className="portrait none" aria-hidden="true">{character[0]?.toUpperCase()}</span>;
}

/** Who is in the picture: whoever spoke last since the newest pick (0 before the first), or else the AI owner who made that pick. */
export function onStage(draft: Draft, messages: LeagueMessage[]) {
  const last = [...draft.picks].reverse().find(p => p.fighter_id), line = messages.find(m => m.ai && m.character && m.pick != null);
  if (line && line.pick! >= (last?.pick_number ?? 0)) return { character: line.character!, name: line.ai!, mood: line.mood ?? 'calm', text: line.body, id: line.id };
  return last?.character ? { character: last.character, name: last.team_name, mood: 'calm', text: null, id: last.id } : null;
}

export function DraftStage({ draft, messages, fighter, clock }: { draft: Draft; messages: LeagueMessage[]; /** A fighter's name by id. */ fighter: (id: string) => string; clock: ReactNode }) {
  const now = onStage(draft, messages), last = [...draft.picks].reverse().find(p => p.fighter_id);
  return (
    <section className="draft-stage">
      {clock}
      {last && <p className="last-pick"><span className="muted">Pick {last.pick_number}</span> <b>{fighter(last.fighter_id!)}</b> to {last.team_name}</p>}
      {now && <div className="speaker" key={now.id}>
        <Portrait character={now.character} mood={now.mood} />
        <div><p className="who"><b>{now.name}</b> <span className="pill">AI</span></p>{now.text && <p className="bubble" aria-live="polite">{now.text}</p>}</div>
      </div>}
    </section>
  );
}

/** The draft's chat. The line that stands beside the portrait comes here when the next thing has happened. */
export function DraftChat({ draft, messages, post }: { draft: Draft; messages: LeagueMessage[]; post: ((text: string) => Promise<string | null>) | null }) {
  const now = onStage(draft, messages);
  return (
    <section className="draft-chat" aria-label="Draft chat">
        {post && <><Composer post={post} short /><p className="small muted">AI owners read this chat through Claude.</p></>}
        {messages.filter(m => m.kind === 'chat' && m.id !== now?.id).slice(0, 6).map(m => <div className="said" key={m.id}>
          {m.character ? <Portrait character={m.character} mood={m.mood ?? 'calm'} close /> : <span className="portrait none" aria-hidden="true">{(m.handle ?? '?')[0]!.toUpperCase()}</span>}
          <p><b>{m.ai ?? `@${m.handle}`}</b>{m.ai && <> <span className="pill">AI</span></>}<br />{m.body}</p>
        </div>)}
    </section>
  );
}
