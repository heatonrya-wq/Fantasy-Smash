// The standard seasons are made once: a deleted one stays deleted, and a season an admin makes with its number is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { many, one, tx } from '../src/db.js';
import { createSeason } from '../src/services/season.js';
import { deleteSeason, seasonList } from '../src/services/stepIn.js';
import { renameSeason } from '../src/services/tools.js';
import { freshDb } from './helpers.js';

const run = promisify(execFile);

test('a deleted standard season stays deleted', { timeout: 300_000 }, async () => {
  const db = await freshDb(), by = { id: null, now: new Date() };
  const { database } = await one(db.pool, 'select current_database() database');
  const url = (process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://app@localhost:5432/postgres').replace(/\/[^/]*$/, `/${database}`);
  const seed = (...args: string[]) => run(process.execPath, ['--import', 'tsx', 'src/seed/index.ts', ...args], { env: { ...process.env, DATABASE_URL: url } });
  const start = async () => { // as the site does at every start (tools/hosting/render/start-render-staging.ts), with fewer games
    await seed('--until', '2026-11-19T03:00:00Z');
    await seed('--number', '2', '--start', '2027-01-06');
    await seed('--game', 'brawl', '--number', '1', '--start', '2027-01-06');
  };
  const names = async () => (await many(db.pool, 'select name from seasons order by name')).map(s => s.name);
  const id = async (name: string) => (await one(db.pool, 'select id from seasons where name = $1', [name])).id;
  const remove = async (name: string) => { const s = await id(name); await tx(db.pool, c => deleteSeason(c, by, s, name)); };
  try {
    await start();
    assert.deepEqual(await names(), ['Brawl Season 1', 'Season 1', 'Season 2']);
    assert.ok((await seasonList(db.pool)).find(s => s.name === 'Season 1').matches > 0);
    const kept = await id('Season 2');

    await remove('Brawl Season 1'); await remove('Season 1');
    await start();
    assert.deepEqual(await names(), ['Season 2']);
    assert.equal(await id('Season 2'), kept);

    // An admin's own season with the same number stays as it is.
    const own = await tx(db.pool, c => createSeason(c, { gameId: 'brawl', number: 1, name: 'Ours', startsOn: '2027-02-03' }));
    await start();
    assert.deepEqual(await names(), ['Ours', 'Season 2']);
    assert.equal(await id('Ours'), own.id);
    assert.equal((await one(db.pool, `select season_id from seeded_seasons where game_id = 'brawl'`)).season_id === own.id, false);

    // A site from before this table: seasons that are there count as made, and so does one deleted after a new name.
    await tx(db.pool, c => renameSeason(c, by, kept, 'Winter')); await remove('Ours');
    await tx(db.pool, c => createSeason(c, { gameId: 'melee', number: 3, name: 'Season 3', startsOn: '2027-02-03' }));
    await db.pool.query(`update seasons set phase = 'regular' where name = 'Season 3'`);
    await remove('Winter');
    await db.pool.query('drop table seeded_seasons');
    await db.pool.query(readFileSync(new URL('../../../db/migrations/032_seeded_seasons.sql', import.meta.url), 'utf8'));
    assert.deepEqual((await many(db.pool, 'select game_id, number from seeded_seasons order by 1, 2')).map(s => `${s.game_id} ${s.number}`), ['brawl 1', 'melee 1', 'melee 2']);
    await start();
    assert.deepEqual(await names(), ['Season 3']);
  } finally {
    await db.drop();
  }
});
