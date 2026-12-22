import test from 'node:test';
import assert from 'node:assert/strict';
import { showTicket } from '../components/live-feed';

test('the show page keeps its ticket when the site is updated and the page reloads', () => {
  const kept = new Map<string, string>(), tab = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  assert.equal(showTicket('', tab), '');
  assert.equal(showTicket('#show=one', tab), 'one');
  assert.equal(showTicket('', tab), 'one'); // reloaded, the address lost it
  assert.equal(showTicket('#show=two', tab), 'two'); // the next show
});
