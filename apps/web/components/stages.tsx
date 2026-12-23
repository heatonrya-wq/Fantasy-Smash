'use client';
import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { STAGE_SERIES, stagePath } from '../lib/stages';

export interface StageName { id: string; slug: string; name: string }
const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase();

/** Every stage of a game as a small picture, under the series it comes from. A game without pictures here has only names. */
export function StageList({ stages, game }: { stages: StageName[]; game: string }) {
  const [query, setQuery] = useState(''), q = plain(query.trim());
  const by = new Map(stages.map(s => [s.slug, s])), series = Object.entries(STAGE_SERIES[game] ?? {}), known = new Set(series.flatMap(([, slugs]) => slugs));
  const groups = [...series.map(([name, slugs]) => ({ name, list: slugs.flatMap(s => by.get(s) ?? []) })).sort((a, b) => a.name.localeCompare(b.name)), { name: '', list: stages.filter(s => !known.has(s.slug)) }]
    .map(g => ({ ...g, list: plain(g.name).includes(q) ? g.list : g.list.filter(s => plain(s.name).includes(q)) })).filter(g => g.list.length);
  return <>
    <input className="search" type="search" placeholder="Find a stage or series" aria-label="Find a stage or series" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="stage-groups">{groups.map(g => <section key={g.name} style={{ '--n': g.list.length } as CSSProperties}>
      {g.name && <h2>{g.name}</h2>}
      <ul>{g.list.map(s => <li key={s.id}><Link href={`/stages/${s.id}`}><StageImage slug={s.slug} game={game} /><b>{s.name}</b></Link></li>)}</ul>
    </section>)}</div>
    {!groups.length && <p className="notice">No stage found.</p>}
  </>;
}

/** The small picture. Its name is always beside it, so it has no text of its own. */
export function StageImage({ slug, game }: { slug: string; game: string }) {
  const src = stagePath(slug, game, true);
  return src ? <img className="stage-s" src={src} alt="" width={160} height={80} loading="lazy" decoding="async" /> : null;
}
