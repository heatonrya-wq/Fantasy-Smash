'use client';
// What is on between the games of a match night. Each screen fills the part of the picture where the game goes, so the
// scoreboard next to it stays. The server decides which screen is on (apps/api/src/services/show.ts).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { edgeText } from '../../api/src/domain/traitTypes';
import { CHEMISTRY, etTime } from '../lib/format';
import { steadyClock, untilNextSecond } from '../lib/show-clock';
import { byKind } from '../lib/summons';
import { ThingLine } from './art';
import { TypeSign } from './trait-type';
import { facePath } from '../lib/faces';
import type { Live, LiveShow, ShowFighter, ShowMatch, ShowTeam } from '../lib/types';
import { points as shown } from './live-feed';

type On = Extract<Live, { show: unknown }>;
type Side = 'home' | 'away';
const colour = (side: Side) => side === 'home' ? 'red' : 'blue';

/**
 * The time now, every second. In a test season it is that season's own time, which only moves when an admin moves it.
 * While the PC plays a test season (`running`), its time moves by itself, and the page hears it at uneven moments, so the clock runs here in between.
 */
export function useClock(test: string | null, running = false) {
  const [now, setNow] = useState<number | null>(null), clock = useRef(steadyClock()), own = !test || running;
  useEffect(() => { if (test && running) clock.current.hear(Date.parse(test), performance.now()); }, [test, running]);
  useEffect(() => {
    if (!own) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const time = running ? clock.current.now(performance.now()) : Date.now();
      setNow(time);
      timer = setTimeout(tick, untilNextSecond(time));
    };
    tick();
    return () => clearTimeout(timer);
  }, [own, running]);
  return own ? now ?? (test ? Date.parse(test) : null) : Date.parse(test!);
}

/** "4:05", or null once it has passed. */
export function left(until: string | null, now: number | null) {
  const s = until && now ? Math.ceil((Date.parse(until) - now) / 1000) : 0;
  return s > 0 ? `${s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : null;
}

const Title = ({ over, children }: { over: ReactNode; children: ReactNode }) => <div className="show-title"><p>{over}</p><h1>{children}</h1></div>;
const Team = ({ team, won }: { team: ShowTeam; won?: boolean }) => <span className={`show-team${won === false ? ' lost' : ''}`} style={{ '--team': team.color ?? '#fff' } as CSSProperties}>{team.name}</span>;

const Stories = ({ show }: { show: LiveShow }) => show.stories.length ? (
  <ul className="show-stories">{show.stories.map(s => <li key={s.text}><b>{s.kind}</b><span>{s.text}</span></li>)}</ul>
) : null;

/** AI owners in their own words, apart from what the site tells. */
const Said = ({ show }: { show: LiveShow }) => show.ai?.length ? (
  <ul className="show-said">{show.ai.map(l => <li key={l.side} className={colour(l.side)}><q>{l.text}</q><small>{l.by}, AI owner</small></li>)}</ul>
) : null;

const Message = ({ show }: { show: LiveShow }) => show.message ? <p className="show-message">{show.message}</p> : null;

function Matches({ list }: { list: ShowMatch[] }) {
  return (
    <ol className="show-matches">
      {list.map(m => (
        <li key={m.id} className={m.status === 'void' ? 'off' : ''}>
          <time dateTime={m.scheduledAt}>{etTime(m.scheduledAt)}</time>
          <p><Team team={m.away} won={m.winner ? m.winner === 'away' : undefined} /><i>at</i><Team team={m.home} won={m.winner ? m.winner === 'home' : undefined} />{m.special && list.length > 1 && <em>{m.special}</em>}</p>
          <strong>{m.status === 'complete' ? `${m.awayGames}–${m.homeGames}` : m.status === 'void' ? 'Off' : ''}</strong>
        </li>
      ))}
    </ol>
  );
}

function Fighters({ list, team }: { list: ShowFighter[]; team?: (f: ShowFighter) => string }) {
  return (
    <ol className="show-fighters">
      {list.map(f => (
        <li key={f.id}>
          <img className={`face ${team ? '' : colour(f.side)}`} style={team ? { '--side': f.color ?? undefined } as CSSProperties : undefined} src={facePath(f.slug, f.game) ?? undefined} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
          <p><b>{f.name}</b>{team && <small>{team(f)}</small>}</p>
          <span>{f.kos} {f.kos === 1 ? 'KO' : 'KOs'}</span><span>{f.falls} {f.falls === 1 ? 'fall' : 'falls'}</span>
          <strong>{shown(f.points)}<small> pts</small></strong>
        </li>
      ))}
    </ol>
  );
}

function Votes({ live, now }: { live: On; now: number | null }) {
  const votes = live.show!.votes;
  if (!votes) return null;
  if (votes.open.length) {
    const time = left(votes.closesAt, now);
    return (
      <section className="show-votes">
        <h2>Votes are open{time && <em>{time} left</em>}</h2>
        {(['home', 'away'] as const).map(side => { const asks = votes.open.filter(v => v.side === side).map(v => v.question); return asks.length > 0 && <p key={side}><b className={colour(side)}>{live[side].name}</b> {asks.join(' · ')}</p>; })}
      </section>
    );
  }
  const won = votes.results.filter(r => r.won.length), kept = won.filter(r => r.question === 'stage_protect').flatMap(r => r.won), list = (w: string[]) => w.length < 2 ? w[0] : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`;
  // A protected stage can't be banned, so a ban on one didn't happen.
  const decided = ({ question, won }: { question: string; won: string[] }) => {
    if (question === 'stage_protect') return `protected ${list(won)}`;
    if (question === 'smash_ball') return `voted Smash Balls ${won[0]!.toLowerCase()}`;
    if (question !== 'stage_ban') return `set items to ${won[0]!.toLowerCase()}`;
    const out = won.filter(w => !kept.includes(w)), safe = won.filter(w => kept.includes(w));
    return [out.length && `banned ${list(out)}`, safe.length && `voted to ban ${list(safe)}, but ${safe.length > 1 ? 'they’re' : 'it’s'} protected`].filter(Boolean).join('. They also ');
  };
  return (
    <section className="show-votes">
      <h2>The votes are in</h2>
      {won.length ? won.map(r => <p key={r.side + r.question}><b className={colour(r.side)}>{live[r.side].name}</b> {decided(r)}</p>) : <p>Nobody voted.</p>}
    </section>
  );
}

