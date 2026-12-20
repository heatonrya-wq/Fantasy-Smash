import { Headliner } from '../../components/headliner';
import Link from 'next/link';
import { PageHead, Section, SetCard, teamMap } from '../../components/ui';
import { getPractice, getSchedule, getStandings, requireSeason } from '../../lib/api';
import { etDay, groupBy, roundLabel } from '../../lib/format';

export const metadata = { title: 'Schedule' };

export default async function Schedule({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const season = await requireSeason();
  const asked = (await searchParams).week, practice = asked === 'practice';
  const [rows, sets] = await Promise.all([getStandings(season.id), practice ? getPractice(season.id) : getSchedule(season.id)]);
  const teams = teamMap(rows);
  const weeks = Array.from({ length: season.regular_weeks + season.playoff_rounds }, (_, i) => i + 1);
  const week = practice ? null : weeks.includes(Number(asked)) ? Number(asked) : season.currentWeek;
  const shown = practice ? sets : sets.filter(s => s.week === week);
  return (
    <div className="page">
      <PageHead title="Schedule"><span className="small muted">All times Eastern</span></PageHead>
      <nav className="seg weeks" aria-label="Week">
        <span className="muted">Week</span>
        {weeks.map(w => <Link key={w} href={`/schedule?week=${w}`} aria-label={w > season.regular_weeks ? undefined : `Week ${w}`} aria-current={w === week ? 'page' : undefined}>{w > season.regular_weeks ? roundLabel(w - season.regular_weeks, season.playoff_rounds) : w}</Link>)}
        <Link href="/schedule?week=practice" aria-current={practice ? 'page' : undefined}>Practice</Link>
      </nav>
      {!practice && <Headliner sets={shown} week={week} />}
      {practice && <p className="muted">Practice matches don’t count toward standings or fantasy points.</p>}
      {groupBy(shown, s => etDay(s.scheduled_at)).map(([day, list]) => (
        <section key={day}><Section title={day} /><div className="grid">{list.map(s => <SetCard key={s.id} s={s} teams={teams} />)}</div></section>
      ))}
      {!shown.length && <p className="notice">{week === null ? 'No practice matches have been played yet.' : week > season.regular_weeks ? 'These sets are scheduled once the earlier rounds finish.' : 'No sets are scheduled this week.'}</p>}
    </div>
  );
}
