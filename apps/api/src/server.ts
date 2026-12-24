import { flushMobilePush } from './services/mobilePush.js';
import { flushChatPush } from './services/chatPush.js';
import { flushVotePush } from './services/votePush.js';
import { buildApp } from './app.js';
import { clerkAuth } from './auth.js';
import { createPool } from './db.js';
import { webKey } from './limits.js';
import { migrate } from './migrate.js';
import { beatDrafts, realTime, tickDrafts } from './services/fantasy.js';
import { claudeCaller } from './services/claudeCall.js';
import { tickDraftTalk } from './services/draftTalk.js';
import { seedSummons } from './services/summons.js';
import { giveThingsOnce } from './services/teamThemes.js';
import { databaseIsLocal, launch } from './services/testRuns.js';
import { tick } from './services/tick.js';

const pool = createPool();
await migrate(pool);
await seedSummons(pool);
await giveThingsOnce(pool);
const { CLERK_SECRET_KEY, CLERK_JWT_KEY, WEB_ORIGINS = '', DEV_AUTH } = process.env;
if (CLERK_SECRET_KEY && DEV_AUTH === '1') throw new Error('DEV_AUTH lets anyone act as any user. Turn it off where real sign-in is on.');
const auth = CLERK_SECRET_KEY
  ? clerkAuth({ secretKey: CLERK_SECRET_KEY, jwtKey: CLERK_JWT_KEY?.replace(/\\n/g, '\n'), authorizedParties: WEB_ORIGINS.split(',').map(o => o.trim().replace(/\/$/, '')).filter(Boolean) })
  : undefined;
const app = buildApp({ pool, auth, devAuth: DEV_AUTH === '1', adminToken: process.env.ADMIN_TOKEN, webKey: CLERK_SECRET_KEY && webKey(CLERK_SECRET_KEY), claude: !!process.env.ANTHROPIC_API_KEY,
  launchRun: process.env.TEST_RUNS === '1' && databaseIsLocal() ? launch : undefined }); // large test runs, only beside a database on the same computer
await app.listen({ port: Number(process.env.PORT ?? 3000), host: process.env.HOST ?? '0.0.0.0' });
console.log(`api listening on ${process.env.PORT ?? 3000}`);

// In-process worker loop. Split into its own process when traffic needs it.
// WORKER=0 turns it off, and WORKER=drafts runs only drafts, for a demo where nothing plays the matches.
if (process.env.WORKER !== '0') {
  const every = (ms: number, work: typeof tick) => {
    const loop = async () => {
      try { await work(pool, new Date(), m => console.log(`[tick] ${m}`)); } catch (e) { console.error('[tick] failed', e); }
      setTimeout(loop, ms);
    };
    loop();
  };
  if (process.env.WORKER !== 'drafts') every(30_000, tick);
  if (process.env.WORKER !== 'drafts') every(15_000, (db, now) => flushVotePush(db, now));
  if (process.env.WORKER !== 'drafts') every(30_000, (db, now) => flushMobilePush(db, now));
  every(3_000, db => flushChatPush(db));
  const claude = claudeCaller();
  console.log(claude ? 'AI owners speak through Claude' : 'AI owners use written lines: ANTHROPIC_API_KEY is not set');
  every(1_000, (db, now, log) => tickDraftTalk(db, now, claude, log));
  every(1_000, tickDrafts); // pick timers are too short for the main loop
  realTime.running = true;
  every(1_000, beatDrafts);
}
