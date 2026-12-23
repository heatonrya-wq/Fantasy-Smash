'use client';
import Link from 'next/link';
import { BrandName } from './look';
import { lazy, Suspense, useRef, useState, type CSSProperties } from 'react';
import type { Live, LiveStats, LiveTeam } from '../lib/types';
import { byKind } from '../lib/summons';
import { ThingTips } from './things';
import { hasFeature } from '../lib/game-features';
import { points as shown, signed, useLive, useNews, WIDE, type Video } from './live-feed';
import { ShowScreen, ShowSide, useClock } from './show-screens';
import './scoreboard.css';
import './show-screens.css';

const TestShow = lazy(() => import('./test-show'));

const ROUNDS = ['Playoffs', 'Wild Card', 'Quarterfinals', 'Semifinals', 'Grand Finals'];

/**
 * The live scoreboard. On a 16:9 screen the left 4:3 area is left clear for the game (for a 16:9 game its top, with the teams under it): the command center puts the game window there on the TV,
 * and the stream's game picture goes in the same place. Someone in a league who opens it while there is a video sees the video instead, which has this scoreboard in it.
 * On a phone the scoreboard stays, under the video and in step with it.
 */
export function Scoreboard({ first, tv = false, rehearsal = false }: { first: Live; tv?: boolean; rehearsal?: boolean }) {
  const { live, lost, stats, video, synced, refresh } = useLive(first, !tv), clock = useClock(live.test?.now ?? null, !!live.test?.rehearsal);
  const [gains, setGains] = useState<Record<string, { n: number; points: number }>>({});
  useNews(stats, k => setGains(g => ({ ...g, ...Object.fromEntries(k.gains.map(x => [x.fighterId, { n: (g[x.fighterId]?.n ?? 0) + 1, points: x.points }])) })));

  const id = video && 'id' in video ? video.id : null;
  if (!synced) return <div className="live" data-video={id ? '' : undefined}><div className="live-game">{id ? <Player id={id} /> : <p className="live-small">Loading…</p>}</div><div className="live-side"><Brand /><p className="live-wait" role="status">Waiting for the video to catch up…</p></div></div>;
  const skip = live.test && !live.test.rehearsal && !tv && <Suspense><TestShow {...live.test} onMoved={refresh} /></Suspense>;
  if (live.state === 'none' && !id) return <div className="live"><div className="live-game">{!rehearsal && <p className="live-big">No matches scheduled</p>}</div><div className="live-side"><Brand /></div>{skip}</div>;
  if (live.state === 'none') return <div className="live" data-video=""><div className="live-game"><Player id={id!} /></div><div className="live-side"><Brand /></div></div>;
  const { set, home, away, game, games } = live, need = set.playsAll ? set.bestOf : Math.ceil(set.bestOf / 2);
  const label = set.kind === 'exhibition' ? 'Practice match' : set.kind === 'playoff' ? ROUNDS[set.round ?? 0] ?? 'Playoffs' : `Week ${set.week}`;
  const winner = live.winner && live[live.winner];
  // During a game: this game's points. Afterwards: the match score, which is the average of its games.
  const current = live.state === 'playing' && stats?.game === game.number ? stats : null;
  const whole = live.show && (live.show.screen === 'opening' || live.show.screen === 'wrapup'), screen = !id && live.show && live.show.screen !== 'game';
  return (
    <div className="live" data-state={live.state} data-video={id ? '' : undefined} data-wide={!id && !screen && WIDE.has(set.gameId) ? '' : undefined}>
      <div className="live-game">{id ? <Player id={id} /> : screen ? <ShowScreen live={live} now={clock} label={set.special ? `${set.special} · ${label}` : label} /> : <>
        {live.state === 'next' && <><p className="live-small">{set.special ?? 'Up next'}</p><p className="live-big">{away.name}<br /><i>at</i> {home.name}</p><p className="live-small">{clock && startsIn(set.scheduledAt, clock)}</p></>}
        {live.state === 'between' && <><p className="live-small">Coming up</p><p className="live-big">Game {game.number}</p></>}
        {live.state === 'playing' && <><p className="live-small">Game {game.number}</p><p className="live-big">{game.stage}</p></>}
        {live.state === 'final' && winner && <><p className="live-small">Final</p><p className="live-big">{winner.name} {winner.fighters.length === 1 ? 'wins' : 'win'} {Math.max(home.games, away.games)}–{Math.min(home.games, away.games)}</p></>}
      </>}</div>
      <div className="live-side">
        <Brand />
        {whole ? <ShowSide show={live.show!} /> : <>
        {set.special && <p className="live-special">{set.special}</p>}
        <p className="live-label"><Link href={`/sets/${set.id}`}>{label}</Link><span>{set.playsAll ? `${set.bestOf} games` : `Best of ${set.bestOf}`}</span></p>
        <Side game={set.gameId} team={home} side="red" need={need} where="Home" costumes={hasFeature(set.gameId, 'costumes')} won={live.winner === 'home'} stats={current} gains={gains} />
        <Side game={set.gameId} team={away} side="blue" need={need} where="Away" costumes={hasFeature(set.gameId, 'costumes')} won={live.winner === 'away'} stats={current} gains={gains} />
        <ol className="live-games">
          {games.map(g => <li key={g.number}><b>Game {g.number}</b><span>{g.stage}</span><em className={g.winner === 'home' ? 'red' : 'blue'}>{live[g.winner].shortName}</em></li>)}
          {live.state === 'playing' && <li className="now"><b>Game {game.number}</b><span>{game.stage}</span><em>Live</em></li>}
        </ol></>}
        <NoVideo video={video} />
        {lost && <p className="live-lost" role="status">Reconnecting…</p>}
      </div>
      {skip}
    </div>
  );
}

