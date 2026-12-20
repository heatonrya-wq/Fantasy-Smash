import Link from 'next/link';
import type { FantasyTeam, Matchup, Me } from '../lib/types';
import { pts } from '../lib/format';

export function TeamSummary({ teams, team, games, pending, unread }: {
  teams: Me['teams']; team: FantasyTeam; games: Matchup[]; pending: number; unread: number;
}) {
  const game = games.find(g => g.home_team_id === team.id || g.away_team_id === team.id);
  const home = game?.home_team_id === team.id;
  const league = '/leagues/' + team.league_id;
  const starters = team.roster.filter(r => r.starter);
  return <section className="team-summary" aria-label="My week">
    {teams.length > 1 && <nav aria-label="Choose team">{teams.map(t =>
      <Link key={t.id} href={'/?team=' + t.id} aria-current={team.id === t.id ? 'page' : undefined}>{t.league_name} · {t.name}</Link>)}</nav>}
    <div className="week-label"><Link href={league}>{teams.find(t => t.id === team.id)?.league_name}</Link> · Week {team.week}</div>
    <div className="week-score"><Link href={'/fantasy-teams/' + team.id}>{team.name}</Link><strong>{pts(team.weekPoints)} pts</strong></div>
    {game ? <div className="week-score"><span>vs {home ? game.away_name : game.home_name}</span><b>{pts(home ? game.away_points : game.home_points)} pts</b></div>
      : <p>{team.roster.length ? 'No matchup this week' : 'Waiting for the draft'}</p>}
    {!!team.roster.length && <p>{starters.length} starting · {team.roster.filter(r => r.locked).length} locked</p>}
    <div className="week-links">
      <Link className="btn" href={team.roster.length ? '/fantasy-teams/' + team.id : league}>{team.roster.length ? 'Lineup' : 'Draft room'}</Link>
      <Link href={league + '/chat'}>Chat</Link>
      <Link href="/votes">Votes ({pending})</Link>
      <Link href="/notifications">Inbox ({unread})</Link>
    </div>
  </section>;
}
