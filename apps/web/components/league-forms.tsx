'use client';
import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { createLeague, joinLeague, removeTeam, startDraft, updateLeague, type Result } from '../app/leagues/actions';
import { LocalTime } from './local-time';
import { useForm } from './use-form';

const Status = ({ state, done }: { state: Result; done?: string }) => <p role="status" className={state.error ? 'bad' : ''}>{state.error ?? (state.ok ? done : '')}</p>;

function DraftTime({ value }: { value?: string | null }) {
  const [at, setAt] = useState(value ?? '');
  useEffect(() => setAt(value ?? ''), [value]);
  return (<>
    <LocalTime label="Draft starts (your time zone, optional)" value={at} onChange={setAt} />
    <input type="hidden" name="draftAt" value={at} />
  </>);
}

function LeagueFields({ name, visibility = 'private', maxTeams = 6, draftAt }: { name?: string; visibility?: string; maxTeams?: number; draftAt?: string | null }) {
  return (<>
    <label>League name<input name="name" defaultValue={name} required maxLength={40} /></label>
    <label>Who can join<select name="visibility" defaultValue={visibility}><option value="private">Only people with the invite code</option><option value="public">Anyone</option></select></label>
    <label>Most teams<select name="maxTeams" defaultValue={maxTeams}>{Array.from({ length: 11 }, (_, i) => i + 2).map(n => <option key={n}>{n}</option>)}</select></label>
    <DraftTime value={draftAt} />
  </>);
}

export function CreateLeagueForm({ seasonId }: { seasonId: string }) {
  const { state, busy, onSubmit } = useForm<Result>(createLeague);
  return (
    <form className="card profile" onSubmit={onSubmit}>
      <input type="hidden" name="seasonId" value={seasonId} />
      <LeagueFields />
      <label>Your team name<input name="teamName" required maxLength={40} /></label>
      <button disabled={busy}>{busy ? 'Creating…' : 'Create league'}</button>
      <Status state={state} />
    </form>
  );
}

/** With a league it joins that public league. Without one it asks for an invite code. */
export function JoinLeagueForm({ leagueId, code, ask }: { leagueId?: string; code?: string; /** An admin has to let people in. */ ask?: boolean }) {
  const { state, busy, onSubmit } = useForm<Result>(joinLeague);
  if (state.asked) return <p className="notice" role="status">You asked to join {state.asked}. You’ll get an answer in your <Link href="/notifications">inbox</Link>.</p>;
  return (
    <form className="card profile" onSubmit={onSubmit}>
      {leagueId ? <input type="hidden" name="leagueId" value={leagueId} /> : <label>Invite code<input name="code" defaultValue={code} required autoCapitalize="none" spellCheck={false} /></label>}
      <label>Your team name<input name="teamName" required maxLength={40} /></label>
      <button disabled={busy}>{ask ? (busy ? 'Asking…' : 'Ask to join') : busy ? 'Joining…' : 'Join league'}</button>
      <Status state={state} />
    </form>
  );
}

export function LeagueSettings({ league }: { league: { id: string; name: string; visibility: string; max_teams: number; draft_at: string | null } }) {
  const { state, busy, onSubmit } = useForm<Result>(updateLeague.bind(null, league.id));
  return (
    <details>
      <summary>League settings</summary>
      <form className="card profile" onSubmit={onSubmit}>
        <LeagueFields key={`${league.name}|${league.visibility}|${league.max_teams}`} name={league.name} visibility={league.visibility} maxTeams={league.max_teams} draftAt={league.draft_at} />
        <button disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
        <Status state={state} done="Saved." />
      </form>
    </details>
  );
}

function ConfirmButton({ label, question, run }: { label: string; question: string; run: () => Promise<Result> }) {
  const [state, setState] = useState<Result>({});
  const [busy, start] = useTransition();
  return (<>
    <button type="button" disabled={busy} onClick={() => { if (confirm(question)) start(async () => setState(await run())); }}>{label}</button>
    {state.error && <span role="status" className="bad">{state.error}</span>}
  </>);
}
export const StartDraft = ({ leagueId, teams, manager = false }: { leagueId: string; teams: number; /** AI owners take the places nobody has. */ manager?: boolean }) =>
  <ConfirmButton label="Start the draft" question={manager ? 'Start the draft now? AI owners take the empty places, and nobody can join after this.' : `Start the draft now with ${teams} teams? Nobody can join after this.`} run={() => startDraft(leagueId)} />;
export const RemoveTeam = ({ leagueId, team, own }: { leagueId: string; team: { id: string; name: string }; own?: boolean }) =>
  <ConfirmButton label={own ? 'Leave league' : 'Remove'} question={own ? 'Leave this league?' : `Remove ${team.name} from the league?`} run={() => removeTeam(leagueId, team.id)} />;

export function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="card row invite">
      <span>Invite code <b className="code">{code}</b></span>
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(`${location.origin}/leagues/join?code=${code}`); setCopied(true); }}>{copied ? 'Link copied' : 'Copy invite link'}</button>
    </div>
  );
}
