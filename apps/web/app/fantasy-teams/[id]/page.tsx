import type { Metadata } from 'next';
import Link from 'next/link';
import { FighterLink, PageHead } from '../../../components/ui';
import { getFantasyTeam, getFighters, getLeague } from '../../../lib/api';
import { pts } from '../../../lib/format';

type Props = { params: Promise<{ id: string }> };

// The team route doesn't check league privacy, so load the league first: it is not found when private.
async function load(id: string) {
  const team = await getFantasyTeam(id);
  return { team, league: await getLeague(team.league_id) };
}
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await load((await params).id)).team.name });

export default async function FantasyTeamPage({ params }: Props) {
  const { team, league } = await load((await params).id);
  const byId = new Map((await getFighters(team.season_id)).map(f => [f.id, f]));
  const roster = [...team.roster].sort((a, b) => Number(b.starter) - Number(a.starter));
  return (
    <div className="page">
      <Link className="back" href={`/leagues/${league.id}`}>‹ {league.name}</Link>
      <PageHead title={team.name}><span className="small muted">{team.handle} · week {team.week}: {pts(team.weekPoints)} points</span></PageHead>
      {roster.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th>Slot</th><th>Lineup</th><th className="n">Week {team.week}</th><th className="n">Season</th></tr></thead>
          <tbody>{roster.map(r => {
            const f = byId.get(r.fighter_id);
            return <tr key={r.fighter_id}><td>{f ? <FighterLink f={f} /> : r.name}</td><td>{r.starter ? 'Starter' : 'Bench'}</td><td>{r.locked ? 'Locked' : 'Open'}</td>
              <td className="n">{r.weekPoints === null ? '–' : pts(r.weekPoints)}</td><td className="n">{f ? pts(f.season_points) : '–'}</td></tr>;
          })}</tbody>
        </table></div>
      ) : <p className="notice">This team hasn’t drafted yet.</p>}
    </div>
  );
}
