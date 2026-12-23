'use client';
import { useState } from 'react';
import type { TraitType } from '../../api/src/domain/traitTypes';
import type { SpiritRow } from '../lib/spirits';
import { ColHead } from './tip';
import { TraitName } from './trait-card';
import { TypeSign } from './trait-type';

type Key = 'name' | 'type' | 'price' | 'attack' | 'defense' | 'effect';
const TEXT: Key[] = ['name', 'type', 'effect'];
const value = (r: SpiritRow, k: Key) => (k === 'attack' || k === 'defense' ? r[k]?.[1] ?? null : r[k]);
const range = (r: [number, number] | null) => (r ? `${r[0].toLocaleString('en-US')}–${r[1].toLocaleString('en-US')}` : '–');

export function SpiritTable({ rows }: { rows: SpiritRow[] }) {
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'name', up: true });
  const [query, setQuery] = useState(''), [kind, setKind] = useState('');
  const q = query.trim().toLowerCase(), types = [...new Set(rows.flatMap(r => (r.type ? [r.type] : [])))].sort();
  const list = rows
    .filter(r => [r.name, r.effect].some(t => t?.toLowerCase().includes(q)))
    .filter(r => !kind || (kind === 'extra' ? !r.primary : r.primary && (kind === 'main' || r.type === kind)))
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
      <input className="search" type="search" placeholder="Find a trait or effect" aria-label="Find a trait or effect" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="col-switch">
        <label>Show <select value={kind} onChange={e => setKind(e.target.value)}><option value="">All traits</option><option value="main">Main traits</option>
          {types.map(t => <option key={t} value={t}>{t} main traits</option>)}<option value="extra">Extra traits</option></select></label>
        <span className="small muted" role="status">{list.length} {list.length === 1 ? 'trait' : 'traits'}</span>
      </div>
      <div className="table-wrap"><table>
        <thead><tr>{th('name', 'Trait', null)}{th('type', 'Type', null)}{th('price', 'Points', 'What it costs.', 'n')}
          {th('attack', 'Attack', 'At level 1 and level 99.', 'n col-wide')}{th('defense', 'Defense', 'At level 1 and level 99.', 'n col-wide')}{th('effect', 'Effect', null)}</tr></thead>
        <tbody>{list.map(r => (
          <tr key={r.id}><td><TraitName id={r.id} name={r.name} />{r.attack && <span className="narrow small muted" style={{ whiteSpace: 'nowrap' }}><br />Atk {range(r.attack)}<br />Def {range(r.defense)}</span>}</td><td><TypeSign type={r.type ? r.type.toLowerCase() as TraitType : 'extra'} /></td><td className="n">{r.price}</td>
            <td className="n col-wide">{range(r.attack)}</td><td className="n col-wide">{range(r.defense)}</td>
            <td>{r.effect ?? '–'}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

/** Every negative trait, the ones that give the most first. */
export function NegativeTable({ rows }: { rows: SpiritRow[] }) {
  const none = rows.every(r => r.off);
  return (
    <>
      <div className="sec"><h2>Negative traits</h2>{none && <span className="pill">Not in matches yet</span>}</div>
      <div className="table-wrap"><table>
        <thead><tr><th>Trait</th><th className="n">Gives</th><th>Effect</th></tr></thead>
        <tbody>{[...rows].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name)).map(r => (
          <tr key={r.id}><td><TraitName id={r.id} name={r.name} type="negative" brief /></td><td className="n">{-r.price || 0}</td><td>{r.effect}{r.off && !none && <> <span className="pill">Not in matches yet</span></>}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
