import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Menu } from '../components/menu';
import { Composer, MarkRead } from '../components/messages';

test('inbox and ballot counts stay separate on the main menu', () => {
  const html = renderToStaticMarkup(<Menu showVotes pending={2} unread={11} />);
  assert.match(html, /href="\/notifications"/);
  assert.match(html, /Inbox \(11\)/);
  assert.match(html, /My Votes \(2\)/);
  assert.doesNotMatch(renderToStaticMarkup(<Menu />), /\/notifications/);
});

test('chat starts empty and the batch action states how many alerts it affects', () => {
  const form = renderToStaticMarkup(<Composer post={async () => null} />);
  assert.match(form, /maxlength="1000"/i);
  assert.match(form, /<button[^>]*disabled/);
  assert.match(renderToStaticMarkup(<MarkRead ids={['a','b']} batch mark={async () => null} />),
    /Mark shown as read \(2\)/);
});
