'use client';
import { useTransition } from 'react';
import { pickSeason } from '../app/season-actions';

/** When more than one season is on (Melee, Smash Remix, Brawl, Project M, Smash 4 and Ultimate), lets anyone switch the whole site between them. */
export function SeasonSwitch({ seasons, current }: { seasons: Array<{ id: string; name: string }>; current: string }) {
  const [pending, start] = useTransition();
  return (
    <select className="season-switch" aria-label="Season" value={current} disabled={pending} onChange={e => { const id = e.target.value; start(() => pickSeason(id)); }}>
      {seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
