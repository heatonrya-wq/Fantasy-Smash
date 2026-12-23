'use client';
import { useState } from 'react';
import type { SpiritRow } from '../lib/spirits';
import { ColHead } from './tip';

type Key = 'name' | 'type' | 'slots' | 'attack' | 'defense' | 'effect';
const TEXT: Key[] = ['name', 'type', 'effect'];
const value = (r: SpiritRow, k: Key) => (k === 'attack' || k === 'defense' ? r[k]?.[1] ?? null : r[k]);
const range = (r: [number, number] | null) => (r ? `${r[0].toLocaleString('en-US')}–${r[1].toLocaleString('en-US')}` : '–');

export function SpiritTable({ rows }: { rows: SpiritRow[] }) {
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'name', up: true });
  const [query, setQuery] = useState(''), [kind, setKind] = useState(''), [slots, setSlots] = useState('');
  const q = query.trim().toLowerCase(), types = [...new Set(rows.flatMap(r => (r.type ? [r.type] : [])))].sort();
  const list = rows
    .filter(r => [r.name, r.effect, r.named].some(t => t?.toLowerCase().includes(q)))
    .filter(r => !kind || (kind === 'support' ? !r.primary : r.primary && (kind === 'primary' || r.type === kind)))
    .filter(r => !slots || r.slots === Number(slots))
    .sort((a, b) => {
      const x = value(a, sort.key), y = value(b, sort.key);
      if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1; // empty values always go last
      const d = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
      return (sort.up ? d : -d) || a.name.localeCompare(b.name);
    });
  const th = (key: Key, label: string, tip: string | null, className = '') => {
    const by = () => setSort(s => ({ key, up: s.key === key ? !s.up : TEXT.includes(key) }));
    return <th className={className} aria-sort={sort.key === key ? (sort.up ? 'ascending' : 'descending') : 'none'}>{tip ? <ColHead tip={tip} sort={by}>{label}</ColHead> : <button type="button" onClick={by}>{label}</button>}</th>;
  };
  return (
    <>
      <input className="search" type="search" placeholder="Find a spirit or effect" aria-label="Find a spirit or effect" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="col-switch">
        <label>Show <select value={kind} onChange={e => setKind(e.target.value)}><option value="">All spirits</option><option value="primary">Primaries</option>
          {types.map(t => <option key={t} value={t}>{t} primaries</option>)}<option value="support">Supports</option></select></label>
        <label>Slots <select value={slots} onChange={e => setSlots(e.target.value)}><option value="">Any</option>{[0, 1, 2, 3].map(n => <option key={n}>{n}</option>)}</select></label>
        <span className="small muted" role="status">{list.length} {list.length === 1 ? 'spirit' : 'spirits'}</span>
      </div>
      <div className="table-wrap"><table>
        <thead><tr>{th('name', 'Spirit', null)}{th('type', 'Type', null)}{th('slots', 'Slots', 'A primary’s room for supports, or how many a support takes.', 'n')}
          {th('attack', 'Attack', 'At level 1 and level 99.', 'n col-wide')}{th('defense', 'Defense', 'At level 1 and level 99.', 'n col-wide')}{th('effect', 'Effect', null)}</tr></thead>
        <tbody>{list.map(r => (
          <tr key={r.id}><td>{r.name}{r.attack && <span className="narrow small muted" style={{ whiteSpace: 'nowrap' }}><br />Atk {range(r.attack)}<br />Def {range(r.defense)}</span>}</td><td>{r.type ?? 'Support'}</td><td className="n">{r.primary ? r.slots : `Takes ${r.slots}`}</td>
            <td className="n col-wide">{range(r.attack)}</td><td className="n col-wide">{range(r.defense)}</td>
            <td>{r.effect ?? '–'}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
