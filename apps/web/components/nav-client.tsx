'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const TABS = [['/', 'Main Menu'], ['/standings', 'Standings'], ['/schedule', 'Schedule'], ['/playoffs', 'Playoffs'], ['/fighters', 'Fighters'], ['/leagues', 'Leagues']] as const;
const PARENT: Record<string, string> = { teams: '/standings', sets: '/schedule', 'fantasy-teams': '/leagues' };

export function ClientTabs({ showVotes, pending, unread = 0, live = false }: { live?: boolean; unread?: number; showVotes: boolean; pending: number }) {
  const path = usePathname();
  const top = path.split('/')[1] ?? '';
  const active = PARENT[top] ?? `/${top}`;
  return (
    <nav id="tabs" aria-label="League navigation">
      {live && <Link className="live-tab" href="/live"><i className="live-dot" aria-hidden="true" />Live</Link>}
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={href === active ? 'page' : undefined}>{label}</Link>)}
      {showVotes && <Link href="/votes" aria-current={active === '/votes' ? 'page' : undefined}>My Votes
        <span aria-live="polite">{pending > 0 ? ` (${pending})` : ''}</span></Link>}
      {showVotes && <Link href="/notifications" aria-current={active === '/notifications' ? 'page' : undefined}>Inbox
        <span aria-live="polite">{unread > 0 ? ` (${unread})` : ''}</span></Link>}
      <Link href="/about" aria-current={active === '/about' ? 'page' : undefined}>How to Play</Link>
    </nav>
  );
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
