import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { MobileNav } from '../components/mobile-nav';

function render(path: string, teamHref: string | null, live = false) {
  return renderToStaticMarkup(<PathnameContext.Provider value={path}>
    <MobileNav teamHref={teamHref} live={live} showVotes={!!teamHref} pending={teamHref ? 2 : 0} unread={teamHref ? 4 : 0} />
  </PathnameContext.Provider>);
}

test('visitor tabs keep standings and schedule when accounts are disabled', () => {
  const html = render('/sets/1', null);
  assert.match(html, /href="\/standings"/);
  assert.match(html, /href="\/schedule"/);
  assert.doesNotMatch(html, /My Team|My Votes|Inbox|\/live/);
});

test('during a broadcast the dock links to live and the sheet keeps schedule and counts', () => {
  const [dock, sheet] = render('/fantasy-teams/7', '/fantasy-teams/7', true).split('<dialog');
  assert.match(dock, /aria-current="page"[^>]*href="\/fantasy-teams\/7"/);
  assert.match(dock, /href="\/live"/);
  assert.match(sheet, /href="\/schedule"/);
  assert.match(sheet, /My Votes<b>2/);
  assert.match(sheet, /Inbox<b>4/);
});

test('standalone launch uses local icons with matching PNG dimensions', async () => {
  const root = new URL('../public/', import.meta.url);
  const manifest = await (await import('../app/manifest')).default();
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons!.some(icon => icon.purpose === 'maskable'));
  for (const icon of manifest.icons!) {
    const png = readFileSync(new URL(icon.src.slice(1), root));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(icon.sizes, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  }
});

import { TeamSummary } from '../components/team-summary';
import { LineupForm } from '../components/lineup-form';
import type { FantasyTeam, Matchup } from '../lib/types';

test('away team shows the home opponent and links to its own lineup and chat', () => {
  const team: FantasyTeam = { id:'a', user_id:'me', league_id:'l', season_id:'s', name:'Owls', handle:'owl', week:3, weekPoints:14,
    roster:[{ fighter_id:'1', name:'A', level:1, starter:true, locked:true, weekPoints:14 }] };
  const game: Matchup = { id:'g', week_number:3, kind:'regular', home_team_id:'b', away_team_id:'a', home_name:'Foxes', away_name:'Owls', home_points:20, away_points:14, winner_id:null };
  const html = renderToStaticMarkup(<TeamSummary teams={[{...team,league_name:'Friends'}]} team={team} games={[game]} pending={1} unread={2}/>);
  assert.match(html,/vs Foxes/);
  assert.match(html,/20\.0 pts/);
  assert.match(html,/14\.0 pts/);
  assert.match(html,/fantasy-teams\/a/);
  assert.match(html,/leagues\/l\/chat/);
});

test('locked starter cannot be edited and an unchanged lineup cannot be saved', () => {
  const html = renderToStaticMarkup(<LineupForm saveAction={async () => ({ ok: true })} teamId="a" week={2} starters={1} rows={[
    { id:'1', name:'A', slug:'a', level:1, starter:true, locked:true, week:0, season:0 },
  ]}/>);
  assert.match(html, /<input[^>]*disabled=""[^>]*checked=""/);
  assert.match(html, /disabled="">Save lineup/);
});

import { LiveChat } from '../components/live-chat';

test('live viewer offers league chat to members and league discovery to visitors', () => {
  const view = (leagues: { id:string; name:string }[]) => renderToStaticMarkup(
    <LiveChat leagues={leagues} readAction={async () => []} postAction={async () => null} />);
  assert.match(view([]),/href="\/leagues"/);
  assert.doesNotMatch(view([]),/League chat/);
  assert.match(view([{ id:'l', name:'Friends' }]),/League chat/);
  assert.match(view([]),/href="\/"/);
});

import { runInNewContext } from 'node:vm';

test('push notifications only navigate to known pages and contain no payload text', async () => {
  const handlers: Record<string, (event: any) => void> = {};
  let shown: any, title = '', online = true, opened = '', work: Promise<void> | undefined;
  const waitUntil = (promise: Promise<void>) => { work = promise; };
  runInNewContext(readFileSync(new URL('../public/mobile-alerts.js', import.meta.url), 'utf8'), {
    fetch: async () => { if (!online) throw new Error('offline'); return { json: async () => ({ name: 'Brawl House' }) }; },
    self: {
      addEventListener: (key: string, handler: (event: any) => void) => { handlers[key] = handler; },
      registration: { showNotification: async (name: string, options: unknown) => { title = name; shown = options; } },
      clients: { openWindow: async (url: string) => { opened = url; } },
    },
  });
  for (const [kind, href] of Object.entries({ draft:'/leagues', deadline:'/votes?inbox=1', match:'/schedule', result:'/schedule', 'unexpected payload':'/notifications' })) {
    handlers.push({ data:{ text:() => kind }, waitUntil });
    await work;
    assert.doesNotMatch(shown.body, /unexpected payload/);
    handlers.notificationclick({ notification:{ data:shown.data, close() {} }, waitUntil });
    await work;
    assert.equal(opened, href);
  }
  assert.equal(title, 'Brawl House');
  const league = '0f8b5a52-3c1e-4d0b-9a77-1b2c3d4e5f60', line = { kind: 'chat', league, by: 'Jinx', text: 'you again', quiet: false };
  for (const quiet of [false, true]) {
    handlers.push({ data: { text: () => JSON.stringify({ ...line, quiet }) }, waitUntil });
    await work;
    assert.deepEqual([title, shown.body, shown.tag, shown.renotify, shown.silent], ['Jinx', 'you again', 'fantasy-chat-' + league, !quiet, quiet]);
    handlers.notificationclick({ notification: { data: shown.data, close() {} }, waitUntil });
    await work;
    assert.equal(opened, `/leagues/${league}/chat`);
  }
  handlers.push({ data: { text: () => JSON.stringify({ ...line, league: '../../evil' }) }, waitUntil });
  await work;
  assert.equal(shown.data.url, '/notifications', 'only a league’s own chat can be opened');
  handlers.push({ data: { text: () => 'draft' }, waitUntil });
  await work;
  online = false;
  handlers.push({ data: { text: () => 'draft' }, waitUntil });
  await work;
  assert.equal(title, 'Fantasy Smash', 'an alert still shows when the name can’t be read');
});
