import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ItemForms } from '../app/teams/[id]/items/forms';
import type { ItemBoard } from '../lib/api';
import { describeChange } from '../lib/changes';
import { byKind } from '../lib/summons';
import type { Editor, LeagueChange } from '../lib/types';

const one = (id: string, name: string, kind: 'item' | 'pokemon', owner: string | null) => ({ id, name, kind, owner, team: owner && `Team ${owner}` });
const page = (items: ItemBoard['items']) => renderToStaticMarkup(<ItemForms team="a" board={{ shares: 1, closes: null, items, questions: [], history: [] }} submit={async () => ''} />);
const ITEMS = [one('1', 'Bat', 'item', 'a'), one('2', 'Capsule', 'item', 'a'), one('3', 'Hammer', 'item', 'b')];

test('swap votes have a form for each kind, and each offers only its own', () => {
  assert.equal(page(ITEMS).match(/<form/g)!.length, 1);
  const forms = page([...ITEMS, one('4', 'Snorlax', 'pokemon', 'a'), one('5', 'Goldeen', 'pokemon', 'b'), one('6', 'Mew', 'pokemon', null)]).split('<form').slice(1);
  assert.equal(forms.length, 2);
  assert.match(forms[0]!, /Hammer/);
  assert.doesNotMatch(forms[0]!, /Snorlax|Goldeen|Mew/);
  assert.match(forms[1]!, /Snorlax.*Waivers.*Mew.*Goldeen · Team b/);
  assert.doesNotMatch(forms[1]!, /Bat|Hammer/);
});

test('names are listed by kind, and the history says what an admin changed', () => {
  assert.deepEqual(byKind([{ kind: 'assist', name: 'Waluigi' }, { kind: 'pokemon', name: 'Mew' }]).map(k => [k.label, k.names]), [['Pokémon', ['Mew']], ['Assist Trophies', ['Waluigi']]]);
  assert.deepEqual(byKind(undefined), []);
  const data = { characters: [], stages: [], items: [], divisions: [], teams: [{ id: 'a', name: 'Riptide' }], fighters: [] } as unknown as Editor;
  const said = (action: string, before: unknown, after: unknown, entityId = 'a') => describeChange({ action, before, after, entityId } as LeagueChange, data, [], {}, new Map(), [{ id: '4', name: 'Snorlax' }, { id: '6', name: 'Mew' }]);
  const rule = (each: number, leftOut: string[] = [], on = true) => ({ summons: { pokemon: { on, each, leftOut } } });
  assert.equal(said('team.summons', { itemIds: ['4'] }, { itemIds: ['6'] }), 'Riptide Pokémon and Assist Trophies: Snorlax out, Mew in');
  assert.equal(said('season.summons', { summons: null }, rule(2)), 'Pokémon on');
  assert.equal(said('season.summons', rule(2), rule(1, ['pokemon-mew'])), '1 Pokémon each, 1 Pokémon left out');
  assert.equal(said('season.summons', rule(2), rule(2, [], false)), 'Pokémon off');
  assert.equal(said('season.summons', rule(2), rule(2)), 'Pokémon and Assist Trophies dealt again');
});
