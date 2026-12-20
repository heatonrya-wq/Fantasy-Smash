import { MyWeek } from '../components/my-week';
import { unreadCount } from '../lib/unread';
import { AUTH_ON } from '../lib/auth';
import Link from 'next/link';
import { LiveBanner } from '../components/live-banner';
import { Menu } from '../components/menu';
import { Dot, teamMap } from '../components/ui';
import { currentSeason, getOnNow, getSchedule, getStandings, pendingVotes } from '../lib/api';
import { etDay, etTime, played } from '../lib/format';
import type { ScheduledSet } from '../lib/types';

export default async function Home({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const season = await currentSeason();
  if (!season) return <div className="page"><h1>No season yet</h1><p className="notice">Season pages appear here once a season has been set up.</p></div>;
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
  return (<>
    {live && <LiveBanner live={live} />}
    {AUTH_ON && <MyWeek selected={(await searchParams).team} />}
    <section className="console">
      <h1>Main Menu</h1>
      <Menu showVotes={AUTH_ON} pending={await pendingVotes()} unread={await unreadCount()} />
      <aside>
        {next.length > 0 && <><h3>Up next</h3>{next.map(fixture)}<br /></>}
        <h3>Latest results</h3>{results.length ? results.map(fixture) : <p>No sets played yet.</p>}
        <br /><h3>Top teams</h3>
        {rows.slice(0, 3).map(t => <Link key={t.id} className="fixture" href={`/teams/${t.id}`}><Dot color={t.colors.primary} />{t.name}<time>{t.wins}–{t.losses}</time></Link>)}
      </aside>
    </section>
  </>);
}
