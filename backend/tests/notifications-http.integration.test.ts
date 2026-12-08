import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import type { NotificationPage } from '../src/modules/notifications/notifications.service';

const origin = 'http://localhost:3000';

test('notification HTTP history and read state are private, bounded and idempotent', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `notification_http_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'notification-http-'));
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 2 });
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(process.cwd(), 'migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Notice${index}@example.test`],
      );
      await data!.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        account.id,
        `Notice${index}`,
      ]);
      const secret = randomBytes(32).toString('base64url');
      await data!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return { id: account.id as string, cookie: `session=${secret}` };
    }
    const owner = await actor(1);
    const stranger = await actor(2);
    const expired = await actor(3);
    const revoked = await actor(4);
    async function seed(recipientId = owner.id, date = '2026-01-01 00:00:00.000200+00') {
      const {
        rows: [row],
      } = await data!.query(
        'INSERT INTO notifications(recipient_id,actor_id,actor_name,created_at) VALUES($1,$2,$3,$4) RETURNING id',
        [recipientId, recipientId === owner.id ? stranger.id : owner.id, 'SnapshotUser', date],
      );
      return row.id as number;
    }
    const ids = [
      await seed(owner.id, '2026-01-01 00:00:00.000100+00'),
      await seed(),
      await seed(),
      await seed(),
    ];
    const foreignId = await seed(stranger.id);
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/notifications`;
    const headers = {
      Cookie: owner.cookie,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    };
    const get = (path = '', cookie = owner.cookie) =>
      fetch(base + path, { headers: { Cookie: cookie } });
    const read = (body: unknown, supplied: Record<string, string> = headers) =>
      fetch(base + '/mark-as-read', {
        method: 'PUT',
        headers: supplied,
        body: JSON.stringify(body),
      });
    const page = async (path = '') => {
      const response = await get(path);
      assert.equal(response.status, 200);
      return (await response.json()) as NotificationPage;
    };

    await t.test('optional expected-viewer header rejects stale browser accounts while preserving old clients', async () => {
      for (const [expected,status] of [[owner.id,200],[expired.id,409],['invalid',400],['',400]] as const) {
        const response=await fetch(base,{headers:{Cookie:owner.cookie,'X-Expected-Viewer':expected}});
        assert.equal(response.status,status);
        assert.equal(response.headers.get('cache-control'),'private, no-store');
      }
      assert.equal((await get()).status,200);
      assert.equal((await read({ids:[ids[0]]},{...headers,'X-Expected-Viewer':expired.id})).status,409);
    });
    await t.test(
      'session failures are private and mutations enforce Origin/CSRF before changing data',
      async () => {
        await data!.query(
          "UPDATE sessions SET created_at=now()-interval '2 days',last_active_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE account_id=$1",
          [expired.id],
        );
        await data!.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1', [revoked.id]);
        for (const cookie of ['', 'session=bad', expired.cookie, revoked.cookie]) {
          const response = await get('', cookie);
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
        }
        assert.equal((await read({ ids: [ids[0]] }, { ...headers, Cookie: '' })).status, 401);
        assert.equal(
          (await read({ ids: [ids[0]] }, { ...headers, Origin: 'https://attacker.test' })).status,
          403,
        );
        assert.equal(
          (await read({ ids: [ids[0]] }, { ...headers, 'X-CSRF-Protection': '' })).status,
          403,
        );
        assert.equal(
          (await read({ ids: [ids[0]] }, { ...headers, 'Content-Type': 'text/plain' })).status,
          415,
        );
        assert.equal((await page()).notReadCount, 4);
      },
    );

    await t.test(
      'history returns only owned DTOs including snapshots without a surviving post',
      async () => {
        const before = (
          await data!.query('SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1', [
            owner.id,
          ])
        ).rows;
        const response = await get();
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'private, no-store');
        const result = (await response.json()) as NotificationPage;
        assert.equal(result.totalCount, 4);
        assert.equal(result.notReadCount, 4);
        assert.equal(result.pageSize, 12);
        assert.equal(result.nextCursor, null);
        assert.deepEqual(
          result.items.map((row) => row.id),
          ids.slice().reverse(),
        );
        assert.deepEqual(Object.keys(result.items[0]).sort(), [
          'actorName',
          'createdAt',
          'id',
          'isRead',
          'kind',
          'message',
          'notifyAt',
          'target',
        ]);
        assert.ok(result.items.every((item) => item.target === null));
        assert.equal(result.items[0].actorName, 'SnapshotUser');
        assert.equal(result.items[0].kind, 'post-like');
        assert.equal(result.items[0].notifyAt, result.items[0].createdAt);
        assert.equal(JSON.stringify(result).includes(owner.id), false);
        assert.equal(JSON.stringify(result).includes(stranger.id), false);
        const foreign = (await (await get('', stranger.cookie)).json()) as NotificationPage;
        assert.deepEqual(
          foreign.items.map((item) => item.id),
          [foreignId],
        );
        assert.deepEqual(
          (
            await data!.query(
              'SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1',
              [owner.id],
            )
          ).rows,
          before,
        );
      },
    );

    await t.test(
      'cursor keeps microsecond precision, supports ties and survives a read-state change',
      async () => {
        for (const direction of ['asc', 'desc']) {
          const seen: number[] = [];
          let cursor: number | null = null;
          do {
            const result = await page(
              `?pageSize=1&sortDirection=${direction}${cursor === null ? '' : `&cursor=${cursor}`}`,
            );
            seen.push(...result.items.map((item) => item.id));
            assert.ok(seen.length <= 4);
            cursor = result.nextCursor;
          } while (cursor !== null);
          assert.deepEqual(seen, direction === 'asc' ? ids : ids.slice().reverse());
        }
        const first = await page('?pageSize=1&isRead=false');
        const cursor = first.items[0].id;
        assert.equal((await read({ ids: [cursor] })).status, 204);
        const next = await page(`/${cursor}?pageSize=1&isRead=false`);
        assert.equal(next.items[0].id, ids[2]);
        assert.equal(next.totalCount, 3);
        assert.equal(next.notReadCount, 3);
        const seen = await page('?isRead=true');
        assert.equal(seen.totalCount, 1);
        assert.equal(seen.notReadCount, 3);
        for (const cursorId of [foreignId, 2147483647]) {
          const response = await get(`/${cursorId}`);
          assert.equal(response.status, 400);
          assert.equal((await response.json()).error.code, 'INVALID_CURSOR');
        }
      },
    );

    await t.test(
      'read is owner-scoped and repeated requests preserve the original timestamp',
      async () => {
        const body = { ids: [ids[0], ids[0], foreignId, 2147483647] };
        assert.equal((await read(body)).status, 204);
        const before = (
          await data!.query('SELECT read_at::text FROM notifications WHERE id=$1', [ids[0]])
        ).rows;
        assert.ok(before[0].read_at);
        assert.equal((await read(body)).status, 204);
        assert.deepEqual(
          (await data!.query('SELECT read_at::text FROM notifications WHERE id=$1', [ids[0]])).rows,
          before,
        );
        assert.equal(
          (await data!.query('SELECT read_at FROM notifications WHERE id=$1', [foreignId])).rows[0]
            .read_at,
          null,
        );
        assert.equal((await page()).notReadCount, 2);
      },
    );

    await t.test(
      'strict validation rejects unknown fields, ambiguous cursors and unbounded writes',
      async () => {
        for (const path of [
          '?pageSize=0',
          '?pageSize=51',
          '?pageSize=x',
          '?cursor=0',
          '?sortBy=actorId',
          '?sortDirection=oops',
          '?sortDirection=asc&sortDirection=asc',
          '?isRead=1',
          '?recipientId=' + stranger.id,
          `/${ids[0]}?cursor=${ids[1]}`,
        ])
          assert.equal((await get(path)).status, 400, path);
        for (const body of [
          null,
          {},
          { ids: [] },
          { ids: [0] },
          { ids: ['1'] },
          { ids: [1.5] },
          { ids: [2147483648] },
          { ids: Array(101).fill(ids[0]) },
          { ids: [ids[0]], recipientId: stranger.id },
        ])
          assert.equal((await read(body)).status, 400);
        assert.equal((await page()).notReadCount, 2);
      },
    );

    await t.test(
      'a database failure rolls back the entire read update and hides internal details',
      async () => {
        const fresh = [await seed(), await seed()];
        await data!.query(
          "CREATE FUNCTION reject_read() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test read failure'; END; $$",
        );
        await data!.query(
          `CREATE TRIGGER reject_read BEFORE UPDATE ON notifications FOR EACH ROW WHEN (NEW.id=${fresh[1]}) EXECUTE FUNCTION reject_read()`,
        );
        try {
          const response = await read({ ids: fresh });
          assert.equal(response.status, 500);
          assert.equal((await response.text()).includes('test read failure'), false);
          assert.ok(
            (
              await data!.query('SELECT read_at FROM notifications WHERE id=ANY($1::int[])', [
                fresh,
              ])
            ).rows.every((row) => row.read_at === null),
          );
        } finally {
          await data!.query('DROP TRIGGER reject_read ON notifications');
        }
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [owner.id]);
        assert.equal((await get()).status, 401);
      },
    );
  } finally {
    await app?.close();
    await data?.end();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
      await rm(directory, { recursive: true, force: true });
    }
  }
});
