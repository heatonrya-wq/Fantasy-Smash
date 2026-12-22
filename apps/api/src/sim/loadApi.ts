// A second copy of the API for the simulated owners of a large test run (bigRun.ts). It trusts whoever says who they are, so it
// only listens on this computer, on a port nobody else is told about, and ends with the run that started it.

import { buildApp } from '../app.js';
import { createPool } from '../db.js';

const pool = createPool(), app = buildApp({ pool, devAuth: true });
await app.listen({ port: 0, host: '127.0.0.1' });
process.send!({ port: (app.server.address() as { port: number }).port });
process.on('disconnect', () => process.exit(0));
