'use client';
import { useState } from 'react';
import type { FighterRow } from '../lib/types';
import { pts } from '../lib/format';
import { GROUPS, perGame, show, STATS, type StatKey } from '../lib/stats';
import { ColHead } from './tip';
import { FighterLink, TeamLink } from './ui';

type Row = FighterRow & { team: { id: string; name: string; short_name: string; colors: { primary?: string } } | null };
type Key = StatKey | 'name' | 'team' | 'conference' | 'division' | 'level' | 'games' | 'season_points';
const TEXT: Key[] = ['name', 'team', 'conference', 'division'];

/** What a column sorts by. Text sorts A to Z first, numbers highest first, and empty values always go last. */
function value(r: Row, k: Key): string | number | null {
  if (k === 'name') return r.name;
  if (k === 'team') return r.team?.name ?? null;
  if (k === 'conference' || k === 'division') return r[k] ?? null;
  if (k === 'level') return r.level;
  if (k === 'games') return r.games ?? null;
  if (k === 'season_points') return r.games === 0 ? null : r.season_points;
  return perGame(r, k);
}

export function FighterTable({ rows, alone = false }: { rows: Row[]; /** A season without teams. */ alone?: boolean }) {
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'season_points', up: false });
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(GROUPS[0]!.id);
  const [place, setPlace] = useState('');
  const stats = rows.some(r => r.games !== undefined); // older APIs send no game totals
  const keys = (GROUPS.find(g => g.id === group) ?? GROUPS[0]!).keys.filter(k => !(alone && STATS[k].teams));
  const conferences = [...new Set(rows.map(r => r.conference).filter((c): c is string => !!c))].sort();
  const divisions = (c: string) => [...new Set(rows.filter(r => r.conference === c).map(r => r.division).filter((d): d is string => !!d))].sort();
  const q = query.trim().toLowerCase();
  const list = rows
    .filter(r => r.name.toLowerCase().includes(q) || r.team?.name.toLowerCase().includes(q))
    .filter(r => !place || place === `c:${r.conference}` || place === `d:${r.conference}|${r.division}`)
    .sort((a, b) => {
      const x = value(a, sort.key), y = value(b, sort.key);
      if (x === null || y === null) return x === y ? b.season_points - a.season_points : x === null ? 1 : -1;
      const d = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
      return (sort.up ? d : -d) || b.season_points - a.season_points;
    });
  const by = (key: Key) => () => setSort(s => ({ key, up: s.key === key ? !s.up : TEXT.includes(key) }));
  const th = (key: Key, label: string, tip: string | null, className = '') => (
    <th key={key} className={className} aria-sort={sort.key === key ? (sort.up ? 'ascending' : 'descending') : 'none'}>
      {tip ? <ColHead tip={tip} sort={by(key)}>{label}</ColHead> : <button type="button" onClick={by(key)}>{label}</button>}
    </th>
  );
  const find = alone ? 'Find a fighter' : 'Find a fighter or team';
  return (
    <>
      <input className="search" type="search" placeholder={find} aria-label={find} value={query} onChange={e => setQuery(e.target.value)} />
      <div className="col-switch">
        {stats && <label>Per game <select value={group} onChange={e => setGroup(e.target.value)}>{GROUPS.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        {conferences.length > 0 && <label>Show <select value={place} onChange={e => setPlace(e.target.value)}><option value="">Everyone</option>
          {conferences.map(c => <optgroup key={c} label={c}><option value={`c:${c}`}>All of {c}</option>{divisions(c).map(d => <option key={d} value={`d:${c}|${d}`}>{d}</option>)}</optgroup>)}</select></label>}
      </div>
      <div className="table-wrap"><table>
        <thead><tr>{th('name', 'Fighter', null)}{!alone && th('team', 'CPU team', null)}
          {th('conference', 'Conf', 'Conference.', 'col-wide')}{th('division', 'Div', 'Division.', 'col-wide')}
          {th('level', 'Lvl', 'CPU level: how strong the computer plays this fighter.', 'n col-wide')}
          {stats && th('games', 'GP', 'Games played: games they were in, since bigger teams take turns.', 'n col-wide')}
          {th('season_points', 'Pts', 'Fantasy points this season.', 'n')}
          {stats && keys.map((k, i) => th(k, STATS[k].head, `${STATS[k].tip}${k === 'points' || k === 'win_rate' ? '' : ' Per game.'}`, `n${i >= 2 ? ' col-wide' : ''}`))}
        </tr></thead>
        <tbody>{list.map(f => (
          <tr key={f.id}><td><FighterLink f={f} level={false} /></td>
            {!alone && <td>{f.team ? <><span className="wide"><TeamLink t={f.team} /></span><span className="narrow"><TeamLink t={{ ...f.team, name: f.team.short_name }} /></span></> : 'No team'}</td>}
            <td className="col-wide">{f.conference ?? '–'}</td><td className="col-wide">{f.division ?? '–'}</td>
            <td className="n col-wide">{f.level}</td>
            {stats && <td className="n col-wide">{f.games ?? '–'}</td>}
            <td className="n">{f.games === 0 ? '–' : pts(f.season_points)}</td>
            {stats && keys.map((k, i) => <td key={k} className={`n${i >= 2 ? ' col-wide' : ''}`}>{show(k, perGame(f, k))}</td>)}</tr>
        ))}</tbody>
      </table></div>
      {!list.length && <p role="status">No {alone ? 'fighters' : 'fighters or teams'} match.</p>}
    </>
  );
}
