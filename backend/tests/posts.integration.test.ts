import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import sharp from 'sharp';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { PostImageStorage } from '../src/modules/posts/post-image-storage';
import { PostImageCleanup } from '../src/modules/posts/post-image-cleanup';
import type { PublicPost } from '../src/modules/posts/posts.service';
import { DatabaseService } from '../src/infrastructure/database/database.service';

const origin = 'http://localhost:3000';

test('posts API: atomic creation, public reads, image retention and cursor feeds', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to isolated PostgreSQL');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `posts_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'post-api-'));
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: databaseUrl.toString(), max: 3 });
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Post${index}@example.test`],
      );
      const {
        rows: [profile],
      } = await data!.query(
        'INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id',
        [account.id, `Post${index}`],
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
    const owner = await actor(1);
    const stranger = await actor(2);
    app = await createApp({
      ...readConfig({ DATABASE_URL: databaseUrl.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/posts`;
    const storage = app.get(PostImageStorage);
    const inputPath = join(directory, 'fixture.png');
    await writeFile(
      inputPath,
      await sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } })
        .png()
        .toBuffer(),
    );
    async function photo(accountId = owner.id) {
      const saved = await storage.save(inputPath);
      await data!.query(
        'INSERT INTO post_image_uploads(id,account_id,mime_type,file_size,width,height) VALUES($1,$2,$3,$4,$5,$6)',
        [saved.id, accountId, saved.mimeType, saved.fileSize, saved.width, saved.height],
      );
      return saved.id;
    }
    const body = (ids: string[]) => ({
      description: ' Тестовая публикация ',
      location: ' Минск ',
      childrenMetadata: ids.map((uploadId) => ({ uploadId })),
    });
    const headers = {
      Cookie: owner.cookie,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    };
    const publish = (payload: unknown, supplied = headers) =>
      fetch(base, {
        method: 'POST',
        headers: supplied,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });
    const count = async () =>
      (await data!.query('SELECT count(*)::int AS count FROM posts')).rows[0].count as number;
    let first: PublicPost;

    await t.test(
      'creation requires a session, CSRF, bounded fields and distinct upload IDs',
      async () => {
        const id = await photo();
        assert.equal((await publish(body([id]), { ...headers, Cookie: '' })).status, 401);
        assert.equal(
          (await publish(body([id]), { ...headers, Origin: 'https://attacker.test' })).status,
          403,
        );
        assert.equal(
          (await publish(body([id]), { ...headers, 'Content-Type': 'text/plain' })).status,
          415,
        );
        for (const payload of [
          null,
          { ...body([id]), ownerId: stranger.id },
          { ...body([id]), description: ' ' },
          { ...body([id]), description: 'x'.repeat(501) },
          body([]),
          body(Array<string>(11).fill(id)),
          body([id, id]),
          body(['bad-id']),
          { ...body([id]), location: {} },
          { ...body([id]), description: 'bad\0text' },
          { ...body([id]), location: '\ud800' },
        ])
          assert.equal((await publish(payload)).status, 400);
        assert.equal(await count(), 0);
      },
    );

    await t.test(
      'one unavailable photo rejects the whole batch and retains valid draft metadata',
      async () => {
        const valid = await photo();
        const foreign = await photo(stranger.id);
        const expired = await photo();
        const missing = await photo();
        await data!.query(
          "UPDATE post_image_uploads SET created_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE id=$1",
          [expired],
        );
        await storage.remove(missing);
        for (const invalid of [foreign, expired, missing, randomUUID()]) {
          const response = await publish(body([valid, invalid]));
          assert.equal(response.status, 400);
          assert.equal((await response.json()).error.code, 'IMAGE_UNAVAILABLE');
        }
        assert.equal(await count(), 0);
        assert.equal((await data!.query('SELECT upload_id FROM post_images')).rowCount, 0);
        assert.ok(
          (await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [valid]))
            .rows[0].expires_at,
        );
      },
    );

    await t.test(
      'a simulated database failure rolls back the post, links and expiry change',
      async () => {
        const id = await photo();
        await data!.query(
          "CREATE FUNCTION reject_attachment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test attachment failure'; END; $$",
        );
        await data!.query(
          'CREATE TRIGGER reject_attachment BEFORE UPDATE ON post_image_uploads FOR EACH ROW WHEN (NEW.expires_at IS NULL) EXECUTE FUNCTION reject_attachment()',
        );
        try {
          const response = await publish(body([id]));
          assert.equal(response.status, 500);
          assert.equal((await response.text()).includes('test attachment failure'), false);
          assert.equal(await count(), 0);
          assert.ok(
            (await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [id]))
              .rows[0].expires_at,
          );
        } finally {
          await data!.query('DROP TRIGGER reject_attachment ON post_image_uploads');
        }
      },
    );

    await t.test(
      'creation attaches images in requested order and makes only published content public',
      async () => {
        const ids = [await photo(), await photo()];
        const response = await publish(body(ids.slice().reverse()));
        assert.equal(response.status, 201);
        first = (await response.json()) as PublicPost;
        assert.ok(Number.isInteger(first.id));
        assert.equal(first.ownerId, owner.profileId);
        assert.equal(first.description, 'Тестовая публикация');
        assert.equal(first.location, 'Минск');
        assert.deepEqual(
          first.images.map(({ uploadId }) => uploadId),
          ids.slice().reverse(),
        );
        assert.equal(JSON.stringify(first).includes(owner.id), false);
        assert.equal(JSON.stringify(first).includes('email'), false);
        assert.ok(
          (
            await data!.query(
              'SELECT expires_at FROM post_image_uploads WHERE id=ANY($1::uuid[])',
              [ids],
            )
          ).rows.every((row) => row.expires_at === null),
        );
        const read = await fetch(`${base}/${first.id}`);
        assert.equal(read.status, 200);
        assert.equal(read.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await read.json(), first);
        const replay = await publish(body(ids.slice().reverse()));
        assert.equal(replay.status, 201);
        assert.equal((await replay.json()).id, first.id);
        assert.equal(
          (await publish({ ...body(ids.slice().reverse()), description: 'Changed' })).status,
          400,
        );
        const image = await fetch(`${await app!.getUrl()}${first.images[0].url}`);
        assert.equal(image.status, 200);
        assert.equal(image.headers.get('content-type'), 'image/png');
        assert.equal((await image.arrayBuffer()).byteLength, first.images[0].fileSize);
        await app!.get(PostImageCleanup).processBatch();
        assert.equal((await fetch(`${await app!.getUrl()}${first.images[0].url}`)).status, 200);
        assert.equal((await publish(body(ids))).status, 400);
        assert.equal(await count(), 1);
        assert.equal((await fetch(`${base}/${first.id}/images/${randomUUID()}`)).status, 404);
      },
    );

    await t.test('description updates enforce ownership, validation and PUT CSRF', async () => {
      const update = (payload: unknown, supplied = headers, id = first.id) =>
        fetch(`${base}/${id}`, { method: 'PUT', headers: supplied, body: JSON.stringify(payload) });
      assert.equal(
        (await update({ description: 'Edited' }, { ...headers, Cookie: '' })).status,
        401,
      );
      assert.equal(
        (await update({ description: 'Edited' }, { ...headers, Origin: 'https://attacker.test' }))
          .status,
        403,
      );
      assert.equal(
        (await update({ description: 'Edited' }, { ...headers, 'X-CSRF-Protection': '' })).status,
        403,
      );
      assert.equal(
        (await update({ description: 'Edited' }, { ...headers, Cookie: stranger.cookie })).status,
        404,
      );
      assert.equal((await update({ description: 'Edited' }, headers, 2147483647)).status, 404);
      for (const payload of [
        null,
        {},
        { description: '' },
        { description: ' ' },
        { description: 'x'.repeat(501) },
        { description: 'bad\0text' },
        { description: '\ud800' },
        { description: 'Edited', ownerId: owner.id },
      ])
        assert.equal((await update(payload)).status, 400);
      const response = await update({ description: ' Edited description ' });
      assert.equal(response.status, 204);
      const saved = await (await fetch(`${base}/${first.id}`)).json();
      assert.equal(saved.description, 'Edited description');
      assert.equal(saved.location, first.location);
      assert.equal(saved.createdAt, first.createdAt);
      assert.deepEqual(saved.images, first.images);
      first = saved as PublicPost;
    });

    await t.test('concurrent publication cannot attach one upload twice', async () => {
      const id = await photo();
      const results = await Promise.all([publish(body([id])), publish(body([id]))]);
      assert.deepEqual(
        results.map(({ status }) => status),
        [201, 201],
      );
      const saved = await Promise.all(results.map((response) => response.json()));
      assert.equal(saved[0].id, saved[1].id);
      assert.equal(
        (await data!.query('SELECT upload_id FROM post_images WHERE upload_id=$1', [id])).rowCount,
        1,
      );
    });

    await t.test(
      'cursor feeds preserve order, timestamp precision, bounds and real totals',
      async () => {
        const id = await photo();
        assert.equal((await publish(body([id]))).status, 201);
        const { rows: ordered } = await data!.query('SELECT id FROM posts ORDER BY id');
        // The first two timestamps differ below JS Date precision; the last shares the second timestamp.
        for (const [index, row] of ordered.entries())
          await data!.query('UPDATE posts SET created_at=$1,updated_at=$1 WHERE id=$2', [
            index === 0 ? '2026-01-01 00:00:00.000100+00' : '2026-01-01 00:00:00.000200+00',
            row.id,
          ]);
        const seen: number[] = [];
        let cursor = 0;
        do {
          const response = await fetch(
            `${base}/all/${cursor}?pageSize=1&sortBy=createdAt&sortDirection=desc`,
          );
          assert.equal(response.status, 200);
          const page = (await response.json()) as {
            items: PublicPost[];
            nextCursor: number | null;
            totalCount: number;
          };
          assert.equal(page.totalCount, 3);
          seen.push(...page.items.map(({ id }) => id));
          assert.ok(seen.length <= 3, 'Cursor must advance without duplicates');
          cursor = page.nextCursor ?? 0;
        } while (cursor);
        assert.deepEqual(
          seen,
          ordered
            .map(({ id }) => id)
            .slice()
            .reverse(),
        );
        const ascPage = (await (
          await fetch(`${base}/user/${owner.profileId}?pageSize=2&sortDirection=asc`)
        ).json()) as { items: PublicPost[]; nextCursor: number | null };
        assert.deepEqual(
          ascPage.items.map(({ id }) => id),
          ordered.slice(0, 2).map(({ id }) => id),
        );
        const last = (await (
          await fetch(
            `${base}/user/${owner.profileId}/${ascPage.nextCursor}?pageSize=2&sortDirection=asc`,
          )
        ).json()) as { items: PublicPost[] };
        assert.deepEqual(
          last.items.map(({ id }) => id),
          [ordered[2].id],
        );
        assert.deepEqual(
          (await (await fetch(`${base}/user/${stranger.profileId}`)).json()).items,
          [],
        );
        for (const path of [
          '/all/0?pageSize=51',
          '/all/0?sortBy=description',
          '/all/0?pageSize=1x',
          '/all/2147483647',
          '/all/0?endCursorPostId=1',
        ])
          assert.equal((await fetch(base + path)).status, 400);
        assert.equal((await fetch(`${base}/user/2147483647`)).status, 404);
        assert.equal((await fetch(`${base}/2147483647`)).status, 404);
      },
    );

    await t.test(
      'personal feed scopes rows, totals and cursors to the session actor',
      async (personalTest) => {
        const reader = await actor(10);
        const followed = await actor(11);
        const outside = await actor(12);
        const blocked = await actor(13);
        const unverified = await actor(14);
        const empty = await actor(15);
        const authors = [reader, followed, outside, blocked, unverified, empty];
        const page = (cookie = reader.cookie, cursor = 0, query = '') =>
          fetch(`${base}/feed/${cursor}?pageSize=2${query}`, {
            headers: { Cookie: cookie },
          });
        const publishAs = async (author: typeof reader) => {
          const response = await publish(body([await photo(author.id)]), {
            ...headers,
            Cookie: author.cookie,
          });
          assert.equal(response.status, 201);
          return (await response.json()) as PublicPost;
        };
        try {
          const ownFirst = await publishAs(reader);
          const followedFirst = await publishAs(followed);
          const followedLast = await publishAs(followed);
          const ownLast = await publishAs(reader);
          const unrelated = await publishAs(outside);
          await publishAs(blocked);
          await publishAs(unverified);
          await data!.query(
            'INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2),($1,$3),($1,$4)',
            [reader.id, followed.id, blocked.id, unverified.id],
          );
          await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [blocked.id]);
          await data!.query('UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [
            unverified.id,
          ]);
          await data!.query(
            "UPDATE posts SET created_at='2026-01-01 00:00:00.000200+00',updated_at=now() WHERE account_id=ANY($1::uuid[])",
            [[reader.id, followed.id]],
          );
          await data!.query(
            "UPDATE posts SET created_at='2026-01-01 00:00:00.000100+00' WHERE id=$1",
            [ownFirst.id],
          );
          const sessionBefore = await data!.query('SELECT * FROM sessions WHERE account_id=$1', [
            reader.id,
          ]);
          const response = await page();
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
          assert.equal(response.headers.get('set-cookie'), null);
          const firstPage = await response.json();
          assert.deepEqual(Object.keys(firstPage).sort(), [
            'items',
            'nextCursor',
            'pageSize',
            'totalCount',
          ]);
          assert.equal(firstPage.totalCount, 4);
          assert.equal(firstPage.pageSize, 2);
          assert.deepEqual(
            firstPage.items.map((post: PublicPost) => post.id),
            [ownLast.id, followedLast.id],
          );
          assert.equal(firstPage.nextCursor, followedLast.id);
          const lastPage = await (await page(reader.cookie, firstPage.nextCursor)).json();
          assert.deepEqual(
            lastPage.items.map((post: PublicPost) => post.id),
            [followedFirst.id, ownFirst.id],
          );
          assert.equal(lastPage.totalCount, 4);
          assert.equal(lastPage.nextCursor, null);
          assert.equal(firstPage.items[0].isFollowing, false);
          assert.equal(firstPage.items[1].isFollowing, true);
          assert.deepEqual(firstPage.items[1].images, followedLast.images);
          assert.deepEqual(Object.keys(firstPage.items[1]).sort(), [
            'avatarOwner',
            'commentsCount',
            'createdAt',
            'description',
            'id',
            'images',
            'isFollowing',
            'isLiked',
            'isSaved',
            'likesAvatars',
            'likesCount',
            'likesUserName',
            'location',
            'ownerId',
            'updatedAt',
            'userName',
          ]);
          assert.equal(
            authors.some((author) => JSON.stringify(firstPage).includes(author.id)),
            false,
          );
          assert.deepEqual(
            (await data!.query('SELECT * FROM sessions WHERE account_id=$1', [reader.id])).rows,
            sessionBefore.rows,
          );

          // A viewer with no outgoing follows sees only their own posts, or a genuine empty page.
          const otherPage = await (await page(outside.cookie)).json();
          assert.deepEqual(
            otherPage.items.map((post: PublicPost) => post.id),
            [unrelated.id],
          );
          assert.equal(otherPage.totalCount, 1);
          const emptyPage = await (await page(empty.cookie)).json();
          assert.deepEqual(emptyPage, { items: [], totalCount: 0, pageSize: 2, nextCursor: null });
          assert.equal((await page('')).status, 401);
          assert.equal((await page('session=invalid')).status, 401);
          assert.equal((await page(blocked.cookie)).status, 401);
          assert.equal((await page(unverified.cookie)).status, 401);
          await personalTest.test(
            'expected viewer is a precondition, never the source of authorization',
            async () => {
              for (const endpoint of ['feed', 'all']) {
                for (const expected of [outside.id, 'guest']) {
                  const response = await fetch(`${base}/${endpoint}/0`, {
                    headers: { Cookie: reader.cookie, 'X-Expected-Viewer': expected },
                  });
                  assert.equal(response.status, 409);
                  assert.equal((await response.json()).error.code, 'VIEWER_CHANGED');
                }
                assert.equal(
                  (
                    await fetch(`${base}/${endpoint}/0`, {
                      headers: { Cookie: reader.cookie, 'X-Expected-Viewer': reader.id },
                    })
                  ).status,
                  200,
                );
              }
              assert.equal(
                (
                  await fetch(`${base}/all/0`, {
                    headers: { 'X-Expected-Viewer': 'guest' },
                  })
                ).status,
                200,
              );
            },
          );
          for (const query of ['&pageSize=51', '&sortBy=description', '&endCursorPostId=1'])
            assert.equal((await page(reader.cookie, 0, query)).status, 400);

          await personalTest.test(
            'personal feed rejects ascending order without changing public sorting',
            async () => {
              assert.equal((await page(reader.cookie, 0, '&sortDirection=asc')).status, 400);
              assert.equal((await fetch(`${base}/all/0?sortDirection=asc`)).status, 200);
            },
          );

          // Another author's valid public post is still not a cursor into this viewer's feed.
          for (const cursor of [unrelated.id, 2147483647]) {
            const invalid = await page(reader.cookie, cursor);
            assert.equal(invalid.status, 400);
            assert.equal((await invalid.json()).error.code, 'INVALID_CURSOR');
          }
          await data!.query('DELETE FROM user_follows WHERE follower_id=$1 AND followed_id=$2', [
            reader.id,
            followed.id,
          ]);
          const afterUnfollow = await (await page()).json();
          assert.equal(afterUnfollow.totalCount, 2);
          assert.deepEqual(
            afterUnfollow.items.map((post: PublicPost) => post.id),
            [ownLast.id, ownFirst.id],
          );
          const oldCursor = await page(reader.cookie, followedLast.id);
          assert.equal(oldCursor.status, 400);
          assert.equal((await oldCursor.json()).error.code, 'INVALID_CURSOR');
          assert.equal((await fetch(`${base}/${followedLast.id}`)).status, 200);
          await personalTest.test(
            'deleting the cursor during the page query never reports a false end',
            async () => {
              const pool = app!.get(DatabaseService).pool;
              const originalQuery = pool.query;
              let deleted = false;
              // Keep the real queries; inject a committed deletion just before the boundary SELECT.
              const hook = t.mock.method(pool, 'query', async (...args: unknown[]) => {
                const config = args[0] as { text?: string };
                if (
                  !deleted &&
                  config.text?.includes('(SELECT "posts"."created_at", "posts"."id"')
                ) {
                  deleted = true;
                  await data!.query('DELETE FROM post_images WHERE post_id=$1', [ownLast.id]);
                  await data!.query('DELETE FROM posts WHERE id=$1', [ownLast.id]);
                }
                return Reflect.apply(originalQuery, pool, args);
              });
              try {
                const deletedCursor = await page(reader.cookie, ownLast.id);
                assert.equal(deleted, true, 'Deletion must happen during the page query');
                assert.equal(deletedCursor.status, 400);
                assert.equal((await deletedCursor.json()).error.code, 'INVALID_CURSOR');
              } finally {
                hook.mock.restore();
              }
            },
          );
        } finally {
          await data!.query(
            'DELETE FROM post_images WHERE post_id IN (SELECT id FROM posts WHERE account_id=ANY($1::uuid[]))',
            [authors.map((author) => author.id)],
          );
          await data!.query('DELETE FROM posts WHERE account_id=ANY($1::uuid[])', [
            authors.map((author) => author.id),
          ]);
        }
      },
    );

    await t.test('deletion rolls back on DB failure and retries failed file cleanup', async () => {
      const id = await photo();
      const post = (await (await publish(body([id]))).json()) as PublicPost;
      const remove = (supplied = headers) =>
        fetch(`${base}/${post.id}`, { method: 'DELETE', headers: supplied });
      assert.equal((await remove({ ...headers, Cookie: stranger.cookie })).status, 404);
      assert.equal((await remove({ ...headers, Cookie: '' })).status, 401);
      assert.equal((await remove({ ...headers, Origin: 'https://attacker.test' })).status, 403);
      assert.equal((await remove({ ...headers, 'X-CSRF-Protection': '' })).status, 403);
      await data!.query(
        "CREATE FUNCTION reject_post_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test delete failure'; END; $$",
      );
      await data!.query(
        'CREATE TRIGGER reject_post_delete BEFORE DELETE ON posts FOR EACH ROW EXECUTE FUNCTION reject_post_delete()',
      );
      try {
        assert.equal((await remove()).status, 500);
        assert.equal((await fetch(`${base}/${post.id}`)).status, 200);
        assert.equal(
          (await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [id])).rows[0]
            .expires_at,
          null,
        );
      } finally {
        await data!.query('DROP TRIGGER reject_post_delete ON posts');
      }
      const originalRemove = storage.remove.bind(storage);
      storage.remove = async (uploadId) => {
        if (uploadId === id) throw new Error('test unlink failure');
        return originalRemove(uploadId);
      };
      try {
        assert.equal((await remove()).status, 204);
        assert.equal((await fetch(`${base}/${post.id}`)).status, 404);
        assert.equal((await fetch(`${await app!.getUrl()}${post.images[0].url}`)).status, 404);
        assert.equal(
          (await data!.query('SELECT upload_id FROM post_images WHERE post_id=$1', [post.id]))
            .rowCount,
          0,
        );
        assert.ok(
          (
            await data!.query(
              'SELECT expires_at <= clock_timestamp() AS expired FROM post_image_uploads WHERE id=$1',
              [id],
            )
          ).rows[0].expired,
        );
        const draft = await fetch(`${base}/image/draft`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ uploadIds: [id] }),
        });
        assert.deepEqual((await draft.json()).images, []);
        assert.equal((await publish(body([id]))).status, 400);
        assert.equal((await remove()).status, 404);
      } finally {
        storage.remove = originalRemove;
      }
      await app!.get(PostImageCleanup).processBatch();
      assert.equal(
        (await data!.query('SELECT id FROM post_image_uploads WHERE id=$1', [id])).rowCount,
        0,
      );
      await assert.rejects(storage.open(id), { code: 'ENOENT' });
    });

    await t.test(
      'concurrent deletion, editing and publication retry keep links consistent',
      async () => {
        const id = await photo();
        const post = (await (await publish(body([id]))).json()) as PublicPost;
        const results = await Promise.all([
          fetch(`${base}/${post.id}`, { method: 'DELETE', headers }),
          fetch(`${base}/${post.id}`, { method: 'DELETE', headers }),
          fetch(`${base}/${post.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ description: 'Concurrent edit' }),
          }),
          publish(body([id])),
        ]);
        assert.deepEqual(
          results
            .slice(0, 2)
            .map((r) => r.status)
            .sort(),
          [204, 404],
        );
        assert.ok([204, 404].includes(results[2].status));
        // A retry can read the original before deletion or observe it already removed.
        assert.ok([201, 400, 404].includes(results[3].status));
        assert.equal((await fetch(`${base}/${post.id}`)).status, 404);
        assert.equal(
          (await data!.query('SELECT upload_id FROM post_images WHERE upload_id=$1', [id]))
            .rowCount,
          0,
        );
      },
    );

    await t.test(
      'likes require session/CSRF, are idempotent and return viewer-specific state',
      async () => {
        const react = (liked: boolean, supplied = headers) =>
          fetch(`${base}/${first.id}/like`, {
            method: liked ? 'PUT' : 'DELETE',
            headers: supplied,
          });
        assert.equal((await react(true, { ...headers, Cookie: '' })).status, 401);
        assert.equal(
          (await react(true, { ...headers, Origin: 'https://attacker.test' })).status,
          403,
        );
        assert.equal((await react(true, { ...headers, 'X-CSRF-Protection': '' })).status, 403);
        assert.equal((await react(true, { ...headers, 'Content-Type': 'text/plain' })).status, 415);
        const before = (
          await data!.query('SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1', [
            owner.id,
          ])
        ).rows;
        for (let n = 0; n < 2; n++) {
          const response = await react(true);
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), {
            likesCount: 1,
            isLiked: true,
            likesAvatars: [],
            likesUserName: 'Post1',
          });
        }
        const foreign = { ...headers, Cookie: stranger.cookie };
        assert.equal((await react(true, foreign)).status, 200);
        for (const [cookie, liked] of [
          [owner.cookie, true],
          [stranger.cookie, true],
          ['', false],
          ['session=invalid', false],
        ] as const) {
          const response = await fetch(`${base}/${first.id}`, { headers: { Cookie: cookie } });
          const post = await response.json();
          assert.equal(post.likesCount, 2);
          assert.equal(post.likesUserName, 'Post2');
          assert.equal(post.isLiked, liked);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          const page = await (await fetch(`${base}/all/0`, { headers: { Cookie: cookie } })).json();
          assert.equal(page.items.find((item: PublicPost) => item.id === first.id).isLiked, liked);
          const profile = await (
            await fetch(`${base}/user/${owner.profileId}`, { headers: { Cookie: cookie } })
          ).json();
          assert.equal(
            profile.items.find((item: PublicPost) => item.id === first.id).isLiked,
            liked,
          );
        }
        for (let n = 0; n < 2; n++) {
          const response = await react(false);
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), {
            likesCount: 1,
            isLiked: false,
            likesAvatars: [],
            likesUserName: 'Post2',
          });
        }
        assert.deepEqual(
          (
            await data!.query(
              'SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1',
              [owner.id],
            )
          ).rows,
          before,
        );
        assert.equal(
          (await fetch(`${base}/2147483647/like`, { method: 'PUT', headers })).status,
          404,
        );
      },
    );

    await t.test('recent like avatars are bounded and disclose only public file URLs', async () => {
      for (let index = 3; index <= 6; index++) {
        const user = await actor(index);
        const id = await photo(user.id);
        await data!.query('UPDATE profiles SET avatar_upload_id=$1 WHERE account_id=$2', [
          id,
          user.id,
        ]);
        await data!.query('UPDATE post_image_uploads SET expires_at=NULL WHERE id=$1', [id]);
        assert.equal(
          (
            await fetch(`${base}/${first.id}/like`, {
              method: 'PUT',
              headers: { ...headers, Cookie: user.cookie },
            })
          ).status,
          200,
        );
      }
      const response = await (await fetch(`${base}/${first.id}`)).json();
      assert.equal(response.likesCount, 5);
      assert.equal(response.likesAvatars.length, 3);
      assert.ok(
        response.likesAvatars.every((url: string) =>
          url.startsWith('/api/v1/users/profile/avatar/'),
        ),
      );
      assert.equal(response.likesUserName, 'Post6');
      const noAvatar = await actor(7);
      assert.equal(
        (
          await fetch(`${base}/${first.id}/like`, {
            method: 'PUT',
            headers: { ...headers, Cookie: noAvatar.cookie },
          })
        ).status,
        200,
      );
      const named = await (await fetch(`${base}/${first.id}`)).json();
      assert.equal(named.likesUserName, 'Post7');
      assert.deepEqual(named.likesAvatars, response.likesAvatars);
      assert.equal(named.likesCount, 6);
      assert.equal(JSON.stringify(response).includes('email'), false);
      assert.equal(JSON.stringify(response).includes(stranger.id), false);
    });

    await t.test(
      'concurrent likes, unlikes and post deletion preserve uniqueness and cleanup',
      async () => {
        const post = (await (await publish(body([await photo()]))).json()) as PublicPost;
        const react = (method: string) => fetch(`${base}/${post.id}/like`, { method, headers });
        const duplicated = await Promise.all([react('PUT'), react('PUT')]);
        assert.deepEqual(
          duplicated.map((r) => r.status),
          [200, 200],
        );
        assert.equal(
          (await data!.query('SELECT post_id FROM post_likes WHERE post_id=$1', [post.id]))
            .rowCount,
          1,
        );
        const results = await Promise.all([
          react('PUT'),
          react('DELETE'),
          fetch(`${base}/${post.id}`, { method: 'DELETE', headers }),
        ]);
        assert.ok(results.slice(0, 2).every((r) => [200, 404].includes(r.status)));
        assert.equal(results[2].status, 204);
        assert.equal(
          (await data!.query('SELECT post_id FROM post_likes WHERE post_id=$1', [post.id]))
            .rowCount,
          0,
        );
        assert.equal((await react('PUT')).status, 404);
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [owner.id]);
        assert.equal(
          (
            await fetch(`${base}/${first.id}/like`, {
              method: 'PUT',
              headers: { ...headers, Cookie: stranger.cookie },
            })
          ).status,
          404,
        );
        await data!.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [owner.id]);
      },
    );

    await t.test(
      'blocking the author hides post JSON, feed rows and published files from guests',
      async () => {
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [owner.id]);
        assert.equal((await fetch(`${base}/${first.id}`)).status, 404);
        assert.equal((await fetch(`${await app!.getUrl()}${first.images[0].url}`)).status, 404);
        const page = await (await fetch(`${base}/all/0`)).json();
        assert.deepEqual(page.items, []);
        assert.equal(page.totalCount, 0);
        assert.equal((await fetch(`${base}/user/${owner.profileId}`)).status, 404);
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
