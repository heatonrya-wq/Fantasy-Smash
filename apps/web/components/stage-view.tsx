import Link from 'next/link';
import { stageLine, stagePath, stageSeries } from '../lib/stages';
import { etDay, setLabel } from '../lib/format';
import type { Stage } from '../lib/types';
import { Songs } from './songs';
import { Section, TeamLink, type TeamMap } from './ui';

/** The one layout every stage's page has, in every game. */
export function StageView({ stage: s, teams }: { stage: Stage; teams: TeamMap }) {
  const src = stagePath(s.slug, s.game_id), series = stageSeries(s.slug, s.game_id), line = stageLine(s.slug, s.game_id);
  const team = (id: string) => { const t = teams.get(id); return t ? <TeamLink t={t} /> : null; };
  return <div className="page">
    <Link className="back" href="/stages">‹ Stages</Link>
    <div className="card stage-head">
      {src && <img src={src} alt={`The stage ${s.name}`} width={512} height={256} />}
      <div>{series && <small className="label">{series}</small>}<h1>{s.name}</h1>{line && <p>{line}</p>}</div>
    </div>
    <div className="grid">
      {s.homes.map(h => <div className="card" key={h.team_id}><small className="label">Home stage of</small><p>{team(h.team_id)}</p><Songs songs={h.songs} /></div>)}
      {!s.homes.length && s.songs.length > 0 && <div className="card"><small className="label">Songs</small><div className="small"><ul>{s.songs.slice(0, 6).map(x => <li key={x.id}>{x.name}</li>)}</ul>
        {s.songs.length > 6 && <details><summary>{s.songs.length - 6} more songs</summary><ul>{s.songs.slice(6).map(x => <li key={x.id}>{x.name}</li>)}</ul></details>}</div></div>}
    </div>
    {s.games.length > 0 && <><Section title="Games played here" />
      <div className="table-wrap"><table className="stage-games"><thead><tr><th>Match</th><th>Winner</th></tr></thead><tbody>{s.games.map(g => <tr key={g.id}>
        <td><Link href={`/sets/${g.set_id}`}>{teams.get(g.away_team_id)?.name} at {teams.get(g.home_team_id)?.name}</Link><span className="small muted">{setLabel(g)} · {etDay(g.scheduled_at)} · Game {g.game_number}</span></td>
        <td>{team(g.winner_team_id)}</td></tr>)}</tbody></table></div></>}
  </div>;
}
