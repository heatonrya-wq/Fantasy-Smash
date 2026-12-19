'use client';
import { useEffect, useRef, useState } from 'react';
import type { Live, LiveKnockout, LiveStats } from '../lib/types';
import { points, signed, useLive, useNews } from './live-feed';
import './scoreboard.css';

const SHOW_MS = 2600, HURRY_MS = 1200, END_MS = 7000;
const BONUSES: Record<string, string> = { game_win: 'Win', shutout: 'Shutout', comeback: 'Comeback', last_standing: 'Last one standing', stocks_remaining: 'Stocks left' };

type News = { id: number } & ({ knockout: LiveKnockout } | { end: LiveStats });

/** What to call a knockout. How it happened beats where the fighter went. */
export function title(k: LiveKnockout) {
  if (k.sd) return 'Self-destruct!';
  if (k.teamKill) return 'Team kill!';
  if (k.spike) return 'Spike KO!';
  if (k.item) return 'Item KO!';
  return { star: 'Star KO!', screen: 'Screen KO!', top: 'Sky KO!', side: 'Blast KO!', bottom: 'Pit KO!', other: 'KO!' }[k.style];
}

const look = (k: LiveKnockout) => (k.sd || k.teamKill ? 'bad' : k.spike ? 'spike' : k.item ? 'item' : k.style);

/** One pop-up at a time, over the game. `keyed` paints the empty part in one exact colour, which the command center makes see-through. */
export function PopUps({ first, keyed }: { first: Live; keyed: boolean }) {
  const { live, stats } = useLive(first);
  const [queue, setQueue] = useState<News[]>([]);
  const next = useRef(1);
  const add = (news: { knockout: LiveKnockout } | { end: LiveStats }) => { const id = next.current++; setQueue(q => [...q, { id, ...news }]); };
  useNews(stats, knockout => add({ knockout }), end => add({ end }));
  const shown = queue[0], waiting = queue.length > 1;
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setQueue(q => q.slice(1)), 'end' in shown ? END_MS : waiting ? HURRY_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown, waiting]);

  const teams = live.state === 'none' ? [] : [{ side: 'red', ...live.home }, { side: 'blue', ...live.away }];
  const who = (id: string | null) => {
    for (const t of teams) for (const f of t.fighters) if (f.id === id) return { name: f.name, side: t.side };
    return { name: 'Fighter', side: 'red' };
  };
  const Name = ({ id }: { id: string | null }) => { const w = who(id); return <b className={w.side}>{w.name}</b>; };
  return (
    <div className={`pops${keyed ? ' keyed' : ''}`} aria-live="polite">
      {shown && 'knockout' in shown && (
        <div className={`pop ${look(shown.knockout)}`} key={shown.id}>
          <p className="pop-title">{title(shown.knockout)}</p>
          <p className="pop-who">{shown.knockout.killerId ? <><Name id={shown.knockout.killerId} /> <i>{shown.knockout.teamKill ? 'hit partner' : 'KO’d'}</i> <Name id={shown.knockout.victimId} /></> : <Name id={shown.knockout.victimId} />}</p>
          <p className="pop-points">{shown.knockout.gains.map(g => <span key={g.fighterId} className={g.points < 0 ? 'down' : 'up'}><Name id={g.fighterId} /> {signed(g.points)}</span>)}</p>
        </div>
      )}
      {shown && 'end' in shown && (
        <div className="pop end" key={shown.id}>
          <p className="pop-title">Game!</p>
          <ul>{[...shown.end.fighters].sort((a, b) => b.points - a.points).map(f => (
            <li key={f.id}><Name id={f.id} /><span>{Object.entries(BONUSES).filter(([k]) => f.breakdown[k]).map(([k, name]) => `${name} ${signed(f.breakdown[k]!)}`).join(' · ')}</span><em>{points(f.points)}</em></li>
          ))}</ul>
        </div>
      )}
    </div>
  );
}
