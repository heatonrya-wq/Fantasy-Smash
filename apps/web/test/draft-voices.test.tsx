import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DraftStage, onStage } from '../components/draft-voices';
import type { Draft, LeagueMessage } from '../lib/types';

const pick = (n: number, team: string, character: string | null, fighter: string | null) => ({ id: `p${n}`, round: 1, pick_number: n, fantasy_team_id: team, team_name: team, fighter_id: fighter, autopicked: false, character });
const draft: Draft = { status: 'live', current_pick: 3, secondsLeft: 9, picks: [pick(1, 'Jinx', 'gambler', 'hero'), pick(2, 'ann', null, 'fox'), pick(3, 'Nana Brisket', 'grandmother', null)] };
const said = (over: Partial<LeagueMessage>): LeagueMessage => ({ id: 'm', kind: 'chat', handle: 'cpu_1', ai: 'Jinx', character: 'gambler', mood: 'annoyed', pick: 2, body: 'NOOO <b>', created_at: '2027-09-01T00:00:00Z', ...over });

test('the picture shows who spoke about the newest pick, or else the AI owner who made it', () => {
  assert.equal(onStage(draft, [said({})])?.text, 'NOOO <b>');
  assert.equal(onStage(draft, [said({ pick: 1 })]), null, 'an older line leaves with its pick');
  assert.deepEqual(onStage({ ...draft, picks: [draft.picks[0]!] }, [])?.name, 'Jinx');
});

test('a line stands beside its portrait and in the chat, marked as AI, and as plain text', () => {
  const html = renderToStaticMarkup(<DraftStage draft={draft} messages={[said({}), said({ id: 'x', ai: null, character: null, mood: null, pick: null, handle: 'ann', body: 'hi jinx' })]} fighter={f => f.toUpperCase()} clock={null} post={async () => null} />);
  assert.equal(html.split('NOOO &lt;b&gt;').length, 3);
  assert.ok(html.includes('AI owners read this chat through Claude.') && html.includes('@ann') && html.includes('<b>FOX</b> to ann') && html.includes('>AI</span>') && !html.includes('cpu_1'));
  assert.ok(!renderToStaticMarkup(<DraftStage draft={draft} messages={[]} fighter={f => f} clock={null} post={null} />).includes('textarea'));
});
