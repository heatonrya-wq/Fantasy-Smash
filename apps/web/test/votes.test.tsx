import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Inbox, type VotingWindow } from '../app/votes/inbox';

const weekly: VotingWindow = {
  id: 'one', season_name: 'Friends', team_name: 'Comets', cpu_team_id: 'a', shares: 2,
  cadence: 'weekly', set_id: null, closes_at: '2026-11-22T20:00:00Z',
  questions: ['blind_swap_entry','rival','cpu_trade_approve','item_roster'].map(type => ({
    id: type, type, prompt: 'Choose', myOptionId: type === 'rival' ? 'x' : null,
    options: [{ id: 'x', label: 'Keep' }, { id: 'y', label: 'Change' }],
  })),
};

test('all ballot types, weight, selected choice, filter and deadline render across teams', () => {
  const game: VotingWindow = { ...weekly, id: 'two', cpu_team_id: 'b', team_name: 'Knights', cadence: 'game_day', set_id: 'match',
    questions: ['stage_ban','stage_protect','item_frequency'].map(type => ({...weekly.questions[0]!,type,id:type})) };
  const html = renderToStaticMarkup(<Inbox windows={[weekly,game]} history={[]} cast={async()=>null} />);
  for (const expected of ['Stage ban','Stage protection','Item frequency','Fighter trade','Item exchange','Rival','Blind swap',
    'Comets','Knights','Filter by team','2 shares','1 of 7 saved','Saved · Keep','aria-pressed="true"','3:00 PM ET',
    '/teams/a/items','/sets/match']) assert.ok(html.includes(expected),expected);
});

test('empty inbox explains eligibility', () => {
  const html = renderToStaticMarkup(<Inbox windows={[]} history={[]} cast={async()=>null} />);
  assert.match(html,/No ballots open/);
});
