import { getFantasyTeam, getMatchups, pendingVotes, viewer } from '../lib/api';
import { unreadCount } from '../lib/unread';
import { TeamSummary } from './team-summary';

export async function MyWeek({ selected }: { selected?: string }) {
  const me = await viewer().catch(() => null);
  const choice = me?.teams.find(t => t.id === selected) ?? me?.teams[0];
  if (!me || !choice) return null;
  const team = await getFantasyTeam(choice.id).catch(() => null);
  if (!team || team.user_id !== me.id) return null;
  const games = await getMatchups(team.league_id, team.week).catch(() => []);
  return <TeamSummary teams={me.teams} team={team} games={games} pending={await pendingVotes()} unread={await unreadCount()} />;
}