/** YouTube's player. Phones only play a video by themselves when it starts muted, so it does, with a button for the sound. */
function Player({ id }: { id: string }) {
  const frame = useRef<HTMLIFrameElement>(null), [muted, setMuted] = useState(true);
  const sound = () => {
    for (const func of ['unMute', 'playVideo']) frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube-nocookie.com');
    setMuted(false);
  };
  return (
    <div className="live-video">
      <iframe ref={frame} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1`} title="Live video of the match" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      {muted && <button type="button" className="live-sound" onClick={sound}>Tap for sound</button>}
      <p><Brand /></p>
    </div>
  );
}

function NoVideo({ video }: { video: Video }) {
  if (!video || 'id' in video) return null;
  return <p className="live-wait">{video.why === 'join' ? <>Live video is for league members. <Link href="/leagues">Join a league</Link></> : <>League members can watch live. <Link href="/sign-in?redirect_url=/live">Sign in</Link></>}</p>;
}

const Brand = () => <Link className="live-brand" href="/"><BrandName /></Link>;

function Side({ game, team, side, need, where, won, stats, gains, costumes }: {
  game: string; costumes: boolean; team: LiveTeam; side: 'red' | 'blue'; need: number; where: string; won: boolean; stats: LiveStats | null; gains: Record<string, { n: number; points: number }>;
}) {
  return (
    <section className={`live-team ${side}${won ? ' won' : ''}`} style={{ '--team': team.color ?? '#fff' } as CSSProperties}>
      <small>{where}{costumes && ` · ${side === 'red' ? 'Red' : 'Blue'} costumes`}</small>
      <h2>{team.name}</h2>
      <div className="live-wins" aria-label={`${team.games} games won`}>{Array.from({ length: need }, (_, i) => <i key={i} className={i < team.games ? 'on' : ''} />)}</div>
      {/* A team of four or more is too long for the panel, so it shows who is playing. */}
      {team.fighters.filter(f => team.fighters.length < 4 || f.plays !== false).map(f => {
        const s = stats?.fighters.find(x => x.id === f.id), points = s ? s.points : f.points, gain = s && gains[f.id];
        return (
          <div className="live-fighter" key={f.id}>
            <p><span>{team.fighters.length === 1 ? '' : f.name}</span>{points === null ? <b>Lv {f.level}</b> : <b className="live-points"><small>{s ? 'This game' : 'Match'} </small>{shown(points)}</b>}</p>
            {gain && <i className={`live-gain ${gain.points < 0 ? 'down' : 'up'}`} key={gain.n} aria-hidden="true">{signed(gain.points)}</i>}
            {s && <small className={s.stocks ? '' : 'out'}>{s.stocks ? `${s.stocks} ${s.stocks === 1 ? 'stock' : 'stocks'} · ${s.percent}%` : 'Out'}<span>Lv {f.level}</span></small>}
          </div>
        );
      })}
      {team.items.length > 0 && <small className="live-items"><ThingTips kind="item" names={team.items} game={game} /></small>}
      {byKind(team.summons).map(k => <small className="live-items" key={k.kind}>{k.label}: <ThingTips kind={k.kind} names={k.names} game={game} between=", " /></small>)}
    </section>
  );
}

function startsIn(at: string, now: number) {
  const minutes = Math.ceil((Date.parse(at) - now) / 60_000);
  if (minutes <= 0) return 'Starting soon';
  if (minutes < 60) return `In ${minutes} minute${minutes === 1 ? '' : 's'}`;
  return new Date(at).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
