import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import { PostLikesService } from '../src/modules/posts/post-likes.service';

test('like notifications persist atomically and retain deduplicated history', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to isolated PostgreSQL');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `notifications_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  let database: DatabaseService | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    database = new DatabaseService(url.toString());
    await migrate(database.db, { migrationsFolder: resolve(__dirname, '../../migrations') });
    const data = database.pool;
    const likes = new PostLikesService(database, new NotificationEventsService());
    async function actor(userName: string) {
      const {
        rows: [account],
      } = await data.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`${userName}@example.test`],
      );
      await data.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        account.id,
        userName,
      ]);
      return account.id as string;
    }
    const owner = await actor('Owner1');
    const stranger = await actor('Actor1');
    const other = await actor('Actor2');
    async function post() {
      const {
        rows: [row],
      } = await data.query(
        "INSERT INTO posts(account_id,description) VALUES($1,'Like notification fixture') RETURNING id",
        [owner],
      );
      return row.id as number;
    }
    const history = async (id: number) =>
      (await data.query('SELECT * FROM notifications WHERE post_id=$1 ORDER BY id', [id])).rows;

    await t.test(
      'a new foreign like creates one unread notification with the correct recipient',
      async () => {
        const id = await post();
        assert.equal((await likes.set(stranger, id, true)).likesCount, 1);
        const rows = await history(id);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].recipient_id, owner);
        assert.equal(rows[0].actor_id, stranger);
        assert.equal(rows[0].actor_name, 'Actor1');
        assert.equal(rows[0].read_at, null);
        assert.ok(rows[0].created_at instanceof Date);
        assert.ok(rows[0].id > 0);
        await data.query("UPDATE profiles SET user_name='Renamed1' WHERE account_id=$1", [
          stranger,
        ]);
        assert.equal((await history(id))[0].actor_name, 'Actor1');
      },
    );

    await t.test(
      'self-like and retries of a previously existing like do not create notifications',
      async () => {
        const id = await post();
        await likes.set(owner, id, true);
        assert.deepEqual(await history(id), []);
        // Existing likes are not backfilled merely because the same PUT is retried.
        await data.query('INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)', [
          id,
          stranger,
        ]);
        await likes.set(stranger, id, true);
        assert.deepEqual(await history(id), []);
        assert.equal((await likes.set(stranger, id, true)).likesCount, 2);
      },
    );

    await t.test(
      'retry, unlike and re-like preserve the original date and read state',
      async () => {
        const id = await post();
        await likes.set(stranger, id, true);
        await data.query(
          "UPDATE notifications SET created_at='2026-01-01',read_at='2026-01-02' WHERE post_id=$1",
          [id],
        );
        const before = await history(id);
        await likes.set(stranger, id, true);
        await likes.set(stranger, id, false);
        assert.deepEqual(await history(id), before);
        await likes.set(stranger, id, true);
        assert.deepEqual(await history(id), before);
        await likes.set(other, id, true);
        const rows = await history(id);
        assert.equal(rows.length, 2);
        assert.deepEqual(rows[0], before[0]);
      },
    );

    await t.test('concurrent retries create one like and one notification', async () => {
      const id = await post();
      await Promise.all([likes.set(stranger, id, true), likes.set(stranger, id, true)]);
      assert.equal(
        (await data.query('SELECT account_id FROM post_likes WHERE post_id=$1', [id])).rowCount,
        1,
      );
      assert.equal((await history(id)).length, 1);
    });

    await t.test('notification failure rolls back the new like as well', async () => {
      const id = await post();
      await data.query(
        "CREATE FUNCTION reject_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test notification failure'; END; $$",
      );
      await data.query(
        'CREATE TRIGGER reject_notification BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION reject_notification()',
      );
      try {
        await assert.rejects(
          likes.set(stranger, id, true),
          (error: unknown) =>
            error instanceof Error &&
            error.cause instanceof Error &&
            error.cause.message === 'test notification failure',
        );
        assert.equal(
          (await data.query('SELECT post_id FROM post_likes WHERE post_id=$1', [id])).rowCount,
          0,
        );
        assert.deepEqual(await history(id), []);
      } finally {
        await data.query('DROP TRIGGER reject_notification ON notifications');
      }
      assert.equal((await likes.set(stranger, id, true)).likesCount, 1);
      assert.equal((await history(id)).length, 1);
    });

    await t.test(
      'database constraints enforce deduplication, foreign actors and read dates',
      async () => {
        const id = await post();
        await likes.set(stranger, id, true);
        await assert.rejects(
          data.query(
            "INSERT INTO notifications(recipient_id,actor_id,post_id,actor_name) VALUES($1,$2,$3,'Actor')",
            [owner, stranger, id],
          ),
          { code: '23505', constraint: 'notifications_actor_post_unique' },
        );
        await assert.rejects(
          data.query(
            "INSERT INTO notifications(recipient_id,actor_id,post_id,actor_name) VALUES($1,$1,$2,'Owner')",
            [owner, id],
          ),
          { code: '23514', constraint: 'notifications_foreign_actor' },
        );
        await assert.rejects(
          data.query(
            "UPDATE notifications SET read_at=created_at-interval '1 second' WHERE post_id=$1",
            [id],
          ),
          { code: '23514', constraint: 'notifications_read_date' },
        );
      },
    );

    await t.test(
      'deleting posts preserves multiple historical notifications from the same actor',
      async () => {
        const ids = [await post(), await post()];
        for (const id of ids) await likes.set(stranger, id, true);
        const before = (
          await data.query('SELECT * FROM notifications WHERE post_id=ANY($1::int[]) ORDER BY id', [
            ids,
          ])
        ).rows;
        await data.query('DELETE FROM posts WHERE id=ANY($1::int[])', [ids]);
        assert.equal(
          (await data.query('SELECT post_id FROM post_likes WHERE post_id=ANY($1::int[])', [ids]))
            .rowCount,
          0,
        );
        const after = (
          await data.query('SELECT * FROM notifications WHERE id=ANY($1::int[]) ORDER BY id', [
            before.map((row) => row.id),
          ])
        ).rows;
        assert.deepEqual(
          after,
          before.map((row) => ({ ...row, post_id: null })),
        );
      },
    );
  } finally {
    await database?.onApplicationShutdown();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
  }
});
