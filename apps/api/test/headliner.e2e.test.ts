import { test } from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';

test('each week has one headliner and only admins can change its billing', async () => {
  const l = await league();
  try {
    const path = `/seasons/${l.season.id}`;
    const url = path + '/weeks/1/headliner';
    const schedule = async (query = '') => l.ok('GET', '/v1' + path + '/schedule' + query, null);
    const first = async () => (await schedule('?week=1')).filter((s: any) => s.headliner);
    const sets = await schedule();
    for (const week of new Set(sets.map((s: any) => s.week))) {
      const matches = sets.filter((s: any) => s.week === week);
      const featured = matches.filter((s: any) => s.headliner);
      assert.equal(featured.length, 1);
      assert.equal(featured[0].scheduled_at, matches.at(-1).scheduled_at);
    }
    const pick = sets.find((s: any) => s.week === 1 && !s.headliner);
    const special = { setId: pick.id, title: '  Winter Classic  ', holiday: true };
    assert.equal((await l.call('PATCH', '/admin' + url, 'visitor', special)).b.error, 'admin_only');
    await l.refuse('PATCH',url,{...special, title:'x'.repeat(81)},'bad_headliner');
    await l.refuse('PATCH',url,{...special, setId:sets.find((s:any) => s.week === 2).id},'bad_headliner');
    await l.edit('PATCH',url,special);
    await l.restart();
    const featured = await first();
    assert.equal(featured.length,1);
    assert.equal(featured[0].id,pick.id);
    assert.deepEqual(featured[0].headliner,{title:'Winter Classic',holiday:true,automatic:false});
    assert.equal((await l.lastChange()).action,'week.headliner');
    const other = sets.find((s:any) => s.week === 1 && ![pick.home_team_id,pick.away_team_id].includes(s.home_team_id));
    assert.ok(!(await schedule('?week=1&team=' + other.home_team_id)).some((s:any) => s.headliner));
    await l.db.pool.query("update sets set status='void' where id=$1",[pick.id]);
    assert.equal((await first())[0].headliner.automatic,true);
    await l.edit('PATCH',url,{setId:null, title:'', holiday:false});
    assert.deepEqual((await first())[0].headliner,{title:'',holiday:false,automatic:true});
    await l.db.pool.query("update sets set status='postponed' where week_id=(select week_id from sets where id=$1)",[pick.id]);
    assert.equal((await first()).length,0);
  } finally { await l.close(); }
});
