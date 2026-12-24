'use client';
// The AI owners at a live draft: the one who spoke last as a large portrait beside its line, and the draft's chat (docs/ai-owners.md, step M.13).

import { useEffect, useState, type ReactNode } from 'react';
import { readSeconds } from '../../api/src/domain/readTime';
import { MOODS, portrait, type Mood } from '../lib/portraits';
import type { Draft, LeagueMessage } from '../lib/types';
import { Composer } from './messages';

/** `close` shows only the face, for small sizes. */
export function Portrait({ character, mood = 'calm', close = false }: { character: string; mood?: string; close?: boolean }) {
  const p = portrait(character, MOODS.includes(mood as Mood) ? mood as Mood : 'calm', close);
  return p ? <svg className="portrait" viewBox={p.box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: p.svg }} /> : <span className="portrait none" aria-hidden="true">{character[0]?.toUpperCase()}</span>;
}

type OnStage = { character: string; name: string; mood: string; text: string | null; id: string } | null;
/** What was said since the newest pick (0 before the first), oldest first. */
export function linesNow(draft: Draft | null, messages: LeagueMessage[]) {
  const last = draft?.picks.findLast(p => p.fighter_id)?.pick_number ?? 0;
  return messages.filter(m => m.ai && m.character && m.pick != null && m.pick >= last).reverse();
}
/** Who is in the picture: the line with this id, or without one the AI owner who made the newest pick. */
export function onStage(draft: Draft | null, line: LeagueMessage | undefined): OnStage {
  if (line) return { character: line.character!, name: line.ai!, mood: line.mood ?? 'calm', text: line.body, id: line.id };
  const last = draft?.picks.findLast(p => p.fighter_id);
  return last?.character ? { character: last.character, name: last.team_name, mood: 'calm', text: null, id: last.id } : null;
}
/** Everybody's messages except the line in the picture and the ones that wait for it. */
export const inChat = (messages: LeagueMessage[], lines: LeagueMessage[], shown: string | undefined) => {
  const later = new Set(shown ? lines.slice(lines.findIndex(l => l.id === shown)).map(l => l.id) : []);
  return messages.filter(m => m.kind === 'chat' && !later.has(m.id));
};

/** Two lines about the same pick come one after the other, each for as long as it takes to read. Whoever opens the page starts with the newest. */
export function useStage(draft: Draft | null, messages: LeagueMessage[]) {
  const lines = linesNow(draft, messages), [shown, setShown] = useState(lines.at(-1)?.id);
  const at = lines.findIndex(l => l.id === shown), line = lines[Math.max(at, 0)], next = lines[Math.max(at, 0) + 1]?.id;
  useEffect(() => { if (line && line.id !== shown) setShown(line.id); }, [line?.id, shown]);
  useEffect(() => {
    if (!line || !next) return;
    const t = setTimeout(() => setShown(next), Math.max(0, seen.get(line.id)! + (readSeconds(line.body) - 1) * 1000 - Date.now()));
    return () => clearTimeout(t);
  }, [line?.id, next]);
  const [seen] = useState(() => new Map<string, number>());
  if (line && !seen.has(line.id)) seen.set(line.id, Date.now());
  return { now: onStage(draft, line), chat: inChat(messages, lines, line?.id) };
}

/** Its height stays the same whoever speaks, so nothing below moves away from under a finger. */
export function DraftStage({ draft, now, fighter, clock }: { draft: Draft; now: OnStage; /** A fighter's name by id. */ fighter: (id: string) => string; clock: ReactNode }) {
  const last = draft.picks.findLast(p => p.fighter_id);
  return (
    <section className="draft-stage">
      {clock}
      <p className="last-pick">{last && <><span className="muted">Pick {last.pick_number}</span> <b>{fighter(last.fighter_id!)}</b> to {last.team_name}{last.autopicked && !last.character && <> <span className="pill">Auto</span></>}</>}</p>
      <div className="stage-place">{now && <div className="speaker" key={now.id}>
        <Portrait character={now.character} mood={now.mood} />
        <div><p className="who"><b>{now.name}</b> <span className="pill">AI</span></p>{now.text && <p className={`bubble${now.text.length > 110 ? ' long' : ''}`} aria-live="polite">{now.text}</p>}</div>
      </div>}</div>
    </section>
  );
}

/** The draft's chat. What stands beside the portrait comes here when the next thing has happened. */
export function DraftChat({ messages, claudeReads, post }: { messages: LeagueMessage[]; claudeReads: boolean; post: ((text: string) => Promise<string | null>) | null }) {
  return (
    <section className="draft-chat" aria-label="Draft chat">
        {post && <><Composer post={post} short />{claudeReads && <p className="small muted">AI owners read this chat through Claude.</p>}</>}
        {messages.slice(0, 6).map(m => <div className="said" key={m.id}>
          {m.character ? <Portrait character={m.character} mood={m.mood ?? 'calm'} close /> : <span className="portrait none" aria-hidden="true">{(m.team ?? m.handle ?? '?')[0]!.toUpperCase()}</span>}
          <p><b>{m.ai ?? m.team ?? `@${m.handle}`}</b>{m.ai && <> <span className="pill">AI</span></>}<br />{m.body}</p>
        </div>)}
    </section>
  );
}
