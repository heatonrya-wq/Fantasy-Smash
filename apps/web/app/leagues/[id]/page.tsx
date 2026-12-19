import type { Metadata } from 'next';
import Link from 'next/link';
import { LiveDraft } from '../../../components/live-draft';
import { FighterLink, PageHead, Section } from '../../../components/ui';
import { getDraft, getFighters, getLeague, getMatchups } from '../../../lib/api';
import { etDay, etTime, LEAGUE_STATUS, pts } from '../../../lib/format';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ week?: string | string[] }> };
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await getLeague((await params).id)).name });

export default async function LeaguePage({ params, searchParams }: Props) {
  const l = await getLeague((await params).id);
  const playoffWeeks = l.playoff_teams === 0 ? 0 : l.playoff_teams === 2 ? 1 : 2;
  const weeks = Array.from({ length: l.regular_weeks + playoffWeeks }, (_, i) => i + 1);
  const asked = Number((await searchParams).week);
  const week = weeks.includes(asked) ? asked : Math.min(l.currentWeek, weeks.length);
  const [matchups, draft, fighters] = await Promise.all([getMatchups(l.id, week), getDraft(l.id), getFighters(l.season_id)]);
  const teams = new Map(l.teams.map(t => [t.id, t]));
  const byId = new Map(fighters.map(f => [f.id, f]));
  const upcoming = week > l.currentWeek;
  const drafted = l.status !== 'forming' && l.status !== 'drafting';
  const onClock = draft?.status === 'live' ? draft.picks.find(p => p.pick_number === draft.current_pick) : undefined;
  const board = draft && (<>
        <Section title="Draft board"><span className="small muted">Snake draft</span></Section>
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th>Team</th><th className="n">Round</th><th className="n">Pick</th></tr></thead>
          <tbody>{draft.picks.map(p => {
            const f = p.fighter_id ? byId.get(p.fighter_id) : undefined;
            return <tr key={p.id}><td>{f ? <FighterLink f={f} /> : 'Not picked yet'}{p.autopicked && <> <span className="pill">Auto</span></>}</td><td>{p.team_name}</td><td className="n">{p.round}</td><td className="n">{p.pick_number}</td></tr>;
          })}</tbody>
        </table></div></>);
  return (
    <div className="page">
      <Link className="back" href="/leagues">‹ Leagues</Link>
      <PageHead title={l.name}><span className="small muted">{LEAGUE_STATUS[l.status]} · {l.teams.length} teams · {l.roster_size} rostered, {l.starters} starting</span></PageHead>
      {l.status === 'forming' && <p className="notice">{l.draft_at ? `The draft is set for ${etDay(l.draft_at)}, ${etTime(l.draft_at)}. It needs at least two teams.` : 'The draft hasn’t been scheduled yet.'}</p>}
      {draft && onClock && (
        <LiveDraft pick={draft.current_pick} total={draft.picks.length} round={onClock.round} team={onClock.team_name}
          owner={teams.get(onClock.fantasy_team_id)?.handle ?? ''} secondsLeft={draft.secondsLeft ?? 0} />
      )}
      {!drafted && board}
      <div className="table-wrap"><table>
        <thead><tr><th>Team</th><th>Owner</th><th className="n">W–L–T</th><th className="n">For</th><th className="n">Against</th></tr></thead>
        <tbody>{l.standings.map((r, i) => (
          <tr key={r.id} className={i + 1 === l.playoff_teams ? 'cut' : ''}><td><Link href={`/fantasy-teams/${r.id}`}>{teams.get(r.id)?.name}</Link></td><td>{teams.get(r.id)?.handle}</td>
            <td className="n"><b>{r.wins}–{r.losses}–{r.ties}</b></td><td className="n">{pts(r.pointsFor)}</td><td className="n">{pts(r.pointsAgainst)}</td></tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">{l.playoff_teams ? `The top ${l.playoff_teams} teams make the playoffs.` : 'No playoffs: the best record wins.'}</p>

      {drafted && (<>
      <Section title="Matchups" />
      <nav className="seg weeks" aria-label="Week">
        <span className="muted">Week</span>
        {weeks.map(w => <Link key={w} href={`/leagues/${l.id}?week=${w}`} aria-label={`Week ${w}`} aria-current={w === week ? 'page' : undefined}>{w}</Link>)}
      </nav>
      {matchups.length ? (
        <div className="grid">{matchups.map(m => (
          <div key={m.id} className="card">
            <div className="row small muted"><span>{m.kind === 'playoff' ? 'Playoffs' : `Week ${m.week_number}`}</span><span className="pill" style={{ marginLeft: 'auto' }}>{upcoming ? 'Upcoming' : m.live ? 'In progress' : 'Final'}</span></div>
            {([[m.home_team_id, m.home_name, m.home_points], [m.away_team_id, m.away_name, m.away_points]] as const).map(([team, name, points]) => (
              <p key={team} className="row"><Link href={`/fantasy-teams/${team}`}>{name}</Link>{!upcoming && <b style={{ marginLeft: 'auto' }}>{pts(points)}</b>}</p>
            ))}
          </div>
        ))}</div>
      ) : <p className="notice">No matchups are set for this week.</p>}
      {board}</>)}
    </div>
  );
}
