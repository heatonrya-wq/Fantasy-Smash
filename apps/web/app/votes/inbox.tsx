'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { etDay, etTime } from '../../lib/format';

type Question = {
  id: string; type: string; prompt: string; myOptionId: string | null;
  options: { id: string; label: string }[];
};
export type VotingWindow = {
  id: string; cpu_team_id: string; team_name: string; season_name: string; shares: number;
  cadence: 'weekly' | 'game_day'; set_id: string | null; closes_at: string; questions: Question[];
};
export type Decision = {
  id: string; team_name: string; season_name: string; prompt: string; closes_at: string;
  choice: string | null; winner: string | null; outcome: string | null; votes: number;
};
type Cast = (question: string, option: string) => Promise<string | null>;
const names: Record<string, string> = {
  stage_ban: 'Stage ban', stage_protect: 'Stage protection', item_frequency: 'Item frequency',
  blind_swap_entry: 'Blind swap', rival: 'Rival', cpu_trade_approve: 'Fighter trade', item_roster: 'Item exchange',
};
const deadline = (date: string) => <time dateTime={date}>{etDay(date)} · {etTime(date)}</time>;

function Ballot({ q, cast }: { q: Question; cast: Cast }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choice = q.options.find(o => o.id === q.myOptionId);
  return <fieldset className="ballot" disabled={pending}>
    <legend>{names[q.type] ?? 'Vote'}</legend>
    <b>{q.prompt}</b>
    <div className="row actions">{q.options.map(o =>
      <button key={o.id} type="button" aria-pressed={o.id === q.myOptionId}
        onClick={() => start(async () => {
          setError(null);
          try { setError(await cast(q.id, o.id)); }
          catch { setError('Unable to save. Refresh to check your vote.'); }
        })}>{o.id === q.myOptionId && '✓ '}{o.label}</button>)}</div>
    <small role="status" className={error ? 'vote-error' : 'muted'}>
      {pending ? 'Saving…' : error ?? (choice ? `Saved · ${choice.label}` : 'Choose an option to vote')}
    </small>
  </fieldset>;
}

export function Inbox({ windows, history, cast }: { windows: VotingWindow[]; history: Decision[]; cast: Cast }) {
  const [view, select] = useState('Open');
  const [team, change] = useState('');
  const teams = new Map(windows.map(w => [w.cpu_team_id, w.team_name]));
  const visible = windows.filter(w => !team || !teams.has(team) || team === w.cpu_team_id);
  const questions = visible.flatMap(w => w.questions);
  const pending = questions.filter(q => !q.myOptionId).length;
  return <>
    <div className="vote-head">
      <div className="row" aria-label="Ballot view">{['Open', 'Recent results'].map(tab =>
        <button key={tab} className={view === tab ? 'on' : ''} aria-pressed={view === tab} onClick={() => select(tab)}>{tab}</button>)}</div>
      {view === 'Open' && teams.size > 1 && <select aria-label="Filter by team" value={teams.has(team) ? team : ''} onChange={e => change(e.target.value)}>
        <option value="">All teams</option>{Array.from(teams, ([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
    </div>
    {view === 'Open' ? <>
      {visible.length ? <p aria-live="polite"><strong>{questions.length - pending} of {questions.length} saved</strong> · Choose again to change your vote before closing.</p>
        : <p className="notice">No ballots open for you right now. Your shares are counted when voting opens for each team.</p>}
      {visible.map(w => <section key={w.id} className="card vote-window">
        <div className="vote-head">
          <div><small className="label">{w.season_name} · {w.cadence === 'weekly' ? 'Weekly' : 'Game day'}</small>
            <h2><Link href={`/teams/${w.cpu_team_id}`}>{w.team_name}</Link></h2></div>
          <div><span className="pill">{w.shares} {w.shares === 1 ? 'share' : 'shares'}</span> Closes {deadline(w.closes_at)}</div>
        </div>
        <div className="grid">{w.questions.map(q => <Ballot key={q.id} q={q} cast={cast} />)}</div>
        {w.cadence === 'weekly' ? <Link href={`/teams/${w.cpu_team_id}/items`}>Propose an item exchange ›</Link>
          : w.set_id && <Link href={`/sets/${w.set_id}`}>View match ›</Link>}
      </section>)}
    </> : history.length ? <div className="grid vote-history">{history.map(h =>
      <article className="card" key={h.id}>
        <small className="label">{h.season_name} · {h.team_name}</small>
        <p><b>{h.prompt}</b></p>
        <p>Winning choice <strong>{h.winner ?? 'No votes'}</strong>{h.outcome && ` · ${h.outcome}`}</p>
        <p className="muted">Your vote · {h.choice ?? 'Abstained'}</p>
        <small>{h.votes} weighted votes · {deadline(h.closes_at)}</small>
      </article>)}</div> : <p className="notice">Your teams’ decisions will appear here after voting closes.</p>}
  </>;
}
