import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';

test('the health check says which commit the server was built from', async () => {
  const before = process.env.RENDER_GIT_COMMIT, app = buildApp({ pool: {} as any, devAuth: true, adminToken: 'adm' });
  const health = async () => (await app.inject({ method: 'GET', url: '/health' })).json();
  try {
    process.env.RENDER_GIT_COMMIT = 'abc123';
    assert.equal((await health()).version, 'abc123');
    delete process.env.RENDER_GIT_COMMIT;
    const local = await health();
    assert.deepEqual([local.version, Object.keys(local)], [null, ['ok', 'now', 'matchPcVersion', 'version']]);
  } finally { if (before !== undefined) process.env.RENDER_GIT_COMMIT = before; await app.close(); }
});
