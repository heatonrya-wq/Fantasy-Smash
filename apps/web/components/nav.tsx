import { ClientTabs } from './nav-client';
import { currentSeason, getOnNow, pendingVotes, viewer } from '../lib/api';
import { unreadCount } from '../lib/unread';
import { AUTH_ON } from '../lib/auth';

import { MobileNav } from './mobile-nav';

export { AutoRefresh } from './nav-client';

export async function Tabs() {
  const [live, pending, unread, me, season] = await Promise.all([getOnNow(), pendingVotes(), unreadCount(), viewer().catch(() => null), currentSeason().catch(() => null)]);
  const props = { live: !!live, showVotes: AUTH_ON, pending, unread, spirits: season?.game_id === 'ultimate' };
  const teamHref = me?.teams.length === 1 ? `/fantasy-teams/${me.teams[0].id}` : AUTH_ON ? '/account' : null;
  return <><ClientTabs {...props} /><MobileNav {...props} teamHref={teamHref} /></>;
}
