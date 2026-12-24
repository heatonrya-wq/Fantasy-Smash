'use client';
import { useState } from 'react';
import * as act from '../app/admin/actions';
import { etDay, etTime } from '../lib/format';
import type { AdminVote, LeagueEditor, LeagueTeam } from '../lib/types';
import { draftIssues } from '../../api/src/domain/seasonRules';
import { nowIn } from '../lib/season-checks';
import { Checks, Options, Status, useEdit, type Option } from './admin-forms';
import type { LeagueRoom } from './admin-leagues';
import { LocalTime } from './local-time';
import { LinkTip, Why, Word } from './tip';

const when = (iso: string) => `${etDay(iso)}, ${etTime(iso)}`;

// Votes ---------------------------------------------------------------------------

function Decide({ q, open }: { q: AdminVote['questions'][number]; open: boolean }) {
  const e = useEdit({ picks: q.decided ?? q.winners ?? [] }), picks = e.value.picks, full = picks.length >= q.count;
  const pick = (id: string) => e.set({ picks: picks.includes(id) ? picks.filter(x => x !== id) : q.count === 1 ? [id] : [...picks, id] });
  return (
    <fieldset>
      <legend>{q.prompt}</legend>
      <p className="small muted">{q.voters === 1 ? '1 person has voted.' : `${q.voters} people have voted.`} {q.decided ? 'An admin set the result.' : open ? '' : q.winners?.length ? '' : 'Nobody won.'}</p>
      {q.options.map(o => <p key={o.id}><label className="check"><Why reason={q.count > 1 && full && !picks.includes(o.id) && `${q.count} are already chosen. Untick one first.`}><input type={q.count === 1 ? 'radio' : 'checkbox'} name={q.id} checked={picks.includes(o.id)} disabled={q.count > 1 && full && !picks.includes(o.id)} onChange={() => pick(o.id)} /></Why> {o.label} <span className="muted">{o.votes}</span></label></p>)}
      <span className="acts">
        <button type="button" disabled={e.busy || (!e.changed && Boolean(q.decided))} onClick={() => e.run(() => act.decideVote(q.id, picks))}>Make this the result</button>
        {q.decided && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.decideVote(q.id, null))}>Let the votes decide</button>}
      </span> <Status state={e.state} />
    </fieldset>
  );
}

