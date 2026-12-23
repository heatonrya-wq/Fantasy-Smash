'use client';
import { useState, useTransition } from 'react';
import type { saveLineup, Result } from '../app/leagues/actions';
import { pts } from '../lib/format';
import { LivePoints } from './live-scores';
import type { WeekSet } from '../lib/types';
import { ColHead, Tip, WeekPointsCard, Why, Word } from './tip';
import { FighterLink } from './ui';

export interface LineupRow { id: string; name: string; slug: string; level: number; starter: boolean; locked: boolean; week: number | null; season: number; sets?: WeekSet[] }

export function LineupForm({ saveAction, teamId, week, starters, rows }: { saveAction: typeof saveLineup; teamId: string; week: number; starters: number; rows: LineupRow[] }) {
  // Only the owner's own changes are kept here, so a refresh still updates everything else.
  const [moved, setMoved] = useState<Record<string, boolean>>({});
  const [state, setState] = useState<Result>({});
  const [busy, start] = useTransition();
  const starts = (r: LineupRow) => (r.locked ? r.starter : moved[r.id] ?? r.starter);
  const chosen = rows.filter(starts);
  const changed = rows.some(r => starts(r) !== r.starter);
  const save = () => start(async () => {
    const result = await saveAction(teamId, week, chosen.map(r => r.id));
    setState(result);
    if (result.ok) setMoved({});
  });
  return (<>
    <div className="table-wrap lineup-table"><table>
      <thead><tr><th><ColHead tip="Tick to start this fighter this week.">Start</ColHead></th><th>Fighter</th><th className="n"><ColHead tip="Fantasy points this week.">Week {week}</ColHead></th><th className="n"><ColHead tip="Fantasy points this season.">Season</ColHead></th></tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.id}>
          <td><Why reason={r.locked && `${r.name}’s first match of the week has started, so they stay ${r.starter ? 'a starter' : 'on the bench'} until next week.`}><label><input type="checkbox" checked={starts(r)} disabled={r.locked || busy} aria-label={`Start ${r.name}`} onChange={e => { setMoved({ ...moved, [r.id]: e.target.checked }); setState({}); }} /></label></Why>{r.locked && <> <Word k="locked"><span className="pill">Locked</span></Word></>}</td>
          <td><FighterLink f={r} /></td><td className="n">{r.starter && <LivePoints week={week} fighters={[r.id]} />} {r.week === null ? '–' : r.sets?.length ? <Tip button card={<WeekPointsCard name={r.name} week={week} sets={r.sets} total={r.week} />}>{pts(r.week)}</Tip> : pts(r.week)}</td><td className="n">{pts(r.season)}</td>
        </tr>
      ))}</tbody>
    </table></div>
    <div className="row lineup">
      <span role="status" className={state.error || chosen.length !== starters ? 'bad' : 'muted'}>{state.error ?? (state.ok && !changed ? 'Lineup saved.' : `${chosen.length} of ${starters} starters chosen`)}</span>
      <button type="button" disabled={busy || !changed} onClick={() => { setMoved({}); setState({}); }}>Reset</button>
      <Why reason={!busy && (!changed ? 'Nothing has changed yet.' : chosen.length !== starters && `Choose exactly ${starters} starters. You have ${chosen.length}.`)}>
        <button type="button" className="on" disabled={busy || !changed || chosen.length !== starters} onClick={save}>{busy ? 'Saving…' : 'Save lineup'}</button></Why>
    </div>
  </>);
}
