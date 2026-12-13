import { MessagingAccessService } from '../src/modules/messaging/messaging-access.service';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { MessagingEventsService } from '../src/modules/messaging/messaging-events.service';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import { MessagingService } from '../src/modules/messaging/messaging.service';

test('direct message storage preserves unique pairs and idempotent writes', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Use an isolated PostgreSQL test server');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `messaging_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  let database: DatabaseService | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    database = new DatabaseService(url.toString());
    await migrate(drizzle({ client: database.pool }), {
      migrationsFolder: resolve(process.cwd(), 'migrations'),
    });
    const pool = database.pool;
    const ids: string[] = [];
    for (let index = 0; index < 3; index++) {
      const { rows } = await pool.query<{ id: string }>(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Messenger${index}@example.test`],
      );
      ids.push(rows[0].id);
      await pool.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [rows[0].id, `Messenger${index}`]);
    }
    const [a, b, outsider] = ids;
    const service = new MessagingService(database, new NotificationEventsService(), new MessagingEventsService(), new MessagingAccessService(database));
    let conversationId: string;

    await t.test('opposite concurrent starts return one conversation', async () => {
      const first = await Promise.all([
        service.getOrCreate(a, b),
        service.getOrCreate(b, a),
        service.getOrCreate(a, b),
      ]);
      conversationId = first[0].id;
      assert.ok(first.every((item) => item.id === conversationId));
      const { rows } = await pool.query('SELECT count(*)::int AS count FROM direct_conversations');
      assert.equal(rows[0].count, 1);
    });

    await t.test('database rejects self, reversed pairs and missing accounts', async () => {
      const [first, second] = [a, b].sort();
      for (const pair of [[a, a], [second, first], [first, second], [first, randomUUID()].sort()]) {
        await assert.rejects(
          pool.query(
            'INSERT INTO direct_conversations(first_account_id,second_account_id) VALUES($1,$2)',
            pair,
          ),
        );
      }
      await assert.rejects(service.getOrCreate(a, a), { status: 400 });
    });

    await t.test('concurrent retries persist one canonical message', async () => {
      const attempt = randomUUID();
      const messages = await Promise.all([
        service.append(a, conversationId, attempt, 'Hello'),
        service.append(a, conversationId, attempt, 'Hello'),
      ]);
      assert.equal(messages[0].id, messages[1].id);
      assert.equal(messages[0].authorId, a);
      assert.equal(messages[0].text, 'Hello');
      assert.ok(messages[0].createdAt instanceof Date);
      const { rows } = await pool.query('SELECT count(*)::int AS count FROM messages');
      assert.equal(rows[0].count, 1);
      await assert.rejects(service.append(a, conversationId, attempt, 'Changed'), { status: 409 });
      const other = await service.getOrCreate(a, outsider);
      await assert.rejects(service.append(a, other.id, attempt, 'Hello'), { status: 409 });
    });

    await t.test('both participants can write, outsiders cannot', async () => {
      await service.append(b, conversationId, randomUUID(), 'Reply');
      await assert.rejects(service.append(outsider, conversationId, randomUUID(), 'Forbidden'), {
        status: 404,
      });
      await assert.rejects(service.append(a, randomUUID(), randomUUID(), 'Missing'), {
        status: 404,
      });
    });

    await t.test('text bounds count Unicode characters and reject blank messages', async () => {
      const text = '😀'.repeat(10_000);
      const message = await service.append(a, conversationId, randomUUID(), text);
      assert.equal(message.text, text);
      for (const invalid of ['', ' \n\t', text + 'x']) {
        await assert.rejects(service.append(a, conversationId, randomUUID(), invalid), {
          status: 400,
        });
        await assert.rejects(
          pool.query(
            'INSERT INTO messages(conversation_id,author_id,client_message_id,text) VALUES($1,$2,$3,$4)',
            [conversationId, a, randomUUID(), invalid],
          ),
        );
      }
    });

    await t.test('foreign keys reject dangling conversations and authors', async () => {
      for (const [conversation, author] of [
        [randomUUID(), a],
        [conversationId, randomUUID()],
      ]) {
        await assert.rejects(
          pool.query(
            'INSERT INTO messages(conversation_id,author_id,client_message_id,text) VALUES($1,$2,$3,$4)',
            [conversation, author, randomUUID(), 'Hello'],
          ),
        );
      }
      await assert.rejects(pool.query('DELETE FROM accounts WHERE id=$1', [a]));
    });
  } finally {
    await database?.onApplicationShutdown();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  }
});
