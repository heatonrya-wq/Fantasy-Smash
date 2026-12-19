import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddMatch, FighterRow, MatchEditor, RulesForm, TeamForm, UndoButton } from '../../../components/admin-forms';
import { PageHead } from '../../../components/ui';
import { getChanges, getEditor, getSchedule, getSeasons, requireSeason } from '../../../lib/api';
import { describeChange } from '../../../lib/changes';
import { etDay, etTime, roundLabel, statusLabel } from '../../../lib/format';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Admin' };

const SECTIONS = [['', 'Fighters'], ['teams', 'Teams'], ['rules', 'Game rules'], ['schedule', 'Schedule'], ['history', 'History']] as const;
type Props = { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Admin({ params, searchParams }: Props) {
  const section = (await params).section?.join('/') ?? '';
  const me = await signedIn(`/admin${section && `/${section}`}`);
  if (!me.isAdmin || !SECTIONS.some(([s]) => s === section)) notFound();
  const query = await searchParams, one = (k: string) => (typeof query[k] === 'string' ? query[k] : undefined);
  const current = await requireSeason();
  const seasons = (await getSeasons()).filter(s => s.phase !== 'setup');
  const seasonId = seasons.find(s => s.id === one('season'))?.id ?? current.id;
  const to = (s: string, more = '') => `/admin${s && `/${s}`}?season=${seasonId}${more}`;
  const data = await getEditor(seasonId);

  return (
    <div className="page admin">
      <PageHead title="Admin"><span className="small muted">{data.season.name}</span></PageHead>
      {seasons.length > 1 && <nav className="seg" aria-label="Season">{seasons.map(s => <Link key={s.id} className={`opt ${s.id === seasonId ? 'on' : ''}`} href={`/admin${section && `/${section}`}?season=${s.id}`}>{s.name}</Link>)}</nav>}
      <nav className="seg" aria-label="Admin sections">{SECTIONS.map(([s, label]) => <Link key={s} className={`opt ${s === section ? 'on' : ''}`} aria-current={s === section ? 'page' : undefined} href={to(s)}>{label}</Link>)}</nav>
      {section !== 'history' && <p className="small muted">Changes reach every match that hasn’t locked. Settings lock {data.lockMinutes} minutes before a match.</p>}
      {await body()}
    </div>
  );

  async function body() {
    if (section === '') {
      const teams = new Map(data.teams.map(t => [t.id, t.name]));
      const rows = [...data.fighters].sort((a, b) => teams.get(a.teamId)!.localeCompare(teams.get(b.teamId)!) || a.name.localeCompare(b.name));
      const shared = { characters: data.characters, teams: data.teams, fighters: data.fighters, limits: data.limits };
      return (<>
        <p className="small muted">Two fighters always swap, so every team keeps two. The same goes for characters, until either fighter has played.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th>Level</th><th>Swap teams with</th><th>Character</th><th aria-label="Save" /></tr></thead>
          <tbody>{rows.map(f => <FighterRow key={f.id} f={f} data={shared} />)}</tbody>
        </table></div>
      </>);
    }
    if (section === 'teams') {
      const team = data.teams.find(t => t.id === one('team')) ?? data.teams[0]!;
      return (<>
        <nav className="seg" aria-label="Team">{data.teams.map(t => <Link key={t.id} className={`opt ${t.id === team.id ? 'on' : ''}`} href={to('teams', `&team=${t.id}`)}>{t.name}</Link>)}</nav>
        <TeamForm key={team.id} team={team} data={{ divisions: data.divisions, stages: data.stages, items: data.items, teams: data.teams }} />
      </>);
    }
    if (section === 'rules') return <RulesForm key={seasonId} seasonId={seasonId} rules={data.rules} limits={data.limits} />;
    if (section === 'schedule') {
      const open = data.weeks.find(w => !w.final)?.number ?? data.weeks.at(-1)!.number;
      const week = data.weeks.find(w => String(w.number) === one('week')) ?? data.weeks.find(w => w.number === (seasonId === current.id ? Math.max(open, current.currentWeek) : open))!;
      const sets = (await getSchedule(seasonId)).filter(s => s.week === week.number);
      const label = (w: typeof week) => (w.phase === 'playoffs' ? roundLabel(w.number - data.weeks.filter(x => x.phase === 'regular').length) : `Week ${w.number}`);
      return (<>
        <nav className="seg" aria-label="Week">{data.weeks.map(w => <Link key={w.number} className={`opt ${w.number === week.number ? 'on' : ''}`} href={to('schedule', `&week=${w.number}`)}>{label(w)}</Link>)}</nav>
        <AddMatch seasonId={seasonId} teams={data.teams} />
        {sets.length ? sets.map(s => (
          <details key={s.id} className="card match">
            <summary><b>{s.away_name} at {s.home_name}</b> <span className="muted">{etDay(s.scheduled_at)}, {etTime(s.scheduled_at)}</span> <span className="pill">{statusLabel(s.status)}</span></summary>
            <MatchEditor s={s} teams={data.teams} final={week.final} />
          </details>
        )) : <p className="notice">No matches this week yet.</p>}
      </>);
    }
    const changes = await getChanges(seasonId);
    if (!changes.length) return <p className="notice">Nothing has been changed yet.</p>;
    const schedule = await getSchedule(seasonId);
    return (
      <div className="table-wrap"><table>
        <thead><tr><th>Change</th><th>By</th><th>When</th><th aria-label="Undo" /></tr></thead>
        <tbody>{changes.map(c => {
          const what = describeChange(c, data, schedule);
          return <tr key={c.id}><td>{what}</td><td>{c.by ?? 'Script'}</td><td>{etDay(c.at)}, {etTime(c.at)}</td><td className="n">{c.undone ? <span className="muted">Undone</span> : c.canUndo && <UndoButton id={c.id} what={what} />}</td></tr>;
        })}</tbody>
      </table></div>
    );
  }
}
