import pg from 'pg';
import { readFileSync } from 'node:fs';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { seedCatalog } from '../src/seed/catalog.js';

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://app@localhost:5432/postgres';

export async function freshDb() {
  const name = `fs_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const pool = createPool(url);
  await migrate(pool, () => {});
  await seedCatalog(pool);
  return {
    pool,
    async drop() {
      pool.on('error', () => {}); // on a busy PC a connection can still be closing when the forced drop below ends it
      await pool.end();
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

export const scheduleFile = () => JSON.parse(readFileSync(new URL('../../../db/seed/demo-season.json', import.meta.url), 'utf8'));

export const TEAM_SPECS = [
  ['Sky Comets', 'SKY', '#e8202a'], ['Thunder Gulls', 'THG', '#f5a300'], ['Riptide', 'RIP', '#0091d5'], ['Lava Lords', 'LAV', '#d4451c'],
  ['Ghost Lights', 'GST', '#7b5cd6'], ['Rocket Boys', 'RKT', '#1f6bff'], ['Glacier Kings', 'GLK', '#26a6b8'], ['Hornet Swarm', 'HRN', '#c99a00'],
  ['Storm Front', 'STF', '#4b6584'], ['Iron Knights', 'IRN', '#6d6d78'], ['Cyclone Club', 'CYC', '#12a36b'], ['Meteor Mob', 'MTR', '#b03a8c'],
  ['Phantom Five', 'PHN', '#2b2b38'],
].map(([name, shortName, color]) => ({ name, shortName, color }));

/** Turns on what seasons used to have by default: synergy, the new-pair penalty and blind swaps. For tests of those. */
export const withSynergy = (pool: { query: (sql: string, values?: any[]) => Promise<unknown> }, seasonId: string) => pool.query(`update seasons set config = config || jsonb_build_object(
  'chemistry', '{"halfAtSets": 4, "fullAtSets": 8, "penaltySets": 4, "penaltyLevels": 1, "halfHandicap": 0.125, "fullHandicap": 0.25, "fullLevels": 0}'::jsonb, 'votes', coalesce(config->'votes', '{}') || '{"blindSwap": true}') where id = $1`, [seasonId]);
