import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app/create-app';

test('HTTP health and unknown route contract', async () => {
  const app = await createApp({
    port: 4000,
    host: '127.0.0.1',
    databaseUrl: 'postgresql://test@127.0.0.1:1/test',
  });
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    const missing = await fetch(`${url}/missing`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), {
      error: { code: 'HTTP_404', message: 'Request rejected' },
    });
  } finally {
    await app.close();
  }
});
