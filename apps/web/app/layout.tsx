import './globals.css';
import './mobile.css';
import './navigation.css';
import './past-seasons.css';
import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountLink } from '../components/account-link';
import { TestBar } from '../components/admin-tools';
import { AutoRefresh, Tabs } from '../components/nav';
import { currentSeason, getAnnouncement, getLook, getSeasons, seasonIsMock, viewer } from '../lib/api';
import { SeasonSwitch } from '../components/season-switch';
import { seasonMenu } from '../lib/season-choice';
import { AUTH_ON } from '../lib/auth';
import { BrandName, LookProvider } from '../components/look';
import { Managed } from '../components/managed';
import { colorsOf, siteName } from '../lib/look';
import { SITE_DESCRIPTION } from '../../api/src/domain/look';

/** The season's first day, such as Jan 6. */
const startDay = (date: string) => new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

export const dynamic = 'force-dynamic';
export const generateViewport = async () => ({ themeColor: (await getLook()).background ?? '#080e2b' });
/** The version is a tag people don't see: the commit Render built this site from. */
export async function generateMetadata(): Promise<Metadata> {
  const look = await getLook(), name = siteName(look), icon = look.logoUrl ?? '/fs-192.png', version = process.env.RENDER_GIT_COMMIT;
  return { icons: { icon, apple: icon }, title: { default: name, template: `%s · ${name.replaceAll('%', '')}` }, description: look.description ?? SITE_DESCRIPTION, ...(version && { other: { version } }) };
}

const curves = (n: number, d: (i: number) => string) => Array.from({ length: n }, (_, i) => <path key={i} d={d(i)} />);

function Space() {
  return (
    <svg id="space" aria-hidden="true" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="halo"><stop stopColor="#2a39bb" stopOpacity=".36" /><stop offset="1" stopColor="#010213" stopOpacity="0" /></radialGradient>
        <linearGradient id="beam"><stop stopColor="#1c8fff" /><stop offset=".33" stopColor="#454fff" /><stop offset=".7" stopColor="#6423fb" /><stop offset="1" stopColor="#12d1ff" /></linearGradient>
      </defs>
      <ellipse cx="300" cy="410" rx="940" ry="760" fill="url(#halo)" />
      <g fill="none" stroke="#6d78ea" opacity=".19">
        {curves(54, i => `M${i * 32 - 100} -20 q${(i - 25) * -6} 510 0 960`)}
        {curves(40, i => `M-20 ${i * 31 - 130} Q650 ${i * 23} 1500 ${i * 32 - 150}`)}
      </g>
      <g id="waves" fill="none" stroke="url(#beam)">{curves(19, i => `M-60 ${570 + i * 13} C340 500 990 ${80 + i * 14} 1100 190 S450 910 900 ${843 - i * 9} S1390 350 1580 400`)}</g>
    </svg>
  );
}

// The header must still render when the API is down, so the page's own error message can show.
async function headerData() {
  try {
    const season = await currentSeason();
    return season && { season, mock: await seasonIsMock(season.id), choices: seasonMenu(await getSeasons(), season.id) };
  } catch {
    return null;
  }
}

export default async function Layout({ children }: { children: ReactNode }) {
  const look = await getLook(), h = await headerData(), news = await getAnnouncement().catch(() => null);
  const admin = (await viewer().catch(() => null))?.isAdmin ?? false;
  const phase = h && (h.season.phase === 'complete' ? 'Complete' : h.season.phase === 'playoffs' ? 'Playoffs' : ['setup', 'drafting'].includes(h.season.phase) ? `Starts ${startDay(h.season.starts_on)}` : `Week ${h.season.currentWeek}`);
  const page = (<LookProvider look={look}><Managed on={!!h?.season.config.manager}>
        <a className="skip" href="#app">Skip to content</a>
        <Space />
        <header>
          <Link className="brand" href="/">{look.logoUrl ? <img src={look.logoUrl} alt="" /> : <i />}<BrandName /></Link>
          {h && <div className="status">{h.choices.length > 1 ? <SeasonSwitch seasons={h.choices} current={h.season.id} /> : h.season.name} <b>{h.season.paused ? 'Paused' : phase}</b>{h.mock && <span className="mock">Simulated data</span>}</div>}
          {AUTH_ON && <AccountLink admin={admin} />}
        </header>
        <Tabs />
        {news && <p className="news" role="status">{news.link ? <a href={news.link}>{news.text}</a> : news.text}</p>}
        {admin && h && (h.season.test_now || h.season.phase === 'setup') && <TestBar season={h.season} />}
        <main id="app">{children}</main>
        <AutoRefresh activeSeason={!!h && h.season.phase !== 'complete'} />
  </Managed></LookProvider>);
  return (
    <html lang="en" style={colorsOf(look)}>
      <body>{AUTH_ON ? <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up">{page}</ClerkProvider> : page}</body>
    </html>
  );
}
