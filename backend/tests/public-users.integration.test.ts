import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('public user counter returns only the visible profile count', async () => {
  const f = await discoveryFixture();
  try {
    for (const headers of [undefined, f.owner.headers]) {
      const response = await f.get('/public-user', headers);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { totalCount: 3 });
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  } finally { await f.close(); }
});
