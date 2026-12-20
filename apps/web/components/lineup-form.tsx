'use client';
import { useState, useTransition } from 'react';
import type { saveLineup, Result } from '../app/leagues/actions';
import { pts } from '../lib/format';
import { LivePoints } from './live-scores';
import { FighterLink } from './ui';

export interface LineupRow { id: string; name: string; slug: string; level: number; starter: boolean; locked: boolean; week: number | null; season: number }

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
      <thead><tr><th>Start</th><th>Fighter</th><th className="n">Week {week}</th><th className="n">Season</th></tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.id}>
          <td><label><input type="checkbox" checked={starts(r)} disabled={r.locked || busy} aria-label={`Start ${r.name}`} onChange={e => { setMoved({ ...moved, [r.id]: e.target.checked }); setState({}); }} /></label>{r.locked && <> <span className="pill">Locked</span></>}</td>
          <td><FighterLink f={r} /></td><td className="n">{r.starter && <LivePoints week={week} fighters={[r.id]} />} {r.week === null ? '–' : pts(r.week)}</td><td className="n">{pts(r.season)}</td>
        </tr>
      ))}</tbody>
    </table></div>
    <div className="row lineup">
      <span role="status" className={state.error || chosen.length !== starters ? 'bad' : 'muted'}>{state.error ?? (state.ok && !changed ? 'Lineup saved.' : `${chosen.length} of ${starters} starters chosen`)}</span>
      <button type="button" disabled={busy || !changed} onClick={() => { setMoved({}); setState({}); }}>Reset</button>
      <button type="button" className="on" disabled={busy || !changed || chosen.length !== starters} onClick={save}>{busy ? 'Saving…' : 'Save lineup'}</button>
    </div>
  </>);
}
