'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const TABS = [['/', 'Main Menu'], ['/standings', 'Standings'], ['/schedule', 'Schedule'], ['/playoffs', 'Playoffs'], ['/fighters', 'Fighters'], ['/leagues', 'Leagues']] as const;
const PARENT: Record<string, string> = { teams: '/standings', sets: '/schedule', 'fantasy-teams': '/leagues' };

export function ClientTabs({ showVotes, pending }: { showVotes: boolean; pending: number }) {
  const path = usePathname();
  const top = path.split('/')[1] ?? '';
  const active = PARENT[top] ?? `/${top}`;
  return (
    <nav id="tabs" aria-label="League navigation">
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={href === active ? 'page' : undefined}>{label}</Link>)}
      {showVotes && <Link href="/votes" aria-current={active === '/votes' ? 'page' : undefined}>My Votes
        <span aria-live="polite">{pending > 0 ? ` (${pending})` : ''}</span></Link>}
    </nav>
  );
}

/** Re-reads the page's data every 30 seconds while the tab is visible. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 30_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
