'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const guide = ['/about', 'How to Play', 'Learn the draft, scoring, votes and everything else.'] as const;
const base = [
  ['/standings', 'Standings', 'See every CPU team and who makes the playoffs.'],
  ['/schedule', 'Schedule', 'Browse results and upcoming sets by week.'],
  ['/playoffs', 'Playoffs', 'Follow the six-team bracket.'],
  ['/fighters', 'Fighters', 'Compare all 26 fighters.'],
  ['/leagues', 'Leagues', 'Follow public fantasy leagues.'],
] as const;

/** The prototype's main menu: hover, focus or the arrow keys move the selection. */
const withVotes = [...base, ['/votes', 'My Votes', 'Cast shareholder votes and review recent decisions.'], ['/notifications', 'Inbox', 'Read league messages, announcements and voting alerts.'], guide] as const;
export function Menu({ showVotes = false, pending = 0, unread = 0 }: { unread?: number; showVotes?: boolean; pending?: number }) {
  const MENU = showVotes ? withVotes : [...base, guide];
  const [selected, setSelected] = useState(0);
  const links = useRef<Array<HTMLAnchorElement | null>>([]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      links.current[(selected + (e.key === 'ArrowUp' ? -1 : 1) + MENU.length) % MENU.length]?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected]);
  return (
    <>
      <nav className="choices" aria-label="Main menu">
        {MENU.map(([href, label], i) => (
          <Link key={href} href={href} ref={el => { links.current[i] = el; }} className={i === selected ? 'selected' : ''}
            onPointerEnter={() => setSelected(i)} onFocus={() => setSelected(i)}>
            <span>{label}{href === '/notifications' && unread > 0 ? ` (${unread})` : ''}{href === '/votes' && pending > 0 ? ` (${pending})` : ''}</span>
            <svg className="menu-cap" aria-hidden="true" viewBox="0 0 100 100">
              <path className="well" d="M50 16a34 34 0 0 1 0 68Z" /><path className="rim" d="M50 27a23 23 0 0 1 0 46Z" /><path className="core" d="M50 40a10 10 0 0 1 0 20Z" />
            </svg>
          </Link>
        ))}
      </nav>
      <div id="hint">{MENU[selected]![2]}</div>
    </>
  );
}
