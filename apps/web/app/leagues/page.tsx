import Link from 'next/link';
import { PageHead } from '../../components/ui';
import { getLeagues, requireSeason } from '../../lib/api';
import { LEAGUE_STATUS } from '../../lib/format';

export const metadata = { title: 'Leagues' };

export default async function Leagues() {
  const season = await requireSeason();
  const leagues = await getLeagues(season.id);
  return (
    <div className="page">
      <PageHead title="Leagues"><span className="small muted">Public fantasy leagues</span></PageHead>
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
