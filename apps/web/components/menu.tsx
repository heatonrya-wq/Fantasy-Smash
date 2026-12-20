import Link from 'next/link';

const TABS = [['/', 'Home'], ['/standings', 'Standings'], ['/schedule', 'Schedule'], ['/playoffs', 'Playoffs'], ['/fighters', 'Fighters'], ['/leagues', 'Leagues']] as const;
export function Menu({ active = '/', showVotes = false, pending = 0, unread = 0, live = false }: {
  active?: string; showVotes?: boolean; pending?: number; unread?: number; live?: boolean;
}) {
  return (
    <nav id="tabs" aria-label="League navigation">
      {live && <Link className="live-tab" href="/live" aria-current={active === '/live' ? 'page' : undefined}><i className="live-dot" aria-hidden="true" />Live</Link>}
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={href === active ? 'page' : undefined}>{label}</Link>)}
      {showVotes && <Link href="/votes" aria-current={active === '/votes' ? 'page' : undefined}><span aria-live="polite">My Votes{pending > 0 ? ` (${pending})` : ''}</span></Link>}
      {showVotes && <Link href="/notifications" aria-current={active === '/notifications' ? 'page' : undefined}><span aria-live="polite">Inbox{unread > 0 ? ` (${unread})` : ''}</span></Link>}
      <Link href="/about" aria-current={active === '/about' ? 'page' : undefined}>How to Play</Link>
    </nav>
  );
}
