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
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';

const origin = 'http://localhost:3000';

test('comments preserve public reading, authenticated creation and atomic SSE notifications', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `comments_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'post-comments-'));
  const closed: Promise<void>[] = [];
  const track = (pool: Pool) =>
    pool.on('connect', (client) =>
      closed.push(new Promise<void>((done) => client.once('end', done))),
    );
  const abort = new AbortController();
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 2 });
    track(data);
    const migrationsFolder = resolve(__dirname, '../../migrations');
    const journal = JSON.parse(
      await readFile(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { idx: number; tag: string }[] };
    const previous = { ...journal, entries: journal.entries.filter((entry) => entry.idx < 12) };
    const previousFolder = join(directory, 'previous');
    await mkdir(join(previousFolder, 'meta'), { recursive: true });
    await writeFile(join(previousFolder, 'meta/_journal.json'), JSON.stringify(previous));
    await Promise.all(
      previous.entries.map((entry) =>
        copyFile(
          join(migrationsFolder, `${entry.tag}.sql`),
          join(previousFolder, `${entry.tag}.sql`),
        ),
      ),
    );
    await migrate(drizzle({ client: data }), { migrationsFolder: previousFolder });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Comment${index}@example.test`],
      );
      const {
        rows: [profile],
      } = await data!.query(
        'INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id',
        [account.id, `Comment${index}`],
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
    const owner = await actor(1),
      a = await actor(2),
      b = await actor(3);
    const {
      rows: [post],
    } = await data.query(
      "INSERT INTO posts(account_id,description) VALUES($1,'Comments post') RETURNING id",
      [owner.id],
    );
    await data.query(
      "INSERT INTO notifications(recipient_id,actor_id,actor_name,post_id,read_at) VALUES($1,$2,'Comment2',$3,now())",
      [owner.id, a.id, post.id],
    );
    await data.query(
      "INSERT INTO notifications(kind,recipient_id,actor_id,actor_name,read_at) VALUES('follow',$1,$2,'Comment3',now())",
      [owner.id, b.id],
    );
    const legacy = (await data.query('SELECT * FROM notifications ORDER BY id')).rows.map(
      (row) => ({ ...row, comment_id: null, source_comment_id: null, message_id: null }),
    );
    const {
      rows: [upgradePost],
    } = await data.query(
      "INSERT INTO posts(account_id,description) VALUES($1,'Upgrade fixture') RETURNING id",
      [owner.id],
    );
    const {
      rows: [upgradeComment],
    } = await data.query(
      "INSERT INTO post_comments(post_id,account_id,request_id,text) VALUES($1,$2,$3,'Legacy 😀') RETURNING id,text,created_at",
      [upgradePost.id, owner.id, randomUUID()],
    );
    await migrate(drizzle({ client: data }), { migrationsFolder });
    const {
      rows: [upgraded],
    } = await data.query(
      'SELECT id,text,created_at,request_hash,deleted_at,root_id,reply_to_id FROM post_comments WHERE id=$1',
      [upgradeComment.id],
    );
    assert.deepEqual(upgraded, {
      ...upgradeComment,
      request_hash: createHash('sha256').update('Legacy 😀').digest('hex'),
      deleted_at: null,
      root_id: null,
      reply_to_id: null,
    });

    assert.deepEqual((await data.query('SELECT * FROM notifications ORDER BY id')).rows, legacy);
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    track(app.get(DatabaseService).pool);
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const base = `${host}/api/v1/posts/${post.id}/comments`;
    const headers = {
      Cookie: a.cookie,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    };
    const send = (
      text: unknown = 'A comment',
      requestId: unknown = randomUUID(),
      supplied = headers,
      id = post.id,
    ) =>
      fetch(`${host}/api/v1/posts/${id}/comments`, {
        method: 'POST',
        headers: supplied,
        body: JSON.stringify({ text, requestId }),
      });
    const page = async (query = '', id = post.id) => {
      const response = await fetch(`${host}/api/v1/posts/${id}/comments${query}`);
      assert.equal(response.status, 200);
      return response.json();
    };
    const notices = async () => {
      const response = await fetch(`${host}/api/v1/notifications`, {
        headers: { Cookie: owner.cookie },
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const sessions = (
      await data.query(
        'SELECT account_id,last_active_at,expires_at FROM sessions ORDER BY account_id',
      )
    ).rows;
    const signals: number[] = [];
    const committed: Promise<boolean>[] = [];
    const events = app.get(NotificationEventsService);
    const subscription = events
      .open(owner.id, async () => {}, abort.signal)
      .subscribe((event) => {
        if (event.type !== 'changed') return;
        const id = (event.data as { notificationId: number }).notificationId;
        signals.push(id);
        committed.push(
          data!
            .query("SELECT id FROM notifications WHERE id=$1 AND kind='post-comment'", [id])
            .then((r) => r.rowCount === 1),
        );
      });
    let firstId = 0;
    const requestId = randomUUID();

    await t.test('guests read and invalid input/auth/CSRF cannot create', async () => {
      assert.deepEqual((await page()).items, []);
      for (const [supplied, status] of [
        [{ ...headers, Cookie: '' }, 401],
        [{ ...headers, Origin: 'https://other.test' }, 403],
        [{ ...headers, 'X-CSRF-Protection': '' }, 403],
        [{ ...headers, 'Content-Type': 'text/plain' }, 415],
      ] as const)
        assert.equal((await send('text', randomUUID(), supplied)).status, status);
      for (const text of ['', ' \n ', 'x'.repeat(2001), '\0', '\ud800'])
        assert.equal((await send(text)).status, 400);
      assert.equal((await send('text', 'bad')).status, 400);
      const forged = await fetch(base, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: 'text', requestId: randomUUID(), accountId: owner.id }),
      });
      assert.equal(forged.status, 400);
      for (const query of [
        '?pageSize=0',
        '?pageSize=51',
        '?pageSize=2&pageSize=3',
        '?cursor=0',
        '?cursor=bad',
        '?unknown=1',
      ])
        assert.equal((await fetch(base + query)).status, 400);
      assert.equal((await fetch(`${host}/api/v1/posts/2147483647/comments`)).status, 404);
      assert.equal((await page()).commentsCount, 0);
    });

    await t.test(
      'a comment commits before real SSE, REST history and safe public DTO',
      async () => {
        const stream = await fetch(`${host}/api/v1/notifications/stream`, {
          headers: { Cookie: owner.cookie },
          signal: abort.signal,
        });
        assert.equal(stream.status, 200);
        const reader = stream.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        async function frame() {
          const timeout = setTimeout(() => abort.abort(), 5000);
          try {
            while (true) {
              const split = buffer.indexOf('\n\n');
              if (split >= 0) {
                const value = buffer.slice(0, split);
                buffer = buffer.slice(split + 2);
                return value;
              }
              const chunk = await reader.read();
              assert.equal(chunk.done, false);
              buffer += decoder.decode(chunk.value, { stream: true }).replaceAll('\r', '');
            }
          } finally {
            clearTimeout(timeout);
          }
        }
        assert.ok((await frame()).includes('event: ready'));
        const response = await send('  <b>Hello</b> 😀  ', requestId);
        assert.equal(response.status, 201);
        assert.equal(response.headers.get('set-cookie'), null);
        const body = await response.json();
        firstId = body.comment.id;
        assert.equal(body.comment.text, '<b>Hello</b> 😀');
        assert.equal(body.comment.ownerId, a.profileId);
        assert.equal(body.comment.userName, 'Comment2');
        assert.equal(body.commentsCount, 1);
        const changed = await frame();
        assert.ok(changed.includes('event: changed'));
        const history = await notices();
        const notice = history.items.find((item: { kind: string }) => item.kind === 'post-comment');
        assert.equal(
          (
            await data!.query('SELECT source_comment_id FROM notifications WHERE id=$1', [
              notice.id,
            ])
          ).rows[0].source_comment_id,
          firstId,
        );
        assert.deepEqual(notice.target, { postId: post.id, commentId: firstId });
        assert.equal(notice.actorName, 'Comment2');
        assert.equal(notice.isRead, false);
        assert.ok(changed.includes(`"notificationId":${notice.id}`));
        assert.deepEqual(signals, [notice.id]);
        assert.ok((await Promise.all(committed)).every(Boolean));
        const read = await page();
        assert.equal(read.items[0].id, firstId);
        assert.equal(read.commentsCount, 1);
        for (const value of [a.id, owner.id, requestId, 'example.test', 'token'])
          assert.equal(JSON.stringify(read).includes(value), false);
        const privateHistory = await fetch(`${host}/api/v1/notifications`, {
          headers: { Cookie: b.cookie },
        });
        assert.equal((await privateHistory.json()).totalCount, 0);
        await reader.cancel();
        subscription.unsubscribe();
      },
    );

    await t.test(
      'retry and concurrent duplicate requests preserve one comment/notification; payload keys are bound',
      async () => {
        const retry = await send('<b>Hello</b> 😀', requestId);
        assert.equal(retry.status, 201);
        assert.equal((await retry.json()).comment.id, firstId);
        assert.equal((await send('Changed text', requestId)).status, 409);
        const concurrentId = randomUUID();
        const replies = await Promise.all(
          Array.from({ length: 5 }, () => send('Concurrent', concurrentId)),
        );
        assert.ok(replies.every((r) => r.status === 201));
        const values = await Promise.all(replies.map((r) => r.json()));
        assert.equal(new Set(values.map((r) => r.comment.id)).size, 1);
        assert.equal((await page()).commentsCount, 2);
        assert.equal(
          (await notices()).items.filter((n: { kind: string }) => n.kind === 'post-comment').length,
          2,
        );
        const {
          rows: [other],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Other') RETURNING id",
          [owner.id],
        );
        assert.equal((await send('Concurrent', concurrentId, headers, other.id)).status, 409);
      },
    );

    await t.test(
      'self comments do not notify and 2000 Unicode code points are accepted',
      async () => {
        assert.equal(
          (await send('😀'.repeat(2000), randomUUID(), { ...headers, Cookie: owner.cookie }))
            .status,
          201,
        );
        assert.equal((await send('😀'.repeat(2001))).status, 400);
        assert.equal(
          (await notices()).items.filter((n: { kind: string }) => n.kind === 'post-comment').length,
          2,
        );
        assert.equal((await page()).commentsCount, 3);
      },
    );

    await t.test(
      'cursor keeps ties/microseconds and visibility matches counts in detail and feeds',
      async () => {
        await data!.query("UPDATE post_comments SET created_at='2026-01-01T00:00:00.123456Z'");
        const first = await page('?pageSize=1');
        const second = await page(`?pageSize=1&cursor=${first.nextCursor}`);
        const third = await page(`?pageSize=1&cursor=${second.nextCursor}`);
        assert.equal(new Set([first.items[0].id, second.items[0].id, third.items[0].id]).size, 3);
        assert.equal(third.nextCursor, null);
        assert.equal(third.items[0].id, firstId);
        for (const statement of [
          'UPDATE accounts SET blocked_at=now() WHERE id=$1',
          'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
        ]) {
          try {
            await data!.query(statement, [a.id]);
            assert.equal((await page()).commentsCount, 1);
            assert.equal((await page()).items.length, 1);
            for (const path of [
              `/api/v1/posts/${post.id}`,
              '/api/v1/posts/all/0',
              `/api/v1/posts/user/${owner.profileId}`,
            ]) {
              const response = await fetch(host + path);
              assert.equal(response.status, 200);
              const body = await response.json();
              const row = body.items
                ? body.items.find((item: { id: number }) => item.id === post.id)
                : body;
              assert.equal(row.commentsCount, 1);
            }
          } finally {
            await data!.query(
              'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
              [a.id],
            );
          }
        }
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [owner.id]);
        try {
          assert.equal((await fetch(base)).status, 404);
          assert.equal((await send()).status, 404);
        } finally {
          await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [owner.id]);
        }
      },
    );

    await t.test(
      'comments coexist with preserved like/follow history and legacy like deduplication',
      async () => {
        for (const method of ['PUT', 'DELETE', 'PUT'])
          assert.equal(
            (await fetch(`${host}/api/v1/posts/${post.id}/like`, { method, headers })).status,
            200,
          );
        const stored = await data!.query(
          'SELECT * FROM notifications WHERE id=ANY($1) ORDER BY id',
          [legacy.map((n) => n.id)],
        );
        assert.deepEqual(stored.rows, legacy);
        assert.equal(
          (
            await data!.query(
              "SELECT count(*)::integer AS n FROM notifications WHERE kind='post-like'",
            )
          ).rows[0].n,
          1,
        );
        assert.equal(
          (await notices()).items.filter((n: { kind: string }) => n.kind === 'post-comment').length,
          2,
        );
      },
    );

    await t.test('notification failure rolls back comment and does not emit a signal', async () => {
      const before = (await page()).commentsCount;
      await data!.query(
        "CREATE FUNCTION reject_comment_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private failure'; END $$",
      );
      await data!.query(
        "CREATE TRIGGER reject_comment_notice BEFORE INSERT ON notifications FOR EACH ROW WHEN (NEW.kind='post-comment') EXECUTE FUNCTION reject_comment_notice()",
      );
      const observed: unknown[] = [];
      const stop = events
        .open(owner.id, async () => {}, new AbortController().signal)
        .subscribe((event) => {
          if (event.type === 'changed') observed.push(event.data);
        });
      try {
        const response = await send('Must roll back');
        assert.equal(response.status, 500);
        const body = await response.text();
        for (const value of ['private failure', 'post_comments', a.id])
          assert.equal(body.includes(value), false);
        assert.equal((await page()).commentsCount, before);
        assert.deepEqual(observed, []);
      } finally {
        stop.unsubscribe();
        await data!.query('DROP TRIGGER reject_comment_notice ON notifications');
        await data!.query('DROP FUNCTION reject_comment_notice()');
      }
    });

    await t.test(
      'authors edit, post owners moderate, deleted cursors work and retired request keys cannot revive comments',
      async () => {
        const {
          rows: [target],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Action fixture') RETURNING id",
          [a.id],
        );
        const key = randomUUID();
        const originalText = 'Original 😀';
        const created = await send(originalText, key, { ...headers, Cookie: b.cookie }, target.id);
        assert.equal(created.status, 201);
        const initial = await created.json();
        const id = initial.comment.id;
        const path = `${host}/api/v1/posts/${target.id}/comments/${id}`;
        const change = (method: string, body: unknown, cookie = b.cookie, supplied = headers) =>
          fetch(path, {
            method,
            headers: { ...supplied, Cookie: cookie },
            body: body === undefined ? undefined : JSON.stringify(body),
          });
        const history = (
          await data!.query('SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY id', [a.id])
        ).rows;
        for (const method of ['PUT', 'DELETE']) {
          const body = method === 'PUT' ? { text: 'Changed' } : {};
          assert.equal((await change(method, body, '')).status, 401);
          assert.equal((await change(method, body, owner.cookie)).status, 404);
          assert.equal(
            (await change(method, body, b.cookie, { ...headers, Origin: 'https://other.test' }))
              .status,
            403,
          );
          assert.equal(
            (await change(method, body, b.cookie, { ...headers, 'X-CSRF-Protection': '' })).status,
            403,
          );
          assert.equal(
            (await fetch(`${base}/${id}`, { method, headers, body: JSON.stringify(body) })).status,
            404,
          );
        }
        assert.equal((await change('PUT', { text: 'Owner cannot edit' }, a.cookie)).status, 404);
        for (const statement of [
          'UPDATE accounts SET blocked_at=now() WHERE id=$1',
          'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
        ]) {
          try {
            await data!.query(statement, [b.id]);
            assert.equal((await change('DELETE', {}, a.cookie)).status, 404);
          } finally {
            await data!.query(
              'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
              [b.id],
            );
          }
        }

        for (const text of ['', ' \n ', 'x'.repeat(2001), '\u0000', '\ud800'])
          assert.equal((await change('PUT', { text })).status, 400);
        assert.equal((await change('PUT', { text: 'Changed', accountId: a.id })).status, 400);
        assert.equal((await change('DELETE', { accountId: a.id })).status, 400);
        assert.equal((await change('PUT', { text: '😀'.repeat(2000) })).status, 200);
        const edited = await change('PUT', { text: 'Changed' });
        assert.equal(edited.status, 200);
        assert.equal(edited.headers.get('set-cookie'), null);
        assert.equal(edited.headers.get('cache-control'), 'private, no-store');
        const changed = await edited.json();
        assert.equal(changed.comment.id, id);
        assert.equal(changed.comment.createdAt, initial.comment.createdAt);
        assert.equal(changed.comment.text, 'Changed');
        assert.equal(changed.commentsCount, 1);
        const retry = await send(originalText, key, { ...headers, Cookie: b.cookie }, target.id);
        assert.equal(retry.status, 201);
        const retried = await retry.json();
        assert.equal(retried.comment.id, id);
        assert.equal(retried.comment.text, 'Changed');
        assert.equal(
          (await send('Changed', key, { ...headers, Cookie: b.cookie }, target.id)).status,
          409,
        );
        const older = await send('Older', randomUUID(), headers, target.id);
        assert.equal(older.status, 201);
        const olderId = (await older.json()).comment.id;
        await data!.query(
          "UPDATE post_comments SET created_at=(SELECT created_at-interval '1 second' FROM post_comments WHERE id=$1) WHERE id=$2",
          [id, olderId],
        );
        const first = await page('?pageSize=1', target.id);
        assert.equal(first.nextCursor, id);
        const removed = await change('DELETE', {}, a.cookie);
        assert.equal(removed.status, 200);
        assert.equal((await removed.json()).commentsCount, 1);
        const marker = (
          await data!.query('SELECT text,deleted_at,request_hash FROM post_comments WHERE id=$1', [
            id,
          ])
        ).rows[0];
        assert.equal(marker.text, '');
        assert.ok(marker.deleted_at);
        assert.equal(marker.request_hash, createHash('sha256').update(originalText).digest('hex'));
        const after = await page(`?pageSize=1&cursor=${id}`, target.id);
        assert.deepEqual(
          after.items.map((item: { id: number }) => item.id),
          [olderId],
        );
        assert.equal(
          (await send(originalText, key, { ...headers, Cookie: b.cookie }, target.id)).status,
          409,
        );
        assert.equal((await change('PUT', { text: 'Cannot restore' })).status, 404);
        for (const cookie of [a.cookie, b.cookie]) {
          const again = await change('DELETE', undefined, cookie);
          assert.equal(again.status, 200);
          assert.equal((await again.json()).commentsCount, 1);
        }
        assert.deepEqual(
          (
            await data!.query(
              'SELECT text,deleted_at,request_hash FROM post_comments WHERE id=$1',
              [id],
            )
          ).rows[0],
          marker,
        );
        const last = await fetch(`${host}/api/v1/posts/${target.id}/comments/${olderId}`, {
          method: 'DELETE',
          headers,
        });
        assert.equal(last.status, 200);
        assert.equal((await last.json()).commentsCount, 0);
        assert.deepEqual((await page('', target.id)).items, []);
        assert.deepEqual(
          (
            await data!.query('SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY id', [
              a.id,
            ])
          ).rows,
          history,
        );
        await assert.rejects(
          data!.query('UPDATE post_comments SET deleted_at=NULL WHERE id=$1', [id]),
          { code: '23514' },
        );
        const safe = JSON.stringify(changed);
        for (const value of [a.id, b.id, key, marker.request_hash, 'requestHash'])
          assert.equal(safe.includes(value), false);
      },
    );

    await t.test(
      'replies keep one thread, private anchors, stable cursors and target-bound retries',
      async () => {
        const {
          rows: [threadPost],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Replies') RETURNING id",
          [a.id],
        );
        const threadBase = `${host}/api/v1/posts/${threadPost.id}/comments`;
        const rootResponse = await send(
          'Private root',
          randomUUID(),
          { ...headers, Cookie: b.cookie },
          threadPost.id,
        );
        assert.equal(rootResponse.status, 201);
        const root = (await rootResponse.json()).comment;
        const reply = (target: number, body: unknown, cookie = a.cookie, extra = {}) =>
          fetch(`${threadBase}/${target}/replies`, {
            method: 'POST',
            headers: { ...headers, Cookie: cookie, ...extra },
            body: JSON.stringify(body),
          });
        const key = randomUUID();
        const payload = { text: 'First reply', requestId: key };
        const firstResponse = await reply(root.id, payload);
        assert.equal(firstResponse.status, 201);
        const first = await firstResponse.json();
        assert.equal(first.comment.rootId, root.id);
        assert.equal(first.comment.replyToId, root.id);
        assert.equal(first.comment.replyToName, 'Comment3');
        assert.equal(first.root.repliesCount, 1);
        assert.equal(first.commentsCount, 2);
        const retry = await reply(root.id, payload);
        assert.equal(retry.status, 201);
        assert.equal((await retry.json()).comment.id, first.comment.id);
        const secondResponse = await reply(
          first.comment.id,
          { text: 'Reply to reply', requestId: randomUUID() },
          owner.cookie,
        );
        assert.equal(secondResponse.status, 201);
        const second = await secondResponse.json();
        assert.equal(second.comment.rootId, root.id);
        assert.equal(second.comment.replyToId, first.comment.id);
        assert.equal(second.comment.replyToName, 'Comment2');
        assert.deepEqual(
          (
            await data!.query(
              "SELECT recipient_id FROM notifications WHERE kind='comment-reply' AND comment_id=$1 AND actor_id=$2",
              [first.comment.id, owner.id],
            )
          ).rows,
          [{ recipient_id: a.id }],
        );
        assert.equal(second.root.repliesCount, 2);
        assert.equal((await reply(first.comment.id, payload)).status, 409);
        assert.equal(
          (await reply(firstId, { text: 'Wrong post', requestId: randomUUID() })).status,
          404,
        );
        assert.equal((await reply(root.id, { ...payload, rootId: 1 })).status, 400);
        assert.equal(
          (await reply(root.id, { text: 'x'.repeat(2001), requestId: randomUUID() })).status,
          400,
        );
        assert.equal((await reply(root.id, payload, '')).status, 401);
        assert.equal(
          (await reply(root.id, payload, a.cookie, { 'X-CSRF-Protection': '' })).status,
          403,
        );
        const roots = await page('', threadPost.id);
        assert.equal(roots.items.length, 1);
        assert.equal(roots.items[0].repliesCount, 2);
        assert.equal(roots.commentsCount, 3);
        const latestResponse = await fetch(`${threadBase}/${root.id}/replies?pageSize=1`);
        assert.equal(latestResponse.status, 200);
        const latest = await latestResponse.json();
        assert.equal(latest.items[0].id, second.comment.id);
        assert.equal(latest.nextCursor, second.comment.id);
        assert.equal(
          (await fetch(`${threadBase}/${root.id}/replies?cursor=${root.id}`)).status,
          400,
        );
        assert.equal((await fetch(`${threadBase}/${first.comment.id}/replies`)).status, 404);
        const edit = await fetch(`${threadBase}/${first.comment.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ text: 'Edited reply' }),
        });
        assert.equal(edit.status, 200);
        assert.equal((await edit.json()).comment.rootId, root.id);
        assert.equal((await reply(root.id, payload)).status, 201);
        // A root author has no moderation rights over foreign replies.
        assert.equal(
          (
            await fetch(`${threadBase}/${first.comment.id}`, {
              method: 'DELETE',
              headers: { ...headers, Cookie: b.cookie },
            })
          ).status,
          404,
        );
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [b.id]);
        const hidden = (await page('', threadPost.id)).items[0];
        assert.deepEqual(Object.keys(hidden).sort(), [
          'createdAt',
          'id',
          'repliesCount',
          'unavailable',
        ]);
        assert.equal(
          (await reply(root.id, { text: 'Hidden target', requestId: randomUUID() })).status,
          404,
        );
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [b.id]);
        const removed = await fetch(`${threadBase}/${root.id}`, {
          method: 'DELETE',
          headers: { ...headers, Cookie: b.cookie },
        });
        assert.equal(removed.status, 200);
        assert.equal((await removed.json()).root.unavailable, true);
        assert.equal((await page('', threadPost.id)).commentsCount, 2);
        assert.equal(
          (await reply(root.id, { text: 'Deleted target', requestId: randomUUID() })).status,
          404,
        );
        assert.equal(
          (await reply(first.comment.id, { text: 'Still reachable', requestId: randomUUID() }))
            .status,
          201,
        );
        await fetch(`${threadBase}/${second.comment.id}`, {
          method: 'DELETE',
          headers: { ...headers, Cookie: owner.cookie },
        });
        const older = await fetch(`${threadBase}/${root.id}/replies?cursor=${latest.nextCursor}`);
        assert.equal(older.status, 200);
        assert.equal((await older.json()).items[0].id, first.comment.id);
        await data!.query("UPDATE post_comments SET text='',deleted_at=now() WHERE root_id=$1", [
          root.id,
        ]);
        assert.deepEqual((await page('', threadPost.id)).items, []);
        assert.equal((await page('', threadPost.id)).commentsCount, 0);
      },
    );

    await t.test(
      'reply notifications reach the actual target once, commit before SSE and roll back atomically',
      async () => {
        const {
          rows: [replyPost],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Reply events') RETURNING id",
          [a.id],
        );
        const root = (
          await (
            await send('Root', randomUUID(), { ...headers, Cookie: b.cookie }, replyPost.id)
          ).json()
        ).comment;
        const target = `${host}/api/v1/posts/${replyPost.id}/comments/${root.id}/replies`;
        const streamAbort = new AbortController();
        const deadline = setTimeout(() => streamAbort.abort(), 8000);
        const stream = await fetch(`${host}/api/v1/notifications/stream`, {
          headers: { Cookie: b.cookie },
          signal: streamAbort.signal,
        });
        assert.equal(stream.status, 200);
        const reader = stream.body!.getReader();
        let frames = '';
        const decoder = new TextDecoder();
        const until = async (value: string) => {
          while (!frames.includes(value)) {
            const part = await reader.read();
            assert.equal(part.done, false);
            frames += decoder.decode(part.value, { stream: true });
          }
        };
        const observed: unknown[] = [];
        const stop = events
          .open(b.id, async () => {}, streamAbort.signal)
          .subscribe((event) => {
            if (event.type === 'changed') observed.push(event.data);
          });
        const payload = { text: 'Notified reply', requestId: randomUUID() };
        const submit = (body = payload, cookie = a.cookie) =>
          fetch(target, {
            method: 'POST',
            headers: { ...headers, Cookie: cookie },
            body: JSON.stringify(body),
          });
        try {
          await until('event: ready');
          assert.equal((await submit()).status, 201);
          const history = (
            await data!.query(
              "SELECT * FROM notifications WHERE post_id=$1 AND kind='comment-reply'",
              [replyPost.id],
            )
          ).rows;
          assert.equal(history.length, 1);
          assert.equal(history[0].recipient_id, b.id);
          assert.equal(history[0].comment_id, root.id);
          assert.equal(
            history[0].source_comment_id,
            (
              await data!.query('SELECT id FROM post_comments WHERE request_id=$1', [
                payload.requestId,
              ])
            ).rows[0].id,
          );
          assert.equal(history[0].actor_id, a.id);
          await until(`"notificationId":${history[0].id}`);
          assert.equal(observed.length, 1);
          assert.equal((await submit()).status, 201);
          assert.equal(
            (await submit({ text: 'Self reply', requestId: randomUUID() }, b.cookie)).status,
            201,
          );
          assert.equal(observed.length, 1);
          const inbox = await fetch(`${host}/api/v1/notifications`, {
            headers: { Cookie: b.cookie },
          });
          assert.equal(
            (await inbox.json()).items.find((n: { id: number }) => n.id === history[0].id).message,
            'Comment2 replied to your comment',
          );
          await data!.query(
            "CREATE FUNCTION reject_reply_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private failure'; END $$",
          );
          await data!.query(
            "CREATE TRIGGER reject_reply_notice BEFORE INSERT ON notifications FOR EACH ROW WHEN (NEW.kind='comment-reply') EXECUTE FUNCTION reject_reply_notice()",
          );
          const before = (await page('', replyPost.id)).commentsCount;
          try {
            assert.equal((await submit({ text: 'Rollback', requestId: randomUUID() })).status, 500);
            assert.equal((await page('', replyPost.id)).commentsCount, before);
            assert.equal(observed.length, 1);
          } finally {
            await data!.query('DROP TRIGGER reject_reply_notice ON notifications');
            await data!.query('DROP FUNCTION reject_reply_notice()');
          }
          const reactionUrl = `${host}/api/v1/posts/${replyPost.id}/comments/${root.id}/reaction`;
          const react = (emoji: string, cookie = a.cookie) =>
            fetch(reactionUrl, {
              method: 'PUT',
              headers: { ...headers, Cookie: cookie },
              body: JSON.stringify({ emoji }),
            });
          assert.equal((await react('👍')).status, 200);
          const {
            rows: [reactionNotice],
          } = await data!.query(
            "SELECT * FROM notifications WHERE post_id=$1 AND kind='comment-reaction'",
            [replyPost.id],
          );
          assert.equal(reactionNotice.recipient_id, b.id);
          assert.equal(reactionNotice.actor_id, a.id);
          assert.equal(reactionNotice.comment_id, root.id);
          assert.equal(reactionNotice.source_comment_id, root.id);
          await until(`"notificationId":${reactionNotice.id}`);
          const reactionInbox = await (
            await fetch(`${host}/api/v1/notifications`, { headers: { Cookie: b.cookie } })
          ).json();
          assert.deepEqual(
            reactionInbox.items.find((n: { id: number }) => n.id === reactionNotice.id).target,
            { postId: replyPost.id, commentId: root.id },
          );
          assert.equal(
            (
              await fetch(`${host}/api/v1/notifications/mark-as-read`, {
                method: 'PUT',
                headers: { ...headers, Cookie: b.cookie },
                body: JSON.stringify({ ids: [reactionNotice.id] }),
              })
            ).status,
            204,
          );
          const reactionHistory = (
            await data!.query('SELECT * FROM notifications WHERE id=$1', [reactionNotice.id])
          ).rows[0];
          const signalCount = observed.length;
          for (const emoji of ['👍', '❤️', '😂']) assert.equal((await react(emoji)).status, 200);
          for (let i = 0; i < 2; i++)
            assert.equal((await fetch(reactionUrl, { method: 'DELETE', headers })).status, 200);
          assert.equal((await react('🔥')).status, 200);
          assert.equal((await react('😮', b.cookie)).status, 200);
          assert.equal(observed.length, signalCount);
          assert.deepEqual(
            (
              await data!.query(
                "SELECT * FROM notifications WHERE post_id=$1 AND kind='comment-reaction'",
                [replyPost.id],
              )
            ).rows,
            [reactionHistory],
          );
          await data!.query(
            "CREATE FUNCTION reject_reaction_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private failure'; END $$",
          );
          await data!.query(
            "CREATE TRIGGER reject_reaction_notice BEFORE INSERT ON notifications FOR EACH ROW WHEN (NEW.kind='comment-reaction') EXECUTE FUNCTION reject_reaction_notice()",
          );
          try {
            assert.equal((await react('😢', owner.cookie)).status, 500);
            assert.equal(
              (
                await data!.query(
                  'SELECT * FROM post_comment_reactions WHERE comment_id=$1 AND account_id=$2',
                  [root.id, owner.id],
                )
              ).rowCount,
              0,
            );
            assert.equal(observed.length, signalCount);
          } finally {
            await data!.query('DROP TRIGGER reject_reaction_notice ON notifications');
            await data!.query('DROP FUNCTION reject_reaction_notice()');
          }
          await data!.query('UPDATE notifications SET read_at=now() WHERE id=$1', [history[0].id]);
          const stored = (
            await data!.query('SELECT * FROM notifications WHERE id=$1', [history[0].id])
          ).rows[0];
          await data!.query('DELETE FROM posts WHERE id=$1', [replyPost.id]);
          assert.deepEqual(
            (await data!.query('SELECT * FROM notifications WHERE id=$1', [stored.id])).rows[0],
            { ...stored, post_id: null, comment_id: null, source_comment_id: null },
          );
          assert.deepEqual(
            (await data!.query('SELECT * FROM notifications WHERE id=$1', [reactionNotice.id]))
              .rows[0],
            { ...reactionHistory, post_id: null, comment_id: null, source_comment_id: null },
          );
          assert.equal(
            (
              await data!.query('SELECT * FROM post_comment_reactions WHERE comment_id=$1', [
                root.id,
              ])
            ).rowCount,
            0,
          );
        } finally {
          stop.unsubscribe();
          await reader.cancel();
          streamAbort.abort();
          clearTimeout(deadline);
        }
      },
    );

    await t.test(
      'notification targets are recipient-scoped, tolerate legacy history and hide unavailable posts',
      async () => {
        const history = await notices();
        assert.deepEqual(history.items.find((n: { id: number }) => n.id === legacy[0].id).target, {
          postId: post.id,
          commentId: null,
        });
        assert.equal(history.items.find((n: { kind: string }) => n.kind === 'follow').target, null);
        const {
          rows: [targetPost],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Target privacy') RETURNING id",
          [a.id],
        );
        const {
          rows: [source],
        } = await data!.query(
          "INSERT INTO post_comments(post_id,account_id,text,request_id,request_hash) VALUES($1,$2,'Source',$3,$4) RETURNING id",
          [targetPost.id, b.id, randomUUID(), 'a'.repeat(64)],
        );
        const {
          rows: [notice],
        } = await data!.query(
          "INSERT INTO notifications(kind,actor_id,recipient_id,actor_name,post_id,source_comment_id) VALUES('comment-reply',$1,$2,'Comment3',$3,$4) RETURNING *",
          [b.id, owner.id, targetPost.id, source.id],
        );
        const target = async () =>
          (await notices()).items.find((n: { id: number }) => n.id === notice.id).target;
        assert.deepEqual(await target(), { postId: targetPost.id, commentId: source.id });
        const other = await fetch(`${host}/api/v1/notifications`, {
          headers: { Cookie: a.cookie },
        });
        assert.equal(
          (await other.json()).items.some((n: { id: number }) => n.id === notice.id),
          false,
        );
        for (const statement of ['blocked_at=now()', 'email_verified_at=NULL']) {
          await data!.query(`UPDATE accounts SET ${statement} WHERE id=$1`, [a.id]);
          assert.equal(await target(), null);
          await data!.query(
            'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
            [a.id],
          );
        }
        assert.deepEqual(
          (await data!.query('SELECT * FROM notifications WHERE id=$1', [notice.id])).rows[0],
          notice,
        );
        await data!.query('DELETE FROM posts WHERE id=$1', [targetPost.id]);
        assert.equal(await target(), null);
      },
    );

    await t.test(
      'direct context finds old roots/replies without reading history and strips unavailable targets',
      async () => {
        const {
          rows: [focusPost],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Focus context') RETURNING id",
          [owner.id],
        );
        const insert = async (actor: string, root: number | null, target: number | null) =>
          (
            await data!.query(
              "INSERT INTO post_comments(post_id,account_id,text,request_id,request_hash,root_id,reply_to_id) VALUES($1,$2,'Focus',$3,$4,$5,$6) RETURNING id",
              [focusPost.id, actor, randomUUID(), 'a'.repeat(64), root, target],
            )
          ).rows[0].id as number;
        const root = await insert(b.id, null, null);
        const reply = await insert(a.id, root, root);
        for (let i = 0; i < 21; i++) {
          await insert(b.id, null, null);
          await insert(a.id, root, reply);
        }
        assert.equal(
          (await page('', focusPost.id)).items.some((item: { id: number }) => item.id === root),
          false,
        );
        const address = `${host}/api/v1/posts/${focusPost.id}/comments`;
        const latest = await (await fetch(`${address}/${root}/replies`)).json();
        assert.equal(
          latest.items.some((item: { id: number }) => item.id === reply),
          false,
        );
        const context = async (id = reply) => {
          const response = await fetch(`${address}/${id}/context`);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          return response.json();
        };
        const initial = await context();
        assert.equal(initial.root.id, root);
        assert.equal(initial.comment.id, reply);
        assert.equal(initial.comment.rootId, root);
        assert.equal(initial.commentsCount, 44);
        assert.deepEqual(Object.keys(initial).sort(), ['comment', 'commentsCount', 'root']);
        assert.equal((await context(root)).comment.id, root);
        assert.equal((await context(firstId)).root, null);
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [b.id]);
        assert.equal((await context()).root.unavailable, true);
        assert.equal((await context()).comment.id, reply);
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [b.id]);
        for (const change of ['blocked_at=now()', 'email_verified_at=NULL']) {
          await data!.query(`UPDATE accounts SET ${change} WHERE id=$1`, [a.id]);
          const hidden = await context();
          assert.equal(hidden.comment, null);
          assert.equal(hidden.root.id, root);
          assert.equal(JSON.stringify(hidden).includes('Comment2'), false);
          await data!.query(
            'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
            [a.id],
          );
        }
        await data!.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [root]);
        assert.equal((await context()).root.unavailable, true);
        await data!.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [reply]);
        assert.equal((await context()).comment, null);
        assert.equal((await context()).root.unavailable, true);
        const safe = JSON.stringify(await context());
        for (const value of [a.id, b.id, 'Focus', 'Comment3'])
          assert.equal(safe.includes(value), false);
        await data!.query("UPDATE post_comments SET text='',deleted_at=now() WHERE root_id=$1", [
          root,
        ]);
        const emptyAnchor = await context();
        assert.equal(emptyAnchor.root.unavailable, true);
        assert.equal(emptyAnchor.root.repliesCount, 0);
        assert.equal(emptyAnchor.comment, null);
        assert.equal(
          (await page('', focusPost.id)).items.some((item: { id: number }) => item.id === root),
          false,
        );
        await data!.query('DELETE FROM posts WHERE id=$1', [focusPost.id]);
        assert.equal((await fetch(`${address}/${reply}/context`)).status, 404);
      },
    );

    await t.test(
      'reaction writes are actor-scoped, bounded and idempotent on roots and replies',
      async () => {
        const {
          rows: [reactionPost],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Reaction API') RETURNING id",
          [owner.id],
        );
        const {
          rows: [root],
        } = await data!.query(
          "INSERT INTO post_comments(post_id,account_id,text,request_id,request_hash) VALUES($1,$2,'Root',$3,$4) RETURNING id",
          [reactionPost.id, b.id, randomUUID(), 'a'.repeat(64)],
        );
        const {
          rows: [reply],
        } = await data!.query(
          "INSERT INTO post_comments(post_id,account_id,text,request_id,request_hash,root_id,reply_to_id) VALUES($1,$2,'Reply',$3,$4,$5,$5) RETURNING id",
          [reactionPost.id, a.id, randomUUID(), 'a'.repeat(64), root.id],
        );
        const address = (id = root.id, postId = reactionPost.id) =>
          `${host}/api/v1/posts/${postId}/comments/${id}/reaction`;
        const react = (emoji: unknown, supplied = headers, id = root.id) =>
          fetch(address(id), { method: 'PUT', headers: supplied, body: JSON.stringify({ emoji }) });
        for (const [supplied, status] of [
          [{ ...headers, Cookie: '' }, 401],
          [{ ...headers, Origin: 'https://other.test' }, 403],
          [{ ...headers, 'X-CSRF-Protection': '' }, 403],
        ] as const)
          assert.equal((await react('👍', supplied)).status, status);
        for (const emoji of ['', '❤', '💩', '👍👍', null, 1])
          assert.equal((await react(emoji)).status, 400);
        assert.equal(
          (
            await fetch(address(), {
              method: 'PUT',
              headers,
              body: JSON.stringify({ emoji: '👍', accountId: b.id }),
            })
          ).status,
          400,
        );
        for (const emoji of ['👍', '❤️', '😂', '😮', '😢', '🔥']) {
          const response = await react(emoji);
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), {
            commentId: root.id,
            myReaction: emoji,
            reactions: [{ emoji, count: 1 }],
          });
        }
        assert.equal((await react('🔥')).status, 200);
        assert.equal(
          (await data!.query('SELECT * FROM post_comment_reactions WHERE comment_id=$1', [root.id]))
            .rowCount,
          1,
        );
        const remove = () => fetch(address(), { method: 'DELETE', headers });
        for (let i = 0; i < 2; i++) {
          const response = await remove();
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), {
            commentId: root.id,
            myReaction: null,
            reactions: [],
          });
        }
        assert.equal((await react('❤️', { ...headers, Cookie: b.cookie })).status, 200);
        await react('👍');
        const removed = await (await remove()).json();
        assert.deepEqual(removed, {
          commentId: root.id,
          myReaction: null,
          reactions: [{ emoji: '❤️', count: 1 }],
        });
        const rootPage = async (cookie = '') =>
          (
            await (
              await fetch(`${host}/api/v1/posts/${reactionPost.id}/comments`, {
                headers: { Cookie: cookie },
              })
            ).json()
          ).items[0];
        const guestRoot = await rootPage();
        assert.deepEqual(guestRoot.reactions, [{ emoji: '❤️', count: 1 }]);
        assert.equal(guestRoot.myReaction, null);
        assert.equal((await rootPage(b.cookie)).myReaction, '❤️');
        assert.equal((await rootPage(a.cookie)).myReaction, null);
        assert.deepEqual(Object.keys(guestRoot).sort(), [
          'avatarOwner',
          'createdAt',
          'id',
          'myReaction',
          'ownerId',
          'reactions',
          'repliesCount',
          'replyToId',
          'replyToName',
          'rootId',
          'text',
          'userName',
        ]);
        assert.deepEqual(Object.keys(guestRoot.reactions[0]).sort(), ['count', 'emoji']);

        assert.equal(
          (
            await fetch(address(root.id, post.id), {
              method: 'PUT',
              headers,
              body: JSON.stringify({ emoji: '👍' }),
            })
          ).status,
          404,
        );
        for (const change of ['blocked_at=now()', 'email_verified_at=NULL']) {
          await data!.query(`UPDATE accounts SET ${change} WHERE id=$1`, [b.id]);
          assert.equal((await react('👍')).status, 404);
          await data!.query(
            'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
            [b.id],
          );
        }
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [a.id]);
        assert.equal((await react('👍')).status, 401);
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [a.id]);
        await data!.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [
          root.id,
        ]);
        assert.equal((await react('👍')).status, 404);
        assert.equal((await remove()).status, 404);
        const responses = await Promise.all([
          react('😢', { ...headers, Cookie: b.cookie }, reply.id),
          react('🔥', { ...headers, Cookie: b.cookie }, reply.id),
        ]);
        for (const response of responses) assert.equal(response.status, 200);
        const rows = (
          await data!.query('SELECT emoji FROM post_comment_reactions WHERE comment_id=$1', [
            reply.id,
          ])
        ).rows;
        assert.equal(rows.length, 1);
        assert.ok(['😢', '🔥'].includes(rows[0].emoji));
        await react('🔥', { ...headers, Cookie: b.cookie }, reply.id);
        const readReply = async (suffix: string, cookie = '') =>
          await (
            await fetch(`${host}/api/v1/posts/${reactionPost.id}/comments/${suffix}`, {
              headers: { Cookie: cookie },
            })
          ).json();
        const selected = await readReply(`${reply.id}/context`, b.cookie);
        assert.equal(selected.comment.myReaction, '🔥');
        assert.deepEqual(selected.comment.reactions, [{ emoji: '🔥', count: 1 }]);
        assert.equal('reactions' in selected.root, false);
        assert.equal((await readReply(`${root.id}/replies`, b.cookie)).items[0].myReaction, '🔥');
        assert.equal((await readReply(`${reply.id}/context`)).comment.myReaction, null);
        const changed = await fetch(
          `${host}/api/v1/posts/${reactionPost.id}/comments/${reply.id}`,
          { method: 'PUT', headers, body: JSON.stringify({ text: 'Edited with reaction' }) },
        );
        assert.equal(changed.status, 200);
        assert.deepEqual((await changed.json()).comment.reactions, [{ emoji: '🔥', count: 1 }]);
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [b.id]);
        assert.deepEqual((await readReply(`${root.id}/replies`)).items[0].reactions, []);
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [b.id]);
        const safe = await (await react('🔥', { ...headers, Cookie: b.cookie }, reply.id)).text();
        for (const value of [a.id, b.id, 'accountId', 'requestHash'])
          assert.equal(safe.includes(value), false);
      },
    );

    await t.test(
      'deleting a post cascades comments, preserves notification history and never renews sessions',
      async () => {
        const response = await fetch(`${host}/api/v1/posts/${post.id}`, {
          method: 'DELETE',
          headers: { ...headers, Cookie: owner.cookie },
        });
        assert.equal(response.status, 204);
        assert.equal(
          (
            await data!.query('SELECT count(*)::integer AS n FROM post_comments WHERE post_id=$1', [
              post.id,
            ])
          ).rows[0].n,
          0,
        );
        assert.equal((await fetch(base)).status, 404);
        assert.equal((await send()).status, 404);
        assert.equal(
          (await notices()).items.filter((n: { kind: string }) => n.kind === 'post-comment').length,
          2,
        );
        assert.deepEqual(
          (
            await data!.query(
              'SELECT account_id,last_active_at,expires_at FROM sessions ORDER BY account_id',
            )
          ).rows,
          sessions,
        );
      },
    );
  } finally {
    abort.abort();
    await app?.close();
    await data?.end();
    await Promise.all(closed);
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