export function VoteCard({ v }: { v: AdminVote }) {
  const e = useEdit({ closesAt: '' }), open = v.status === 'open';
  return (
    <details className="card">
      <summary><b>{v.team}</b> <span className="muted">{v.setId ? 'match vote' : `week ${v.week} vote`}, {open ? 'closes' : 'closed'} {when(v.closesAt)}</span> <span className="pill">{v.locked ? 'Match locked' : open ? 'Open' : 'Closed'}</span></summary>
      {v.questions.length ? v.questions.map(q => <Decide key={`${q.id} ${q.decided} ${q.winners}`} q={q} open={open} />) : <p className="muted">No questions yet.</p>}
      {!v.locked && (
        <div className="row actions">
          <LocalTime label={open ? 'New closing time (your time zone)' : 'Open again until (your time zone)'} value={e.value.closesAt} onChange={closesAt => e.set({ closesAt })}><span className="small muted">Latest: {when(v.latest)} ET</span></LocalTime>
          <button type="button" disabled={e.busy || !e.value.closesAt} onClick={() => e.run(() => act.timeVote(v.id, { closesAt: e.value.closesAt }))}>{open ? 'Change closing time' : 'Open again'}</button>
          {open && <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Close ${v.team}’s vote now?`)) e.run(() => act.timeVote(v.id, { close: true })); }}>Close now</button>}
          <Status state={e.state} />
        </div>
      )}
    </details>
  );
}

// Trades and waivers ----------------------------------------------------------------

const TRADE: Record<string, string> = { proposed: 'Offered', accepted: 'Accepted, waiting', vetoed: 'Blocked', rejected: 'Turned down', cancelled: 'Called off', completed: 'Done', expired: 'Fell through' };

export function Moves({ league, fighters }: { league: LeagueEditor; fighters: Option[] }) {
  const e = useEdit({}), team = new Map(league.teams.map(t => [t.id, t.name])), name = new Map(fighters.map(f => [f.id, f.name]));
  const run = (question: string, what: () => Promise<act.Result>) => { if (confirm(question)) e.run(what); };
  const gives = (t: LeagueEditor['trades'][number], id: string) => t.items.filter(i => i.teamId === id).map((i, n) => <span key={i.fighterId}>{n > 0 && ', '}<LinkTip kind="fighter" id={i.fighterId}>{name.get(i.fighterId)}</LinkTip></span>);
  const owner = (id: string) => <LinkTip kind="fantasy" id={id}>{team.get(id)}</LinkTip>, fighter = (id: string) => <LinkTip kind="fighter" id={id}>{name.get(id)}</LinkTip>;
  return (<>
    {league.trades.length ? (
      <div className="table-wrap"><table><thead><tr><th>Trade</th><th>Offered</th><th>Status</th><th aria-label="Actions" /></tr></thead>
        <tbody>{league.trades.map(t => (
          <tr key={t.id}><td>{owner(t.fromId)} gives {gives(t, t.fromId)}; {owner(t.toId)} gives {gives(t, t.toId)}</td><td>{when(t.at)}</td>
            <td>{TRADE[t.status]}{t.status === 'accepted' && t.vetoUntil && <span className="small muted"><Word k="veto">Vetoes</Word> until {when(t.vetoUntil)}, {t.vetoes} so far</span>}</td>
            <td><span className="acts">
              {t.status === 'accepted' && <button type="button" disabled={e.busy} onClick={() => run('Let this trade go through now?', () => act.ruleOnTrade(t.id, 'finish'))}>Approve</button>}
              {['proposed', 'accepted'].includes(t.status) && <button type="button" disabled={e.busy} onClick={() => run('Block this trade?', () => act.ruleOnTrade(t.id, 'block'))}>Block</button>}
              {t.status === 'completed' && <button type="button" disabled={e.busy} onClick={() => run('Give both teams their fighters back?', () => act.ruleOnTrade(t.id, 'reverse'))}>Reverse</button>}
            </span></td></tr>
        ))}</tbody></table></div>
    ) : <p className="muted">No trades yet.</p>}
    {league.claims.length ? (<>
      <div className="table-wrap"><table><thead><tr><th><Word k="waivers">Waiver claim</Word></th><th>Made</th><th aria-label="Actions" /></tr></thead>
        <tbody>{league.claims.map(c => (
          <tr key={c.id}><td>{owner(c.teamId)} adds {fighter(c.add)}{c.drop && <>, drops {fighter(c.drop)}</>}</td><td>{when(c.at)}</td>
            <td><span className="acts"><button type="button" disabled={e.busy} onClick={() => run('Give them this fighter now, ahead of everyone else’s claims?', () => act.ruleOnClaim(c.id, 'approve'))}>Approve now</button>
              <button type="button" disabled={e.busy} onClick={() => run('Drop this claim?', () => act.ruleOnClaim(c.id, 'cancel'))}>Cancel</button></span></td></tr>
        ))}</tbody></table></div>
      <button type="button" disabled={e.busy} onClick={() => run('Settle every waiting claim now, in waiver order?', () => act.waiversNow(league.id))}>Run waivers now</button>
    </>) : <p className="muted">No waiver claims waiting.</p>}
    <p><Status state={e.state} done="Done." /></p>
  </>);
}

/** People who want to join a manager season. A young account can be someone's second one. */
export function Asks({ league }: { league: LeagueEditor }) {
  const e = useEdit({}), full = league.teams.length >= league.settings.maxTeams;
  return (<>
    {league.asks.length > 0 && <div className="table-wrap"><table><thead><tr><th>Who</th><th>Team name</th><th>Account since</th><th className="col-wide">Asked</th><th aria-label="Actions" /></tr></thead>
      <tbody>{league.asks.map(a => (
        <tr key={a.id}><td>{a.handle}</td><td>{a.teamName}</td><td>{etDay(a.accountSince)}</td><td className="col-wide">{when(a.at)}</td>
          <td><span className="acts"><Why reason={!e.busy && full && 'The league is full.'}><button type="button" disabled={e.busy || full} onClick={() => e.run(() => act.answerAsk(a.id, true))}>Let in</button></Why>
            <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Turn ${a.handle} down? They can’t ask again.`)) e.run(() => act.answerAsk(a.id, false)); }}>Turn down</button></span></td></tr>
      ))}</tbody></table></div>}
    <p><Status state={e.state} done="Done." /></p>
  </>);
}

