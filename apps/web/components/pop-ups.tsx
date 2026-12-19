'use client';
import { useState } from 'react';
import type { Live, LiveKnockout, LiveStats } from '../lib/types';
import { KoCharacter, type Character } from './ko-characters';
import { points, signed, useLive, useNews } from './live-feed';
import './scoreboard.css';

/** A fighter's head icon, ringed in the team's colour. Without a picture it is the name. */
function Face({ name, slug, side }: { name: string; slug?: string; side: string }) {
  const [missing, setMissing] = useState(!slug);
  if (missing) return <b className={side}>{name}</b>;
  return <img className={`face ${side}`} src={`/faces/${slug}.png`} alt={name} onError={() => setMissing(true)} />;
}

/** Where a pop-up peeks in from. One at a time in each place, so two knockouts together don't cover each other. */
type Place = 'top' | 'left' | 'right' | 'bottom' | 'corner';
type News = { id: number } & ({ knockout: LiveKnockout } | { end: LiveStats });

const BONUSES: Record<string, string> = { game_win: 'Win', shutout: 'Shutout', comeback: 'Comeback', last_standing: 'Last one standing', stocks_remaining: 'Stocks left' };

/** How it happened beats where the fighter went, except that everyone leaves from the side they left by. */
export function look(k: LiveKnockout): { title: string; kind: Character; place: Place } {
  const side: Place = k.style === 'side' ? (k.edge ?? 'right') : k.style === 'bottom' ? 'bottom' : k.style === 'screen' ? 'corner' : 'top';
  if (k.teamKill) return { title: 'Team kill', kind: 'heart', place: side };
  if (k.sd) return { title: 'Self-destruct', kind: 'ghost', place: side };
  if (k.spike) return { title: 'Spike', kind: 'anvil', place: 'bottom' };
  if (k.item) return { title: 'Item KO', kind: 'crate', place: side };
  if (k.style === 'side') return { title: 'Blast KO', kind: 'blast', place: side };
  if (k.style === 'bottom') return { title: 'Pit KO', kind: 'pit', place: side };
  if (k.style === 'screen') return { title: 'Screen KO', kind: 'glass', place: side };
  return k.style === 'top' ? { title: 'Sky KO', kind: 'rocket', place: side } : { title: 'Star KO', kind: 'star', place: side };
}

/** The pop-ups alone. `keyed` paints the empty part in one exact colour, which the command center makes see-through. */
export function PopUps({ first, keyed }: { first: Live; keyed: boolean }) {
  const { live, stats } = useLive(first);
  const [news, setNews] = useState<{ next: number; list: News[] }>({ next: 1, list: [] });
  const add = (n: { knockout: LiveKnockout } | { end: LiveStats }) => setNews(q => ({ next: q.next + 1, list: [...q.list, { id: q.next, ...n }] }));
  const remove = (id: number) => setNews(q => ({ ...q, list: q.list.filter(n => n.id !== id) }));
  useNews(stats, knockout => add({ knockout }), end => add({ end }));

  const teams = live.state === 'none' ? [] : [{ side: 'red', ...live.home }, { side: 'blue', ...live.away }];
  const who = (id: string) => {
    for (const t of teams) for (const f of t.fighters) if (f.id === id) return { name: f.name, slug: f.slug, side: t.side };
    return { name: 'Fighter', side: '' };
  };
  const placeOf = (n: News) => ('end' in n ? 'end' : look(n.knockout).place);
  const shown = news.list.filter((n, i) => news.list.findIndex(x => placeOf(x) === placeOf(n)) === i);
  return (
    <div className={`pops${keyed ? ' keyed' : ''}`} aria-live="polite">
      {shown.map(n => {
        // The way in and out is one animation, so the end of it is when the next one may come.
        const gone = (event: React.AnimationEvent) => { if (event.target === event.currentTarget) remove(n.id); };
        if ('end' in n) return (
          <div className="pop-end" key={n.id} onAnimationEnd={gone}>
            <p>This game</p>
            <ul>{[...n.end.fighters].sort((a, b) => b.points - a.points).map(f => (
              <li key={f.id}><span className="pop-who"><Face {...who(f.id)} /> {who(f.id).name}</span><em>{points(f.points)}</em><span>{Object.entries(BONUSES).filter(([k]) => f.breakdown[k]).map(([k, name]) => `${name} ${signed(f.breakdown[k]!)}`).join(' · ')}</span></li>
            ))}</ul>
          </div>
        );
        const { title, kind, place } = look(n.knockout);
        return (
          <div className={`pop from-${place} is-${kind}`} key={n.id} onAnimationEnd={gone}>
            <KoCharacter kind={kind} />
            <div className="pop-text">
              <p className="pop-title">{title}</p>
              <p className="pop-gains">{n.knockout.gains.map(g => <span key={g.fighterId}><Face {...who(g.fighterId)} /> <em className={g.points < 0 ? 'down' : 'up'}>{signed(g.points)}</em></span>)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
