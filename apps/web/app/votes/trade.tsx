'use client';

import { useState, useTransition } from 'react';

export type FighterChoice = { id: string; name: string; level: number; teamId: string; team: string };
export type Propose = (from: string, to: string, give: string, get: string) => Promise<string | null>;

export function FighterTrade({ team, roster, propose }: { team: string; roster: FighterChoice[]; propose: Propose }) {
  const mine = roster.filter(f => f.teamId === team);
  const others = roster.filter(f => f.teamId !== team);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState('');
  const [give, setGive] = useState('');
  const [get, setGet] = useState('');
  const offered = mine.find(f => f.id === give);
  const target = others.find(f => f.id === get);
  if (!mine.length || !others.length) return null;
  return <details className="vote-trade">
    <summary>Propose a fighter trade</summary>
    <p>Both teams vote separately. An approved trade takes effect next week and resets chemistry for the new pairs.</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (!offered || !target || pending) return;
      start(async () => {
        try {
          const error = await propose(team, target.teamId, offered.id, target.id);
          if (!error) { setGive(''); setGet(''); }
          setMessage(error ?? 'Proposal added for both teams. Cast your vote above.');
        } catch { setMessage('Could not confirm the proposal. Refresh to check the ballot.'); }
      });
    }}>
      <div className="grid">
        <label>Offer<select required disabled={pending} value={offered?.id ?? ''} onChange={e => { setGive(e.target.value); setMessage(''); }}>
          <option value="">Choose your fighter</option>
          {mine.map(f => <option key={f.id} value={f.id}>{f.name} · Level {f.level}</option>)}
        </select></label>
        <label>Request<select required disabled={pending} value={target?.id ?? ''} onChange={e => { setGet(e.target.value); setMessage(''); }}>
          <option value="">Choose another team’s fighter</option>
          {others.map(f => <option key={f.id} value={f.id}>{f.name} · Level {f.level} · {f.team}</option>)}
        </select></label>
      </div>
      <button className="btn" disabled={pending || !offered || !target}>{pending ? 'Submitting…' : 'Send to both teams for a vote'}</button>
      <p role="status">{message}</p>
    </form>
  </details>;
}
