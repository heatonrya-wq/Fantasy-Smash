'use client';

import Link from 'next/link';
import { FighterTrade, type FighterChoice, type Propose } from './trade';
import { useEffect, useState, useTransition } from 'react';
import { StageImage, StageName } from '../../components/stages';
import { etDay, etTime } from '../../lib/format';
import { stagePath, stageSlug } from '../../lib/stages';
import { SUMMONS } from '../../lib/summons';
import type { SummonKind } from '../../lib/types';

type Question = {
  id: string; type: string; kind?: SummonKind | null; prompt: string; /** A song vote's stage. */ stage?: string | null; myOptionId: string | null;
  options: { id: string; label: string; votes?: number }[];
};
export type VotingWindow = {
  game_id?: string;
  id: string; cpu_team_id: string; team_name: string; season_name: string; shares: number;
  server_now?: string; test_clock?: boolean; trade_roster?: FighterChoice[] | null;
  cadence: 'weekly' | 'game_day'; set_id: string | null; closes_at: string; questions: Question[];
};
export type Decision = {
  id: string; type?: string; team_name: string; season_name: string; prompt: string; closes_at: string;
  tally: { label: string; votes: number; won: boolean }[];
  choice: string | null; winner: string | null; outcome: string | null; votes: number; tied: boolean;
};
type Cast = (question: string, option: string) => Promise<string | null>;
const names: Record<string, string> = {
  stage_ban: 'Stage ban', stage_protect: 'Stage protection', item_frequency: 'Item frequency', smash_ball: 'Smash Balls',
  blind_swap_entry: 'Blind swap', rival: 'Rival', cpu_trade_approve: 'Fighter trade', item_roster: 'Item exchange', stage_music: 'Stage song',
};
const deadline = (date: string) => <time dateTime={date}>{etDay(date)} · {etTime(date)}</time>;

function Ballot({ q, game, cast }: { q: Question; game?: string; cast: Cast }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choice = q.options.find(o => o.id === q.myOptionId);
  const vote = (option: string) => start(async () => {
    setError(null);
    try { setError(await cast(q.id, option)); }
    catch { setError('Unable to save. Refresh to check your vote.'); }
  });
  return <fieldset className="ballot" disabled={pending}>
    <legend>{q.kind ? `${SUMMONS[q.kind].one} swap` : names[q.type] ?? 'Vote'}</legend>
    <b>{q.prompt}</b>{q.stage && game && stagePath(stageSlug(q.stage), game) && <Link className="stage-of" href={`/stages/${stageSlug(q.stage)}`} aria-label={q.stage}><StageImage slug={stageSlug(q.stage)} game={game} /></Link>}
    {q.type === 'stage_music' && q.options.length > 6 ? <select aria-label={q.prompt} value={q.myOptionId ?? ''} onChange={e => vote(e.target.value)}>
      <option value="" disabled>Choose a song</option>{q.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
    : <div className="row actions">{q.options.map(o =>
      <button key={o.id} type="button" aria-pressed={o.id === q.myOptionId}
        onClick={() => vote(o.id)}>{o.id === q.myOptionId && '✓ '}{q.type === 'stage_ban' || q.type === 'stage_protect' ? <StageName name={o.label} game={game} link={false} /> : o.label}</button>)}</div>}
    {q.type === 'stage_music' && <small className="muted">Your vote stays every week until you change it.</small>}
    {q.options.some(o => o.votes !== undefined) && <Tally rows={q.options} live />}
    <small role="status" className={error ? 'vote-error' : 'muted'}>
      {pending ? 'Saving…' : error ?? (choice ? `Saved · ${choice.label}` : '')}
    </small>
  </fieldset>;
}

function Tally({ rows, live = false }: { rows: {label: string; votes?: number; won?: boolean}[]; live?: boolean }) {
  const total = rows.reduce((n, r) => n + (r.votes ?? 0), 0);
  if (rows.length > 6) rows = rows.filter(r => r.votes || r.won); // a stage can have 100 songs
  return <div className="vote-tally">
    <small className="label">{live ? 'Live' : 'Final'} · {total} weighted {total === 1 ? 'vote' : 'votes'}</small>
    {rows.map((r, i) => <div className="vote-count" key={i}>
      <span>{r.won && '✓ '}{r.label}</span>
      <progress aria-label={r.label} max={total || 1} value={r.votes ?? 0} />
      <b>{r.votes ?? 0}</b>
    </div>)}
  </div>;
}

export function timeLeft(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  if (seconds <= 0) return 'Closed';
  const mm = Math.floor(seconds / 60);
  const hh = Math.floor(mm / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${hh >= 24 ? Math.floor(hh / 24) + 'd ' : ''}${hh ? pad(hh % 24) + ':' : ''}${pad(mm % 60)}:${pad(seconds % 60)} left`;
}

function WindowCard({ w, cast, propose }: { w: VotingWindow; cast: Cast; propose?: Propose }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (w.test_clock || !w.server_now) return;
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [w.server_now, w.test_clock]);
  const remaining = w.server_now ? Date.parse(w.closes_at) - Date.parse(w.server_now) - elapsed : null;
  const closed = remaining !== null && remaining <= 0;
  return <section className="card vote-window">
    <div className="vote-head">
      <div><small className="label">{w.season_name} · {w.cadence === 'weekly' ? 'Weekly' : 'Game day'}</small>
        <h2><Link href={`/teams/${w.cpu_team_id}`}>{w.team_name}</Link> <span className="pill">{w.shares} {w.shares === 1 ? 'share' : 'shares'}</span></h2></div>
      <div className="vote-clock">
        {remaining !== null && <strong role="timer">{w.test_clock && 'Test clock · '}{timeLeft(remaining)}</strong>}
        <small>Closes {deadline(w.closes_at)}</small>
      </div>
    </div>
    {closed ? <p>Voting closed.</p> : <>
      <div className="grid">{w.questions.map(q => <Ballot key={q.id} q={q} game={w.game_id} cast={cast} />)}</div>
      {w.cadence === 'weekly' ? <>
        {propose && w.trade_roster && <FighterTrade team={w.cpu_team_id} roster={w.trade_roster} propose={propose} />}
        {w.trade_roster && <Link href={`/teams/${w.cpu_team_id}/items`}>Propose an item exchange ›</Link>}
      </> : w.set_id && <Link href={`/sets/${w.set_id}`}>View match ›</Link>}
    </>}
  </section>;
}

export function Inbox({ windows, history, cast, propose }: { windows: VotingWindow[]; history: Decision[]; cast: Cast; propose?: Propose }) {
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
      {visible.length ? <p aria-live="polite"><strong>{questions.length - pending} of {questions.length} saved</strong></p>
        : <p className="notice">No ballots open.</p>}
      {visible.map(w => <WindowCard key={w.id} w={w} cast={cast} propose={propose} />)}
    </> : history.length ? <div className="grid vote-history">{history.map(h =>
      <article className="card" key={h.id}>
        <small className="label">{h.season_name} · {h.team_name}</small>
        <p><b>{h.prompt}</b></p>
        <p>{h.type === 'stage_music' ? 'Most votes' : 'Selected'} <strong>{h.tally.filter(o => o.won).map(o => o.label).join(', ') || h.winner || 'No votes'}</strong>{h.type !== 'stage_music' && h.tied && ' · tied, so picked at random'}{h.outcome && ` · ${h.outcome}`}</p>
        <p className="muted">Your vote · {h.choice ?? 'Abstained'}</p>
        <Tally rows={h.tally} />
        <small>{deadline(h.closes_at)}</small>
      </article>)}</div> : <p className="notice">No decisions yet.</p>}
  </>;
}
