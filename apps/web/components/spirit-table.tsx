'use client';
import { useState } from 'react';
import type { SpiritRow } from '../lib/spirits';
import type { TraitKind } from '../lib/trait-tip';
import { ColHead } from './tip';
import { TraitName } from './trait-card';
import { TypeSign } from './trait-type';

type Key = 'name' | 'type' | 'price' | 'attack' | 'defense' | 'effect';
const TEXT: Key[] = ['name', 'type', 'effect'];
const typeOf = (r: SpiritRow) => (r.negative ? 'Negative' : r.type ?? 'Extra');
const value = (r: SpiritRow, k: Key) => (k === 'attack' || k === 'defense' ? r[k]?.[1] ?? null : k === 'type' ? typeOf(r) : r[k]);
/** The traits of a kind (good, negative, main, extra or a main trait's type; '' is all) with the text in their name or effect. */
export const shown = (rows: SpiritRow[], kind: string, text = '') => rows
  .filter(r => [r.name, r.effect].some(t => t?.toLowerCase().includes(text.trim().toLowerCase())))
  .filter(r => !kind || (kind === 'negative' ? r.negative : !r.negative && (kind === 'good' || (kind === 'extra' ? !r.primary : r.primary && (kind === 'main' || r.type === kind)))));
const range = (r: [number, number] | null) => (r ? `${r[0].toLocaleString('en-US')}–${r[1].toLocaleString('en-US')}` : '–');

export function SpiritTable({ rows }: { rows: SpiritRow[] }) {
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'name', up: true });
  const [query, setQuery] = useState(''), [kind, setKind] = useState('');
  const types = [...new Set(rows.flatMap(r => (r.type ? [r.type] : [])))].sort();
  const list = shown(rows, kind, query)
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
      <div className="seg" role="group" aria-label="Good or negative">{[['', 'All'], ['good', 'Good'], ['negative', 'Negative']].map(([k, label]) => {
        const on = k === kind || (k === 'good' && !!kind && kind !== 'negative');
        return <button key={k} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => setKind(k!)}>{label} <span className="small">{shown(rows, k!).length}</span></button>;
      })}</div>
      <input className="search" type="search" placeholder="Find a trait or effect" aria-label="Find a trait or effect" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="col-switch">
        <label>Show <select value={kind} onChange={e => setKind(e.target.value)}><option value="">All traits</option><option value="good">Good traits</option><option value="negative">Negative traits</option><option value="main">Main traits</option>
          {types.map(t => <option key={t} value={t}>{t} main traits</option>)}<option value="extra">Extra traits</option></select></label>
        <span className="small muted" role="status">{list.length} {list.length === 1 ? 'trait' : 'traits'}</span>
      </div>
      <div className="table-wrap"><table>
        <thead><tr>{th('name', 'Trait', null)}{th('type', 'Type', null)}{th('price', 'Points', 'What it costs, or gives.', 'n')}
          {th('attack', 'Attack', 'At level 1 and level 99.', 'n col-wide')}{th('defense', 'Defense', 'At level 1 and level 99.', 'n col-wide')}{th('effect', 'Effect', null)}</tr></thead>
        <tbody>{list.map(r => (
          <tr key={r.id}><td><TraitName id={r.id} name={r.name} />{r.attack && <span className="narrow small muted" style={{ whiteSpace: 'nowrap' }}><br />Atk {range(r.attack)}<br />Def {range(r.defense)}</span>}</td><td><TypeSign type={typeOf(r).toLowerCase() as TraitKind} /></td><td className="n">{r.price < 0 ? <span className="good">Gives {-r.price}</span> : r.price ? `Costs ${r.price}` : 0}</td>
            <td className="n col-wide">{range(r.attack)}</td><td className="n col-wide">{range(r.defense)}</td>
            <td>{r.effect ?? '–'}{r.off && <> <span className="pill">Not in matches yet</span></>}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
