import { spawnSync } from 'node:child_process';

// The demo seed prints local test credentials to stdout. Keep those out of host logs.
// Each seed does nothing when its season is already there.
function seed(...args: string[]) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/seed/index.ts', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
seed('--until', '2026-11-19T03:00:00Z');
// A season that hasn't started, so people can create leagues and draft.
seed('--number', '2', '--start', '2027-01-06');

await import('./server.js');
