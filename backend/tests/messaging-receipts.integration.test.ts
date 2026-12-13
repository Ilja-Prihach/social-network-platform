import { MessagingAccessService } from '../src/modules/messaging/messaging-access.service';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { MessagingReceiptsService } from '../src/modules/messaging/messaging-receipts.service';
import { MessagingReadsService } from '../src/modules/messaging/messaging-reads.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { receiptIds } from '../src/modules/messaging/messaging.validation';
import { MessagingEventsService } from '../src/modules/messaging/messaging-events.service';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import { MessagingService } from '../src/modules/messaging/messaging.service';

test('new messages atomically create recipient receipts and deduplicated bell notices', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `receipts_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  let database: DatabaseService | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    database = new DatabaseService(url.toString());
    await migrate(drizzle({ client: database.pool }), { migrationsFolder: resolve(process.cwd(), 'migrations') });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { rows } = await database.pool.query('INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id', [`Receipt${i}@example.test`]);
      ids.push(rows[0].id);
      await database.pool.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [rows[0].id, `Receipt${i}`]);
    }
    const notificationEvents = new NotificationEventsService();
    const events = new MessagingEventsService();
    const service = new MessagingService(database, notificationEvents, events, new MessagingAccessService(database));
    const receipts = new MessagingReceiptsService(database, notificationEvents, events, new MessagingAccessService(database));
    const reads = new MessagingReadsService(database);
    const notices = new NotificationsService(database, notificationEvents);
    const hints: unknown[] = [];
    events.subscribe(ids[0], hint => hints.push(hint));
    const noticeHints: unknown[] = [];
    const abort = new AbortController();
    const subscription = notificationEvents.open(ids[1], async () => {}, abort.signal).subscribe(hint => noticeHints.push(hint));
    const conversation = await service.getOrCreate(ids[0], ids[1]);
    const attempt = randomUUID();
    const message = await service.append(ids[0], conversation.id, attempt, 'Hello');
    assert.deepEqual((await database.pool.query('SELECT recipient_id, delivered_at, read_at FROM message_receipts WHERE message_id=$1', [message.id])).rows, [{recipient_id: ids[1], delivered_at:null, read_at:null}]);
    await service.append(ids[0], conversation.id, attempt, 'Hello');
    assert.equal((await database.pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1', [message.id])).rows[0].n, 1);

    const pool = database.pool;
    await t.test('public status starts unknown; bell target has conversation only', async () => {
      const sent = await reads.sent(ids[0], conversation.id, message.id);
      assert.equal(sent.deliveredAt, null);
      assert.equal(sent.readAt, null);
      assert.deepEqual(await reads.unread(ids[1]), { count: 1 });
      assert.deepEqual(await reads.unread(ids[0]), { count: 0 });
      assert.equal((await reads.one(ids[1], conversation.id)).unreadCount, 1);
      const page = await notices.page(ids[1], { pageSize: 20, direction: 'desc' });
      assert.deepEqual(page.items[0].target, { conversationId: conversation.id });
      assert.equal(page.items[0].kind, 'message');
      assert.equal(hints.length, 1, 'retry emits no new persisted hint');
      assert.equal(noticeHints.length, 2, 'ready plus one changed');
    });
    await t.test('recipient-only atomic batches hide foreign, own and absent ids', async () => {
      const other = await service.getOrCreate(ids[0], ids[2]);
      const foreign = await service.append(ids[0], other.id, randomUUID(), 'Foreign');
      const failures = [];
      for (const id of [foreign.id, randomUUID()]) {
        try { await receipts.receive(ids[1], [message.id, id], true); }
        catch (error) { failures.push(error); }
      }
      try { await receipts.receive(ids[0], [message.id], false); }
      catch (error) { failures.push(error); }
      assert.equal(failures.length, 3);
      for (const failure of failures) assert.deepEqual(failure, failures[0]);
      assert.equal((failures[0] as {status:number}).status, 404);
      assert.equal((await reads.sent(ids[0], conversation.id, message.id)).deliveredAt, null);
      for (const invalid of [[], [message.id, message.id], [message.id.toUpperCase(),message.id], [message.id,'bad'], Array(101).fill(message.id)]) {
        await assert.rejects(receipts.receive(ids[1], invalid, true), {status:400});
      }
      assert.throws(() => receiptIds(null), {status:400});
      assert.equal(receiptIds(Array.from({length:100}, () => randomUUID())).length, 100);
      await assert.rejects(receipts.peer(ids[2], conversation.id), {status:404});
      const direct=await reads.one(ids[0],conversation.id);assert.ok(direct.kind==='direct');
      assert.deepEqual(await receipts.peer(ids[0], conversation.id), {accountId:ids[1], profileId:direct.peer.profileId});
    });
    await t.test('bell read is independent; actual read implies delivery and never regresses', async () => {
      const page = await notices.page(ids[1], {pageSize:20,direction:'desc'});
      await notices.markRead(ids[1], [page.items[0].id]);
      assert.deepEqual(await reads.unread(ids[1]), {count:1});
      await receipts.receive(ids[1], [message.id], true);
      const read = await reads.sent(ids[0], conversation.id, message.id);
      assert.ok(read.deliveredAt && read.readAt && read.readAt >= read.deliveredAt);
      await receipts.receive(ids[1], [message.id], false);
      await receipts.receive(ids[1], [message.id], true);
      assert.deepEqual(await reads.sent(ids[0], conversation.id, message.id), read);
      assert.deepEqual(await reads.unread(ids[1]), {count:0});
      assert.equal((await reads.one(ids[1],conversation.id)).unreadCount,0);
      const another = await service.append(ids[0],conversation.id,randomUUID(),'Read also consumes notice');
      await receipts.receive(ids[1],[another.id],true);
      assert.equal((await notices.page(ids[1],{pageSize:20,direction:'desc'})).notReadCount,0);
    });
    await t.test('undelivered drains oldest batches of 30 only after explicit delivery', async () => {
      const added: string[] = [];
      for (let i=0;i<35;i++) added.push((await service.append(ids[0],conversation.id,randomUUID(),`Pending ${i}`)).id);
      const first = await reads.undelivered(ids[1]);
      assert.equal(first.nextCursor,null);
      assert.deepEqual(first.items.map(row=>row.id),added.slice(0,30));
      assert.deepEqual(await reads.undelivered(ids[1]),first,'fetch alone is not delivery');
      await receipts.receive(ids[1],first.items.map(row=>row.id),false);
      const second = await reads.undelivered(ids[1]);
      assert.deepEqual(second.items.map(row=>row.id),added.slice(30));
      await receipts.receive(ids[1],second.items.map(row=>row.id),false);
      assert.deepEqual(await reads.undelivered(ids[1]),{items:[],nextCursor:null});
      assert.deepEqual(await reads.unread(ids[1]),{count:35},'delivery leaves unread intact');
    });
    await t.test('notice insert failure rolls back message, receipt and all event hints', async () => {
      await pool.query(`CREATE FUNCTION reject_message_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'reject'; END $$`);
      await pool.query('CREATE TRIGGER reject_message_notice BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION reject_message_notice()');
      const before = [hints.length,noticeHints.length];
      const attempt = randomUUID();
      try {
        await assert.rejects(service.append(ids[0],conversation.id,attempt,'Rollback'));
        assert.equal((await pool.query('SELECT count(*)::int AS n FROM messages WHERE client_message_id=$1',[attempt])).rows[0].n,0);
        assert.deepEqual([hints.length,noticeHints.length],before);
      } finally { await pool.query('DROP TRIGGER reject_message_notice ON notifications'); }
    });
    await t.test('notice read failure rolls back whole receipt batch and emits no hints', async () => {
      const pending = await service.append(ids[0],conversation.id,randomUUID(),'Atomic read');
      await pool.query(`CREATE FUNCTION reject_message_read() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'reject'; END $$`);
      await pool.query('CREATE TRIGGER reject_message_read BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION reject_message_read()');
      const before = [hints.length,noticeHints.length];
      try {
        await assert.rejects(receipts.receive(ids[1],[pending.id],true));
        assert.equal((await reads.sent(ids[0],conversation.id,pending.id)).deliveredAt,null);
        assert.deepEqual([hints.length,noticeHints.length],before);
      } finally { await pool.query('DROP TRIGGER reject_message_read ON notifications'); }
    });
    subscription.unsubscribe();
    abort.abort();
  } finally {
    await database?.onApplicationShutdown();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  }
});

test('PR01 upgrade backfills unknown recipient status without retroactive bell notices', async () => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `receipt_upgrade_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  let pool: Pool | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    pool = new Pool({connectionString:url.toString()});
    const { readMigrationFiles } = await import('drizzle-orm/migrator');
    const migrations = readMigrationFiles({migrationsFolder:resolve(process.cwd(),'migrations')});
    for (const migration of migrations.slice(0,17)) for (const statement of migration.sql) await pool.query(statement);
    const ids: string[] = [];
    for (let i=0;i<2;i++) ids.push((await pool.query('INSERT INTO accounts(email) VALUES($1) RETURNING id',[`Upgrade${i}@example.test`])).rows[0].id);
    const conversation = (await pool.query('INSERT INTO direct_conversations(first_account_id,second_account_id) VALUES($1,$2) RETURNING id',[...ids].sort())).rows[0].id;
    const message = (await pool.query('INSERT INTO messages(conversation_id,author_id,client_message_id,text) VALUES($1,$2,$3,$4) RETURNING id',[conversation,ids[0],randomUUID(),'Existing unread status unknown'])).rows[0].id;
    for (const migration of migrations.slice(17)) for (const statement of migration.sql) await pool.query(statement);
    assert.deepEqual((await pool.query('SELECT message_id,recipient_id,delivered_at,read_at FROM message_receipts')).rows,[{message_id:message,recipient_id:ids[1],delivered_at:null,read_at:null}]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n,0);
    await assert.rejects(pool.query('UPDATE direct_conversations SET first_account_id=second_account_id,second_account_id=first_account_id WHERE id=$1',[conversation]),{code:'23514'});
    await assert.rejects(pool.query('UPDATE message_receipts SET read_at=now() WHERE message_id=$1',[message]),{code:'23514'});
    await assert.rejects(pool.query("UPDATE message_receipts SET delivered_at=now(),read_at=now()-interval '1 second' WHERE message_id=$1",[message]),{code:'23514'});
    await assert.rejects(pool.query('INSERT INTO message_receipts(message_id,recipient_id) VALUES($1,$2)',[message,ids[1]]),{code:'23505'});
    await assert.rejects(pool.query('INSERT INTO message_receipts(message_id,recipient_id) VALUES($1,$2)',[randomUUID(),ids[1]]),{code:'23503'});
  } finally {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  }
});
