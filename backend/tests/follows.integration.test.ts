import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import { DatabaseService } from '../src/infrastructure/database/database.service';

const origin = 'http://localhost:3000';

test('directed follows are private mutations with real profile and post state', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `follows_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'follow-api-'));
  const streams = new AbortController();
  const closedClients: Promise<void>[] = [];
  const trackClients = (pool: Pool) => {
    pool.on('connect', (client) => {
      closedClients.push(new Promise<void>((resolve) => client.once('end', resolve)));
    });
  };
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 1 });
    trackClients(data);
    const migrationsFolder = resolve(__dirname, '../../migrations');
    const previousFolder = join(directory, 'previous-migrations');
    const journal = JSON.parse(
      await readFile(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { idx: number; tag: string }[] };
    const previous = { ...journal, entries: journal.entries.filter((entry) => entry.idx < 10) };
    await mkdir(join(previousFolder, 'meta'), { recursive: true });
    await writeFile(join(previousFolder, 'meta/_journal.json'), JSON.stringify(previous));
    await Promise.all(
      previous.entries.map((entry) =>
        copyFile(
          join(migrationsFolder, entry.tag + '.sql'),
          join(previousFolder, entry.tag + '.sql'),
        ),
      ),
    );
    await migrate(drizzle({ client: data }), { migrationsFolder: previousFolder });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Follow${index}@example.test`],
      );
      const {
        rows: [profile],
      } = await data!.query(
        'INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id',
        [account.id, `Follow${index}`],
      );
      const secret = randomBytes(32).toString('base64url');
      await data!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return {
        id: account.id as string,
        profileId: profile.public_id as number,
        cookie: `session=${secret}`,
      };
    }
    const a = await actor(1),
      b = await actor(2),
      c = await actor(3),
      d = await actor(4);
    const {
      rows: [post],
    } = await data.query(
      "INSERT INTO posts(account_id,description) VALUES($1,'A post') RETURNING id",
      [b.id],
    );
    const {
      rows: [legacy],
    } = await data.query(
      "INSERT INTO notifications(recipient_id,actor_id,actor_name,post_id,read_at) VALUES($1,$2,'Legacy like',$3,now()) RETURNING id,actor_name,created_at::text,read_at::text",
      [a.id, c.id, post.id],
    );
    await migrate(drizzle({ client: data }), { migrationsFolder });
    assert.deepEqual(
      (
        await data.query(
          'SELECT id,actor_name,created_at::text,read_at::text,kind FROM notifications WHERE id=$1',
          [legacy.id],
        )
      ).rows[0],
      { ...legacy, kind: 'post-like' },
    );
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    trackClients(app.get(DatabaseService).pool);
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const events = app.get(NotificationEventsService);
    const changes: { recipient: string; data: unknown }[] = [];
    const committed: Promise<boolean>[] = [];
    for (const recipient of [a.id, b.id, c.id]) {
      events
        .open(recipient, async () => {}, streams.signal)
        .subscribe((event) => {
          if (event.type === 'changed') {
            changes.push({ recipient, data: event.data });
            const id = (event.data as { notificationId?: number }).notificationId;
            if (id)
              committed.push(
                data!
                  .query('SELECT id FROM notifications WHERE id=$1', [id])
                  .then((result) => result.rowCount === 1),
              );
          }
        });
    }
    const headers = {
      Cookie: a.cookie,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    };
    const change = (
      method = 'PUT',
      id: number | string = b.profileId,
      supplied = headers,
      body: unknown = {},
    ) =>
      fetch(`${host}/api/v1/profiles/${id}/follow`, {
        method,
        headers: supplied,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
    const profile = async (id = b.profileId, cookie = a.cookie) => {
      const response = await fetch(`${host}/api/v1/profiles/${id}`, {
        headers: { Cookie: cookie },
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const links = async () =>
      (
        await data!.query(
          'SELECT follower_id,followed_id,created_at::text FROM user_follows ORDER BY follower_id,followed_id',
        )
      ).rows;
    const session = () =>
      data!.query('SELECT token_hash,last_active_at,expires_at FROM sessions WHERE account_id=$1', [
        a.id,
      ]);
    const before = (await session()).rows;

    await t.test(
      'session/Origin/CSRF/JSON/body validation precedes mutation and self-follow is forbidden',
      async () => {
        for (const [supplied, status] of [
          [{ ...headers, Cookie: '' }, 401],
          [{ ...headers, Cookie: 'session=bad' }, 401],
          [{ ...headers, Origin: 'https://other.test' }, 403],
          [{ ...headers, 'X-CSRF-Protection': '' }, 403],
          [{ ...headers, 'Content-Type': 'text/plain' }, 415],
        ] as const)
          assert.equal((await change('PUT', b.profileId, supplied)).status, status);
        for (const body of [
          null,
          [],
          { actorId: c.id },
          { followerId: c.id },
          { followedId: c.id },
        ])
          assert.equal((await change('PUT', b.profileId, headers, body)).status, 400);
        for (const method of ['PUT', 'DELETE']) {
          const self = await change(method, a.profileId);
          assert.equal(self.status, 400);
          assert.equal((await self.json()).error.code, 'SELF_FOLLOW_FORBIDDEN');
          for (const id of ['0', '-1', '01', 'bad', '2147483648', '2147483647'])
            assert.equal((await change(method, id)).status, 404);
        }
        assert.deepEqual(await links(), []);
      },
    );

    await t.test('unavailable targets cannot be followed or unfollowed', async () => {
      for (const statement of [
        'UPDATE accounts SET blocked_at=now() WHERE id=$1',
        'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
      ]) {
        try {
          await data!.query(statement, [b.id]);
          for (const method of ['PUT', 'DELETE']) assert.equal((await change(method)).status, 404);
        } finally {
          await data!.query(
            'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
            [b.id],
          );
        }
      }
      assert.deepEqual(await links(), []);
    });

    await t.test(
      'repeated PUT preserves one directed edge/date and returns real owner and visitor counts',
      async () => {
        const response = await change();
        assert.equal(response.status, 204);
        assert.equal(await response.text(), '');
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('set-cookie'), null);
        const stored = await links();
        assert.equal(stored.length, 1);
        assert.equal((await change()).status, 204);
        assert.deepEqual(await links(), stored);
        assert.deepEqual(
          { follower_id: stored[0].follower_id, followed_id: stored[0].followed_id },
          { follower_id: a.id, followed_id: b.id },
        );
        const viewed = await profile();
        assert.equal(viewed.isFollowing, true);
        assert.equal(viewed.isFollowedBy, false);
        assert.deepEqual(viewed.userMetadata, { publications: 1, following: 0, followers: 1 });
        const reverse = await profile(a.profileId, b.cookie);
        assert.equal(reverse.isFollowing, false);
        assert.equal(reverse.isFollowedBy, true);
        assert.deepEqual(reverse.userMetadata, { publications: 0, following: 1, followers: 0 });
        const own = await (
          await fetch(`${host}/api/v1/users/profile`, { headers: { Cookie: a.cookie } })
        ).json();
        assert.deepEqual(own.userMetadata, { following: 1, followers: 0 });
        const text = JSON.stringify(viewed);
        for (const value of [a.id, b.id, 'example.test', 'token_hash'])
          assert.equal(text.includes(value), false);
        assert.equal(
          (
            await data!.query(
              "SELECT count(*)::integer AS n FROM notifications WHERE kind='follow'",
            )
          ).rows[0].n,
          1,
        );
      },
    );

    await t.test(
      'follow history/read state survives unfollow; refollow creates a new unread event, retries do not',
      async () => {
        const history = async (cookie = b.cookie) => {
          const response = await fetch(`${host}/api/v1/notifications`, {
            headers: { Cookie: cookie },
          });
          assert.equal(response.status, 200);
          return response.json();
        };
        const first = (await history()).items[0];
        assert.equal(first.kind, 'follow');
        assert.equal(first.actorName, 'Follow1');
        assert.equal(first.isRead, false);
        assert.deepEqual(changes, [{ recipient: b.id, data: { notificationId: first.id } }]);
        assert.ok((await Promise.all(committed)).every(Boolean));
        assert.equal((await history(c.cookie)).totalCount, 0);
        const read = await fetch(`${host}/api/v1/notifications/mark-as-read`, {
          method: 'PUT',
          headers: { ...headers, Cookie: b.cookie },
          body: JSON.stringify({ ids: [first.id] }),
        });
        assert.equal(read.status, 204);
        const original = (
          await data!.query(
            'SELECT id,created_at::text,read_at::text FROM notifications WHERE id=$1',
            [first.id],
          )
        ).rows[0];
        const afterRead = changes.length;
        assert.equal((await change()).status, 204);
        assert.equal(changes.length, afterRead);
        assert.equal((await change('DELETE')).status, 204);
        assert.equal(changes.length, afterRead);
        assert.deepEqual(
          (
            await data!.query(
              'SELECT id,created_at::text,read_at::text FROM notifications WHERE id=$1',
              [first.id],
            )
          ).rows[0],
          original,
        );
        assert.equal((await change()).status, 204);
        const page = await history();
        assert.equal(page.totalCount, 2);
        assert.equal(page.notReadCount, 1);
        assert.notEqual(page.items[0].id, first.id);
        assert.equal(page.items[0].kind, 'follow');
        assert.equal(page.items[0].isRead, false);
        assert.equal(page.items[1].isRead, true);
        assert.deepEqual(changes.at(-1), {
          recipient: b.id,
          data: { notificationId: page.items[0].id },
        });
        const latest = changes.length;
        assert.equal((await change()).status, 204);
        assert.equal(changes.length, latest);
        assert.equal((await history()).totalCount, 2);
      },
    );

    await t.test(
      'post detail and both feeds expose one-way follow state only for the current viewer',
      async () => {
        for (const path of [
          `/api/v1/posts/${post.id}`,
          '/api/v1/posts/all/0',
          `/api/v1/posts/user/${b.profileId}`,
        ]) {
          for (const [cookie, expected] of [
            [a.cookie, true],
            [b.cookie, false],
            [c.cookie, false],
            ['', false],
          ] as const) {
            const response = await fetch(host + path, { headers: { Cookie: cookie } });
            assert.equal(response.status, 200);
            const body = await response.json();
            const item = body.items
              ? body.items.find((item: { id: number }) => item.id === post.id)
              : body;
            assert.equal(item.isFollowing, expected);
            assert.equal(JSON.stringify(item).includes(a.id), false);
          }
        }
      },
    );

    await t.test(
      'reverse follow is independent and repeated DELETE removes only the acting user edge',
      async () => {
        assert.equal(
          (await change('PUT', a.profileId, { ...headers, Cookie: b.cookie })).status,
          204,
        );
        assert.equal((await profile()).isFollowedBy, true);
        for (let i = 0; i < 2; i++)
          assert.equal(
            (await change('DELETE', a.profileId, { ...headers, Cookie: b.cookie })).status,
            204,
          );
        assert.equal((await links()).length, 1);
        assert.equal((await profile()).isFollowing, true);
        for (let i = 0; i < 2; i++) assert.equal((await change('DELETE')).status, 204);
        assert.deepEqual(await links(), []);
        assert.deepEqual((await profile()).userMetadata, {
          publications: 1,
          following: 0,
          followers: 0,
        });
      },
    );

    await t.test(
      'concurrent retries stay unique and counts exclude unavailable accounts without deleting history',
      async () => {
        const countBefore = (
          await data!.query("SELECT count(*)::integer AS n FROM notifications WHERE kind='follow'")
        ).rows[0].n;
        const signalsBefore = changes.length;
        const retries = await Promise.all(Array.from({ length: 6 }, () => change()));
        assert.ok(retries.every((r) => r.status === 204));
        assert.equal((await links()).length, 1);
        assert.equal(
          (
            await data!.query(
              "SELECT count(*)::integer AS n FROM notifications WHERE kind='follow'",
            )
          ).rows[0].n,
          countBefore + 1,
        );
        assert.equal(changes.length, signalsBefore + 1);
        const removals = await Promise.all(Array.from({ length: 3 }, () => change('DELETE')));
        assert.ok(removals.every((r) => r.status === 204));
        assert.deepEqual(await links(), []);
        assert.equal((await change()).status, 204);
        assert.equal(
          (await change('PUT', b.profileId, { ...headers, Cookie: c.cookie })).status,
          204,
        );
        assert.equal((await profile()).userMetadata.followers, 2);
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [c.id]);
        assert.equal((await profile()).userMetadata.followers, 1);
        assert.equal((await links()).length, 2);
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [c.id]);
        await data!.query('UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [b.id]);
        assert.equal((await profile(a.profileId)).userMetadata.following, 0);
        assert.equal((await links()).length, 2);
        await data!.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1', [b.id]);
        assert.equal((await profile(a.profileId)).userMetadata.following, 1);
      },
    );

    await t.test(
      'database constraints independently reject duplicates, self edges and missing accounts',
      async () => {
        await assert.rejects(
          data!.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2)', [
            a.id,
            b.id,
          ]),
          (e: { code?: string }) => e.code === '23505',
        );
        await assert.rejects(
          data!.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$1)', [a.id]),
          (e: { code?: string }) => e.code === '23514',
        );
        await assert.rejects(
          data!.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2)', [
            a.id,
            randomUUID(),
          ]),
          (e: { code?: string }) => e.code === '23503',
        );
      },
    );

    await t.test(
      'failed writes roll back, remain sanitized and do not renew sessions',
      async () => {
        const previous = await links();
        await data!.query(
          "CREATE FUNCTION reject_follow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private failure'; END $$",
        );
        await data!.query(
          'CREATE TRIGGER reject_follow BEFORE INSERT OR DELETE ON user_follows FOR EACH ROW EXECUTE FUNCTION reject_follow()',
        );
        try {
          for (const [method, id] of [
            ['PUT', d.profileId],
            ['DELETE', b.profileId],
          ] as const) {
            const response = await change(method, id);
            assert.equal(response.status, 500);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            const text = await response.text();
            for (const value of ['private failure', 'user_follows', a.id])
              assert.equal(text.includes(value), false);
            assert.deepEqual(await links(), previous);
          }
        } finally {
          await data!.query('DROP TRIGGER reject_follow ON user_follows');
          await data!.query('DROP FUNCTION reject_follow()');
        }
        assert.deepEqual((await session()).rows, before);
      },
    );
    await t.test('notification failure rolls back the new follow and emits no signal', async () => {
      const beforeLinks = await links();
      const beforeSignals = changes.length;
      await data!.query(
        "CREATE FUNCTION reject_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private notification failure'; END $$",
      );
      await data!.query(
        "CREATE TRIGGER reject_notice BEFORE INSERT ON notifications FOR EACH ROW WHEN (NEW.kind='follow') EXECUTE FUNCTION reject_notice()",
      );
      try {
        const response = await change('PUT', d.profileId);
        assert.equal(response.status, 500);
        assert.equal((await response.text()).includes('private notification failure'), false);
        assert.deepEqual(await links(), beforeLinks);
        assert.equal(changes.length, beforeSignals);
      } finally {
        await data!.query('DROP TRIGGER reject_notice ON notifications');
        await data!.query('DROP FUNCTION reject_notice()');
      }
      assert.ok((await Promise.all(committed)).every(Boolean));
    });
    await t.test(
      'follow lists require a session, validate bounded input and hide unavailable targets',
      async () => {
        for (const kind of ['followers', 'following']) {
          const path = `${host}/api/v1/profiles/${b.profileId}/${kind}`;
          for (const cookie of ['', 'session=bad']) {
            const response = await fetch(path, { headers: { Cookie: cookie } });
            assert.equal(response.status, 401);
            assert.equal(response.headers.get('cache-control'), 'no-store');
          }
          for (const query of [
            'pageSize=0',
            'pageSize=51',
            'pageSize=1.5',
            'pageSize=01',
            'pageSize=1&pageSize=2',
            'cursor=bad',
            'cursor=2026-02-30T00%3A00%3A00.000000Z%7C1',
            'cursor=2026-01-01T00%3A00%3A00.000000Z%7C2147483648',
            'actorId=other',
          ]) {
            assert.equal(
              (await fetch(`${path}?${query}`, { headers: { Cookie: a.cookie } })).status,
              400,
            );
          }
          for (const id of ['bad', '01', '2147483647']) {
            assert.equal(
              (
                await fetch(`${host}/api/v1/profiles/${id}/${kind}`, {
                  headers: { Cookie: a.cookie },
                })
              ).status,
              404,
            );
          }
          try {
            await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [b.id]);
            assert.equal((await fetch(path, { headers: { Cookie: a.cookie } })).status, 404);
          } finally {
            await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [b.id]);
          }
        }
      },
    );
    await t.test(
      'list cursors preserve microseconds and ties, survive deletion, and exclude new and hidden links',
      async () => {
        const target = await actor(5);
        const members = [await actor(6), await actor(7), await actor(8)];
        for (const [index, member] of members.entries())
          await data!.query(
            'INSERT INTO user_follows(follower_id,followed_id,created_at) VALUES($1,$2,$3)',
            [
              member.id,
              target.id,
              index === 0 ? '2026-01-01T00:00:00.123455Z' : '2026-01-01T00:00:00.123456Z',
            ],
          );
        const page = async (id: number, kind: string, cursor?: string) => {
          const query = new URLSearchParams({ pageSize: '1' });
          if (cursor) query.set('cursor', cursor);
          const response = await fetch(`${host}/api/v1/profiles/${id}/${kind}?${query}`, {
            headers: { Cookie: a.cookie },
          });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          const body = await response.json();
          const text = JSON.stringify(body);
          for (const value of [
            target.id,
            members[0].id,
            'example.test',
            'email',
            'accountId',
            'token',
          ])
            assert.equal(text.includes(value), false);
          return body;
        };
        const first = await page(target.profileId, 'followers');
        assert.deepEqual(first.items, [
          { id: members[2].profileId, userName: 'Follow8', avatars: [] },
        ]);
        assert.equal(first.nextCursor, `2026-01-01T00:00:00.123456Z|${members[2].profileId}`);
        await data!.query('DELETE FROM user_follows WHERE follower_id=$1 AND followed_id=$2', [
          members[2].id,
          target.id,
        ]);
        await data!.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2)', [
          d.id,
          target.id,
        ]);
        const second = await page(target.profileId, 'followers', first.nextCursor);
        assert.equal(second.items[0].id, members[1].profileId);
        const third = await page(target.profileId, 'followers', second.nextCursor);
        assert.equal(third.items[0].id, members[0].profileId);
        assert.equal(third.nextCursor, null);
        const reverse = await page(members[0].profileId, 'following');
        assert.equal(reverse.items[0].id, target.profileId);
        assert.equal(reverse.nextCursor, null);
        assert.deepEqual((await page(target.profileId, 'following')).items, []);
        for (const statement of [
          'UPDATE accounts SET blocked_at=now() WHERE id=$1',
          'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
        ]) {
          try {
            await data!.query(statement, [members[1].id]);
            const visible = await page(target.profileId, 'followers', first.nextCursor);
            assert.equal(visible.items[0].id, members[0].profileId);
            assert.equal((await profile(target.profileId)).userMetadata.followers, 2);
          } finally {
            await data!.query(
              'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
              [members[1].id],
            );
          }
        }
        assert.deepEqual((await session()).rows, before);
      },
    );
  } finally {
    streams.abort();
    await app?.close();
    await data?.end();
    // Pool.end() may resolve before the sockets finish closing; never kill them with DROP FORCE.
    await Promise.all(closedClients);
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
