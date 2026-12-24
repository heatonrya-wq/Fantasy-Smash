'use client';
import { Menu } from './menu';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const PARENT: Record<string, string> = { teams: '/standings', sets: '/schedule', 'fantasy-teams': '/leagues' };

export function ClientTabs({ showVotes, managed = false, manageHref = null, pending, unread = 0, live = false, spirits = false }: { managed?: boolean; manageHref?: string | null; live?: boolean; spirits?: boolean; unread?: number; showVotes: boolean; pending: number }) {
  const path = usePathname();
  const top = path.split('/')[1] ?? '';
  const active = path === manageHref ? path : PARENT[top] ?? `/${top}`;
  return <Menu active={active} live={live} pending={pending} unread={unread} showVotes={showVotes} managed={managed} manageHref={manageHref} spirits={spirits} />;
}

/** Re-reads the page's data every 8 seconds in chat or 30 seconds elsewhere while the tab is visible. A live draft (data-asks) asks for its own news. */
export function AutoRefresh({ activeSeason }: { activeSeason: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const chat = path.endsWith('/chat');
  const enabled = activeSeason || chat || path === '/notifications';
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('[data-asks]')) router.refresh(); }, chat ? 8_000 : 30_000);
    return () => clearInterval(t);
  }, [router, chat, enabled]);
  return null;
}
