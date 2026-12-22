import { FighterTable } from '../../components/fighter-table';
import { PageHead, teamMap } from '../../components/ui';
import { getFighters, getStandings, requireSeason } from '../../lib/api';

export const metadata = { title: 'Fighters' };

export default async function Fighters() {
  const season = await requireSeason();
  const [fighters, rows] = await Promise.all([getFighters(season.id), getStandings(season.id)]);
  const teams = teamMap(rows);
  return (
    <div className="page">
      <PageHead title="Fighters"><span className="small muted">Fantasy points this season</span></PageHead>
      <FighterTable alone={!!season.config.singles} rows={fighters.map(f => {
        const t = f.cpu_team_id ? teams.get(f.cpu_team_id) : undefined;
        return { ...f, team: t ? { id: t.id, name: t.name, short_name: t.short_name, colors: t.colors } : null };
      })} />
    </div>
  );
}
