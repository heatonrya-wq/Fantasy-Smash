'use client';
import { useEffect, useState, useTransition } from 'react';
import { createLeague, joinLeague, removeTeam, startDraft, updateLeague, type Result } from '../app/leagues/actions';
import { useForm } from './use-form';

const Status = ({ state, done }: { state: Result; done?: string }) => <p role="status" className={state.error ? 'bad' : ''}>{state.error ?? (state.ok ? done : '')}</p>;

/** A time in the visitor's own time zone, sent as an exact moment. */
function DraftTime({ value }: { value?: string | null }) {
  const [local, setLocal] = useState('');
  // The server doesn't know the visitor's time zone, so the stored time is filled in here.
  useEffect(() => {
    if (!value) return setLocal('');
    const d = new Date(value);
    setLocal(new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  }, [value]);
  const at = local ? new Date(local) : null;
  return (
    <label>Draft time (your time zone, optional)
      <input type="datetime-local" value={local} onChange={e => setLocal(e.target.value)} />
      <input type="hidden" name="draftAt" value={at && !Number.isNaN(at.getTime()) ? at.toISOString() : ''} />
      <span className="small muted">The draft starts by itself then. The commissioner can also start it at any time.</span>
    </label>
  );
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
export function JoinLeagueForm({ leagueId, code }: { leagueId?: string; code?: string }) {
  const { state, busy, onSubmit } = useForm<Result>(joinLeague);
  return (
    <form className="card profile" onSubmit={onSubmit}>
      {leagueId ? <input type="hidden" name="leagueId" value={leagueId} /> : <label>Invite code<input name="code" defaultValue={code} required autoCapitalize="none" spellCheck={false} /></label>}
      <label>Your team name<input name="teamName" required maxLength={40} /></label>
      <button disabled={busy}>{busy ? 'Joining…' : 'Join league'}</button>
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
export const StartDraft = ({ leagueId, teams }: { leagueId: string; teams: number }) =>
  <ConfirmButton label="Start the draft" question={`Start the draft now with ${teams} teams? Nobody can join after this.`} run={() => startDraft(leagueId)} />;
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
