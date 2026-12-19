import { spawnSync } from 'node:child_process';

// The demo seed prints local test credentials to stdout. Keep those out of host logs.
const seed = spawnSync(process.execPath, [
  '--import', 'tsx', 'src/seed/index.ts', '--until', '2026-11-19T03:00:00Z',
], { stdio: ['ignore', 'ignore', 'inherit'] });
if (seed.error) throw seed.error;
if (seed.status !== 0) process.exit(seed.status ?? 1);

await import('./server.js');
