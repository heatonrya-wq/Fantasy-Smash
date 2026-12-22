'use client';
import { useState, useTransition } from 'react';
import type { FighterRow } from '../../../../lib/types';
import { Why, Word } from '../../../../components/tip';
import { FighterLink, Section } from '../../../../components/ui';
import { etDay, etTime, pts } from '../../../../lib/format';

type Claim = { id: string; fantasy_team_id: string; add_fighter_id: string; drop_fighter_id: string | null;
  week_number: number; status: string; processed_at: string | null; created_at: string };
type Trade = { id: string; proposer_id: string; counterparty_id: string; status: string; proposed_at: string;
  veto_deadline: string | null; completed_at: string | null; accepted_at: string | null;
  give: string[]; receive: string[]; vetoes: number; voted: boolean };
export type Board = {
  mine: string; now: string; week: number; order: string; priority: string[]; deadline: number; vetoHours: number; vetoesNeeded?: number; claimHour?: number | null;
  teams: {id: string; name: string; roster: string[]}[]; claims: Claim[]; trades: Trade[];
};
export type Change = {action: 'claim'; add: string; drop: string | null}
  | {action: 'offer'; toTeamId: string; give: string[]; get: string[]}
  | {action: 'withdraw' | 'reject' | 'cancel' | 'accept' | 'veto'; id: string};

const tabs = ['Free agents','Waivers','Trades','History'] as const;
type Tab = typeof tabs[number];
const date = (iso: string) => etDay(iso) + ' · ' + etTime(iso);
const etHour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'} ET`;
const toggle = (ids: string[], id: string) => ids.includes(id) ? ids.filter(x => x !== id) : [...ids,id];

