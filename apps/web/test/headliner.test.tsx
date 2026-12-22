import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Headliner } from '../components/headliner';
import { comingSpecial, specialName } from '../lib/format';
import type { ScheduledSet } from '../lib/types';

test('headliner respects the selected week, event title and special billing', () => {
  const match = { id:'set1',week:2,scheduled_at:'2026-12-25T20:00:00Z',status:'scheduled',home_name:'Sky',away_name:'Waves',
    headliner:{ title:'Winter Classic',holiday:true,automatic:false } } as ScheduledSet;
  const render = (week: number) => renderToStaticMarkup(<Headliner sets={[match]} week={week} />);
  assert.equal(render(1),'');
  assert.match(render(2),/Holiday special.*Winter Classic.*Waves at Sky.*ET/);
  match.headliner = { title:'', holiday:false, automatic:true };
  assert.match(render(2),/Week 2 · Headliner.*Waves at Sky/);
  assert.doesNotMatch(render(2),/Holiday/);
});

test('a primetime match is named as one, and next week’s special is announced early', () => {
  const match = { id:'set1',week:3,scheduled_at:'2026-12-25T20:00:00Z',status:'scheduled',home_name:'Sky',away_name:'Waves',
    headliner:{ title:'',holiday:true,automatic:false,primetime:true } } as ScheduledSet;
  assert.match(renderToStaticMarkup(<Headliner sets={[match]} week={3} />),/headline special.*Week 3 · Primetime holiday special/);
  assert.equal(comingSpecial([match],2),3);
  assert.equal(comingSpecial([match],1),null);
  match.headliner = { title:'',holiday:false,automatic:false };
  assert.equal(specialName(match.headliner),null);
  assert.equal(comingSpecial([match],2),null);
});
