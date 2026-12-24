'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { menuOf, siteName } from '../lib/look';
import { useLook } from './look';

type InstallPrompt = Event & { prompt(): Promise<unknown> };
type Props = { teamHref: string | null; live: boolean; showVotes: boolean; /** A manager season, where nobody votes. */ managed?: boolean; /** Where the signed-in owner runs their teams in it. */ manageHref?: string | null; pending: number; unread: number; /** The season's game has them. */ spirits?: boolean };

const icons = {
  Home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',
  'My Team': 'M8 3a4 4 0 0 0 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5Z',
  Standings: 'M3 20V10h6v10m0 0V4h6v16m0 0v-7h6v7M2 20h20',
  Schedule: 'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16m-12 5h3',
  Live: 'M9 7l8 5-8 5ZM5 5q-6 7 0 14M19 5q6 7 0 14',
  Leagues: 'M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 1h10',
  More: 'M4 6h16M4 12h16M4 18h16',
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d={icons[name]} /></svg>;
}

export function MobileNav({ teamHref, live, showVotes, managed = false, manageHref = null, pending, unread, spirits = false }: Props) {
  const path = usePathname(), look = useLook(), { label: named, shows } = menuOf(look);
  const sheet = useRef<HTMLDialogElement>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const ready = (event: Event) => setInstall(event as InstallPrompt);
    const done = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    const desktop = matchMedia('(min-width: 761px)');
    const close = () => sheet.current?.close();
    desktop.addEventListener('change', close);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
      desktop.removeEventListener('change', close);
    };
  }, []);
  useEffect(() => { sheet.current?.close(); }, [path]);

  const links = ([
   
    ['Home', '/'], teamHref ? ['My Team', teamHref] : ['Standings', '/standings'],
    live ? ['Live', '/live'] : ['Schedule', '/schedule'], ['Leagues', '/leagues'],
  ] as [keyof typeof icons, string][]).filter(([, href]) => href === teamHref || shows(href));
  const all: [string, number?][] = [];
  if (teamHref) all.push(['/standings']);
  if (live) all.push(['/schedule']);
  all.push(['/playoffs'], ['/fighters']);
  if (spirits) all.push(['/stages'], ['/traits']);
  if (showVotes && !managed) all.push(['/votes', pending]);
  if (showVotes) all.push(['/notifications', unread]);
  all.push(['/past-seasons'], ['/about']);
  const extras = all.filter(([href]) => shows(href)).map(([href, count]) => [named(href), href, count] as const);
  const section = '/' + path.split('/')[1];
  const active = path === teamHref ? path : section === '/teams' ? '/standings' : section === '/sets' ? '/schedule'
    : section === '/fantasy-teams' ? teamHref ?? '/leagues' : section;
  return <>
    <nav className="dock" aria-label="Quick navigation">
      {links.map(([label, href]) => <Link key={href} href={href} aria-current={active === href || path === href ? 'page' : undefined}>
        <Icon name={label} />{href === teamHref ? href === manageHref ? 'My Teams' : label : named(href)}
      </Link>)}
      <button type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()} data-active={extras.some(([, href]) => href === active)}>
        <Icon name="More" />More{pending + unread > 0 && <span>{pending + unread}</span>}
      </button>
    </nav>
    <dialog className="more-sheet" ref={sheet} aria-labelledby="more-title" onClick={e => {
      if (e.target === e.currentTarget) e.currentTarget.close();
    }}>
      <div>
        <div className="sheet-title"><strong id="more-title">More</strong><button type="button" onClick={() => sheet.current?.close()}>Close</button></div>
        {extras.map(([label, href, count]) => <Link key={href} href={href} aria-current={active === href ? 'page' : undefined} onClick={() => sheet.current?.close()}>
          {label}{!!count && <b>{count}</b>}
        </Link>)}
        {!installed && <div className="install-app">
          {install ? <button type="button" className="btn" onClick={() => {
            setInstall(null);
            void install.prompt().catch(() => {});
          }}>Install {siteName(look)}</button> :
            <details><summary>Add to home screen</summary>In Chrome on Android, open the ⋮ menu, choose <b>Add to Home screen</b> and follow the prompts.</details>}
        </div>}
      </div>
    </dialog>
  </>;
}
