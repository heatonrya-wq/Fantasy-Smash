'use client';
import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { STAGE_SERIES, stagePath, stageSlug } from '../lib/stages';

export interface StageEntry { id: string; slug: string; name: string }
const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase();

/** Every stage of a game as a small picture, under the series it comes from. A game without pictures here has only names. */
export function StageList({ stages, game }: { stages: StageEntry[]; game: string }) {
  const [query, setQuery] = useState(''), q = plain(query.trim());
  const by = new Map(stages.map(s => [s.slug, s])), series = Object.entries(STAGE_SERIES[game] ?? {}), known = new Set(series.flatMap(([, slugs]) => slugs));
  const groups = [...series.map(([name, slugs]) => ({ name, list: slugs.flatMap(s => by.get(s) ?? []) })).sort((a, b) => a.name.localeCompare(b.name)), { name: '', list: stages.filter(s => !known.has(s.slug)) }]
    .map(g => ({ ...g, list: plain(g.name).includes(q) ? g.list : g.list.filter(s => plain(s.name).includes(q)) })).filter(g => g.list.length);
  return <>
    <input className="search" type="search" placeholder="Find a stage or series" aria-label="Find a stage or series" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="stage-groups">{groups.map(g => <section key={g.name} style={{ '--n': g.list.length } as CSSProperties}>
      {g.name && <h2>{g.name}</h2>}
      <ul>{g.list.map(s => <li key={s.id}><Link href={`/stages/${s.slug}`}><StageImage slug={s.slug} game={game} /><b>{s.name}</b></Link></li>)}</ul>
    </section>)}</div>
    {!groups.length && <p className="notice">No stage found.</p>}
  </>;
}

/** The small picture. Its name is always beside it, so it has no text of its own. */
export function StageImage({ slug, game }: { slug: string; game: string }) {
  const src = stagePath(slug, game, true);
  return src ? <img className="stage-s" src={src} alt="" width={160} height={80} loading="lazy" decoding="async" /> : null;
}

/** A stage's name with its small picture, opening its page. In a game without stage pictures it is only the name. */
export function StageName({ name, game, link = true }: { name: string; game?: string; /** Off inside a button, a hover card or another link. */ link?: boolean }) {
  const slug = stageSlug(name);
  if (!game || !stagePath(slug, game)) return <>{name}</>;
  const inside = <><StageImage slug={slug} game={game} />{name}</>;
  return link ? <Link className="stage-name" href={`/stages/${slug}`}>{inside}</Link> : <span className="stage-name">{inside}</span>;
}

/** Stage names in a row. */
export const StageNames = ({ names, game, link }: { names: string[]; game?: string; link?: boolean }) => (
  <span className="stage-names">{names.map((name, i) => <span key={name}><StageName name={name} game={game} link={link} />{i < names.length - 1 && !(game && stagePath(stageSlug(name), game)) && ' · '}</span>)}</span>
);
