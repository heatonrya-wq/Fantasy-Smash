import { currentSeason, getFantasyTeam, getMatchups, getOwnerWeek, pendingVotes, viewer } from '../lib/api';
import { unreadCount } from '../lib/unread';
import { OwnerSummary } from './owner-summary';
import { TeamSummary } from './team-summary';

export async function MyWeek({ selected }: { selected?: string }) {
  const me = await viewer().catch(() => null);
  const season = me && await currentSeason();
  if (me && season?.config.manager) {
    const own = me.teams.find(t => t.manager && t.season_id === season.id), w = own && await getOwnerWeek({ owner: own.id, stepIn: false }).catch(() => null);
    return w ? <OwnerSummary team={own} w={w} unread={await unreadCount()} /> : null;
  }
  const teams = me?.teams.filter(t => !t.manager) ?? [], choice = teams.find(t => t.id === selected) ?? teams[0];
  if (!me || !choice) return null;
  const team = await getFantasyTeam(choice.id).catch(() => null);
  if (!team || team.user_id !== me.id) return null;
  const games = await getMatchups(team.league_id, team.week).catch(() => []);
  return <TeamSummary teams={teams} team={team} games={games} pending={await pendingVotes()} unread={await unreadCount()} />;
}
