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
    await t.test('chronological cursor retains microsecond boundaries and real recommendation pages', async () => {
      const a = await f.post(f.owner.id, 'Tie first');
      const b = await f.post(f.owner.id, 'Tie second');
      await f.db.query("UPDATE posts SET created_at=date_trunc('second',now())-interval '1 minute'+ CASE WHEN id=$1 THEN interval '1 microsecond' ELSE interval '2 microseconds' END WHERE id IN ($1,$2)", [a,b]);
      const first = await (await f.get('/feed?limit=1', f.owner.headers)).json();
      assert.equal(first.items[0].id, b);
      const second = await (await f.get(`/feed?limit=1&cursor=${first.nextCursor}`, f.owner.headers)).json();
      assert.equal(second.items[0].id, a);
      const candidates = await (await f.get('/feed/recommendations?limit=1')).json();
      assert.ok(candidates.nextCursor);
      const next = await (await f.get(`/feed/recommendations?limit=1&cursor=${candidates.nextCursor}`)).json();
      assert.notEqual(candidates.items[0].profileId, next.items[0].profileId);
    });
    await t.test('unsupported cursor year is rejected before SQL', async () => {
      const cursor = Buffer.from(JSON.stringify({ version: 1, scope: 'recommendations', id: 1, time: '0000-01-01T00:00:00.000000Z' })).toString('base64url');
      const response = await f.get('/feed/recommendations?cursor=' + cursor);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'INVALID_CURSOR');
    });
  } finally { await f.close(); }
});
