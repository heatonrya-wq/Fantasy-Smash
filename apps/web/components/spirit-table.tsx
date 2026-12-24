'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { TraitType } from '../../api/src/domain/traitTypes';
import type { SpiritRow } from '../lib/spirits';
import { ColHead } from './tip';
import { Price, TraitName } from './trait-card';
import { TypeSign } from './trait-type';

type Key = 'name' | 'type' | 'price' | 'attack' | 'defense' | 'effect';
const TEXT: Key[] = ['name', 'type', 'effect'];
const value = (r: SpiritRow, k: Key) => (k === 'attack' || k === 'defense' ? r[k]?.[1] ?? null : r[k]);
const range = (r: [number, number] | null) => (r ? `${r[0].toLocaleString('en-US')}–${r[1].toLocaleString('en-US')}` : '–');

/** The word is always there, the colour only repeats it. */
export const PointsNow = ({ n }: { n: number }) => <Price price={n}>{n < 0 ? `Gives ${(-n).toFixed(1)}` : n ? `Costs ${n.toFixed(1)}` : '0.0'}</Price>;

const Marks = ({ r }: { r: SpiritRow }) => (r.old ? <> <span className="pill">Only in older seasons</span></> : r.off ? <> <span className="pill">Not in matches yet</span></> : null);

export type TraitTab = 'positive' | 'negative';
const has = (rows: SpiritRow[], text: string) => rows.filter(r => [r.name, r.effect].some(t => t?.toLowerCase().includes(text.trim().toLowerCase())));

/** One tab of the Traits page. Those new seasons don't have only show when asked for, or in a search. `all` is both tabs' traits, `find` a search to begin with, and the children stand above the list. */
export function TraitTabs({ all, tab, find = '', children }: { all: SpiritRow[]; tab: TraitTab; find?: string; children?: ReactNode }) {
  const [query, setQuery] = useState(find), [every, setEvery] = useState(false);
  const old = all.filter(r => r.old && r.negative === (tab === 'negative')).length;
  const mine = has(all.filter(r => r.negative === (tab === 'negative') && (!r.old || every || query.trim())), query), others = has(all.filter(r => r.negative !== (tab === 'negative')), query);
  const [here, there] = tab === 'negative' ? ['negative', 'positive'] : ['positive', 'negative'];
  const more = old > 0 && !query.trim() && <button type="button" aria-pressed={every} onClick={() => setEvery(!every)}>{every ? 'Hide' : 'Show'} the others ({old})</button>;
  return (
    <>
      <nav className="seg weeks" aria-label="Traits">{(['positive', 'negative'] as const).map(t => <Link key={t} href={`/traits?tab=${t}`} aria-current={t === tab ? 'page' : undefined}>{t === 'positive' ? 'Positive' : 'Negative'} ({all.filter(r => !r.old && r.negative === (t === 'negative')).length})</Link>)}</nav>
      {children}
      <input className="search" type="search" placeholder="Find a trait or effect" aria-label="Find a trait or effect" value={query} onChange={e => setQuery(e.target.value)} />
      {!mine.length ? <p className="notice" role="status">No {here} traits found.{others.length > 0 && <> <Link href={`/traits?tab=${there}&find=${encodeURIComponent(query.trim())}`}>{others.length} {there}</Link></>}</p>
        : tab === 'negative' ? <><div className="col-switch"><span className="small muted" role="status">{mine.length} {mine.length === 1 ? 'trait' : 'traits'}</span>{more}</div><NegativeTable rows={mine} /></> : <PositiveTable rows={mine} more={more} />}
    </>
  );
}

function PositiveTable({ rows, more }: { rows: SpiritRow[]; more: ReactNode }) {
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'name', up: true });
  const [kind, setKind] = useState('');
  const types = [...new Set(rows.flatMap(r => (r.type ? [r.type] : [])))].sort();
  const list = rows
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
      <div className="col-switch">
        <label>Show <select value={kind} onChange={e => setKind(e.target.value)}><option value="">All traits</option><option value="main">Main traits</option>
          {types.map(t => <option key={t} value={t}>{t} main traits</option>)}<option value="extra">Extra traits</option></select></label>
        <span className="small muted" role="status">{list.length} {list.length === 1 ? 'trait' : 'traits'}</span>
        {more}
      </div>
      <div className="table-wrap"><table>
        <thead><tr>{th('name', 'Trait', null)}{th('type', 'Type', null)}{th('price', 'Points', 'What it costs or gives. 10 points are worth one stock.', 'n')}
          {th('attack', 'Attack', 'At level 1 and level 99.', 'n col-wide')}{th('defense', 'Defense', 'At level 1 and level 99.', 'n col-wide')}{th('effect', 'Effect', null)}</tr></thead>
        <tbody>{list.map(r => (
          <tr key={r.id}><td><TraitName id={r.id} name={r.name} /><Marks r={r} />{r.attack && <span className="narrow small muted" style={{ whiteSpace: 'nowrap' }}><br />Atk {range(r.attack)}<br />Def {range(r.defense)}</span>}</td><td><TypeSign type={r.type ? r.type.toLowerCase() as TraitType : 'extra'} /></td><td className="n"><PointsNow n={r.price} /></td>
            <td className="n col-wide">{range(r.attack)}</td><td className="n col-wide">{range(r.defense)}</td>
            <td>{r.effect ?? '–'}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

/** Every negative trait, the ones that give the most first. */
function NegativeTable({ rows }: { rows: SpiritRow[] }) {
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Trait</th><th className="n"><ColHead tip="What it gives or costs. 10 points are worth one stock.">Points</ColHead></th><th>Effect</th></tr></thead>
      <tbody>{[...rows].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name)).map(r => (
        <tr key={r.id}><td>{r.primary && r.type ? <TraitName id={r.id} name={r.name} type={r.type.toLowerCase() as TraitType} /> : <TraitName id={r.id} name={r.name} type="negative" brief />}{r.attack && <span className="small muted"><br />Atk {range(r.attack)}<br />Def {range(r.defense)}</span>}</td><td className="n"><PointsNow n={r.price} /></td><td>{r.effect ?? '–'}<Marks r={r} /></td></tr>
      ))}</tbody>
    </table></div>
  );
}
