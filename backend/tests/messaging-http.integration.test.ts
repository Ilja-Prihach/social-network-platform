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

const origin = 'http://localhost:3000';

test('messaging HTTP: private reads, direct creation and precise cursor pages', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `messaging_http_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'messaging-http-'));
  let created = false;
  let pool: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    pool = new Pool({ connectionString: url.toString() });
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: resolve(process.cwd(), 'migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await pool!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Message${index}@example.test`],
      );
      const {
        rows: [profile],
      } = await pool!.query(
        'INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id',
        [account.id, `Message${index}`],
      );
      const secret = randomBytes(32).toString('base64url');
      await pool!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return {
        id: account.id as string,
        profileId: profile.public_id as number,
        headers: {
          Cookie: `session=${secret}`,
          'X-Expected-Viewer': account.id as string,
          Origin: origin,
          'X-CSRF-Protection': '1',
          'Content-Type': 'application/json',
        },
      };
    }
    const a = await actor(1),
      b = await actor(2),
      outsider = await actor(3);
    app = await createApp({
      databaseUrl: url.toString(),
      port: 4000,
      host: '127.0.0.1',
      webOrigin: origin,
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const base = `${host}/api/v1/messaging`;
    const open = (actor: typeof a, profileId = b.profileId, extra = {}) =>
      fetch(`${base}/direct`, {
        method: 'POST',
        headers: actor.headers,
        body: JSON.stringify({ profileId, ...extra }),
      });
    let conversationId = '';
    await t.test('authenticated users open the same direct conversation', async () => {
      const response = await open(a);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const conversation = await response.json();
      conversationId = conversation.id;
      assert.deepEqual(Object.keys(conversation).sort(), [
        'createdAt',
        'id',
        'kind',
        'lastMessage',
        'peer',
        'settings',
        'unreadCount',
      ]);
      assert.deepEqual(Object.keys(conversation.settings).sort(),['hiddenAt','muteUntil','mutedForever','pinnedAt']);
      assert.deepEqual(conversation.settings,{hiddenAt:null,muteUntil:null,mutedForever:false,pinnedAt:null});
      assert.deepEqual(conversation.peer, {
        profileId: b.profileId,
        userName: 'Message2',
        avatarUrl: null,
      });
      assert.equal(conversation.lastMessage, null);
      const back = await open(b, a.profileId);
      assert.equal((await back.json()).id, conversationId);
      const detail = await fetch(`${base}/conversations/${conversationId}`, { headers: a.headers });
      assert.equal(detail.status, 200);
      assert.deepEqual(await detail.json(), conversation);
    });
    // Fail early if the opening endpoint is absent, rather than producing misleading dependent failures.
    assert.ok(conversationId);
    const historyUrl = `${base}/conversations/${conversationId}/messages`;
    await t.test('authentication, expected actor, Origin and input boundaries', async () => {
      for (const [headers, expected] of [
        [{}, 401],
        [{ Cookie: a.headers.Cookie }, 400],
        [b.headers, 200],
        [{ ...a.headers, 'X-Expected-Viewer': outsider.id }, 409],
        [{ ...a.headers, 'X-Expected-Viewer': '' }, 400],
      ] as const) {
        const response = await fetch(`${base}/conversations`, { headers });
        assert.equal(response.status, expected);
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      for (const [changes, status] of [
        [{ Origin: 'https://other.example' }, 403],
        [{ 'X-CSRF-Protection': '' }, 403],
      ] as const) {
        assert.equal(
          (
            await fetch(`${base}/direct`, {
              method: 'POST',
              headers: { ...a.headers, ...changes },
              body: JSON.stringify({ profileId: b.profileId }),
            })
          ).status,
          status,
        );
      }
      assert.equal((await open(a, a.profileId)).status, 400);
      assert.equal((await open(a, b.profileId, { authorId: outsider.id })).status, 400);
      assert.equal((await open(a, 2147483647)).status, 404);
      for (const query of ['cursor=bad', 'cursor=a&cursor=b', 'pageSize=100', 'extra=true']) {
        assert.equal((await fetch(`${historyUrl}?${query}`, { headers: a.headers })).status, 400);
      }
      assert.equal(
        (await fetch(`${base}/conversations/not-a-uuid/messages`, { headers: a.headers })).status,
        400,
      );
    });
    await t.test('unread and undelivered reuse private no-store viewer protections', async () => {
      for (const endpoint of ['unread', 'undelivered']) {
        const response = await fetch(`${base}/${endpoint}`, { headers: a.headers });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(
          await response.json(),
          endpoint === 'unread' ? { count: 0 } : { items: [], nextCursor: null },
        );
        for (const [headers, status] of [
          [{}, 401],
          [{ Cookie: a.headers.Cookie }, 400],
          [{ ...a.headers, 'X-Expected-Viewer': b.id }, 409],
        ] as const) {
          const denied = await fetch(`${base}/${endpoint}`, { headers });
          assert.equal(denied.status, status);
          assert.equal(denied.headers.get('cache-control'), 'no-store');
        }
        assert.equal(
          (await fetch(`${base}/${endpoint}?extra=1`, { headers: a.headers })).status,
          400,
        );
      }
    });
    await t.test('unknown and foreign history have identical private failures', async () => {
      const denied = await fetch(historyUrl, { headers: outsider.headers });
      const missing = await fetch(`${base}/conversations/${randomUUID()}/messages`, {
        headers: outsider.headers,
      });
      assert.equal(denied.status, 404);
      assert.equal(missing.status, 404);
      assert.deepEqual(await denied.json(), await missing.json());
      const deniedDetail = await fetch(`${base}/conversations/${conversationId}`, {
        headers: outsider.headers,
      });
      const missingDetail = await fetch(`${base}/conversations/${randomUUID()}`, {
        headers: outsider.headers,
      });
      assert.equal(deniedDetail.status, 404);
      assert.deepEqual(await deniedDetail.json(), await missingDetail.json());
      const list = await fetch(`${base}/conversations`, { headers: outsider.headers });
      assert.deepEqual(await list.json(), { items: [], nextCursor: null });
    });
    await t.test('history pagination preserves microseconds and tied timestamps', async () => {
      const empty = await fetch(historyUrl, { headers: a.headers });
      assert.deepEqual(await empty.json(), { items: [], nextCursor: null });
      const inserted: string[] = [];
      for (let index = 0; index < 65; index++) {
        const id = randomUUID();
        inserted.push(id);
        await pool!.query(
          'INSERT INTO messages(id,conversation_id,author_id,client_message_id,text,created_at) VALUES($1,$2,$3,$4,$5,$6)',
          [
            id,
            conversationId,
            index % 2 ? a.id : b.id,
            randomUUID(),
            `Text ${index}`,
            `2026-12-01T10:00:00.${index < 33 ? '123456' : '123457'}Z`,
          ],
        );
      }
      const collected: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 3; page++) {
        const response: Response = await fetch(
          historyUrl + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''),
          { headers: a.headers },
        );
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.equal(result.items.length, page === 2 ? 5 : 30);
        for (const message of result.items) {
          assert.deepEqual(Object.keys(message).sort(), [
            'attachments',
            'author',
            'authorProfileId',
            'clientMessageId',
            'conversationId',
            'createdAt',
            'deletedAt',
            'deliveredAt',
            'editedAt',
            'forwardedFrom',
            'id',
            'isPinned',
            'myReaction',
            'myReadAt',
            'reactions',
            'readAt',
            'readCount',
            'replyTo',
            'text',
            'version',
          ]);
          assert.ok([a.profileId, b.profileId].includes(message.authorProfileId));
          collected.push(message.id);
        }
        cursor = result.nextCursor;
      }
      assert.equal(cursor, null);
      assert.equal(new Set(collected).size, 65);
      assert.deepEqual(collected, [
        ...inserted.slice(33).sort().reverse(),
        ...inserted.slice(0, 33).sort().reverse(),
      ]);
      assert.deepEqual([...collected].sort(), inserted.sort());
      const list = await fetch(`${base}/conversations`, { headers: a.headers });
      const result = await list.json();
      assert.equal(result.items[0].lastMessage.text.startsWith('Text '), true);
      assert.deepEqual(Object.keys(result.items[0].lastMessage).sort(), [
        'attachmentKind',
        'createdAt',
        'deletedAt',
        'id',
        'isOwn',
        'text',
      ]);
    });
    await t.test(
      'list pagination gives 20 then remaining conversations without N+1 shape leaks',
      async () => {
        for (let index = 0; index < 23; index++) {
          const peer = await actor(100 + index);
          const pair = [a.id, peer.id].sort();
          await pool!.query(
            `WITH root AS (INSERT INTO conversations(kind,created_at) VALUES('direct',$3) RETURNING id,created_at), pair AS (INSERT INTO direct_conversations(id,first_account_id,second_account_id,created_at) SELECT id,$1,$2,created_at FROM root RETURNING id) INSERT INTO conversation_members(conversation_id,account_id) SELECT id,unnest(ARRAY[$1::uuid,$2::uuid]) FROM pair`,
            [...pair, '2026-11-01T00:00:00.123456Z'],
          );
        }
        const first = await (await fetch(`${base}/conversations`, { headers: a.headers })).json();
        assert.equal(first.items.length, 20);
        assert.ok(first.nextCursor);
        const next = await (
          await fetch(`${base}/conversations?cursor=${encodeURIComponent(first.nextCursor)}`, {
            headers: a.headers,
          })
        ).json();
        assert.equal(next.items.length, 4);
        assert.equal(next.nextCursor, null);
        assert.equal(new Set([...first.items, ...next.items].map((x) => x.id)).size, 24);
        assert.equal(
          (
            await fetch(`${historyUrl}?cursor=${encodeURIComponent(first.nextCursor)}`, {
              headers: a.headers,
            })
          ).status,
          400,
        );
      },
    );
    const send = (sender: typeof a, body: unknown, id = conversationId, headers = sender.headers) =>
      fetch(`${base}/conversations/${id}/messages`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    const attempt = randomUUID();
    const originalText = '  Hello\nworld 😀  ';
    await t.test(
      'HTTP retry and parallel retries return the same canonical public message',
      async () => {
        const body = { clientMessageId: attempt, text: originalText };
        // The first successful HTTP response can be lost before the browser records it.
        const initial = await send(a, body);
        assert.equal(initial.status, 200);
        assert.equal(initial.headers.get('cache-control'), 'no-store');
        const original = await initial.json();
        const retries = await Promise.all([send(a, body), send(a, body)]);
        for (const response of retries) {
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), original);
        }
        assert.deepEqual(Object.keys(original).sort(), [
            'attachments',
            'author',
            'authorProfileId',
            'clientMessageId',
            'conversationId',
            'createdAt',
            'deletedAt',
            'deliveredAt',
            'editedAt',
            'forwardedFrom',
            'id',
            'isPinned',
            'myReaction',
            'myReadAt',
            'reactions',
            'readAt',
            'readCount',
            'replyTo',
            'text',
            'version',
          ]);
        assert.equal(original.authorProfileId, a.profileId);
        assert.equal(original.text, originalText);
        const history = await (await fetch(historyUrl, { headers: b.headers })).json();
        assert.deepEqual(
          history.items.find((message: { id: string }) => message.id === original.id),
          original,
        );
        const { rows } = await pool!.query(
          'SELECT count(*)::int AS count FROM messages WHERE author_id=$1 AND client_message_id=$2',
          [a.id, attempt],
        );
        assert.equal(rows[0].count, 1);
      },
    );
    await t.test('send validates text, Unicode and all request fields before writing', async () => {
      const invalid = [
        null,
        [],
        {},
        { text: 'Missing ID' },
        { clientMessageId: 'not-uuid', text: 'Hi' },
        { clientMessageId: randomUUID(), text: 42 },
        ...['', ' \n\t', '\0', '\uD800', '\uDC00', '😀'.repeat(10_001)].map((text) => ({
          clientMessageId: randomUUID(),
          text,
        })),
        { clientMessageId: randomUUID(), text: 'Spoof', authorId: outsider.id },
        { clientMessageId: randomUUID(), text: 'Spoof', createdAt: '2000-01-01T00:00:00Z' },
      ];
      const before = await pool!.query('SELECT count(*)::int AS count FROM messages');
      for (const body of invalid) assert.equal((await send(a, body)).status, 400);
      const after = await pool!.query('SELECT count(*)::int AS count FROM messages');
      assert.deepEqual(after.rows, before.rows);
      const boundary = await send(a, { clientMessageId: randomUUID(), text: '😀'.repeat(10_000) });
      assert.equal(boundary.status, 200);
      assert.equal(Array.from((await boundary.json()).text).length, 10_000);
    });
    await t.test(
      'same attempt conflicts across content or conversations, and is scoped to the author',
      async () => {
        const changed = await send(a, { clientMessageId: attempt, text: 'Changed' });
        assert.equal(changed.status, 409);
        assert.equal((await changed.json()).error.code, 'MESSAGE_ATTEMPT_CONFLICT');
        const other = await (await open(a, outsider.profileId)).json();
        assert.equal(
          (await send(a, { clientMessageId: attempt, text: originalText }, other.id)).status,
          409,
        );
        const reply = await send(b, { clientMessageId: attempt, text: 'Different author' });
        assert.equal(reply.status, 200);
        assert.equal((await reply.json()).authorProfileId, b.profileId);
      },
    );
    await t.test(
      'send enforces session, expected actor, Origin, CSRF and participant access',
      async () => {
        const body = { clientMessageId: randomUUID(), text: 'Not allowed' };
        const denied = await send(outsider, body);
        const missing = await send(outsider, body, randomUUID());
        assert.equal(denied.status, 404);
        assert.equal(missing.status, 404);
        assert.deepEqual(await denied.json(), await missing.json());
        for (const [changes, status] of [
          [{ Cookie: '' }, 401],
          [{ 'X-Expected-Viewer': outsider.id }, 409],
          [{ 'X-Expected-Viewer': '' }, 400],
          [{ Origin: 'https://other.example' }, 403],
          [{ 'X-CSRF-Protection': '' }, 403],
        ] as const) {
          const response = await send(a, body, conversationId, { ...a.headers, ...changes });
          assert.equal(response.status, status);
          assert.equal(response.headers.get('cache-control'), 'no-store');
        }
      },
    );
    await t.test('send rate limit is independent of another authenticated sender', async () => {
      const limited = await actor(300);
      const dialog = await (await open(limited)).json();
      for (let index = 0; index < 30; index++)
        assert.equal(
          (await send(limited, { clientMessageId: randomUUID(), text: 'Rate test' }, dialog.id))
            .status,
          200,
        );
      const response = await send(
        limited,
        { clientMessageId: randomUUID(), text: 'Over limit' },
        dialog.id,
      );
      assert.equal(response.status, 429);
      assert.equal((await response.json()).error.code, 'RATE_LIMITED');
      assert.equal(
        (await send(b, { clientMessageId: randomUUID(), text: 'Independent sender' })).status,
        200,
      );
      const { rows } = await pool!.query(
        'SELECT count(*)::int AS count FROM messages WHERE author_id=$1',
        [limited.id],
      );
      assert.equal(rows[0].count, 30);
    });
    await t.test('direct creation is rate limited by session actor', async () => {
      const limited = await actor(200);
      for (let index = 0; index < 10; index++) assert.equal((await open(limited)).status, 200);
      const response = await open(limited);
      assert.equal(response.status, 429);
      assert.equal((await response.json()).error.code, 'RATE_LIMITED');
      assert.equal((await open(b, a.profileId)).status, 200);
    });
    await t.test('unavailable profiles and revoked sessions cannot start new dialogs', async () => {
      await pool!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [outsider.id]);
      assert.equal((await open(a, outsider.profileId)).status, 404);
      await pool!.query('UPDATE accounts SET blocked_at=null,email_verified_at=null WHERE id=$1', [
        outsider.id,
      ]);
      assert.equal((await open(a, outsider.profileId)).status, 404);
      await pool!.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1', [a.id]);
      assert.equal((await fetch(historyUrl, { headers: a.headers })).status, 401);
      assert.equal((await send(a, { clientMessageId: randomUUID(), text: 'Revoked' })).status, 401);
    });
  } finally {
    await app?.close();
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
