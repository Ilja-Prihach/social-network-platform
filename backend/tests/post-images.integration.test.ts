import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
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
      const response = await upload([jpeg, png, ...Array<Buffer>(8).fill(png)]);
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
