import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DraftChat, DraftStage, inChat, linesNow, onStage } from '../components/draft-voices';
import { readBy, readSeconds } from '../../api/src/domain/readTime';
import { Composer } from '../components/messages';
import type { Draft, LeagueMessage } from '../lib/types';

const pick = (n: number, team: string, character: string | null, fighter: string | null) => ({ id: `p${n}`, round: 1, pick_number: n, fantasy_team_id: team, team_name: team, fighter_id: fighter, autopicked: false, character });
const draft: Draft = { status: 'live', current_pick: 3, secondsLeft: 9, picks: [pick(1, 'Jinx', 'gambler', 'hero'), pick(2, 'ann', null, 'fox'), pick(3, 'Nana Brisket', 'grandmother', null)] };
const said = (over: Partial<LeagueMessage>): LeagueMessage => ({ id: 'm', kind: 'chat', handle: 'cpu_1', ai: 'Jinx', character: 'gambler', mood: 'annoyed', pick: 2, body: 'NOOO <b>', created_at: '2027-09-01T00:00:00Z', ...over });

const stage = (d: Draft, m: LeagueMessage[]) => onStage(d, linesNow(d, m).at(-1));

test('the picture shows who spoke about the newest pick, or else the AI owner who made it', () => {
  assert.equal(stage(draft, [said({})])?.text, 'NOOO <b>');
  assert.equal(stage(draft, [said({ pick: 1 })]), null, 'an older line leaves with its pick');
  assert.deepEqual(stage({ ...draft, picks: [draft.picks[0]!] }, [])?.name, 'Jinx');
  assert.equal(stage({ ...draft, current_pick: 1, picks: [] }, [said({ pick: 0 })])?.name, 'Jinx', 'an answer before the first pick');
});

test('two lines about one pick come one after the other, and the chat has neither before its turn', () => {
  const messages = [said({ id: 'second', body: 'and me' }), said({ id: 'first' }), said({ id: 'old', pick: 1 })], lines = linesNow(draft, messages);
  assert.deepEqual(lines.map(l => l.id), ['first', 'second']);
  assert.deepEqual(inChat(messages, lines, 'first').map(m => m.id), ['old']);
  assert.deepEqual(inChat(messages, lines, 'second').map(m => m.id), ['first', 'old']);
});

test('a longer line gets more time, and a second one waits for the first', () => {
  assert.ok(readSeconds('x'.repeat(200)) > 2 * readSeconds('x'.repeat(30)));
  assert.equal(readBy([]), 0);
  assert.equal(readBy([{ at: 1000, text: 'x'.repeat(30) }, { at: 1500, text: 'x'.repeat(15) }]), 1000 + 5000 + 4000);
  assert.equal(readBy([{ at: 1000, text: 'x'.repeat(30) }, { at: 60_000, text: 'x'.repeat(15) }]), 64_000);
});

test('a line stands beside its portrait and is plain text marked as AI; people go by their team', () => {
  const messages = [said({}), said({ id: 'x', ai: null, character: null, mood: null, pick: null, handle: 'player_b24b83d0', team: 'The Co-CEOs', body: 'hi jinx' })];
  const html = renderToStaticMarkup(<DraftStage draft={draft} now={stage(draft, messages)} fighter={f => f.toUpperCase()} clock={null} />);
  assert.ok(html.includes('NOOO &lt;b&gt;') && html.includes('<b>FOX</b> to ann') && html.includes('>AI</span>') && !html.includes('Auto'));
  const auto = { ...draft, picks: draft.picks.map(p => ({ ...p, autopicked: true })) };
  assert.ok(renderToStaticMarkup(<DraftStage draft={auto} now={null} fighter={f => f} clock={null} />).includes('>Auto</span>'), 'a person whose time ran out');
  assert.ok(!renderToStaticMarkup(<DraftStage draft={{ ...auto, picks: auto.picks.slice(0, 1) }} now={null} fighter={f => f} clock={null} />).includes('Auto'), 'an AI owner always picks so');
  const chat = (claude: boolean, post: ((t: string) => Promise<string | null>) | null) => renderToStaticMarkup(<DraftChat messages={messages} claudeReads={claude} post={post} />);
  assert.ok(chat(false, null).includes('The Co-CEOs') && !chat(false, null).includes('player_') && !chat(false, null).includes('textarea') && !chat(false, null).includes('cpu_1'));
  assert.ok(chat(true, async () => null).includes('AI owners read this chat through Claude.') && !chat(false, async () => null).includes('Claude'));
  assert.ok(renderToStaticMarkup(<Composer post={async () => null} short />).includes('rows="1"'));
});
