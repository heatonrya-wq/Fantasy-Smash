import { PageHead, Section, SetCard, TeamLink, teamMap } from '../../components/ui';
import { getBracket, getSchedule, getStandings, requireSeason } from '../../lib/api';
import { projectedSeeds } from '../../lib/seeds';

export const metadata = { title: 'Playoffs' };

export default async function Playoffs() {
  const season = await requireSeason();
  const [rows, slots, sets] = await Promise.all([getStandings(season.id), getBracket(season.id), getSchedule(season.id)]);
  const teams = teamMap(rows);
  const official = slots.filter(s => s.round === 0 && s.cpu_team_id);
  const started = rows.some(r => r.wins + r.losses > 0);
  const seeds = official.length
    ? official.map(s => [s.cpu_team_id!, s.seed!] as const)
    : started ? [...projectedSeeds(rows)] : [];
  const setOf = (round: number) => slots.filter(s => s.round === round && s.set_id).map(s => sets.find(x => x.id === s.set_id)).filter(s => s !== undefined);
  const champion = setOf(3)[0]?.winner_team_id;
  return (
    <div className="page">
      <PageHead title="Playoffs"><span className="small muted">Six teams · best of five</span></PageHead>
      {champion && <div className="champ">League champion<strong>{teams.get(champion)?.name}</strong></div>}
      {official.length > 0 && (
        <div className="bracket">
          {['First round', 'Semifinals', 'Final'].map((name, i) => (
            <section key={name} className="round"><h2>{name}</h2>
              {setOf(i + 1).map(s => <SetCard key={s.id} s={s} teams={teams} showDay />)}
              {!setOf(i + 1).length && <p className="notice">Set when the previous round finishes.</p>}
            </section>
          ))}
        </div>
      )}
      <Section title={official.length ? 'Seeds' : 'If the season ended today'} />
      {seeds.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Seed</th><th>Team</th><th className="n">W–L</th><th>First round</th></tr></thead>
          <tbody>{seeds.map(([id, seed]) => {
            const t = teams.get(id)!;
            return <tr key={id}><td><b>{seed}</b></td><td><TeamLink t={t} /></td><td className="n">{t.wins}–{t.losses}</td><td>{seed <= 2 ? 'Bye' : `Plays seed ${9 - seed}`}</td></tr>;
          })}</tbody>
        </table></div>
      ) : <p className="notice">Seeds appear after the first sets are played.</p>}
    </div>
  );
}