export function Roster({ board: b, fighters, size, open, submit }: {
  board: Board; fighters: FighterRow[]; size: number; open: boolean; submit: (change: Change) => Promise<string | null>;
}) {
  const teams = new Map(b.teams.map(t => [t.id,t]));
  const me = teams.get(b.mine)!, needed = b.vetoesNeeded ?? Math.floor((b.teams.length - 2) / 2) + 1;
  const others = b.teams.filter(t => t.id !== me.id);
  const names = new Map(fighters.map(f => [f.id,f]));
  const fighter = (id: string) => names.get(id)?.name ?? 'Unknown fighter';
  const team = (id: string) => teams.get(id)?.name;
  const owned = new Set(b.teams.flatMap(t => t.roster));
  const order = b.priority.indexOf(me.id) + 1;
  const canTrade = open && b.week <= b.deadline;
  const pending = b.claims.filter(c => c.status === 'pending');
  const active = b.trades.filter(t => ['accepted','proposed'].includes(t.status));
  const [tab, setTab] = useState<Tab>(active.length ? 'Trades' : pending.length ? 'Waivers' : open ? 'Free agents' : 'History');
  const [add, setAdd] = useState('');
  const [drop, setDrop] = useState('');
  const [partner, setPartner] = useState(others[0]?.id ?? '');
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<string[]>([]);
  const [sort, setSort] = useState('points');
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const other = teams.get(partner);
  const available = fighters.filter(f => !owned.has(f.id)).sort((a,z) =>
    sort === 'level' ? z.level-a.level : sort === 'name' ? a.name.localeCompare(z.name) : z.season_points-a.season_points);
  const full = me.roster.length >= size;
  const selected = available.find(f => f.id === add);
  function act(change: Change, message: string) {
    setError(''); setNotice('');
    start(async () => {
      const problem = await submit(change);
      if (problem) { setError(problem); return; }
      if (change.action === 'claim') { setAdd(''); setDrop(''); setTab('Waivers'); }
      if (change.action === 'offer') { setGet([]); setGive([]); }
      setNotice(message);
    });
  }
  const claimText = (c: Claim) => <><b>{team(c.fantasy_team_id)}</b> · Add {fighter(c.add_fighter_id)}
    {c.drop_fighter_id && <> · Drop {fighter(c.drop_fighter_id)}</>}</>;
  const tradeText = (t: Trade) => <><b>{team(t.proposer_id)}</b> sends {t.give.map(fighter).join(', ')}<br />
    <b>{team(t.counterparty_id)}</b> sends {t.receive.map(fighter).join(', ')}</>;
  const history = [
    ...b.claims.filter(c => c.status !== 'pending').map(c => ({ id:c.id, status:c.status,
      label:'Waiver', when:c.processed_at ?? c.created_at, text:claimText(c) })),
    ...b.trades.filter(t => !active.includes(t)).map(t => ({ id:t.id, status:t.status,
      label:'Trade', when:t.completed_at ?? t.accepted_at ?? t.proposed_at, text:tradeText(t) })),
  ].sort((a,z) => Date.parse(z.when)-Date.parse(a.when));
  function picks(label: string, roster: string[], ids: string[], update: (next: string[]) => void) {
    return <fieldset className="card"><legend>{label} · {ids.length}</legend>
      {roster.map(id => <label key={id}><input type="checkbox" checked={ids.includes(id)}
        onChange={() => update(toggle(ids,id))} /> {fighter(id)}
        <span className="small muted">{pts(names.get(id)?.season_points ?? 0)} pts</span></label>)}
    </fieldset>;
  }
  return <>
    <div className="card move-row"><strong>{me.name}</strong><span>Week {b.week}</span>
      <span>{me.roster.length}/{size} rostered</span><span><Word k="waiverOrder">Waiver priority</Word> #{order} of {b.teams.length}</span></div>
    <nav className="seg" aria-label="Roster management">{tabs.map(t => {
      const count = t === 'Waivers' ? pending.length : t === 'Trades' ? active.length : 0;
      return <button key={t} className={tab === t ? 'on' : ''} aria-pressed={t === tab} disabled={busy}
        onClick={() => {setTab(t); setError(''); setNotice('');}}>{t}{count ? ' ('+count+')' : ''}</button>;
    })}</nav>
    {!open && <p className="notice">Roster changes are closed.</p>}
    <div role="status">{busy ? 'Saving…' : notice}</div>
    {error && <p role="alert">{error}</p>}
    {tab === 'Free agents' && <>
      <Section title="Available fighters"><label>Sort by <select value={sort} onChange={e => setSort(e.target.value)}>
        <option value="points">Season points</option><option value="level">Level</option><option value="name">Name</option>
      </select></label></Section>
      <p className="small muted">Open a fighter for game stats. {b.claimHour == null ? 'Claims settle after the last set of the week.' : `Claims settle every day at ${etHour(b.claimHour)}. With a fighter who has played this week, they wait until it ends.`}</p>
      {!available.length && <p className="notice">All fighters are rostered.</p>}
      {available.map(f => {
        const claimed = pending.some(c => c.add_fighter_id === f.id);
        return <article className="card" key={f.id}>
          <div className="move-row"><FighterLink f={f} /><span>{pts(f.season_points)} pts</span>
            {open && <Why reason={!busy && claimed && `You already claimed ${f.name}. Cancel it under Waivers to change it.`}><button disabled={busy || claimed} aria-expanded={add === f.id} onClick={() => {
              setAdd(add === f.id ? '' : f.id); setDrop(''); setNotice('');
            }}>{claimed ? 'Pending' : add === f.id ? 'Close' : 'Claim'}</button></Why>}</div>
          {open && !claimed && selected?.id === f.id && <div className="move-row claim">
            <label>Drop <select value={drop} onChange={e => setDrop(e.target.value)}>
              <option value="">{full ? 'Choose a fighter' : 'Nobody'}</option>
              {me.roster.map(id => <option key={id} value={id}>{fighter(id)}</option>)}</select></label>
            <Why reason={!busy && full && !drop && 'Your roster is full. Choose who to drop first.'}><button className="btn" disabled={busy || (full && !drop) || (!!drop && !me.roster.includes(drop))}
              onClick={() => act({action:'claim',add,drop:drop || null},'Claim submitted for '+f.name+'.')}>Submit claim</button></Why>
          </div>}
        </article>;
      })}
    </>}
    {tab === 'Waivers' && <>
      <Section title="My claims" />
      <p className="small muted">Private until awarded. Claims are considered in submission order. If two claims drop the same fighter, only one can succeed.</p>
      {!pending.length && <p className="notice">No pending claims. Choose a fighter under Free agents.</p>}
      {pending.map((c,i) => <article className="card move-row" key={c.id}>
        <span>#{i+1} · {claimText(c)}</span>
        <button disabled={busy} onClick={() => act({action:'withdraw',id:c.id},'Claim cancelled.')}>Cancel claim</button>
      </article>)}
      <Section title="Waiver order" />
      <p>{b.order === 'standings' ? 'Lowest record goes first. The order updates after weekly results.' : 'Rolling priority. A winning team moves to the back.'}</p>
      <ol>{b.priority.map(id => <li key={id}>{team(id)} {id === me.id && <strong className="pill">You</strong>}</li>)}</ol>
    </>}
    {tab === 'Trades' && <>
      <Section title="Open trades" />
      {!active.length && <p className="notice">No offers or trades under review.</p>}
      {active.map(t => {
        const incoming = t.counterparty_id === me.id, outgoing = t.proposer_id === me.id;
        const review = t.veto_deadline && Date.parse(t.veto_deadline) > Date.parse(b.now);
        return <article className="card" key={t.id}>
          <strong className="pill">{t.status === 'proposed' ? incoming ? 'Incoming' : 'Sent' : review ? 'Under review' : 'Awaiting settlement'}</strong>
          <p>{tradeText(t)}</p>
          {t.status === 'proposed' ? <div className="move-row">
            {incoming && <><Why reason={!busy && !canTrade && (open ? `Trading closed after week ${b.deadline}.` : 'Roster changes are closed.')}><button disabled={busy || !canTrade} className="btn" onClick={() => act({action:'accept',id:t.id},'Trade accepted.')}>Accept</button></Why>
              <button disabled={busy} onClick={() => act({action:'reject',id:t.id},'Offer rejected.')}>Reject</button></>}
            {outgoing && <button disabled={busy} onClick={() => act({action:'cancel',id:t.id},'Offer withdrawn.')}>Withdraw offer</button>}
          </div> : review ? <div className="move-row">
            <span>Review ends {date(t.veto_deadline!)} · {t.vetoes} of {needed} vetoes needed</span>
            {!incoming && !outgoing && <Why reason={!busy && t.voted && 'You already vetoed this trade.'}><button disabled={busy || t.voted} onClick={() => act({action:'veto',id:t.id},'Veto recorded.')}>{t.voted ? 'Veto recorded' : 'Veto'}</button></Why>}
          </div> : <p className="small muted">Locked fighters move after the week closes.</p>}
        </article>;
      })}
      <Section title="Propose a trade" />
      <p>{canTrade ? 'Trade through week '+b.deadline+'. ' : 'Trading is closed. '}
        {b.vetoHours ? 'Other owners have '+b.vetoHours+' hours to veto. '+needed+(needed === 1 ? ' veto blocks' : ' vetoes block')+' a trade.' : 'This league has no veto period.'}</p>
      {canTrade && other && <>
        <label>Trade with <select value={partner} onChange={e => {setPartner(e.target.value); setGet([]);}}>
          {others.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <div className="swap">{picks('You send',me.roster,give,setGive)}{picks('You receive',other.roster,get,setGet)}</div>
        <div className="move-row"><span>Select the same number on each side.</span>
          <Why reason={!busy && (!give.length ? 'Choose who you send first.' : give.length !== get.length && `Choose the same number on each side. You send ${give.length} and receive ${get.length}.`)}><button className="btn" disabled={busy || !give.length || give.length !== get.length ||
            give.some(id => !me.roster.includes(id)) || get.some(id => !other.roster.includes(id))}
            onClick={() => act({action:'offer',toTeamId:partner,give,get},'Offer sent to '+other.name+'.')}>Send offer</button></Why></div>
      </>}
    </>}
    {tab === 'History' && <>
      <Section title="Transaction history" />
      <p className="small muted">League moves and your closed requests. Dates show completion when available, otherwise acceptance or submission.</p>
      {!history.length && <p className="notice">No transactions yet.</p>}
      {history.map(h => <article key={h.id} className="card"><div className="move-row">
        <strong className="pill">{h.label} · {h.status}</strong><time className="small muted">{date(h.when)}</time>
      </div><p>{h.text}</p></article>)}
    </>}
  </>;
}
