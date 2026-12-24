import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Roster, type Board } from '../app/leagues/[id]/roster/roster';

const board: Board = {
  mine:'a', week:3, now:'2026-12-01T00:00:00Z', deadline:8, vetoHours:24, order:'rolling',
  priority:['d','b','c','a'], claims:[], trades:[],
  teams:['a','b','c','d'].map(id => ({id,name:id.toUpperCase(),roster:[id]})),
};
const fighters = [...board.priority,'free'].map(id => ({
  id, name:id, slug:id, level:5, season_points:12, picture_url:null, cpu_team_id:null, projection:null,
}));
const trade = { id:'1',proposer_id:'b',counterparty_id:'a',status:'proposed',proposed_at:board.now,
  accepted_at:null,completed_at:null,veto_deadline:null,give:['b'],receive:['a'],voted:false,vetoes:0 };
const render = (changes: Partial<Board>) => renderToStaticMarkup(
  <Roster board={{...board,...changes}} fighters={fighters} size={1} open submit={async () => null} />);

test('only unowned fighters appear in free agents and the waiver rank matches the order', () => {
  const html = render({});
  assert.match(html,/Waiver priority<\/button><\/span> #4 of 4/);
  assert.match(html,/fighters\/free/);
  assert.doesNotMatch(html,/fighters\/a"/);
});
test('only recipients can accept and only uninvolved owners can veto during review', () => {
  assert.match(render({trades:[trade]}),/>Accept</);
  assert.match(render({trades:[trade],mine:'b'}),/>Withdraw offer</);
  assert.match(render({trades:[trade],week:9}),/disabled=""[^>]*>Accept</);
  const trades = [{...trade,status:'accepted',veto_deadline:'2026-12-02T00:00:00Z'}];
  assert.doesNotMatch(render({trades}),/>Veto</);
  assert.match(render({trades,mine:'d'}),/>Veto</);
  assert.doesNotMatch(render({trades,mine:'d',now:'2026-12-02T00:00:00Z'}),/>Veto</);
});

test('a team that is out of the playoffs has no claim buttons and reads why once', () => {
  assert.match(render({}), />Claim</);
  const html = render({ out: true });
  assert.doesNotMatch(html, />Claim</);
  assert.equal(html.match(/out of the playoffs/g)?.length, 1);
});
