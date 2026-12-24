import { Headliner } from '../components/headliner';
import { MyWeek } from '../components/my-week';
import { AUTH_ON } from '../lib/auth';
import Link from 'next/link';
import { LiveBanner } from '../components/live-banner';
import { Dot, teamMap } from '../components/ui';
import { Fragment, type ReactNode } from 'react';
import { HOME_PARTS } from '../../api/src/domain/look';
import { currentSeason, getLook, getOnNow, getSchedule, getStandings } from '../lib/api';
import { topStories } from '../lib/past-seasons';
import { TopStory } from '../components/top-story';
import { comingSpecial, etDay, etTime, played } from '../lib/format';
import type { ScheduledSet } from '../lib/types';

export default async function Home({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const season = await currentSeason();
  if (!season) return <div className="page"><h1>No season scheduled</h1><Link className="more" href="/about">How to Play</Link></div>;
  const [rows, all, live] = await Promise.all([getStandings(season.id), getSchedule(season.id), getOnNow()]);
  const sets = all.filter(s => s.id !== live?.set.id); // the banner shows that one
  const teams = teamMap(rows);
  const results = sets.filter(played).slice(-2).reverse();
  const next = sets.filter(s => ['scheduled', 'voting', 'locked'].includes(s.status)).slice(0, 2);
  const fixture = (s: ScheduledSet) => (
    <Link key={s.id} className="fixture" href={`/sets/${s.id}`}>
      <b><Dot color={teams.get(s.away_team_id)?.colors.primary} />{teams.get(s.away_team_id)?.short_name}</b><em>AT</em>
      <b><Dot color={teams.get(s.home_team_id)?.colors.primary} />{teams.get(s.home_team_id)?.short_name}</b>
      <time dateTime={s.scheduled_at}>{played(s) ? `${s.status === 'live' ? 'Live ' : ''}${s.away_games_won}–${s.home_games_won}` : `${etDay(s.scheduled_at).split(',')[0]} ${etTime(s.scheduled_at)}`}</time>
    </Link>
  );
  const mine = AUTH_ON && <MyWeek selected={(await searchParams).team} />;
  const parts: Record<string, ReactNode> = {
    mine: mine && <div className="wide-part">{mine}</div>,
    headliner: <><Headliner sets={all} week={season.currentWeek} /><Headliner sets={all} week={comingSpecial(all, season.currentWeek)} /></>,
    fixtures: (
      <div className="fixtures">
        <h2><Link href={next[0]?.week ? `/schedule?week=${next[0].week}` : '/schedule'}>Up next <span>Schedule →</span></Link></h2>
        {next.length ? next.map(fixture) : <p>No upcoming matches.</p>}
        <h2><Link href={results[0]?.week ? `/schedule?week=${results[0].week}` : '/schedule'}>Latest results <span>{results[0]?.week ? `Week ${results[0].week}` : 'Schedule'} →</span></Link></h2>
        {results.length ? results.map(fixture) : <p>No matches played yet.</p>}
      </div>
    ),
    leaders: (
      <div className="leaders">
        <h2><Link href="/standings">{season.config.singles ? 'Top fighters' : 'Top teams'} <span>Standings →</span></Link></h2>
        {rows.slice(0, 5).map((t, i) => <Link key={t.id} className="fixture" href={`/teams/${t.id}`}>
          <span>{i + 1}</span><Dot color={t.colors.primary} />{t.name}<strong>{t.wins}–{t.losses}</strong>
        </Link>)}
        {!rows.length && <p>{season.config.singles ? 'No fighters yet.' : 'No teams yet.'}</p>}
      </div>
    ),
  };
  const stories = topStories();
  parts.past = <div className="wide-part"><TopStory stories={stories} start={Math.floor(Math.random() * stories.length)} /></div>;
  // My week stands above the overview, unless an admin moved it.
  const order = (await getLook()).home ?? Object.keys(HOME_PARTS), first = order[0] === 'mine';
  return (<>
    {live && <LiveBanner live={live} />}
    {first && mine}
    <section className="season-board">
      <h1>Season overview</h1>
      {order.slice(first ? 1 : 0).map(k => <Fragment key={k}>{parts[k]}</Fragment>)}
    </section>
  </>);
}