/** Trades between the owners of a manager season. */
export function OwnerTrades({ trades }: { trades: NonNullable<LeagueEditor['managerTrades']> }) {
  const e = useEdit({}), list = (names: string[]) => names.join(', ') || 'nothing';
  return trades.length ? (<>
    <div className="table-wrap"><table><thead><tr><th>Trade</th><th>Accepted</th><th aria-label="Actions" /></tr></thead>
      <tbody>{trades.map(t => (
        <tr key={t.id}><td>{t.from} gave {list(t.gives)}; {t.to} gave {list(t.gets)}</td><td>{when(t.at)}{t.fromWeek && <span className="small muted"> from week {t.fromWeek}</span>}</td>
          <td>{t.undone ? <span className="small muted">Undone{t.undone.by && ` by ${t.undone.by}`}{t.undone.fromWeek && `, from week ${t.undone.fromWeek}`}</span>
            : <><Why reason={!e.busy && t.stop}><button type="button" disabled={e.busy || !!t.stop} onClick={() => { if (confirm('Undo this trade? Weeks that have locked stay as they are.')) e.run(() => act.undoManagerTrade(t.id)); }}>Undo</button></Why>{t.stop && <span className="small muted"> {t.stop}</span>}</>}</td></tr>
      ))}</tbody></table></div>
    <p><Status state={e.state} done="Undone." /></p>
  </>) : <p className="muted">No trades yet.</p>;
}

/** Points on top of what the starters score that week. */
export function PointsLine({ t, week }: { t: LeagueTeam; week: number }) {
  const e = useEdit({ points: t.adjustment }), v = e.value.points;
  return (
    <form className="row actions" onSubmit={x => { x.preventDefault(); e.run(() => act.adjustPoints(t.id, week, v)); }}>
      <label><LinkTip kind="fantasy" id={t.id}>{t.name}</LinkTip><input type="number" required step="0.01" min={-1000} max={1000} value={Number.isNaN(v) ? '' : v} onChange={x => e.set({ points: x.target.valueAsNumber })} /></label>
      <button disabled={e.busy || !e.changed || Number.isNaN(v)}>Save</button><Status state={e.state} />
    </form>
  );
}

// Drafts ------------------------------------------------------------------------------

/** Starting a draft in a chosen order, and everything that needs an admin while it runs. */
export function DraftControls({ league, fighters }: { league: LeagueEditor; fighters: Option[] }) {
  const e = useEdit({ order: league.teams.map(t => t.id), seconds: league.draft?.pickSeconds ?? 90, fighterId: '' }), v = e.value, d = league.draft;
  const team = new Map(league.teams.map(t => [t.id, t.name])), taken = new Set(league.teams.flatMap(t => t.roster));
  const step = (input: object, question?: string) => { if (!question || confirm(question)) e.run(() => act.runDraft(league.id, input)); };
  const move = (i: number, by: number) => { const order = [...v.order]; [order[i], order[i + by]] = [order[i + by]!, order[i]!]; e.set({ order }); };
  if (!d) {
    if (league.status !== 'forming') return null;
    return (
      <div className="card profile">
        <ol>{v.order.map((id, i) => <li key={id}>{team.get(id)} <button type="button" aria-label={`Move ${team.get(id)} up`} disabled={!i} onClick={() => move(i, -1)}>↑</button> <button type="button" aria-label={`Move ${team.get(id)} down`} disabled={i === v.order.length - 1} onClick={() => move(i, 1)}>↓</button></li>)}</ol>
        <span className="acts"><Why reason={!e.busy && league.teams.length < 2 && 'A draft needs at least two teams.'}><button type="button" disabled={e.busy || league.teams.length < 2} onClick={() => step({ action: 'start', order: v.order }, 'Start this draft now, in this order?')}>Start in this order</button></Why>
          <Why reason={!e.busy && league.teams.length < 2 && 'A draft needs at least two teams.'}><button type="button" disabled={e.busy || league.teams.length < 2} onClick={() => step({ action: 'start' }, 'Start this draft now, in a random order?')}>Start in a random order</button></Why></span>
        <Status state={e.state} done="Started." />
      </div>
    );
  }
  const running = ['live', 'paused'].includes(d.status), now = d.picks.find(p => p.number === d.currentPick);
  return (
    <div className="card profile">
      {running && (<>
        {d.status === 'live' && now && <label>Pick {now.number}, for {team.get(now.teamId)}<select value={v.fighterId} onChange={x => e.set({ fighterId: x.target.value })}><option value="">From their list, or the best one left</option><Options list={fighters.filter(f => !taken.has(f.id)).sort((a, b) => a.name.localeCompare(b.name))} /></select></label>}
        <span className="acts">{d.status === 'live' && <button type="button" disabled={e.busy} onClick={() => step({ action: 'pick', fighterId: v.fighterId })}>Make this pick</button>}
          <button type="button" disabled={e.busy || d.currentPick < 2} onClick={() => step({ action: 'undo' }, 'Take back the last pick?')}>Take back the last pick</button></span>
        <label>Seconds for each pick<input type="number" min={10} max={32000} value={Number.isNaN(v.seconds) ? '' : v.seconds} onChange={x => e.set({ seconds: x.target.valueAsNumber })} /></label>
        <button type="button" disabled={e.busy || Number.isNaN(v.seconds) || v.seconds === d.pickSeconds} onClick={() => step({ action: 'clock', seconds: v.seconds })}>Save and restart the clock</button>
      </>)}
      <button type="button" disabled={e.busy} onClick={() => step({ action: 'restart' }, 'Throw away every pick?')}>Start the draft over</button>
      <Status state={e.state} done="Done." />
    </div>
  );
}

