import Link from 'next/link';
import type { ReactNode } from 'react';
import { renderPath } from '../lib/art';
import { facePath } from '../lib/faces';
import { gameAnchor, lineOf, pastName, played, seasonHref, STORIES, storyView, weeklyWins, weekHref, type PastGame, type PastOwner, type PastPick, type PastSeason, type PastWeek, type Story } from '../lib/past-seasons';
import { TopStory } from './top-story';
import { Tip } from './tip';
import { Mark, Section } from './ui';

const record = (r: { won: number; lost: number }) => `${r.won}–${r.lost}`;
const nth = (n: number) => ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`;

/** The largest picture there is of a fighter in that game. */
export function Portrait({ slug, game }: { slug: string; game: string }) {
  const src = renderPath({ slug, game }) ?? facePath(slug, game);
  return src ? <img className="past-portrait" src={src} alt={pastName(slug)} /> : null;
}

/** A fighter of a past season, with that season's record on hover. */
export function PastFighter({ slug, season }: { slug: string; season: PastSeason }) {
  const line = lineOf(season, slug), name = pastName(slug);
  const card = <><div className="tip-head"><b>{name}</b><small>{season.name} {season.year}</small></div><Portrait slug={slug} game={season.game} />
    {line && <ul className="tip-list"><li><span className="muted">Record</span><b>{record(line)}</b></li><li><span className="muted">{line.division}</span><span>{nth(line.place)}</span></li></ul>}</>;
  return <span className="name"><Mark slug={slug} game={season.game} /><Tip button card={card}>{name}</Tip></span>;
}

export function Ending({ season }: { season: PastSeason }) {
  const c = season.champion;
  return c ? <>Champion: <b>{pastName(c.fighter)}</b>{c.note && `, ${c.note}`}</> : <>Never finished: {played(season)} of {season.planned} weeks{season.ended && `. ${season.ended}`}</>;
}

export function SeasonCard({ season }: { season: PastSeason }) {
  const best = season.standings.flatMap(d => d.rows).sort((a, b) => b.won / (b.won + b.lost) - a.won / (a.won + a.lost)).map(r => r.fighter);
  const faces = season.champion ? [season.champion.fighter, ...best.filter(f => f !== season.champion!.fighter)] : best;
  return <Link className="card season-card" href={seasonHref(season)}>
    <span className="season-faces">{faces.slice(0, 5).map(f => <Mark key={f} slug={f} game={season.game} size="l" />)}</span>
    <span className="season-words"><small>{season.year}</small><strong>{season.name}</strong><span><Ending season={season} /></span><small>{season.owners.join(', ')}</small></span>
  </Link>;
}

export function StoryList({ stories, season = true }: { stories: Story[]; /** Says which season each is from. */ season?: boolean }) {
  return <ul className="story-list">{stories.map(storyView).map(s => <li key={s.title}><Link href={s.href}>
    <span className="faces">{s.fighters.slice(0, 2).map(f => <Mark key={f} slug={f} game={s.play} />)}</span>
    <span><b>{s.title}</b><span>{s.text}</span>{season && <small>{s.where}</small>}</span>
  </Link></li>)}</ul>;
}

export function GameCard({ g, season }: { g: PastGame; season: PastSeason }) {
  const sides = (['away', 'home'] as const).map((side, i) => ({ side, slug: g[side], points: g.score?.[i], level: g.levels?.[i], stats: g.stats?.[i] }));
  const meta = [g.when, g.stage, g.overtime && 'Sudden death'].filter(Boolean).join(' · ');
  return <article id={gameAnchor(g)} className={`card past-game${g.words ? ' told' : ''}`}>
    <div>
      {meta && <small className="muted">{meta}</small>}
      <table><thead className={g.stats ? undefined : 'sr'}><tr><th>Fighter</th>{g.stats && <><th>KOs</th><th>Falls</th><th>Dmg</th><th>Hit</th></>}<th>Score</th></tr></thead>
        <tbody>{sides.map(s => <tr key={s.side} className={g.won === s.side ? 'won' : undefined}>
          <td><PastFighter slug={s.slug} season={season} />{s.level && <span className="lvl">L{s.level.replace('-', '−')}</span>}</td>
          {s.stats && <><td>{s.stats.kos}</td><td>{s.stats.falls}</td><td>{s.stats.damage}</td><td>{s.stats.hit}%</td></>}
          <td><b>{s.points ?? (g.won === s.side ? 'Won' : 'Lost')}</b></td>
        </tr>)}</tbody></table>
    </div>
    {g.words && <blockquote>{g.words}</blockquote>}
  </article>;
}

const Pick = ({ p, season }: { p: PastPick; season: PastSeason }) => <li><PastFighter slug={p.fighter} season={season} /><span>{p.counted !== undefined && p.counted !== p.points ? <><span className="muted">{p.points} → </span>{p.counted}</> : p.points}</span></li>;

function Roster({ o, season, first }: { o: PastOwner; season: PastSeason; first: boolean }) {
  return <div className={`card past-roster${first ? ' won' : ''}`}>
    <h3>{o.name}<span>{o.points}</span></h3>
    {o.sum !== undefined && <p className="small">The starters add up to {o.sum}.</p>}
    <ul>{o.starters.map(p => <Pick key={p.fighter} p={p} season={season} />)}</ul>
    {o.bench.length > 0 && <><small className="muted">Bench</small><ul className="bench">{o.bench.map(p => <Pick key={p.fighter} p={p} season={season} />)}</ul></>}
  </div>;
}

export function WeekView({ season, week }: { season: PastSeason; week: PastWeek }) {
  const rounds = [...new Set(week.games!.map(g => g.round ?? ''))], most = Math.max(...week.owners?.map(o => o.points) ?? [0]);
  const award = (label: string, who?: string[], words?: string): ReactNode => who && <div className="card past-award"><small>{label}</small>{who.map(f => <span key={f} className="award"><Portrait slug={f} game={season.game} /><PastFighter slug={f} season={season} /></span>)}{words && <q>{words}</q>}</div>;
  return <>
    {week.best && <div className="past-awards">{award('Super smasher', week.best, week.bestWords)}{award('Punching bag', week.worst, week.worstWords)}</div>}
    {rounds.map(r => <section key={r}>{r && <Section title={r} />}<div className={`past-games${week.games!.some(g => g.words) ? '' : ' two'}`}>
      {week.games!.filter(g => (g.round ?? '') === r).map(g => <GameCard key={gameAnchor(g)} g={g} season={season} />)}</div></section>)}
    {!!week.owners?.length && <><Section title="Owners" /><div className="past-rosters">{week.owners.map(o => <Roster key={o.name} o={o} season={season} first={o.points === most} />)}</div>
      {!!week.free?.length && <div className="card past-free"><small className="muted">Free agents</small><ul>{week.free.map(p => <Pick key={p.fighter} p={p} season={season} />)}</ul></div>}</>}
    {week.extra && <><Section title={week.extra.title} /><blockquote className="card past-extra">{week.extra.words}</blockquote></>}
  </>;
}

export function SeasonView({ season }: { season: PastSeason }) {
  const wins = weeklyWins(season), stories = STORIES.filter(s => s.season === season.id);
  return <>
    <div className="card season-end">{season.champion && <Portrait slug={season.champion.fighter} game={season.game} />}
      <div><strong><Ending season={season} /></strong><span className="muted">{season.owners.join(', ')}</span>
        {wins.length > 0 && <span>Weekly wins: {wins.map(([o, n]) => `${o} ${n}`).join(', ')}</span>}</div></div>
    <Section title="Weeks" />
    <ol className="past-weeks">{season.weeks.map(w => {
      if (w.missing) return <li key={w.id}><span className="card"><b>{w.name}</b><span className="muted">Missing</span></span></li>;
      const top = w.id === 'playoffs' ? null : w.games!.flatMap(g => [{ f: g.away, n: g.score?.[0] ?? 0 }, { f: g.home, n: g.score?.[1] ?? 0 }]).reduce((a, b) => (b.n > a.n ? b : a));
      return <li key={w.id}><Link className="card" href={weekHref(season, w)}><b>{w.name}</b><span className="name">{top ? <><Mark slug={top.f} game={season.game} />{pastName(top.f)} {top.n}</> : season.champion && <><Mark slug={season.champion.fighter} game={season.game} />{pastName(season.champion.fighter)}</>}</span></Link></li>;
    })}</ol>
    <Section title={season.champion ? 'Final standings' : 'Standings when it stopped'} />
    <div className="past-standings">{season.standings.map(d => <table key={d.name}><thead><tr><th>{d.name}</th><th>Record</th></tr></thead>
      <tbody>{d.rows.map(r => <tr key={r.fighter}><td><PastFighter slug={r.fighter} season={season} /></td><td>{record(r)}</td></tr>)}</tbody></table>)}</div>
    {stories.length > 0 && <><Section title="Stories" /><StoryList stories={stories} season={false} /></>}
  </>;
}

export { TopStory };
