import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('feed discovery: SQL tabs, pagination, tags and public recommendations', async (t) => {
  const f = await discoveryFixture();
  try {
    await t.test('feed tabs filter before pagination and keep legacy own+following semantics', async () => {
      const guest = await f.get('/feed');
      assert.equal(guest.status, 200);
      assert.deepEqual((await guest.json()).items.map((p: { id: number }) => p.id), [f.own, f.friend, f.popular, f.old]);
      const own = await f.get('/feed', f.owner.headers);
      assert.deepEqual((await own.json()).items.map((p: { id: number }) => p.id), [f.own, f.friend]);
      const following = await f.get('/feed?tab=following', f.owner.headers);
      assert.deepEqual((await following.json()).items.map((p: { id: number }) => p.id), [f.friend]);
      assert.equal((await f.get('/feed?tab=following')).status, 401);
      assert.equal((await f.get('/feed', { 'X-Expected-Viewer': f.other.id })).status, 409);
    });
    await t.test('popular has fixed seven-day window and descending likes/time/id cursor', async () => {
      const first = await f.get('/feed?tab=popular&limit=1');
      assert.equal(first.status, 200);
      const page = await first.json();
      assert.equal(page.items[0].id, f.popular);
      assert.equal(page.totalCount, 3);
      const second = await (await f.get(`/feed?tab=popular&limit=1&cursor=${page.nextCursor}`)).json();
      assert.equal(second.items[0].id, f.friend);
      assert.equal(second.asOf, page.asOf);
      assert.equal((await f.get(`/feed?tab=for-you&cursor=${page.nextCursor}`)).status, 400);
      assert.equal((await f.get('/feed?limit=51')).status, 400);
    });
    await t.test('tags count distinct visible recent posts and normalize Russian/Hebrew/NFC', async () => {
      const response = await f.get('/feed/tags');
      assert.equal(response.status, 200);
      const tags = (await response.json()).items;
      assert.equal(tags.find((x: { tag: string }) => x.tag === 'минск').postsCount, 3);
      assert.equal(tags.find((x: { tag: string }) => x.tag === 'שלום').postsCount, 2);
      assert.ok(tags.some((x: { tag: string }) => x.tag === 'café'));
      assert.ok(!tags.some((x: { tag: string }) => ['hidden', 'old'].includes(x.tag)));
      const filtered = await (await f.get('/feed?tag=' + encodeURIComponent('שלום'))).json();
      assert.deepEqual(filtered.items.map((p: { id: number }) => p.id), [f.own, f.friend]);
    });
    await t.test('recommendations exclude self/followed/hidden and expose only public fields', async () => {
      const response = await f.get('/feed/recommendations?limit=1', f.owner.headers);
      assert.equal(response.status, 200);
      const page = await response.json();
      assert.equal(page.items.length, 1);
      assert.equal(page.items[0].profileId, f.other.profileId);
      assert.deepEqual(Object.keys(page.items[0]).sort(), ['avatar', 'isFollowing', 'profileId', 'userName']);
      assert.equal(page.nextCursor, null);
      assert.equal((await f.get('/feed/recommendations', { 'X-Expected-Viewer': f.other.id })).status, 409);
    });
  } finally { await f.close(); }
});