// Leagues and chat ------------------------------------------------------------------------

export function NewLeague({ seasonId, room }: { seasonId: string; room: LeagueRoom }) {
  const e = useEdit({ name: '', commissioner: '', teamName: '', visibility: 'public', maxTeams: 8, draftAt: '' }), v = e.value, stops = draftIssues(v.draftAt, room.opens, nowIn(room)).map(i => i.text);
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.makeLeague(seasonId, v)); }}>
      <label>League name<input required maxLength={40} value={v.name} onChange={x => e.set({ name: x.target.value })} /></label>
      <label>Commissioner’s handle<input required maxLength={20} value={v.commissioner} onChange={x => e.set({ commissioner: x.target.value })} /></label>
      <label>Their team’s name<input required maxLength={40} value={v.teamName} onChange={x => e.set({ teamName: x.target.value })} /></label>
      <label>Who can see it<select value={v.visibility} onChange={x => e.set({ visibility: x.target.value })}><option value="public">Everyone</option><option value="private">Only its members</option></select></label>
      <label>Teams<input type="number" required min={2} max={12} value={Number.isNaN(v.maxTeams) ? '' : v.maxTeams} onChange={x => e.set({ maxTeams: x.target.valueAsNumber })} /></label>
      <LocalTime label="Draft (your time zone, optional)" value={v.draftAt} onChange={draftAt => e.set({ draftAt })} />
      <Checks stops={stops} />
      <Why reason={!e.busy && stops[0]}><button disabled={e.busy || stops.length > 0}>{e.busy ? 'Making…' : 'Make league'}</button></Why><Status state={e.state} done="Made." />
    </form>
  );
}

export function LeagueDoor({ league }: { league: LeagueEditor }) {
  const e = useEdit({}), [name, setName] = useState('');
  return (
    <div className="card profile">
      <p>Invite code: <b>{league.inviteCode ?? 'none'}</b></p>
      <button type="button" disabled={e.busy} onClick={() => { if (confirm('Make a new code? Old invite links stop working.')) e.run(() => act.newInvite(league.id)); }}>New invite code</button>
      <label>To delete this league, type its name<input value={name} onChange={x => setName(x.target.value)} /></label>
      <button type="button" disabled={e.busy || name !== league.settings.name} onClick={() => { if (confirm(`Delete ${league.settings.name}?`)) e.run(() => act.deleteLeague(league.id, name)); }}>Delete league</button>
      <Status state={e.state} done="Done." />
    </div>
  );
}

const PLACE = { offer: 'Trade', chat: 'Chat', show: 'Show', draft: 'Draft' };