function Card({ live, side }: { live: On; side: Side }) {
  const c = live.show!.cards![side], team = live[side];
  return (
    <section className={`show-card ${colour(side)}`}>
      <h2>{team.name}</h2>
      <p><strong>{c.record}</strong><span>{c.place}</span></p>
      <div className="show-form">{c.form.length ? c.form.map((f, i) => <i key={i} className={f === 'W' ? 'won' : ''}>{f}</i>) : <small>No matches yet</small>}</div>
      {c.chemistry && <small>{CHEMISTRY[c.chemistry]}</small>}
      {c.types?.map(t => <small key={t.fighter}>{t.fighter} <TypeSign type={t.type} />{edgeText(t) && <> <b>{edgeText(t)}</b></>}</small>)}
      {byKind(team.summons).map(k => <small key={k.kind}>{k.label}: <b><ThingLine kind={k.kind} names={k.names} game={live.set.gameId} between=", " /></b></small>)}
    </section>
  );
}

/** Makes a screen's text smaller until the whole screen is in the picture: a long night, or eight fighters in a game. */
export function fit(el: HTMLElement) {
  el.style.removeProperty('--u');
  const game = el.parentElement!, style = getComputedStyle(game), room = game.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  for (let size = 2.5; el.offsetHeight > room && size >= 1.2; size -= 0.1) el.style.setProperty('--u', `${size}vh`);
}

function Fit({ children }: { children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  // A phone's page scrolls, so nothing has to shrink there.
  useLayoutEffect(() => { if (matchMedia('(min-aspect-ratio: 3/2)').matches) fit(el.current!); else el.current!.style.removeProperty('--u'); });
  return <div className="show" ref={el}>{children}</div>;
}

/** The screen that is on, for the part of the picture where the game goes. Null during a game. */
export function ShowScreen({ live, now, label }: { live: On; now: number | null; label: string }) {
  const show = live.show!, time = left(show.until, now), winner = live.winner && live[live.winner];
  switch (show.screen) {
    case 'opening': return <Fit><Title over={show.tonight!.length === 1 && show.tonight![0]!.special || 'Match night'}>{time ? <span className="show-clock">{time}</span> : 'Starting soon'}</Title><Message show={show} /><Matches list={show.tonight!} /></Fit>;
    case 'pregame': return (
      <Fit>
        <Title over={<>{label}{time ? ` · Starts in ${time}` : ' · Starting soon'}</>}>{live.away.name} <i>at</i> {live.home.name}</Title>
        {show.cards && <div className="show-cards"><Card live={live} side="away" /><Card live={live} side="home" /></div>}
        <Stories show={show} /><Said show={show} /><Votes live={live} now={now} />
      </Fit>
    );
    case 'break': {
      const last = live.games.at(-1)!;
      return <Fit><Title over={`Game ${last.number} · ${last.stage}`}>{live[last.winner].name} take it</Title><Fighters list={show.fighters!} /><Stories show={show} /><Said show={show} /><Message show={show} /><p className="show-next">Game {live.game.number} {time ? `in ${time}` : 'is next'}</p></Fit>;
    }
    case 'postgame': return (
      <Fit>
        <Title over={live.set.special ? `${live.set.special} · Final` : 'Final'}>{winner?.name} win {Math.max(live.home.games, live.away.games)}–{Math.min(live.home.games, live.away.games)}</Title>
        <Fighters list={show.fighters!} />
        {show.moves!.length > 0 && <ul className="show-moves">{show.moves!.map(m => <li key={m.side}><b className={colour(m.side)}>{live[m.side].name}</b><strong>{m.record}</strong><span>{m.place}{m.change > 0 ? `, up ${m.change}` : m.change < 0 ? `, down ${-m.change}` : ''}</span>{m.news && <em>{m.news}</em>}</li>)}</ul>}
        <Said show={show} />
      </Fit>
    );
    case 'wrapup': return (
      <Fit>
        <Title over="That’s the night">Tonight’s results</Title>
        <Message show={show} /><Matches list={show.tonight!} /><Stories show={show} />
        {show.fighters!.length > 0 && <><h2>Best fighters tonight</h2><Fighters list={show.fighters!} team={f => f.team!} /></>}
      </Fit>
    );
    default: return null;
  }
}

/** What goes next to the opening and the wrap-up, where there is no single match to show. */
export function ShowSide({ show }: { show: LiveShow }) {
  return (
    <>
      {show.next && show.next.length > 0 && <section className="show-table"><h2>Next matches</h2>{show.next.map(m => <p key={m.id}><span>{m.special && <em>{m.special}: </em>}{m.away.name} at {m.home.name}</span><b>{new Date(m.scheduledAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short' })} {etTime(m.scheduledAt).replace(' ET', '')}</b></p>)}</section>}
      {show.standings!.map(c => <section className="show-table" key={c.conference}><h2>{c.conference}</h2>{c.teams.map(t => <p key={t.id}><Team team={t} /><b>{t.wins}–{t.losses}</b></p>)}</section>)}
    </>
  );
}
