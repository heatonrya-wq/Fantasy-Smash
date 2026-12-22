import type { Metadata } from 'next';
import Link from 'next/link';
import { FighterLink, Mark, Section, Stat, teamMap } from '../../../components/ui';
import { getFighter, getFighters, getSchedule, getStandings, getTeam } from '../../../lib/api';
import { CHEMISTRY, pts, setLabel } from '../../../lib/format';

type Props = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await getFighter((await params).id)).name });

const total = <K extends string>(games: Array<Record<K, number>> | null, key: K) => (games ?? []).reduce((a, g) => a + g[key], 0);

export default async function FighterPage({ params }: Props) {
  const f = await getFighter((await params).id);
  const [all, rows, sets, team] = await Promise.all([
    getFighters(f.season_id), getStandings(f.season_id), getSchedule(f.season_id), f.cpu_team_id ? getTeam(f.cpu_team_id) : null,
  ]);
  const teams = teamMap(rows);
  const rank = all.findIndex(x => x.id === f.id) + 1;
  const partner = team?.fighters.find(x => x.id !== f.id);
  const chem = team?.fighters.find(x => x.id === f.id)?.chemistry;
  const homeStages = team?.homePool.filter(s => s.source_fighter_id === f.id) ?? [];
  const sum = (key: 'kos' | 'sds' | 'team_kills') => f.log.reduce((a, e) => a + total(e.games, key), 0);
  return (
    <div className="page">
      <Link className="back" href="/fighters">‹ Fighters</Link>
      <div className="teamhead" style={{ ['--team' as string]: team?.colors.primary }}>
        <div>{team ? <Link href={`/teams/${team.id}`}>{team.name}</Link> : 'No team'}
          <h1>{f.name}</h1>{f.character !== f.name && <p className="muted">{f.character}</p>}<div className="row"><span className="pill">CPU level {f.level}</span>{chem && <span className="pill">{CHEMISTRY[chem.state]}</span>}</div></div>
        {f.picture_url ? <img className="portrait" src={f.picture_url} alt="" width={120} height={120} /> : <Mark slug={f.slug} game={f.game} size="l" />}
      </div>
      <br />
      <div className="grid">
        <Stat label="Season points" value={pts(f.seasonPoints)} note={f.log.length ? `${rank} of ${all.length} fighters` : 'No sets played yet'} />
        <Stat label="Average per set" value={f.log.length ? pts(f.seasonPoints / f.log.length) : '–'} note={`${f.log.length} sets`} />
        <Stat label="KOs this season" value={sum('kos')} note={`${sum('sds')} self-destructs · ${sum('team_kills')} team-kills`} />
        {f.projection !== null && <Stat label="Projected points" value={pts(f.projection)} />}
        <div className="card"><small className="label">Partner</small><p>{partner ? <FighterLink f={partner} /> : 'None'}</p></div>
        <div className="card"><small className="label">Home stages for {f.name}</small><p>{homeStages.map(s => s.name).join(' · ') || 'None'}</p></div>
      </div>
      <Section title="Game log" />
      {f.log.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Week</th><th>Set</th><th>Result</th><th className="n">KOs</th><th className="n">SDs</th><th className="n">TKs</th><th className="n">Damage</th><th className="n">Points</th></tr></thead>
          <tbody>{f.log.toReversed().map(e => {
            const s = sets.find(x => x.id === e.set_id);
            const won = (e.games ?? []).filter(g => g.win).length;
            const lost = (e.games ?? []).length - won;
            return (
              <tr key={e.set_id}><td>{s ? setLabel(s).replace('Week ', '') : e.week}</td>
                {/* A traded fighter's side in an old set is not in this response, so show both teams. */}
                <td><Link href={`/sets/${e.set_id}`}>{s ? `${teams.get(s.away_team_id)?.short_name} at ${teams.get(s.home_team_id)?.short_name}` : 'View set'}</Link></td>
                <td>{won > lost ? <b className="good">W</b> : 'L'} {won}–{lost}</td>
                <td className="n">{total(e.games, 'kos')}</td><td className="n">{total(e.games, 'sds')}</td><td className="n">{total(e.games, 'team_kills')}</td>
                <td className="n">{Math.round(total(e.games, 'damage'))}%</td><td className="n"><b>{pts(e.points)}</b></td></tr>
            );
          })}</tbody>
        </table></div>
      ) : <p className="notice">{f.name} hasn’t played this season.</p>}
    </div>
  );
}
