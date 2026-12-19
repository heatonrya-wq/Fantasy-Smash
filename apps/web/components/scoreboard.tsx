'use client';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import type { Live, LiveTeam } from '../lib/types';
import './scoreboard.css';

const POLL_MS = 3000;
const ROUNDS = ['Playoffs', 'Wild Card', 'Quarterfinals', 'Semifinals', 'Grand Finals'];

/**
 * The live scoreboard. On a 16:9 screen the left 4:3 area is left clear for the game: the command center puts the game window there on the TV,
 * and a stream would put its game capture in the same place.
 */
export function Scoreboard({ first }: { first: Live }) {
  const [live, setLive] = useState(first);
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState<number | null>(null); // unknown until the page is in the browser, so both renders match
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await fetch('/live/data', { cache: 'no-store' });
        if (!r.ok) throw new Error();
        const next = await r.json();
        if (!stopped) { setLive(next); setLost(false); }
      } catch { if (!stopped) setLost(true); }
      if (!stopped) { setNow(Date.now()); timer = setTimeout(load, POLL_MS); }
    };
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);

  if (live.state === 'none') return <div className="live"><div className="live-game"><p className="live-big">No matches scheduled</p></div><aside className="live-side"><Brand /></aside></div>;
  const { set, home, away, game, games } = live, need = Math.ceil(set.bestOf / 2);
  const label = set.kind === 'exhibition' ? 'Practice match' : set.kind === 'playoff' ? ROUNDS[set.round ?? 0] ?? 'Playoffs' : `Week ${set.week}`;
  const winner = live.winner && live[live.winner];
  return (
    <div className="live" data-state={live.state}>
      <div className="live-game">
        {live.state === 'next' && <><p className="live-small">Up next</p><p className="live-big">{away.name}<br /><i>at</i> {home.name}</p><p className="live-small">{now && startsIn(set.scheduledAt, now)}</p></>}
        {live.state === 'between' && <><p className="live-small">Coming up</p><p className="live-big">Game {game.number}</p></>}
        {live.state === 'playing' && <><p className="live-small">Game {game.number}</p><p className="live-big">{game.stage}</p></>}
        {live.state === 'final' && winner && <><p className="live-small">Final</p><p className="live-big">{winner.name} win {Math.max(home.games, away.games)}–{Math.min(home.games, away.games)}</p></>}
      </div>
      <aside className="live-side">
        <Brand />
        <p className="live-label">{label}<span>Best of {set.bestOf}</span></p>
        <Side team={home} side="red" need={need} where="Home" won={live.winner === 'home'} />
        <Side team={away} side="blue" need={need} where="Away" won={live.winner === 'away'} />
        <ol className="live-games">
          {games.map(g => <li key={g.number}><b>Game {g.number}</b><span>{g.stage}</span><em className={g.winner === 'home' ? 'red' : 'blue'}>{live[g.winner].shortName}</em></li>)}
          {live.state === 'playing' && <li className="now"><b>Game {game.number}</b><span>{game.stage}</span><em>Live</em></li>}
        </ol>
        {lost && <p className="live-lost" role="status">Reconnecting…</p>}
      </aside>
    </div>
  );
}

const Brand = () => <Link className="live-brand" href="/">FANTASY <strong>SMASH</strong></Link>;

function Side({ team, side, need, where, won }: { team: LiveTeam; side: 'red' | 'blue'; need: number; where: string; won: boolean }) {
  return (
    <section className={`live-team ${side}${won ? ' won' : ''}`} style={{ '--team': team.color ?? '#fff' } as CSSProperties}>
      <small>{where} · {side === 'red' ? 'Red' : 'Blue'} costumes</small>
      <h2>{team.name}</h2>
      <div className="live-wins" aria-label={`${team.games} games won`}>{Array.from({ length: need }, (_, i) => <i key={i} className={i < team.games ? 'on' : ''} />)}</div>
      {team.fighters.map(f => <p key={f.name}>{f.name}<b>Lv {f.level}</b></p>)}
      {team.items.length > 0 && <small className="live-items">{team.items.join(' · ')}</small>}
    </section>
  );
}

function startsIn(at: string, now: number) {
  const minutes = Math.ceil((Date.parse(at) - now) / 60_000);
  if (minutes <= 0) return 'Starting soon';
  if (minutes < 60) return `In ${minutes} minute${minutes === 1 ? '' : 's'}`;
  return new Date(at).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
