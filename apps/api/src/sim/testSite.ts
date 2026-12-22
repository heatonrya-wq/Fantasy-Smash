// The test site: this computer's own copy of the website and API, with a database that holds only test seasons.
// npm run test-site    (or "Open test site" in the match PC app)
// It makes the database the first time, pairs this PC with it, and makes whoever signs in an admin. Nothing here reaches the live site.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { maybe } from '../db.js';
import { migrate } from '../migrate.js';
import { registerRunner } from '../services/runner.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url)), API = join(ROOT, 'apps/api'), WEB = join(ROOT, 'apps/web'), KEYS = join(WEB, '.env.local');
const SERVER = process.env.TEST_SITE_SERVER ?? 'postgres://app@127.0.0.1:55432', NAME = 'fantasy_test_site', DATABASE_URL = `${SERVER}/${NAME}`;
const API_PORT = Number(process.env.TEST_SITE_API_PORT ?? 3310), WEB_PORT = Number(process.env.TEST_SITE_WEB_PORT ?? 3400), SITE = `http://localhost:${WEB_PORT}`;
const GAMES = ['melee', 'smash-remix', 'brawl', 'smash4', 'smash4-3ds', 'ultimate'];

if (!existsSync(KEYS)) throw new Error('Signing in needs apps/web/.env.local. Copy apps/web/.env.example and fill it in');
const server = new pg.Client(`${SERVER}/postgres`);
await server.connect().catch(e => { throw new Error(`The test database isn't on. Start Docker and the container fantasy-smash-test-db (${e.message})`); });
if (!(await server.query('select 1 from pg_database where datname = $1', [NAME])).rowCount) await server.query(`create database ${NAME}`);
await server.end();

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 2 });
await migrate(pool);
// The next Wednesday at least two weeks away, so every season here is still ahead.
const start = new Date(Date.now() + 14 * 86400_000);
while (start.getUTCDay() !== 3) start.setUTCDate(start.getUTCDate() + 1);
for (const game of GAMES) if (!await maybe(pool, 'select 1 from seasons where game_id = $1', [game]))
  execFileSync(process.execPath, ['--experimental-detect-module', '--import', 'tsx', 'src/seed/index.ts', '--game', game, '--number', '2', '--start', start.toISOString().slice(0, 10)], { cwd: API, stdio: 'inherit', env: { ...process.env, DATABASE_URL } });

// A new key for the match PC each time. The app that started this reads it from the line below and keeps it encrypted.
const runner = await registerRunner(pool, { name: 'This PC', gameId: 'melee', host: 'local', runtimeBuild: 'test-site', gameImageSha256: 'local' });
if (process.env.TEST_SITE_PAIR) console.log(`PAIR ${JSON.stringify({ api: `http://127.0.0.1:${API_PORT}`, web: SITE, token: runner.token })}`);

const children: ChildProcess[] = [];
let ending = false;
const end = (code: number) => { if (ending) return; ending = true; for (const c of children) c.kill(); process.exit(code); };
const run = (cwd: string, args: string[], env: Record<string, string>) => {
  const c = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  c.on('exit', code => { console.error('A part of the test site ended'); end(code ?? 1); });
  children.push(c);
};
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => end(0));
// Closing the match PC app closes the test site. A run that is on has its own process and goes on.
if (process.env.TEST_SITE_PAIR) process.stdin.resume().on('end', () => end(0));
run(API, [`--env-file=${KEYS}`, '--experimental-detect-module', '--import', 'tsx', 'src/server.ts'], { DATABASE_URL, PORT: String(API_PORT), HOST: '127.0.0.1', WORKER: '0', TEST_RUNS: '1', WEB_ORIGINS: SITE, DEV_AUTH: '' });
run(WEB, [join(ROOT, 'node_modules/next/dist/bin/next'), existsSync(join(WEB, '.next/BUILD_ID')) ? 'start' : 'dev', '-H', 'localhost', '-p', String(WEB_PORT)], { API_URL: `http://127.0.0.1:${API_PORT}` });
console.log(`TEST SITE ${SITE}/admin/test`);

// Only this computer can reach the site, so whoever signs in here runs it. Simulated owners sign in as load_1, load_2 and so on.
setInterval(() => void pool.query(`update users set is_admin = true where not is_admin and auth_subject like 'user\\_%'`).catch(e => console.error(e.message)), 2000);
