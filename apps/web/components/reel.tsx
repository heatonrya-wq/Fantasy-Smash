'use client';
import { useEffect, useRef, useState } from 'react';
import { BrandName } from './look';
import { facePath } from '../lib/faces';
import type { Live } from '../lib/types';
import { useLive, WIDE } from './live-feed';
import './reel.css';

interface Who { slug: string; side: 'home' | 'away' }
interface Clip { game: number; won: boolean; kos: Array<{ killer: Who; victim: Who; percent: number; how: string }> }
/** What OBS says is happening. `next` and `end` close the curtain over the clip that is on; `clip` opens it on the clip numbered `n`. */
interface Cue { step: 'intro' | 'next' | 'clip' | 'end' | 'off'; n: number; clips: Clip[] }
type On = Exclude<Live, { state: 'none' }>;

const colour = (side: Who['side']) => side === 'home' ? 'red' : 'blue';
const plain = (slug: string) => slug.split('-').map(w => w[0]!.toUpperCase() + w.slice(1)).join(' ');

function Face({ who, name, game }: { who: Who; name: string; game?: string }) {
  const [missing, setMissing] = useState(false), src = facePath(who.slug, game);
  return <span className={`reel-face ${colour(who.side)}`}>{missing || !src ? <b>{name[0]}</b> : <img src={src} alt="" onError={() => setMissing(true)} />}</span>;
}

/** The curtain, the frame around the clips and what each one shows. The clip itself is under this page, in the frame's opening. */
export function Reel({ first }: { first: Live }) {
  const { live } = useLive(first);
  const [cue, setCue] = useState<Cue>({ step: 'off', n: 1, clips: [] });
  const [board, setBoard] = useState(0); // the clip the frame is about. It changes only behind the curtain
  const [match, setMatch] = useState<On | null>(null); // the match when the clips began, in case the site moves on first
  const latest = useRef(live);
  latest.current = live;
  useEffect(() => {
    const hear = (event: Event) => {
      const said = (event as CustomEvent<Cue>).detail;
      if (said.step === 'intro') setMatch(latest.current.state === 'none' ? null : latest.current);
      if (said.step === 'clip') setBoard(said.n);
      if (said.step === 'intro' || said.step === 'off') setBoard(0);
      setCue(said);
    };
    window.addEventListener('fs-reel', hear);
    return () => window.removeEventListener('fs-reel', hear);
  }, []);

  const on = match ?? (live.state === 'none' ? null : live), wide = !!on && WIDE.has(on.set.gameId);
  const name = (who: Who) => on?.[who.side].fighters.find(f => f.slug === who.slug)?.name ?? plain(who.slug);
  const closed = cue.step === 'intro' || cue.step === 'next' || cue.step === 'end';
  const shown = cue.clips[board - 1], coming = cue.clips[cue.n - 1];
  const where = (c: Clip) => <>Game {c.game}{on?.games.find(g => g.number === c.game) && <> <i>·</i> {on.games.find(g => g.number === c.game)!.stage}</>}</>;
  const score = on && <div className="reel-score"><span className="red">{on.home.name}</span><b>{on.home.games}–{on.away.games}</b><span className="blue">{on.away.name}</span></div>;
  const title = (c: Clip) => c.won ? 'Game winner' : c.kos.length > 2 ? `${c.kos.length} quick KOs` : c.kos.length > 1 ? 'Double KO' : c.kos[0]!.how;

  return (
    <div className={`reel${wide ? ' wide' : ''}`} data-step={cue.step}>
      {shown && (
        <div className="reel-board">
          <aside>
            <p className="reel-brand"><BrandName /></p>
            <h1>Highlights</h1>
            {score}
            <ol>{cue.clips.map((c, i) => (
              <li key={i} className={i + 1 === board ? 'now' : i + 1 < board ? 'seen' : ''}>
                <b>{i + 1}</b><span><strong>{title(c)}</strong><small>{where(c)}</small></span>
              </li>
            ))}</ol>
          </aside>
          <section key={board}>
            <p className="reel-how">{title(shown)}</p>
            {shown.kos.slice(0, 2).map((k, i) => (
              <div className="reel-ko" key={i}>
                <Face who={k.killer} name={name(k.killer)} game={on?.set.gameId} />
                <p><strong>{name(k.killer)}</strong><span>knocks out <b>{name(k.victim)}</b> at {Math.round(k.percent)}%</span></p>
                <Face who={k.victim} name={name(k.victim)} game={on?.set.gameId} />
              </div>
            ))}
          </section>
        </div>
      )}
      <div className={`reel-curtain${closed ? ' closed' : ''}`}>
        <div className="reel-sheet" />
        <div className="reel-card" key={`${cue.step}${cue.n}`}>
          {cue.step === 'intro' && <><p>{cue.clips.length > 1 ? 'The best of the match' : 'Knockout of the match'}</p><h1>Highlights</h1>{score}</>}
          {cue.step === 'next' && coming && <><p>Highlight {cue.n} of {cue.clips.length}</p><h2>{title(coming)}</h2><p className="reel-where">{where(coming)}</p></>}
          {cue.step === 'end' && <><p>Final</p>{on?.winner && <h2>{on[on.winner].name} win</h2>}{score}</>}
        </div>
      </div>
    </div>
  );
}
