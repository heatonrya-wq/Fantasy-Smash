import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DraftChat, DraftStage, onStage } from '../components/draft-voices';
import type { Draft, LeagueMessage } from '../lib/types';

const pick = (n: number, team: string, character: string | null, fighter: string | null) => ({ id: `p${n}`, round: 1, pick_number: n, fantasy_team_id: team, team_name: team, fighter_id: fighter, autopicked: false, character });
const draft: Draft = { status: 'live', current_pick: 3, secondsLeft: 9, picks: [pick(1, 'Jinx', 'gambler', 'hero'), pick(2, 'ann', null, 'fox'), pick(3, 'Nana Brisket', 'grandmother', null)] };
const said = (over: Partial<LeagueMessage>): LeagueMessage => ({ id: 'm', kind: 'chat', handle: 'cpu_1', ai: 'Jinx', character: 'gambler', mood: 'annoyed', pick: 2, body: 'NOOO <b>', created_at: '2027-09-01T00:00:00Z', ...over });

test('the picture shows who spoke about the newest pick, or else the AI owner who made it', () => {
  assert.equal(onStage(draft, [said({})])?.text, 'NOOO <b>');
  assert.equal(onStage(draft, [said({ pick: 1 })]), null, 'an older line leaves with its pick');
  assert.deepEqual(onStage({ ...draft, picks: [draft.picks[0]!] }, [])?.name, 'Jinx');
  assert.equal(onStage({ ...draft, current_pick: 1, picks: [] }, [said({ pick: 0 })])?.name, 'Jinx', 'an answer before the first pick');
});

test('a line stands beside its portrait, comes to the chat with the next thing, and is plain text marked as AI', () => {
  const messages = [said({}), said({ id: 'x', ai: null, character: null, mood: null, pick: null, handle: 'ann', body: 'hi jinx' })], stage = renderToStaticMarkup(<DraftStage draft={draft} messages={messages} fighter={f => f.toUpperCase()} clock={null} />);
  assert.ok(stage.includes('NOOO &lt;b&gt;') && stage.includes('<b>FOX</b> to ann') && stage.includes('>AI</span>'));
  const chat = (d: Draft, post: ((t: string) => Promise<string | null>) | null = null) => renderToStaticMarkup(<DraftChat draft={d} messages={messages} post={post} />);
  assert.ok(!chat(draft).includes('NOOO') && chat(draft).includes('@ann') && !chat(draft).includes('textarea'));
  const next: Draft = { ...draft, picks: [...draft.picks.slice(0, 2), pick(3, 'Nana Brisket', 'grandmother', 'ness')] };
  assert.ok(chat(next).includes('NOOO &lt;b&gt;') && chat(next).includes('>AI</span>') && !chat(next).includes('cpu_1'));
  assert.ok(chat(draft, async () => null).includes('AI owners read this chat through Claude.'));
});