/** Who runs each AI owner, and what they have said. */
export function AiOwners({ league }: { league: LeagueEditor }) {
  const e = useEdit({}), t = league.talk, early = ['forming', 'drafting'].includes(league.status), [made, setMade] = useState<{ name: string; key?: string; error?: string } | null>(null);
  return (<>
    <div className="table-wrap"><table><thead><tr><th>Owner</th><th>Run by</th><th aria-label="Actions" /></tr></thead><tbody>{t.owners.map(o => (
      <tr key={o.id}>
        <td>{early ? <select aria-label={`Character of ${o.name}`} disabled={e.busy} value={o.character} onChange={x => e.run(() => act.setAiOwner(o.id, { character: x.target.value }))}><Options list={t.characters.filter(c => c.id === o.character || !t.owners.some(x => x.character === c.id))} /></select> : o.name}</td>
        <td><select aria-label={`Who runs ${o.name}`} disabled={e.busy} value={o.kind} onChange={x => { const kind = x.target.value; if (kind === 'claude' || confirm(`Take ${o.name} back from Claude? Its key stops working.`)) e.run(() => act.setAiOwner(o.id, { kind })); }}><option value="computer">The site</option><option value="claude">Claude</option></select></td>
        <td><span className="acts">
          {o.kind === 'claude' && <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Make a key for ${o.name}? An older one stops working.`)) e.run(async () => { const r = await act.keyForClaude(o.id); setMade({ name: o.name, ...r }); return r.error ? { error: r.error } : {}; }); }}>Make a key</button>}
          <button type="button" disabled={e.busy} onClick={() => e.run(() => act.setAiOwner(o.id, { silenced: !o.silenced }))}>{o.silenced ? 'Let it talk' : 'Silence'}</button></span></td>
      </tr>))}</tbody></table></div>
    <Status state={e.state} />
    {made?.key && <div className="notice" role="status"><p><b>The key for {made.name}. Copy it now. It is shown only once.</b></p><p><code className="secret">{made.key}</code></p><button type="button" onClick={() => navigator.clipboard.writeText(made.key!)}>Copy</button> <a href="/manager-guide">What Claude needs to know</a></div>}
    <p className="small">{t.spent.key ? `Claude has cost $${t.spent.draft.toFixed(2)} of $${t.spent.draftLimit} for this draft, and $${t.spent.month.toFixed(2)} of $${t.spent.monthLimit} this month in all seasons.${t.spent.failed ? ` ${t.spent.failed} of ${t.spent.calls} calls went wrong.` : ''}` : 'The server has no Claude key, so AI owners use written lines.'}</p>
    {t.lines.length > 0 && <details><summary>What they said</summary><div className="table-wrap"><table><thead><tr><th>Line</th><th>By</th><th>Where</th><th>When</th><th aria-label="Actions" /></tr></thead><tbody>{t.lines.map(l => (
      <tr key={l.id}><td>{l.body ?? <span className="muted">In an open offer</span>}</td><td>{l.by}</td><td>{PLACE[l.place]}</td><td>{when(l.at)}</td>
        <td><button type="button" disabled={e.busy} onClick={() => { if (confirm('Hide this line everywhere?')) e.run(() => act.hideAiLine(l.id)); }}>Hide</button></td></tr>))}</tbody></table></div></details>}
  </>);
}

export function LeagueChat({ league }: { league: LeagueEditor }) {
  const e = useEdit({ body: '' }), v = e.value;
  return (<>
    <form className="row actions" onSubmit={x => { x.preventDefault(); e.run(() => act.tellLeague(league.id, v.body)); }}>
      <input aria-label="Message to this league" required maxLength={1000} placeholder="Message to everyone in this league" value={v.body} onChange={x => e.set({ body: x.target.value })} />
      <button disabled={e.busy}>Send</button><Status state={e.state} done="Done." />
    </form>
    {league.messages.length > 0 && (
      <div className="table-wrap"><table><thead><tr><th>Message</th><th>By</th><th>When</th><th aria-label="Actions" /></tr></thead>
        <tbody>{league.messages.map(m => (
          <tr key={m.id}><td>{m.body}</td><td>{m.handle ?? 'The site'}</td><td>{when(m.at)}</td>
            <td><span className="acts"><button type="button" disabled={e.busy} onClick={() => { if (confirm('Delete this message for everyone?')) e.run(() => act.deleteMessage(m.id)); }}>Delete</button>
              {m.userId && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.saveUser(m.userId!, { muted: !m.muted }))}>{m.muted ? 'Unmute' : 'Mute'} {m.handle} in every league</button>}</span></td></tr>
        ))}</tbody></table></div>
    )}
  </>);
}
