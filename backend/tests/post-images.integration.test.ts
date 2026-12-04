import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import sharp from 'sharp';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { MAX_POST_IMAGE_BYTES } from '../src/modules/posts/post-image-validation';
import type { UploadedPostImage } from '../src/modules/posts/post-images.service';
import { PostImageCleanup } from '../src/modules/posts/post-image-cleanup';
import { PostImageStorage } from '../src/modules/posts/post-image-storage';

const origin = 'http://localhost:3000';

test('post image API: multipart limits, ownership, persistence and failure cleanup', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to isolated PostgreSQL');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `post_images_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'post-image-api-'));
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: databaseUrl.toString(), max: 2 });
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    async function account(index: number) {
      const { rows } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES ($1,now()) RETURNING id',
        [`Photo${index}@example.test`],
      );
      await data!.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        rows[0].id,
        `Photo${index}`,
      ]);
      const secret = randomBytes(32).toString('base64url');
      await data!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        rows[0].id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return { id: rows[0].id as string, cookie: `session=${secret}` };
    }
    const owner = await account(1);
    const stranger = await account(2);
    app = await createApp({
      ...readConfig({ DATABASE_URL: databaseUrl.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/posts/image`;
    const jpeg = await sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer();
    const png = await sharp({
      create: { width: 2, height: 4, channels: 4, background: 'transparent' },
    })
      .png()
      .toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    const mutation = { Cookie: owner.cookie, Origin: origin, 'X-CSRF-Protection': '1' };
    function upload(bytes: Buffer[], headers: Record<string, string> = mutation) {
      const body = new FormData();
      bytes.forEach((value) =>
        body.append('files', new Blob([new Uint8Array(value)]), 'untrusted.svg'),
      );
      return fetch(base, { method: 'POST', headers, body, signal: AbortSignal.timeout(15000) });
    }
    function remove(id: string, cookie = owner.cookie, csrf = true) {
      return fetch(`${base}/${id}`, {
        method: 'DELETE',
        headers: {
          Cookie: cookie,
          Origin: origin,
          'Content-Type': 'application/json',
          ...(csrf ? { 'X-CSRF-Protection': '1' } : {}),
        },
      });
    }
    async function files() {
      return (await readdir(join(directory, 'images'))).sort();
    }
    let images: UploadedPostImage[] = [];

    await t.test(
      'authentication and CSRF reject the request before multipart parsing',
      async () => {
        for (const [headers, expected] of [
          [{ Origin: origin, 'Content-Type': 'multipart/form-data; boundary=broken' }, 401],
          [
            {
              ...mutation,
              Origin: 'https://attacker.test',
              'Content-Type': 'multipart/form-data; boundary=broken',
            },
            403,
          ],
          [
            {
              Cookie: owner.cookie,
              Origin: origin,
              'Content-Type': 'multipart/form-data; boundary=broken',
            },
            403,
          ],
          [{ ...mutation, 'Content-Type': 'multipart/form-data' }, 415],
        ] as const) {
          const response = await fetch(base, {
            method: 'POST',
            headers,
            body: 'invalid multipart',
          });
          assert.equal(response.status, expected);
        }
        assert.deepEqual(await readdir(join(directory, 'incoming')), []);
      },
    );

    await t.test('ten photos retain order and return the existing DTO', async () => {
      const response = await upload([jpeg, png, webp, ...Array<Buffer>(7).fill(png)]);
      assert.equal(response.status, 201);
      images = ((await response.json()) as { images: UploadedPostImage[] }).images;
      assert.equal(images.length, 10);
      assert.equal(new Set(images.map((image) => image.uploadId)).size, 10);
      assert.deepEqual(
        images.slice(0, 2).map(({ width, height }) => ({ width, height })),
        [
          { width: 3, height: 2 },
          { width: 2, height: 4 },
        ],
      );
      for (const image of images) {
        assert.equal(image.url, `/api/v1/posts/image/${image.uploadId}`);
        assert.ok(image.fileSize > 0);
        assert.ok(Number.isFinite(Date.parse(image.createdAt)));
      }
      const stored = await data!.query('SELECT account_id FROM post_image_uploads');
      assert.equal(stored.rowCount, 10);
      assert.ok(stored.rows.every((row) => row.account_id === owner.id));
      assert.equal((await files()).length, 10);
      assert.deepEqual(await readdir(join(directory, 'incoming')), []);
    });

    await t.test(
      'preview requires ownership, disables shared caching and streams actual bytes',
      async () => {
        const image = images[0];
        for (const [cookie, expected] of [
          [undefined, 401],
          [stranger.cookie, 404],
          [owner.cookie, 200],
        ] as const) {
          const response = await fetch(`${base}/${image.uploadId}`, {
            headers: cookie ? { Cookie: cookie } : {},
          });
          assert.equal(response.status, expected);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          if (expected === 200) {
            assert.equal(response.headers.get('content-type'), 'image/jpeg');
            assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
            assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
            assert.equal((await response.arrayBuffer()).byteLength, image.fileSize);
          } else await response.arrayBuffer();
        }
        assert.equal(
          (await fetch(`${base}/not-a-uuid`, { headers: { Cookie: owner.cookie } })).status,
          400,
        );
        const canonical = await fetch(`${base}/${image.uploadId.toUpperCase()}`, {
          headers: { Cookie: owner.cookie },
        });
        assert.equal(canonical.status, 200);
        await canonical.arrayBuffer();
      },
    );

    await t.test(
      'invalid batch, excess count and parser byte limit leave no partial files',
      async () => {
        const before = await files();
        assert.equal((await upload([jpeg, Buffer.from('not an image')])).status, 400);
        assert.equal((await upload([])).status, 400);
        assert.equal((await upload(Array<Buffer>(11).fill(png))).status, 400);
        assert.equal((await upload([Buffer.alloc(MAX_POST_IMAGE_BYTES + 1)])).status, 413);
        assert.deepEqual(await files(), before);
        assert.deepEqual(await readdir(join(directory, 'incoming')), []);
        assert.deepEqual(await readdir(join(directory, 'tmp')), []);
        assert.equal(
          (await data!.query('SELECT count(*)::int AS count FROM post_image_uploads')).rows[0]
            .count,
          10,
        );
      },
    );

    await t.test('database failure removes normalized and incoming files', async () => {
      const before = await files();
      await data!.query(`CREATE FUNCTION reject_photo() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test insert failure'; END; $$`);
      await data!.query(
        'CREATE TRIGGER reject_photo BEFORE INSERT ON post_image_uploads FOR EACH ROW EXECUTE FUNCTION reject_photo()',
      );
      try {
        assert.equal((await upload([jpeg])).status, 500);
        assert.deepEqual(await files(), before);
        assert.deepEqual(await readdir(join(directory, 'incoming')), []);
      } finally {
        await data!.query('DROP TRIGGER reject_photo ON post_image_uploads');
      }
    });

    await t.test('delete checks CSRF and owner; expired images cannot be read', async () => {
      const id = images[0].uploadId;
      assert.equal((await remove(id, stranger.cookie)).status, 404);
      assert.equal((await remove(id, owner.cookie, false)).status, 403);
      assert.equal((await remove(id)).status, 204);
      assert.equal(
        (await fetch(`${base}/${id}`, { headers: { Cookie: owner.cookie } })).status,
        404,
      );
      assert.equal(
        (await data!.query('SELECT id FROM post_image_uploads WHERE id=$1', [id])).rowCount,
        0,
      );
      assert.equal((await files()).includes(id), false);
      const expiredId = images[1].uploadId;
      await data!.query(
        "UPDATE post_image_uploads SET created_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE id=$1",
        [expiredId],
      );
      assert.equal(
        (await fetch(`${base}/${expiredId}`, { headers: { Cookie: owner.cookie } })).status,
        404,
      );
    });
    await t.test(
      'draft reads preserve expiry; saving renews only owned, unexpired files',
      async () => {
        const id = images[2].uploadId;
        await data!.query(
          "UPDATE post_image_uploads SET expires_at=now()+interval '1 day' WHERE id=$1",
          [id],
        );
        const before = (
          await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [id])
        ).rows[0].expires_at;
        const query = `uploadId=${id}&uploadId=${images[1].uploadId}`;
        const response = await fetch(`${base}/draft?${query}`, {
          headers: { Cookie: owner.cookie },
        });
        assert.equal(response.status, 200);
        assert.deepEqual(
          ((await response.json()) as { images: UploadedPostImage[] }).images.map(
            (image) => image.uploadId,
          ),
          [id],
        );
        assert.deepEqual(
          (await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [id])).rows[0]
            .expires_at,
          before,
        );
        const save = (cookie: string, ids: string[], csrf = true) =>
          fetch(`${base}/draft`, {
            method: 'POST',
            headers: {
              Cookie: cookie,
              Origin: origin,
              'Content-Type': 'application/json',
              ...(csrf ? { 'X-CSRF-Protection': '1' } : {}),
            },
            body: JSON.stringify({ uploadIds: ids }),
          });
        assert.equal((await save(owner.cookie, [id], false)).status, 403);
        assert.deepEqual(
          ((await (await save(stranger.cookie, [id])).json()) as { images: unknown[] }).images,
          [],
        );
        const renewed = await save(owner.cookie, [id, images[1].uploadId]);
        assert.equal(renewed.status, 200);
        const result = (await renewed.json()) as {
          images: Array<UploadedPostImage & { expiresAt: string }>;
        };
        assert.deepEqual(
          result.images.map((image) => image.uploadId),
          [id],
        );
        assert.ok(Date.parse(result.images[0].expiresAt) > before.getTime() + 28 * 86400000);
        assert.equal((await save(owner.cookie, ['bad-id'])).status, 400);
        assert.equal((await save(owner.cookie, Array<string>(11).fill(id))).status, 400);
        assert.deepEqual(
          ((await (await save(owner.cookie, [])).json()) as { images: unknown[] }).images,
          [],
        );
      },
    );

    await t.test(
      'cleanup skips locked rows, retains unlink failures and retries without losing metadata',
      async () => {
        const cleaner = app!.get(PostImageCleanup);
        await cleaner.processBatch();
        const id = images[3].uploadId;
        await data!.query(
          "UPDATE post_image_uploads SET created_at=now()-interval '31 days', expires_at=now()-interval '1 day' WHERE id=$1",
          [id],
        );
        const lock = await data!.connect();
        try {
          await lock.query('BEGIN');
          await lock.query('SELECT id FROM post_image_uploads WHERE id=$1 FOR UPDATE', [id]);
          await cleaner.processBatch();
          assert.ok((await files()).includes(id));
        } finally {
          await lock.query('ROLLBACK');
          lock.release();
        }
        const storage = app!.get(PostImageStorage);
        const original = storage.remove.bind(storage);
        storage.remove = async () => {
          throw new Error('injected filesystem failure');
        };
        try {
          await cleaner.processBatch();
          assert.equal(
            (await data!.query('SELECT id FROM post_image_uploads WHERE id=$1', [id])).rowCount,
            1,
          );
        } finally {
          storage.remove = original;
        }
        await cleaner.processBatch();
        assert.equal(
          (await data!.query('SELECT id FROM post_image_uploads WHERE id=$1', [id])).rowCount,
          0,
        );
        assert.equal((await files()).includes(id), false);
        assert.ok((await files()).includes(images[2].uploadId));
      },
    );

    await t.test(
      'abandoned temporary files and unindexed old images are removed; live files survive',
      async () => {
        const old = new Date(Date.now() - 32 * 86400000);
        const abandoned = join(directory, 'images', randomUUID());
        const incoming = join(directory, 'incoming', 'a'.repeat(32));
        await writeFile(abandoned, png);
        await writeFile(incoming, png);
        await utimes(abandoned, old, old);
        await utimes(incoming, old, old);
        // Reusing a directory cursor may require the next bounded pass to start at its beginning.
        await app!.get(PostImageCleanup).processBatch();
        await app!.get(PostImageCleanup).processBatch();
        assert.equal((await files()).includes(abandoned.split('/').at(-1)!), false);
        assert.deepEqual(await readdir(join(directory, 'incoming')), []);
        assert.ok((await files()).includes(images[2].uploadId));
      },
    );
    await t.test(
      'attached images survive cleanup and are excluded from draft read, renewal and delete',
      async () => {
        const {
          rows: [post],
        } = await data!.query(
          "INSERT INTO posts(account_id,description) VALUES($1,'Published') RETURNING id",
          [owner.id],
        );
        const ids = [images[4].uploadId, images[5].uploadId];
        await data!.query(
          'INSERT INTO post_images(upload_id,post_id,position) VALUES($1,$2,0),($3,$2,1)',
          [ids[0], post.id, ids[1]],
        );
        await data!.query('UPDATE post_image_uploads SET expires_at=NULL WHERE id=$1', [ids[0]]);
        const readDraft = await fetch(`${base}/draft?uploadId=${ids[0]}&uploadId=${ids[1]}`, {
          headers: { Cookie: owner.cookie },
        });
        assert.deepEqual(((await readDraft.json()) as { images: unknown[] }).images, []);
        const saved = await fetch(`${base}/draft`, {
          method: 'POST',
          headers: { ...mutation, 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadIds: ids }),
        });
        assert.equal(saved.status, 200);
        assert.deepEqual(((await saved.json()) as { images: unknown[] }).images, []);
        for (const id of ids) {
          assert.equal((await remove(id)).status, 404);
          assert.equal(
            (await fetch(`${base}/${id}`, { headers: { Cookie: owner.cookie } })).status,
            404,
          );
        }
        // Protect the linked file even if an old/incorrect caller forgot to clear expiry.
        await data!.query(
          "UPDATE post_image_uploads SET created_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE id=$1",
          [ids[1]],
        );
        await app!.get(PostImageCleanup).processBatch();
        const remaining = await files();
        assert.ok(ids.every((id) => remaining.includes(id)));
        assert.equal(
          (await data!.query('SELECT id FROM post_image_uploads WHERE id=ANY($1::uuid[])', [ids]))
            .rowCount,
          2,
        );
      },
    );
    await t.test(
      'avatar references protect shared files from draft operations and cleanup',
      async () => {
        const response = await upload([png]);
        const {
          images: [avatar],
        } = (await response.json()) as { images: UploadedPostImage[] };
        await assert.rejects(
          data!.query('UPDATE profiles SET avatar_upload_id=$1 WHERE account_id=$2', [
            randomUUID(),
            owner.id,
          ]),
          { code: '23503' },
        );
        await data!.query('UPDATE profiles SET avatar_upload_id=$1 WHERE account_id=$2', [
          avatar.uploadId,
          owner.id,
        ]);
        await assert.rejects(
          data!.query('UPDATE profiles SET avatar_upload_id=$1 WHERE account_id=$2', [
            avatar.uploadId,
            stranger.id,
          ]),
          { code: '23505' },
        );
        await assert.rejects(
          data!.query('DELETE FROM post_image_uploads WHERE id=$1', [avatar.uploadId]),
          { code: '23503' },
        );
        assert.equal((await remove(avatar.uploadId)).status, 404);
        assert.equal(
          (await fetch(`${base}/${avatar.uploadId}`, { headers: { Cookie: owner.cookie } })).status,
          404,
        );
        const jsonHeaders = { ...mutation, 'Content-Type': 'application/json' };
        for (const method of ['GET', 'POST']) {
          const draft = await fetch(
            `${base}/draft${method === 'GET' ? `?uploadId=${avatar.uploadId}` : ''}`,
            {
              method,
              headers: jsonHeaders,
              ...(method === 'POST'
                ? { body: JSON.stringify({ uploadIds: [avatar.uploadId] }) }
                : {}),
            },
          );
          assert.deepEqual((await draft.json()).images, []);
        }
        assert.equal(
          (
            await fetch(`${base}/render`, {
              method: 'POST',
              headers: jsonHeaders,
              body: JSON.stringify({
                uploadId: avatar.uploadId,
                aspectRatio: '1:1',
                zoom: 1,
                filterId: 'normal',
              }),
            })
          ).status,
          404,
        );
        assert.equal(
          (
            await fetch(base.replace('/image', ''), {
              method: 'POST',
              headers: jsonHeaders,
              body: JSON.stringify({
                description: 'Avatar cannot be attached',
                childrenMetadata: [{ uploadId: avatar.uploadId }],
              }),
            })
          ).status,
          400,
        );
        await data!.query(
          "UPDATE post_image_uploads SET created_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE id=$1",
          [avatar.uploadId],
        );
        await app!.get(PostImageCleanup).processBatch();
        assert.ok((await files()).includes(avatar.uploadId));
        await data!.query('UPDATE profiles SET avatar_upload_id=NULL WHERE account_id=$1', [
          owner.id,
        ]);
        await app!.get(PostImageCleanup).processBatch();
        assert.equal((await files()).includes(avatar.uploadId), false);
      },
    );

    await t.test(
      'rendering is private, validates editor settings and preserves source metadata',
      async () => {
        const id = images[2].uploadId;
        const before = (await data!.query('SELECT * FROM post_image_uploads WHERE id=$1', [id]))
          .rows[0];
        const settings = { uploadId: id, aspectRatio: '1:1', zoom: 1, filterId: 'juno' };
        const render = (body: unknown, cookie = owner.cookie) =>
          fetch(`${base}/render`, {
            method: 'POST',
            headers: { ...mutation, Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
        assert.equal((await render(settings, '')).status, 401);
        assert.equal((await render(settings, stranger.cookie)).status, 404);
        for (const invalid of [
          { ...settings, filterId: 'unknown' },
          { ...settings, zoom: 3 },
          { ...settings, aspectRatio: '2:1' },
          { ...settings, filePath: '/tmp/input' },
        ])
          assert.equal((await render(invalid)).status, 400);
        const response = await render(settings);
        assert.equal(response.status, 201);
        const image = (await response.json()) as UploadedPostImage;
        assert.notEqual(image.uploadId, id);
        assert.equal(image.width, 2);
        assert.equal(image.height, 2);
        assert.deepEqual(
          (await data!.query('SELECT * FROM post_image_uploads WHERE id=$1', [id])).rows[0],
          before,
        );
        const preview = await fetch(`${base}/${image.uploadId}`, {
          headers: { Cookie: owner.cookie },
        });
        assert.equal(preview.status, 200);
        await preview.arrayBuffer();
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
