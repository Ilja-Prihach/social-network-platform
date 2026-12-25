import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('public search: literal queries, kind cursor scopes and privacy', async (t) => {
  const f = await discoveryFixture();
  try {
    await t.test('posts search is literal, Unicode-aware and visibility-filtered', async () => {
      const response = await f.get('/search?kind=posts&q=' + encodeURIComponent('100%_'));
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).items.map((p: { id: number }) => p.id), [f.popular]);
      const hidden = await (await f.get('/search?kind=posts&q=' + encodeURIComponent('Скрытый'))).json();
      assert.deepEqual(hidden.items, []);
      const unicode = await (await f.get('/search?kind=posts&q=' + encodeURIComponent('МИНСК'))).json();
      assert.equal(unicode.items.length, 3);
    });
    await t.test('profile results contain public fields only and paginate without mixing scopes', async () => {
      const response = await f.get('/search?kind=profiles&q=feed&limit=1', f.owner.headers);
      assert.equal(response.status, 200);
      const first = await response.json();
      assert.deepEqual(Object.keys(first.items[0]).sort(), ['avatar', 'isFollowing', 'profileId', 'userName']);
      assert.ok(first.nextCursor);
      const second = await (await f.get(`/search?kind=profiles&q=feed&limit=1&cursor=${first.nextCursor}`, f.owner.headers)).json();
      assert.notEqual(first.items[0].profileId, second.items[0].profileId);
      assert.equal((await f.get(`/search?kind=posts&q=feed&cursor=${first.nextCursor}`)).status, 400);
      assert.equal((await f.get(`/search?kind=profiles&q=other&cursor=${first.nextCursor}`)).status, 400);
    });
    await t.test('tag search is real and invalid or changed-viewer requests fail', async () => {
      const tags = await (await f.get('/search?kind=tags&q=' + encodeURIComponent('של'))).json();
      assert.deepEqual(tags.items, [{ tag: 'שלום', postsCount: 2 }]);
      for (const q of ['', 'a', 'x'.repeat(101)])
        assert.equal((await f.get('/search?q=' + q)).status, 400);
      assert.equal((await f.get('/search?q=feed&kind=messages')).status, 400);
      assert.equal((await f.get('/search?q=feed', { 'X-Expected-Viewer': f.other.id })).status, 409);
    });
    await t.test('malformed tag cursor never reaches PostgreSQL', async () => {
      for (const after of ['\\u0000', '', 'bad tag', 'МИНСК']) {
        const value = after === '\\u0000' ? String.fromCharCode(0) : after;
        const cursor = Buffer.from(JSON.stringify({ version: 1, scope: JSON.stringify(['tags', 'ми']), after: value })).toString('base64url');
        const response = await f.get('/search?kind=tags&q=' + encodeURIComponent('ми') + '&cursor=' + cursor);
        assert.equal(response.status, 400);
        assert.equal((await response.json()).error.code, 'INVALID_CURSOR');
      }
    });
  } finally { await f.close(); }
});
