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

test('standalone launch uses local icons with matching PNG dimensions', () => {
  const root = new URL('../public/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((icon: {purpose?: string}) => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const png = readFileSync(new URL(icon.src.slice(1), root));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(icon.sizes, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  }
});
