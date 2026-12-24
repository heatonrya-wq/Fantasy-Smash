import Link from 'next/link';
import { menuOf } from '../lib/look';
import { useLook } from './look';

const TABS = ['/', '/standings', '/schedule', '/playoffs', '/fighters', '/stages', '/traits', '/leagues', '/past-seasons'];
const ULTIMATE = ['/stages', '/traits'];
export function Menu({ active = '/', showVotes = false, managed = false, manageHref = null, pending = 0, unread = 0, live = false, spirits = false }: {
  active?: string; showVotes?: boolean; /** A manager season, where nobody votes. */ managed?: boolean; /** Where the signed-in owner runs their teams in it. */ manageHref?: string | null; pending?: number; unread?: number; live?: boolean; /** The season's game has them. */ spirits?: boolean;
}) {
  const { label, shows } = menuOf(useLook());
  return (
    <nav id="tabs" aria-label="League navigation">
      {live && <Link className="live-tab" href="/live" aria-current={active === '/live' ? 'page' : undefined}><i className="live-dot" aria-hidden="true" />{label('/live')}</Link>}
      {TABS.filter(href => shows(href) && (spirits || !ULTIMATE.includes(href))).map(href => <Link key={href} href={href} aria-current={href === active ? 'page' : undefined}>{label(href)}</Link>)}
      {managed && manageHref && <Link href={manageHref} aria-current={active === manageHref ? 'page' : undefined}>My Teams</Link>}
      {showVotes && !managed && shows('/votes') && <Link href="/votes" aria-current={active === '/votes' ? 'page' : undefined}><span aria-live="polite">{label('/votes')}{pending > 0 ? ` (${pending})` : ''}</span></Link>}
      {showVotes && shows('/notifications') && <Link href="/notifications" aria-current={active === '/notifications' ? 'page' : undefined}><span aria-live="polite">{label('/notifications')}{unread > 0 ? ` (${unread})` : ''}</span></Link>}
      {shows('/about') && <Link href="/about" aria-current={active === '/about' ? 'page' : undefined}>{label('/about')}</Link>}
    </nav>
  );
}
