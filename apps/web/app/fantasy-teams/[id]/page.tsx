import { saveLineup } from '../../leagues/actions';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LineupForm } from '../../../components/lineup-form';
import { LivePoints, LiveScores } from '../../../components/live-scores';
import { ColHead, Tip, WeekPointsCard, Word } from '../../../components/tip';
import { FighterLink, PageHead } from '../../../components/ui';
import { getFantasyTeam, getFighters, getLeague, managePath, viewer } from '../../../lib/api';
import { pts } from '../../../lib/format';

type Props = { params: Promise<{ id: string }> };

// Both routes answer 403 for a private league, which shows as not found.
async function load(id: string) {
  const team = await getFantasyTeam(id);
  return { team, league: await getLeague(team.league_id) };
}
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await load((await params).id)).team.name });

export default async function FantasyTeamPage({ params }: Props) {
  const { team, league } = await load((await params).id);
  if (league.manager) redirect((await viewer())?.id === team.user_id ? managePath(league.id) : `/leagues/${league.id}`);
  const byId = new Map((await getFighters(team.season_id)).map(f => [f.id, f]));
  const roster = [...team.roster].sort((a, b) => Number(b.starter) - Number(a.starter));
  const mine = roster.length > 0 && (league.status === 'active' || league.status === 'playoffs') && (await viewer())?.id === team.user_id;
  const starters = roster.filter(r => r.starter).map(r => r.fighter_id);
  return (
    <div className="page"><LiveScores>
      <Link className="back" href={`/leagues/${league.id}`}>‹ {league.name}</Link>
      <PageHead title={team.name}>{mine && <Link className="pill" href={`/leagues/${league.id}/roster`}>Manage roster</Link>}<span className="small muted">{team.handle} · week {team.week}: {pts(team.weekPoints)} points <LivePoints week={team.week} fighters={starters} /></span></PageHead>
      {mine ? (<>
        <LineupForm saveAction={saveLineup} key={team.id + team.week} teamId={team.id} week={team.week} starters={league.starters} rows={roster.map(r => {
          const f = byId.get(r.fighter_id);
          return { id: r.fighter_id, name: r.name, slug: f?.slug ?? '', level: r.level, starter: r.starter, locked: r.locked, week: r.weekPoints, season: f?.season_points ?? 0, sets: r.weekSets ?? [] };
        })} />
      </>) : roster.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th><ColHead tip="Starter or bench: which of their fighters they are.">Slot</ColHead></th><th>Lineup</th><th className="n"><ColHead tip="Fantasy points this week.">Week {team.week}</ColHead></th><th className="n"><ColHead tip="Fantasy points this season.">Season</ColHead></th></tr></thead>
          <tbody>{roster.map(r => {
            const f = byId.get(r.fighter_id);
            return <tr key={r.fighter_id}><td>{f ? <FighterLink f={f} /> : r.name}</td><td>{r.starter ? <Word k="starter" /> : <Word k="bench" />}</td><td>{r.locked ? <Word k="locked" /> : 'Open'}</td>
              <td className="n">{r.starter && <LivePoints week={team.week} fighters={[r.fighter_id]} />} {r.weekPoints === null ? '–' : r.weekSets?.length ? <Tip button card={<WeekPointsCard name={r.name} week={team.week} sets={r.weekSets} total={r.weekPoints} />}>{pts(r.weekPoints)}</Tip> : pts(r.weekPoints)}</td><td className="n">{f ? pts(f.season_points) : '–'}</td></tr>;
          })}</tbody>
        </table></div>
      ) : <p className="notice">This team hasn’t drafted yet.</p>}
    </LiveScores></div>
  );
}
