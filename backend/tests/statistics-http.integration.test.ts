import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SessionsService } from '../src/modules/identity/sessions.service';
import type { StatisticsService } from '../src/modules/statistics/statistics.service';
import { discoveryFixture } from './discovery.fixture';

const check = (res: Response, status: number) => {
  assert.equal(res.status, status);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
};

test('statistics HTTP exposes only the current authenticated author totals', async (t) => {
  const f = await discoveryFixture();
  try {
    await t.test('guest, invalid or duplicate cookie never expose statistics', async () => {
      for (const headers of [
        undefined,
        { Cookie: 'session=invalid' },
        { Cookie: `${f.owner.headers.Cookie}; ${f.owner.headers.Cookie}` },
      ]) {
        check(await f.get('/statistics', headers), 401);
      }
    });
    await t.test(
      'actor cookie selects exact totals and GET neither creates nor renews sessions',
      async () => {
        const before = await f.db.query(
          'SELECT last_active_at,expires_at,revoked_at FROM sessions WHERE account_id=$1',
          [f.owner.id],
        );
        const response = await f.get('/statistics', f.owner.headers);
        check(response, 200);
        assert.deepEqual(await response.json(), {
          postsCount: 1,
          followersCount: 0,
          likesCount: 0,
          commentsCount: 0,
        });
        assert.deepEqual(
          (
            await f.db.query(
              'SELECT last_active_at,expires_at,revoked_at FROM sessions WHERE account_id=$1',
              [f.owner.id],
            )
          ).rows,
          before.rows,
        );
        const other = await f.get('/statistics', f.other.headers);
        check(other, 200);
        assert.deepEqual(await other.json(), {
          postsCount: 2,
          followersCount: 0,
          likesCount: 2,
          commentsCount: 0,
        });
        await f.db.query('DELETE FROM posts WHERE account_id=$1', [f.other.id]);
        const zero = await f.get('/statistics', f.other.headers);
        check(zero, 200);
        assert.deepEqual(await zero.json(), {
          postsCount: 0,
          followersCount: 0,
          likesCount: 0,
          commentsCount: 0,
        });
      },
    );
    await t.test('expected viewer and query cannot select another account', async () => {
      const mismatch = await f.get('/statistics', {
        ...f.owner.headers,
        'X-Expected-Viewer': f.other.id,
      });
      check(mismatch, 409);
      assert.equal((await mismatch.json()).error.code, 'VIEWER_MISMATCH');
      for (const query of [`ownerId=${f.other.id}`, 'period=7d'])
        check(await f.get(`/statistics?${query}`, f.owner.headers), 400);
      check(await f.get(`/statistics?ownerId=${f.owner.id}`), 401);
    });
    await t.test('blocked, unverified, revoked and expired sessions are rejected', async () => {
      await f.db.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [f.other.id]);
      check(await f.get('/statistics', f.other.headers), 401);
      await f.db.query('UPDATE accounts SET blocked_at=NULL,email_verified_at=NULL WHERE id=$1', [
        f.other.id,
      ]);
      check(await f.get('/statistics', f.other.headers), 401);
      await f.db.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1', [f.other.id]);
      await f.db.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1', [f.other.id]);
      check(await f.get('/statistics', f.other.headers), 401);
      await f.db.query(
        "UPDATE sessions SET revoked_at=NULL,created_at=now()-interval '2 days',last_active_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE account_id=$1",
        [f.other.id],
      );
      check(await f.get('/statistics', f.other.headers), 401);
    });
    await t.test('missing origin fails closed before touching identity or metrics', async () => {
      const modulePath = '../src/modules/statistics/statistics.controller';
      const { StatisticsController } = await import(modulePath);
      const headers = new Map<string, string>();
      const controller = new StatisticsController(
        {} as SessionsService,
        {} as StatisticsService,
        null,
      );
      await assert.rejects(
        controller.get(
          { headers: {}, query: {} },
          {
            setHeader: (name: string, value: string) => {
              headers.set(name, value);
            },
          },
        ),
        (error: unknown) => (error as { getStatus(): number }).getStatus() === 503,
      );
      assert.equal(headers.get('Cache-Control'), 'private, no-store');
      assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    });
  } finally {
    await f.close();
  }
});
