import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { MessagingReadsService } from '../src/modules/messaging/messaging-reads.service';
import { MessagingReceiptsService } from '../src/modules/messaging/messaging-receipts.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { MessagingEventsService } from '../src/modules/messaging/messaging-events.service';
import { MessagingService } from '../src/modules/messaging/messaging.service';

test('message lifecycle preserves rights and actor-specific views', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `lifecycle_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let pool: Pool | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    pool = new Pool({ connectionString: url.toString() });
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: resolve(process.cwd(), 'migrations'),
    });
    const actors: { id: string; cookie: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const {
        rows: [account],
      } = await pool.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Life${i}@example.test`],
      );
      await pool.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        account.id,
        `Life${i}`,
      ]);
      const secret = randomBytes(32).toString('base64url');
      await pool.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      actors.push({ id: account.id as string, cookie: `session=${secret}` });
    }
    app = await createApp(
      readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: 'http://localhost:3000' }),
    );
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const service = app.get(MessagingService);
    const conversation = await service.getOrCreate(actors[0].id, actors[1].id);
    const message = await service.append(actors[0].id, conversation.id, randomUUID(), 'Original');
    const request = (
      actor: number,
      method: string,
      body: unknown,
      id = message.id,
      headers: Record<string, string> = {},
    ) =>
      fetch(`${host}/api/v1/messaging/conversations/${conversation.id}/messages/${id}`, {
        method,
        headers: {
          Cookie: actors[actor].cookie,
          Origin: 'http://localhost:3000',
          'X-CSRF-Protection': '1',
          'X-Expected-Viewer': actors[actor].id,
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
      });
    await t.test('author edits a recent message', async () => {
      const response = await request(0, 'PATCH', { text: 'Edited', expectedVersion: 0 });
      assert.equal(response.status, 200);
      const edited = await response.json();
      assert.equal(edited.text, 'Edited');
      assert.equal(edited.version, 1);
      assert.ok(edited.editedAt);
    });
    const reads = app.get(MessagingReadsService),
      receipts = app.get(MessagingReceiptsService),
      notices = app.get(NotificationsService);
    const events = app.get(MessagingEventsService),
      hints: unknown[] = [];
    events.subscribe(actors[0].id, (hint) => hints.push(hint));
    const db = pool;
    await t.test('stale versions, foreign actors and invalid requests cannot edit', async () => {
      assert.equal((await request(0, 'PATCH', { text: 'Stale', expectedVersion: 0 })).status, 409);
      assert.equal(
        (await request(1, 'PATCH', { text: 'Foreign', expectedVersion: 1 })).status,
        404,
      );
      assert.equal((await request(2, 'DELETE', { scope: 'self' })).status, 404);
      for (const body of [
        { text: '', expectedVersion: 1 },
        { text: 'Ok', expectedVersion: -1 },
        { text: 'Ok', expectedVersion: 1, authorId: actors[0].id },
      ])
        assert.equal((await request(0, 'PATCH', body)).status, 400);
      assert.equal(
        (
          await request(0, 'PATCH', { text: 'Ok', expectedVersion: 1 }, message.id, {
            'X-Expected-Viewer': actors[1].id,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await request(0, 'PATCH', { text: 'Ok', expectedVersion: 1 }, message.id, {
            Origin: 'https://foreign.test',
          })
        ).status,
        403,
      );
      assert.equal(
        (await request(0, 'PATCH', { text: 'Ok', expectedVersion: 1 }, message.id, { Cookie: '' }))
          .status,
        401,
      );
      assert.equal((await request(0, 'PATCH', { text: 'Edited', expectedVersion: 1 })).status, 200);
      assert.equal(
        (await reads.sent(actors[0].id, conversation.id, message.id)).version,
        1,
        'same text is no-op',
      );
      assert.equal(
        (await service.append(actors[0].id, conversation.id, message.clientMessageId, 'Original'))
          .id,
        message.id,
      );
      assert.equal((await reads.sent(actors[0].id, conversation.id, message.id)).text, 'Edited');
      await assert.rejects(
        service.append(actors[0].id, conversation.id, message.clientMessageId, 'Edited'),
        { status: 409 },
      );
    });
    await t.test(
      'four hours is a strict server boundary; old messages remain deletable',
      async () => {
        await db.query(
          "UPDATE messages SET created_at=clock_timestamp()-interval '4 hours' WHERE id=$1",
          [message.id],
        );
        const response = await request(0, 'PATCH', { text: 'Too late', expectedVersion: 1 });
        assert.equal(response.status, 409);
        assert.equal((await response.json()).error.code, 'MESSAGE_EDIT_EXPIRED');
        assert.equal((await request(1, 'DELETE', { scope: 'everyone' })).status, 404);
        assert.equal((await request(0, 'DELETE', { scope: 'invalid' })).status, 400);
        for (let i = 0; i < 2; i++)
          assert.equal((await request(0, 'DELETE', { scope: 'everyone' })).status, 200);
        const tombstone = await reads.sent(actors[0].id, conversation.id, message.id);
        assert.equal(tombstone.text, null);
        assert.ok(tombstone.deletedAt);
        assert.equal(tombstone.version, 2);
        assert.equal(
          (await request(0, 'PATCH', { text: 'Revive', expectedVersion: 2 })).status,
          404,
        );
        await service.append(actors[0].id, conversation.id, message.clientMessageId, 'Original');
        assert.equal((await reads.sent(actors[0].id, conversation.id, message.id)).text, null);
        assert.deepEqual(await reads.unread(actors[1].id), { count: 0 });
        const notice = (await notices.page(actors[1].id, { pageSize: 20, direction: 'desc' }))
          .items[0];
        assert.equal(notice.target, null);
        assert.equal(notice.isRead, true);
        await receipts.receive(actors[1].id, [message.id], false);
        assert.ok((await reads.sent(actors[0].id, conversation.id, message.id)).deliveredAt);
        await assert.rejects(receipts.receive(actors[1].id, [message.id], true), { status: 404 });
        assert.equal((await reads.sent(actors[0].id, conversation.id, message.id)).readAt, null);
      },
    );
    await t.test('personal hide changes only its actor and never fakes a read', async () => {
      const fresh = await service.append(
        actors[0].id,
        conversation.id,
        randomUUID(),
        'Keep for author',
      );
      const before = hints.length;
      for (let i = 0; i < 2; i++)
        assert.equal((await request(1, 'DELETE', { scope: 'self' }, fresh.id)).status, 204);
      assert.equal(hints.length, before, 'peer hide does not hint author');
      assert.equal(
        (await reads.history(actors[1].id, conversation.id)).items.some((m) => m.id === fresh.id),
        false,
      );
      assert.equal(
        (await reads.history(actors[0].id, conversation.id)).items.some((m) => m.id === fresh.id),
        true,
      );
      assert.equal((await reads.sent(actors[0].id, conversation.id, fresh.id)).readAt, null);
      assert.deepEqual(await reads.unread(actors[1].id), { count: 0 });
      assert.equal((await reads.undelivered(actors[1].id)).items.length, 0);
      assert.notEqual((await reads.one(actors[1].id, conversation.id)).lastMessage?.id, fresh.id);
      const notice = (
        await notices.page(actors[1].id, { pageSize: 20, direction: 'desc' })
      ).items.find((n) => n.target !== null);
      assert.equal(notice, undefined);
      await receipts.receive(actors[1].id, [fresh.id], false);
      const delivered = await reads.sent(actors[0].id, conversation.id, fresh.id);
      assert.ok(delivered.deliveredAt);
      assert.equal(delivered.readAt, null);
      await assert.rejects(receipts.receive(actors[1].id, [fresh.id], true), { status: 404 });
      await service.remove(actors[1].id, conversation.id, message.id, 'self');
      assert.equal(
        (await reads.one(actors[1].id, conversation.id)).lastMessage,
        null,
        'all-hidden keeps empty conversation',
      );
      await service.remove(actors[0].id, conversation.id, fresh.id, 'self');
      await service.append(actors[0].id, conversation.id, fresh.clientMessageId, 'Keep for author');
      await assert.rejects(reads.sent(actors[0].id, conversation.id, fresh.id), { status: 404 });
    });
    await t.test(
      'concurrent edits have one winner and delete prevents subsequent edit',
      async () => {
        const fresh = await service.append(actors[0].id, conversation.id, randomUUID(), 'Race');
        const results = await Promise.all([
          request(0, 'PATCH', { text: 'First', expectedVersion: 0 }, fresh.id),
          request(0, 'PATCH', { text: 'Second', expectedVersion: 0 }, fresh.id),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        await service.remove(actors[0].id, conversation.id, fresh.id, 'everyone');
        assert.equal(
          (await request(0, 'PATCH', { text: 'Revive', expectedVersion: 1 }, fresh.id)).status,
          404,
        );
        await assert.rejects(
          db.query('UPDATE messages SET text=$2 WHERE id=$1', [fresh.id, 'Revive']),
          { code: '23514' },
        );
        await assert.rejects(
          db.query('UPDATE messages SET original_text_hash=$2 WHERE id=$1', [fresh.id, 'spoof']),
          { code: '23514' },
        );
      },
    );
    await t.test('failed global deletion rolls back text notice and hints', async () => {
      const fresh = await service.append(actors[0].id, conversation.id, randomUUID(), 'Rollback');
      const before = hints.length;
      await db.query(
        "CREATE FUNCTION reject_lifecycle_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$; CREATE TRIGGER reject_lifecycle BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION reject_lifecycle_notice()",
      );
      try {
        await assert.rejects(service.remove(actors[0].id, conversation.id, fresh.id, 'everyone'));
      } finally {
        await db.query(
          'DROP TRIGGER reject_lifecycle ON notifications; DROP FUNCTION reject_lifecycle_notice()',
        );
      }
      assert.equal((await reads.sent(actors[0].id, conversation.id, fresh.id)).text, 'Rollback');
      assert.equal(hints.length, before);
    });
  } finally {
    await app?.close();
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin.end();
  }
});
