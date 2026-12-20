import { ClientTabs } from './nav-client';
import { getOnNow, pendingVotes } from '../lib/api';
import { unreadCount } from '../lib/unread';
import { AUTH_ON } from '../lib/auth';

export { AutoRefresh } from './nav-client';

export async function Tabs() {
  return <ClientTabs live={!!await getOnNow()} showVotes={AUTH_ON} pending={await pendingVotes()} unread={await unreadCount()} />;
}
