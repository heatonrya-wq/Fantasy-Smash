'use client';
import { Menu } from './menu';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const PARENT: Record<string, string> = { teams: '/standings', sets: '/schedule', 'fantasy-teams': '/leagues' };

export function ClientTabs({ showVotes, pending, unread = 0, live = false, spirits = false }: { live?: boolean; spirits?: boolean; unread?: number; showVotes: boolean; pending: number }) {
  const path = usePathname();
  const top = path.split('/')[1] ?? '';
  const active = PARENT[top] ?? `/${top}`;
  return <Menu active={active} live={live} pending={pending} unread={unread} showVotes={showVotes} spirits={spirits} />;
}

/** Re-reads the page's data every 8 seconds in chat or 30 seconds elsewhere while the tab is visible. */
export function AutoRefresh({ activeSeason }: { activeSeason: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const chat = path.endsWith('/chat');
  const enabled = activeSeason || chat || path === '/notifications';
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, chat ? 8_000 : 30_000);
    return () => clearInterval(t);
  }, [router, chat, enabled]);
  return null;
}
