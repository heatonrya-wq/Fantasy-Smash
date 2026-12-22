'use client';
import { useEffect, useState } from 'react';
import { facePath } from '../lib/faces';
import type { Live, LiveKnockout, LiveStats } from '../lib/types';
import { points, signed, useLive, useNews, WIDE } from './live-feed';
import './scoreboard.css';

/** A fighter's head icon, ringed in the team's colour. Without a picture it is the name. */
function Face({ name, slug, game, side }: { name: string; slug?: string; game?: string; side: string }) {
  const [missing, setMissing] = useState(false), src = slug && facePath(slug, game);
  if (missing || !src) return <b className={side}>{name}</b>;
  return <img className={`face ${side}`} src={src} alt={name} onError={() => setMissing(true)} />;
}

/** Where a pop-up peeks in from. One at a time in each place, so two knockouts together don't cover each other. */
type Place = 'top' | 'left' | 'right' | 'bottom' | 'corner';
type News = { id: number } & ({ knockout: LiveKnockout } | { end: LiveStats });

const BONUSES: Record<string, string> = { game_win: 'Win', shutout: 'Shutout', comeback: 'Comeback', last_standing: 'Last one standing', stocks_remaining: 'Stocks left' };

type Effect = 'glint' | 'blast' | 'crack' | null;

/** What to call it, the edge the fighter left by, and the effect around the face. */
export function look(k: LiveKnockout): { title: string; place: Place; effect: Effect } {
  const place: Place = k.style === 'side' ? (k.edge ?? 'right') : k.style === 'bottom' ? 'bottom' : k.style === 'screen' ? 'corner' : 'top';
  const effect: Effect = k.style === 'screen' ? 'crack' : k.style === 'star' ? 'glint' : 'blast';
  const plain = { side: 'Blast KO', bottom: 'Pit KO', screen: 'Screen KO', top: 'Sky KO', star: 'Star KO', other: 'KO' }[k.style];
  return { title: k.teamKill ? 'Team kill' : k.sd ? 'Self-destruct' : k.spike ? 'Spike' : k.item ? 'Item KO' : plain, place, effect };
}

/** Flat shapes with hard edges, because the window over the game can't be half see-through. */
function KoEffect({ effect }: { effect: Effect }) {
  if (effect === 'blast') return <svg className="fx fx-blast" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path className="beam" d="M0 8L120 34 88 38 200 50 88 62 120 66 0 92z" /><path d="M0 26L96 46 150 50 96 54 0 74z" fill="#fff" /></svg>;
  if (effect === 'glint') return <svg className="fx fx-glint" viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0-50L5-5 50 0 5 5 0 50-5 5-50 0-5-5z" fill="#fff" /></svg>;
  if (effect === 'crack') return <svg className="fx fx-crack" viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0 0L-18-22-14-34-30-50M0 0L12-26 8-36 20-49M0 0L28-10 34-4 50-12M0 0L24 18 26 30 42 42M0 0L-4 28 4 36-2 50M0 0L-26 14-32 10-50 24M0 0L-30-8-49-14M-18-22L12-26 28-10 24 18-4 28-26 14-30-8z" /></svg>;
  return null;
}

/** The pop-ups alone. `keyed` paints the empty part in one exact colour, which the command center makes see-through. */
export function PopUps({ first, keyed }: { first: Live; keyed: boolean }) {
  const { live, stats } = useLive(first);
  const [news, setNews] = useState<{ next: number; list: News[] }>({ next: 1, list: [] });
  const add = (n: { knockout: LiveKnockout } | { end: LiveStats }) => setNews(q => ({ next: q.next + 1, list: [...q.list, { id: q.next, ...n }] }));
  const remove = (id: number) => setNews(q => ({ ...q, list: q.list.filter(n => n.id !== id) }));
  useNews(stats, knockout => add({ knockout }), end => add({ end }));
  // The show's own screens fill the space and have the points, so nothing is left over them or kept for the next game.
  const over = live.state !== 'none' && !!live.show && live.show.screen !== 'game', waiting = news.list.length;
  useEffect(() => { if (over && waiting) setNews(q => ({ ...q, list: [] })); }, [over, waiting]);

  const teams = live.state === 'none' ? [] : [{ side: 'red', ...live.home }, { side: 'blue', ...live.away }];
  const who = (id: string | null) => {
    for (const t of teams) for (const f of t.fighters) if (f.id === id) return { name: f.name, slug: f.slug, game: f.game, side: t.side };
    return { name: 'Fighter', side: '' };
  };
  // The corner and the end of a game share the left side, so those wait for each other.
  const placeOf = (n: News) => { const place = 'end' in n ? 'left' : look(n.knockout).place; return place === 'corner' ? 'left' : place; };
  const shown = over ? [] : news.list.filter((n, i) => news.list.findIndex(x => placeOf(x) === placeOf(n)) === i);
  return (
    <div className={`pops${keyed ? ' keyed' : ''}${live.state !== 'none' && WIDE.has(live.set.gameId) ? ' wide' : ''}`} aria-live="polite">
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
        const { title, place, effect } = look(n.knockout);
        const victim = who(n.knockout.victimId);
        const lost = n.knockout.gains.find(g => g.fighterId === n.knockout.victimId);
        return (
          <div className={`pop from-${place} ${victim.side}-out`} key={n.id} onAnimationEnd={gone}>
            <div className="ko-face"><KoEffect effect={effect} /><Face {...victim} /></div>
            <div className="pop-text">
              <p className="pop-title">{title}{lost && <em className="down">{signed(lost.points)}</em>}</p>
              <p className="pop-gains">{n.knockout.gains.filter(g => g !== lost).map(g => <span key={g.fighterId}><Face {...who(g.fighterId)} /> <em className={g.points < 0 ? 'down' : 'up'}>{signed(g.points)}</em></span>)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
