import { buildApp } from './app.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';
import { tickDrafts } from './services/fantasy.js';
import { tick } from './services/tick.js';

const pool = createPool();
await migrate(pool);
const app = buildApp({ pool, devAuth: process.env.DEV_AUTH === '1', adminToken: process.env.ADMIN_TOKEN });
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });
console.log(`api listening on ${process.env.PORT ?? 3000}`);

// In-process worker loop. Split into its own process when traffic needs it.
if (process.env.WORKER !== '0') {
  const every = (ms: number, work: typeof tick) => {
    const loop = async () => {
      try { await work(pool, new Date(), m => console.log(`[tick] ${m}`)); } catch (e) { console.error('[tick] failed', e); }
      setTimeout(loop, ms);
    };
    loop();
  };
  every(30_000, tick);
  every(2_000, tickDrafts); // pick timers are too short for the main loop
}
