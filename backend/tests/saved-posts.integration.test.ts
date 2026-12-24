import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('saved posts: persistent owner-only membership and protected idempotent mutations', async (t) => {
  const f = await discoveryFixture();
  const mutate = (id: number, method: string, headers = f.owner.headers) => fetch(`${f.base}/posts/${id}/saved`, {
    method, headers: { ...headers, Origin: 'http://localhost:3000', 'X-CSRF-Protection': '1', 'Content-Type': 'application/json' }, body: '{}',
  });
  try {
    await t.test('save is idempotent and only the owner can see membership', async () => {
      assert.equal((await mutate(f.popular, 'PUT')).status, 200);
      assert.equal((await mutate(f.popular, 'PUT')).status, 200);
      const saved = await f.get('/saved-posts', f.owner.headers);
      assert.equal(saved.status, 200);
      const page = await saved.json();
      assert.deepEqual(page.items.map((p: { id: number }) => p.id), [f.popular]);
      assert.equal(page.items[0].isSaved, true);
      const other = await (await f.get('/saved-posts', f.other.headers)).json();
      assert.deepEqual(other.items, []);
      assert.equal((await (await f.get(`/posts/${f.popular}`, f.owner.headers)).json()).isSaved, true);
      assert.equal((await (await f.get(`/posts/${f.popular}`)).json()).isSaved, false);
      assert.equal((await (await f.get(`/posts/${f.popular}`, f.other.headers)).json()).isSaved, false);
    });
    await t.test('saved pagination, guest, viewer mismatch and CSRF checks', async () => {
      await mutate(f.own, 'PUT');
      const page = await (await f.get('/saved-posts?limit=1', f.owner.headers)).json();
      assert.equal(page.items[0].id, f.own);
      assert.ok(page.nextCursor);
      const next = await (await f.get(`/saved-posts?limit=1&cursor=${page.nextCursor}`, f.owner.headers)).json();
      assert.equal(next.items[0].id, f.popular);
      assert.equal(next.nextCursor, null);
      assert.equal((await f.get('/saved-posts')).status, 401);
      assert.equal((await f.get('/saved-posts', { ...f.owner.headers, 'X-Expected-Viewer': f.other.id })).status, 409);
      assert.equal((await fetch(`${f.base}/posts/${f.popular}/saved`, { method: 'PUT', headers: f.owner.headers })).status, 403);
    });
    await t.test('removal is idempotent and post deletion cascades membership', async () => {
      assert.equal((await mutate(f.popular, 'DELETE')).status, 200);
      assert.equal((await mutate(f.popular, 'DELETE')).status, 200);
      assert.equal((await (await f.get(`/posts/${f.popular}`, f.owner.headers)).json()).isSaved, false);
      await f.db.query('DELETE FROM posts WHERE id=$1', [f.own]);
      assert.equal((await f.db.query('SELECT count(*)::int AS n FROM user_saved_posts WHERE post_id=$1', [f.own])).rows[0].n, 0);
    });
    await t.test('detail/profile readers reject a different cookie actor before returning saved state', async () => {
      for (const path of [`/posts/${f.popular}`, `/posts/user/${f.other.profileId}`]) {
        const response = await f.get(path, { ...f.other.headers, 'X-Expected-Viewer': f.owner.id });
        assert.equal(response.status, 409);
        assert.equal((await response.json()).error.code, 'VIEWER_CHANGED');
      }
    });
  } finally { await f.close(); }
});
