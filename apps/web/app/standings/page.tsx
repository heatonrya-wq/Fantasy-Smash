import { LiveScores } from '../../components/live-scores';
import { ColHead } from '../../components/tip';
import { PageHead, Section, TeamLink } from '../../components/ui';
import { getStandings, requireSeason } from '../../lib/api';
import { groupBy } from '../../lib/format';
import { projectedSeeds, whoGetsIn } from '../../lib/seeds';
import { cutFor } from '../../../api/src/domain/cpuLeague';

const CLINCHED = { bye: 'Clinched bye', division: 'Clinched division', wildcard: 'Clinched wildcard', playoff: 'Clinched playoffs', eliminated: 'Eliminated' };

export const metadata = { title: 'Standings' };

export default async function Standings() {
  const season = await requireSeason();
  const rows = await getStandings(season.id);
  const seeds = projectedSeeds(rows, season.config);
  const started = rows.some(r => r.wins + r.losses > 0);
  return (
    <div className="page">
      <LiveScores />
      <PageHead title="Standings" />
      <p className="lede">In the playoffs: {whoGetsIn(cutFor(season.config)).replace(/^The/, 'the')}.</p>
      {groupBy(rows, r => r.conference).sort(([a], [b]) => a.localeCompare(b)).map(([conference, inConf]) => (
        <section key={conference} className="conf">
          <Section title={conference} />
          <div className="divisions" data-count={new Set(inConf.map(r => r.division)).size}>
            {groupBy(inConf, r => r.division).sort(([a], [b]) => a.localeCompare(b)).map(([division, teams]) => (
              <div key={division} className="table-wrap"><table>
                <caption>{division}</caption>
                <thead><tr><th>{season.config.singles ? 'Fighter' : 'Team'}</th><th className="n"><ColHead tip="Matches won and lost.">W–L</ColHead></th><th className="n"><ColHead tip="Games won and lost, over all their matches.">Games</ColHead></th><th className="n"><ColHead tip="Playoff seed if the season ended today.">Seed</ColHead></th></tr></thead>
                <tbody>{teams.map(t => (
                  <tr key={t.id}><td><TeamLink t={t} />{t.clinch && <span className="small muted">{CLINCHED[t.clinch]}</span>}</td><td className="n"><b>{t.wins}–{t.losses}</b></td><td className="n">{t.gamesWon}–{t.gamesLost}</td>
                    <td className="n">{started && seeds.has(t.id) ? <span className="pill gold">{seeds.get(t.id)}</span> : '–'}</td></tr>
                ))}</tbody>
              </table></div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
