'use client';
import { useState } from 'react';
import * as act from '../app/admin/actions';
import type { LeagueEditor, LeagueTeam } from '../lib/types';
import { draftIssues, leagueIssues, newIssues } from '../../api/src/domain/seasonRules';
import { nowIn } from '../lib/season-checks';
import { Checks, Options, Status, useEdit, type Option } from './admin-forms';
import { LocalTime } from './local-time';
import { LinkTip, unsaved, Why, Word } from './tip';
import type { ReactNode } from 'react';

const blank = (n: number) => (Number.isNaN(n) ? '' : n);
const byName = (a: Option, b: Option) => a.name.localeCompare(b.name);

/** What a league can be made of: how many fighters there are, when the season starts and what time it is there. */
export interface LeagueRoom { fighters: number; opens: string; testNow: string | null }
export function LeagueSettingsForm({ league, room }: { league: LeagueEditor; room: LeagueRoom }) {
  const e = useEdit(league.settings), v = e.value, forming = league.status === 'forming', saved = league.settings;
  const stops = [...newIssues(leagueIssues(saved.maxTeams, saved, room.fighters), leagueIssues(v.maxTeams, v, room.fighters)), ...(e.changes.draftAt ? draftIssues(v.draftAt, room.opens, nowIn(room)) : [])].map(i => i.text);
  const most = Math.min(13, Math.max(saved.rosterSize, Math.floor(room.fighters / v.maxTeams) || 1));
  const num = (label: ReactNode, key: 'maxTeams' | 'rosterSize' | 'starters' | 'tradeDeadlineWeek', min: number, max: number) => (
    <label>{label}<input type="number" required min={min} max={max} value={blank(v[key])} onChange={x => e.set({ [key]: x.target.valueAsNumber })} /></label>
  );
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveLeague(league.id, e.changes)); }}>
      <label>Name<input required maxLength={40} value={v.name} onChange={x => e.set({ name: x.target.value })} /></label>
      <label>Who can see it<select value={v.visibility} onChange={x => e.set({ visibility: x.target.value as 'public' | 'private' })}><option value="public">Everyone</option><option value="private">Only its members</option></select></label>
      <label>Commissioner’s handle<input required maxLength={20} value={v.commissioner} onChange={x => e.set({ commissioner: x.target.value })} /></label>
      <fieldset disabled={!forming}><legend>Before the draft</legend>
        {!forming && <span className="small muted">The draft has started, so these can’t change.</span>}
        {num('Teams', 'maxTeams', Math.max(2, league.teams.length), 12)}
        <LocalTime label="Draft (your time zone)" value={v.draftAt ?? ''} onChange={draftAt => e.set({ draftAt: draftAt || null })} />
        <label><Word k="fantasyPlayoffs">Playoff teams</Word><select value={v.playoffTeams} onChange={x => e.set({ playoffTeams: Number(x.target.value) })}><option value={0}>No playoffs</option>{[2, 3, 4].filter(n => n <= v.maxTeams || n === saved.playoffTeams).map(n => <option key={n}>{n}</option>)}</select></label>
      </fieldset>
      {league.status !== 'drafting' && num(<Word k="rosterSize">Fighters on each roster</Word>, 'rosterSize', forming ? 1 : Math.max(1, ...league.teams.map(t => t.roster.length)), most)}
      {num(<Word k="starter">Starters</Word>, 'starters', 1, Math.max(saved.starters, v.rosterSize || 1))}
      <label className="check"><input type="checkbox" checked={v.tradeVeto} onChange={x => e.set({ tradeVeto: x.target.checked })} /> Other owners can <Word k="veto">veto</Word> trades</label>
      {num(<Word k="tradeDeadline">Last week for trades (0 for none)</Word>, 'tradeDeadlineWeek', 0, 30)}
      <Checks stops={stops} />
      <Why reason={unsaved(e) || stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save league'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

function TeamLine({ t, count, forming }: { t: LeagueTeam; count: number; forming: boolean }) {
  const e = useEdit({ name: t.name, owner: t.owner, waiverPriority: t.waiverPriority }), v = e.value;
  return (
    <tr>
      <td><div className="small"><LinkTip kind="fantasy" id={t.id}>{t.name}</LinkTip></div><input aria-label={`Name of ${t.name}`} maxLength={40} value={v.name} onChange={x => e.set({ name: x.target.value })} /></td>
      <td className="span" data-label="Owner’s handle"><input aria-label={`Owner of ${t.name}`} maxLength={20} value={v.owner} onChange={x => e.set({ owner: x.target.value })} /></td>
      <td data-label="Waivers"><select aria-label={`Waiver place of ${t.name}`} value={v.waiverPriority} onChange={x => e.set({ waiverPriority: Number(x.target.value) })}>{Array.from({ length: count }, (_, i) => <option key={i}>{i + 1}</option>)}</select></td>
      <td className="full"><span className="acts"><Why reason={unsaved(e)}><button type="button" disabled={e.busy || !e.changed} onClick={() => e.run(() => act.saveLeagueTeam(t.id, e.changes))}>Save</button></Why>
        {forming && <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Remove ${t.name} from the league?`)) e.run(() => act.removeLeagueTeam(t.id)); }}>Remove</button>}</span><Status state={e.state} /></td>
    </tr>
  );
}

export function LeagueTeams({ league }: { league: LeagueEditor }) {
  const e = useEdit({ name: '', owner: '' }), v = e.value, forming = league.status === 'forming';
  return (<>
    <div className="table-wrap fit"><table className="bulk stack"><thead><tr><th>Team</th><th>Owner’s handle</th><th><Word k="waiverOrder">Waivers</Word></th><th aria-label="Actions" /></tr></thead>
      <tbody>{league.teams.map(t => <TeamLine key={t.id} t={t} count={league.teams.length} forming={forming} />)}</tbody></table></div>
    {forming && league.teams.length < league.settings.maxTeams && (
      <form className="row actions" onSubmit={x => { x.preventDefault(); e.run(() => act.addLeagueTeam(league.id, v)); }}>
        <input aria-label="New team’s name" required maxLength={40} placeholder="Team name" value={v.name} onChange={x => e.set({ name: x.target.value })} />
        <input aria-label="New team’s owner" required maxLength={20} placeholder="Owner’s handle" value={v.owner} onChange={x => e.set({ owner: x.target.value })} />
        <button disabled={e.busy}>Add team</button><Status state={e.state} done="Added." />
      </form>
    )}
  </>);
}

/** Who has every fighter. Nobody can be on two rosters, because each fighter has one owner here. */
export function Rosters({ league, fighters }: { league: LeagueEditor; fighters: Option[] }) {
  const saved = Object.fromEntries(fighters.map(f => [f.id, league.teams.find(t => t.roster.includes(f.id))?.id ?? ''])) as Record<string, string>;
  const e = useEdit({ owners: saved }), owners = e.value.owners, size = league.settings.rosterSize;
  const roster = (from: Record<string, string>, team: string) => fighters.filter(f => from[f.id] === team).map(f => f.id);
  const over = league.teams.filter(t => roster(owners, t.id).length > size), changed = league.teams.filter(t => String(roster(saved, t.id)) !== String(roster(owners, t.id)));
  return (
    <form onSubmit={x => { x.preventDefault(); e.run(() => act.saveRosters(league.id, Object.fromEntries(changed.map(t => [t.id, roster(owners, t.id)])))); }}>
      <div className="pick-grid">{[...fighters].sort(byName).map(f => <label key={f.id}><LinkTip kind="fighter" id={f.id}>{f.name}</LinkTip><select value={owners[f.id]} onChange={x => e.set({ owners: { ...owners, [f.id]: x.target.value } })}><option value="">Free agent</option><Options list={league.teams} /></select></label>)}</div>
      <p className="small muted">{league.teams.map(t => `${t.name} ${roster(owners, t.id).length} of ${size}`).join(' · ')}</p>
      <div className="row actions"><Why reason={unsaved(e)}><button className="on" disabled={e.busy || !e.changed || over.length > 0}>{e.busy ? 'Saving…' : 'Save rosters'}</button></Why>{over.length > 0 && <span className="bad">{over[0]!.name} has too many fighters.</span>}<Status state={e.state} /></div>
    </form>
  );
}

export function LineupCard({ t, week, starters, names }: { t: LeagueTeam; week: number; starters: number; names: Record<string, string> }) {
  const e = useEdit({ starters: [...t.lineup.starters].sort() }), on = e.value.starters, all = [...t.lineup.starters, ...t.lineup.bench].map(id => ({ id, name: names[id] ?? 'Unknown' })).sort(byName);
  return (
    <form className="card" onSubmit={x => { x.preventDefault(); e.run(() => act.saveLineup(t.id, week, on)); }}>
      <LinkTip kind="fantasy" id={t.id}><b>{t.name}</b></LinkTip> <span className="small muted">{on.length} of {starters} <Word k="starter">starting</Word></span>
      {all.map(f => <p key={f.id}><label className="check"><Why reason={!on.includes(f.id) && on.length >= starters && `${starters} are already starting. Untick one first.`}><input type="checkbox" checked={on.includes(f.id)} disabled={!on.includes(f.id) && on.length >= starters} onChange={() => e.set({ starters: on.includes(f.id) ? on.filter(x => x !== f.id) : [...on, f.id].sort() })} /></Why> <LinkTip kind="fighter" id={f.id}>{f.name}</LinkTip></label></p>)}
      <span className="acts"><Why reason={unsaved(e)}><button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save lineup'}</button></Why></span> <Status state={e.state} />
    </form>
  );
}

export function MatchupLine({ m, teams }: { m: LeagueEditor['matchups'][number]; teams: Option[] }) {
  const e = useEdit({ awayTeamId: m.awayTeamId, homeTeamId: m.homeTeamId }), v = e.value;
  const side = (key: 'awayTeamId' | 'homeTeamId', label: string) => <td className="full"><select aria-label={label} value={v[key]} onChange={x => e.set({ [key]: x.target.value })}><Options list={teams} /></select></td>;
  return <tr>{side('awayTeamId', 'First team')}{side('homeTeamId', 'Second team')}<td className="n">{m.homePoints === null ? '–' : `${m.awayPoints!.toFixed(1)}–${m.homePoints.toFixed(1)}`}</td>
    <td className="n"><Status state={e.state} /> <Why reason={!e.busy && v.awayTeamId === v.homeTeamId ? 'A team can’t play itself.' : unsaved(e)}><button type="button" className="on" disabled={e.busy || !e.changed || v.awayTeamId === v.homeTeamId} onClick={() => e.run(() => act.saveMatchup(m.id, e.changes))}>Save</button></Why></td></tr>;
}

export function DraftEditor({ league, fighters }: { league: LeagueEditor; fighters: Option[] }) {
  const e = useEdit({}), [pick, setPick] = useState(''), [to, setTo] = useState(''), d = league.draft!, paused = d.status === 'paused';
  const team = new Map(league.teams.map(t => [t.id, t.name])), name = new Map(fighters.map(f => [f.id, f.name])), made = d.picks.filter(p => p.fighterId);
  return (
    <div className="card profile">
      {['live', 'paused'].includes(d.status) && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.pauseDraft(league.id, !paused))}>{paused ? 'Continue the draft' : 'Pause the draft'}</button>}
      {made.length > 0 && (<>
        <label>Change a pick<select value={pick} onChange={x => { setPick(x.target.value); setTo(made.find(p => p.id === x.target.value)?.fighterId ?? ''); }}><option value="">Choose a pick</option>
          {made.map(p => <option key={p.id} value={p.id}>{`${p.number}. ${team.get(p.teamId)}: ${name.get(p.fighterId!)}`}</option>)}</select></label>
        {pick && <label>Give them<select value={to} onChange={x => setTo(x.target.value)}><Options list={[...fighters].sort(byName)} /></select><span className="small muted">If someone else picked this fighter, the two picks trade.</span></label>}
        <Why reason={!e.busy && (!pick ? 'Choose a pick first.' : to === made.find(p => p.id === pick)?.fighterId && 'Choose a different fighter first.')}><button type="button" disabled={e.busy || !pick || to === made.find(p => p.id === pick)?.fighterId} onClick={() => e.run(() => act.savePick(pick, to))}>Save pick</button></Why>
      </>)}
      <Status state={e.state} done="Done." />
    </div>
  );
}
