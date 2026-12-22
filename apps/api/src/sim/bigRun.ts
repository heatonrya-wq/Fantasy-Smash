// Runs a large test season in its own process: node --experimental-detect-module --import tsx src/sim/bigRun.ts <season id>
// The admin page starts this. The owners' API is a third process, so making the requests doesn't slow down answering them.

import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPool } from '../db.js';
import { databaseIsLocal } from '../services/testRuns.js';
import { overHttp, runSeason } from './bigSeason.js';

const season = process.argv[2];
if (!season) throw new Error('Name the test season to run');
if (!databaseIsLocal()) throw new Error('Large test runs need a database on this computer');
const pool = createPool(), api = fork(fileURLToPath(new URL('./loadApi.ts', import.meta.url)), { execArgv: ['--experimental-detect-module', '--import', 'tsx'] });
const alive = setInterval(() => void pool.query('update test_runs set updated_at = now() where season_id = $1', [season]).catch(() => {}), 5000);
let failed = false;
try {
  const port = await new Promise<number>((done, no) => { api.once('message', (m: any) => done(m.port)); api.once('exit', code => no(new Error(`The owners' API ended (${code})`))); });
  const report = await runSeason(pool, overHttp(`http://127.0.0.1:${port}`), season, m => console.log(`${new Date().toISOString()} ${m}`));
  console.log(JSON.stringify(report, null, 1));
} catch (e: any) {
  failed = true;
  console.error(e);
  await pool.query(`update test_runs set status = 'failed', wants = null, report = $2 where season_id = $1`, [season, { error: e.message }]);
} finally {
  clearInterval(alive);
  api.removeAllListeners('exit');
  api.kill();
  await pool.end();
}
process.exit(failed ? 1 : 0);
