'use client';
import { useState } from 'react';
import type { FighterRow } from '../lib/types';
import { pts } from '../lib/format';
import { FighterLink, TeamLink } from './ui';

type Row = FighterRow & { team: { id: string; name: string; short_name: string; colors: { primary?: string } } | null };
const COLUMNS = [['level', 'Level'], ['projection', 'Proj.'], ['season_points', 'Points']] as const;
type Key = (typeof COLUMNS)[number][0];

export function FighterTable({ rows, alone = false }: { rows: Row[]; /** A season without teams. */ alone?: boolean }) {
  const [sort, setSort] = useState<Key>('season_points');
  const [query, setQuery] = useState('');
  // Projections stay hidden until the simulation harness produces them.
  const columns = COLUMNS.filter(([k]) => k !== 'projection' || rows.some(r => r.projection !== null));
  const q = query.trim().toLowerCase();
  const list = rows.filter(r => r.name.toLowerCase().includes(q) || r.team?.name.toLowerCase().includes(q))
    .sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0) || b.season_points - a.season_points);
  const find = alone ? 'Find a fighter' : 'Find a fighter or team';
  return (
    <>
      <input className="search" type="search" placeholder={find} aria-label={find} value={query} onChange={e => setQuery(e.target.value)} />
      <div className="table-wrap"><table>
        <thead><tr><th>Fighter</th>{!alone && <th>CPU team</th>}
          {columns.map(([k, label]) => <th key={k} className="n" aria-sort={sort === k ? 'descending' : 'none'}><button type="button" onClick={() => setSort(k)}>{label}</button></th>)}
        </tr></thead>
        <tbody>{list.map(f => (
          <tr key={f.id}><td><FighterLink f={f} level={false} /></td>{!alone && <td>{f.team ? <><span className="wide"><TeamLink t={f.team} /></span><span className="narrow"><TeamLink t={{ ...f.team, name: f.team.short_name }} /></span></> : 'No team'}</td>}
            {columns.map(([k]) => <td key={k} className="n">{k === 'level' ? f.level : f[k] === null ? '–' : pts(f[k]!)}</td>)}</tr>
        ))}</tbody>
      </table></div>
      {!list.length && <p role="status">No {alone ? 'fighters' : 'fighters or teams'} match “{query}”.</p>}
    </>
  );
}
