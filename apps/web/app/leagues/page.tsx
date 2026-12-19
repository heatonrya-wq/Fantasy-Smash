import Link from 'next/link';
import { PageHead } from '../../components/ui';
import { getLeagues, requireSeason, viewer } from '../../lib/api';
import { AUTH_ON } from '../../lib/auth';
import { LEAGUE_STATUS } from '../../lib/format';

export const metadata = { title: 'Leagues' };

export default async function Leagues() {
  const season = await requireSeason();
  const [leagues, me] = await Promise.all([getLeagues(season.id), viewer()]);
  const mine = me?.teams ?? [];
  return (
    <div className="page">
      <PageHead title="Leagues"><span className="small muted">Public fantasy leagues</span></PageHead>
      {AUTH_ON && (
        <p className="row actions">
          {season.phase === 'drafting' && <Link className="btn" href="/leagues/new">Create a league</Link>}
          <Link className="btn" href="/leagues/join">Join with an invite code</Link>
        </p>
      )}
      {mine.length > 0 && (
        <div className="table-wrap"><table>
          <thead><tr><th>Your leagues</th><th>Your team</th></tr></thead>
          <tbody>{mine.map(t => <tr key={t.id}><td><Link href={`/leagues/${t.league_id}`}>{t.league_name}</Link></td><td><Link href={`/fantasy-teams/${t.id}`}>{t.name}</Link></td></tr>)}</tbody>
        </table></div>
      )}
      {leagues.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>League</th><th className="n">Teams</th><th>Status</th></tr></thead>
          <tbody>{leagues.map(l => (
            <tr key={l.id}><td><Link href={`/leagues/${l.id}`}>{l.name}</Link></td><td className="n">{l.teams} of {l.max_teams}</td><td>{LEAGUE_STATUS[l.status]}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="notice">There are no public leagues this season. Private leagues aren’t listed.</p>}
    </div>
  );
}
