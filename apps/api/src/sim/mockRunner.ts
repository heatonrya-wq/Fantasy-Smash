// A stand-in runner that talks to the real Runner API over HTTP and plays mock games.
// Lets the whole stack run without Dolphin. Usage: RUNNER_TOKEN=... API_URL=http://localhost:3000 npm run mock-runner

import { mockGame } from './mockGame.js';

const API = process.env.API_URL ?? 'http://localhost:3000';
const TOKEN = process.env.RUNNER_TOKEN;
if (!TOKEN) throw new Error('set RUNNER_TOKEN (printed by the seed, or POST /admin/runners)');

async function call(path: string, body?: unknown) {
  const r = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${await r.text()}`);
  return r.json();
}

async function loop() {
  await call('/runner/heartbeat', { status: 'online' });
  const job = await call('/runner/jobs/claim', {});
  if (job.kind === 'idle') return false;
  const ports = Object.values(job.ports) as any[];
  const home = ports.filter(p => p.team === 'home').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
  const away = ports.filter(p => p.team === 'away').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
  // One game per claim: a trio club's pair changes each game, and the next claim gives the next game's ports.
  const n = job.set.gamesPlayed.length + 1;
  await call(`/runner/jobs/${job.job.id}/events`, { type: 'game_started', data: { game: n } });
  const pool = job.stagePoolByGame[n];
  const stageId = pool[Math.floor(Math.random() * pool.length)];
  const g = mockGame(home, away, Math.random);
  const r = await call(`/runner/jobs/${job.job.id}/games/${n}`, { stageId, songId: job.songsByGame[n]?.[stageId]?.id, durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events });
  console.log(`set ${job.set.id} game ${n}: ${r.score.join('-')}`);
  return true;
}

for (;;) {
  try { if (!(await loop())) await new Promise(r => setTimeout(r, 10_000)); }
  catch (e) { console.error(e); await new Promise(r => setTimeout(r, 10_000)); }
}
