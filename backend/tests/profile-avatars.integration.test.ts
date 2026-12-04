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
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { readConfig } from '../src/config/env';
import { PostImageStorage } from '../src/modules/posts/post-image-storage';
import { PostImageCleanup } from '../src/modules/posts/post-image-cleanup';

const origin = 'http://localhost:3000';

test('profile avatars: ownership, public reads, replacement and shared cleanup', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `avatars_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'profile-avatar-api-'));
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 4 });
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Avatar${index}@example.test`],
      );
      await data!.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        account.id,
        `Avatar${index}`,
      ]);
      const secret = randomBytes(32).toString('base64url');
      await data!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return { id: account.id as string, cookie: `session=${secret}` };
    }
    const owner = await actor(1);
    const stranger = await actor(2);
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const base = `${host}/api/v1/users/profile/avatar`;
    const storage = app.get(PostImageStorage);
    const cleanup = app.get(PostImageCleanup);
    const png = await sharp({
      create: { width: 8, height: 8, channels: 4, background: 'transparent' },
    })
      .png()
      .toBuffer();
    const jpeg = await sharp(png).jpeg().toBuffer();
    const headers = { Cookie: owner.cookie, Origin: origin, 'X-CSRF-Protection': '1' };
    const upload = (bytes = png, mime = 'image/png', supplied = headers, extra = false) => {
      const body = new FormData();
      body.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), 'untrusted.png');
      if (extra) body.append('ownerId', stranger.id);
      return fetch(base, {
        method: 'POST',
        headers: supplied,
        body,
        signal: AbortSignal.timeout(15000),
      });
    };
    const remove = (cookie = owner.cookie) =>
      fetch(base, {
        method: 'DELETE',
        headers: { ...headers, Cookie: cookie, 'Content-Type': 'application/json' },
      });
    const current = async () =>
      (await data!.query('SELECT avatar_upload_id FROM profiles WHERE account_id=$1', [owner.id]))
        .rows[0].avatar_upload_id as string | null;
    type Avatar = {
      url: string;
      width: number;
      height: number;
      fileSize: number;
      createdAt: string;
    };
    let avatar: Avatar;

    await t.test(
      'session and Origin/CSRF are checked before multipart, file count and size are bounded',
      async () => {
        assert.equal((await upload(png, 'image/png', { ...headers, Cookie: '' })).status, 401);
        assert.equal(
          (await upload(png, 'image/png', { ...headers, Origin: 'https://attacker.test' })).status,
          403,
        );
        assert.equal(
          (await upload(png, 'image/png', { ...headers, 'X-CSRF-Protection': '' })).status,
          403,
        );
        assert.equal((await upload(png, 'image/png', headers, true)).status, 400);
        const two = new FormData();
        for (let i = 0; i < 2; i++)
          two.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'avatar.png');
        assert.equal((await fetch(base, { method: 'POST', headers, body: two })).status, 400);
        assert.equal((await upload(Buffer.alloc(10 * 1024 * 1024 + 1))).status, 413);
        assert.equal(await current(), null);
        assert.deepEqual(await readdir(join(directory, 'incoming')), []);
      },
    );

    await t.test(
      'actual format, decoded image and crop dimensions are validated without leftover files',
      async () => {
        const wide = await sharp(png).resize(16, 8).png().toBuffer();
        const large = await sharp(png).resize(513, 513).png().toBuffer();
        for (const [bytes, mime] of [
          [Buffer.from('bad'), 'image/png'],
          [jpeg, 'image/png'],
          [await sharp(png).webp().toBuffer(), 'image/webp'],
          [wide, 'image/png'],
          [large, 'image/png'],
        ] as const)
          assert.equal((await upload(bytes, mime)).status, 400);
        assert.equal(await current(), null);
        assert.equal((await data!.query('SELECT id FROM post_image_uploads')).rowCount, 0);
        assert.deepEqual(await readdir(join(directory, 'images')), []);
      },
    );

    await t.test(
      'upload returns existing DTO and serves only the public current avatar',
      async () => {
        const response = await upload();
        assert.equal(response.status, 201);
        avatar = ((await response.json()) as { avatars: Avatar[] }).avatars[0];
        assert.equal(avatar.width, 8);
        assert.equal(avatar.height, 8);
        const image = await fetch(host + avatar.url);
        assert.equal(image.status, 200);
        assert.equal(image.headers.get('cache-control'), 'no-store');
        assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
        assert.equal((await image.arrayBuffer()).byteLength, avatar.fileSize);
        assert.equal(avatar.url.includes(owner.id), false);
        const own = await (
          await fetch(`${host}/api/v1/users/profile`, { headers: { Cookie: owner.cookie } })
        ).json();
        assert.deepEqual(own.avatars, [avatar]);
        const foreign = await (
          await fetch(`${host}/api/v1/users/profile`, { headers: { Cookie: stranger.cookie } })
        ).json();
        assert.deepEqual(foreign.avatars, []);
        assert.equal((await fetch(`${base}/${randomUUID()}`)).status, 404);
        await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [owner.id]);
        assert.equal((await fetch(host + avatar.url)).status, 404);
        await data!.query(
          'UPDATE accounts SET blocked_at=NULL,email_verified_at=NULL WHERE id=$1',
          [owner.id],
        );
        assert.equal((await fetch(host + avatar.url)).status, 404);
        await data!.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1', [owner.id]);
        await data!.query("INSERT INTO posts(account_id,description) VALUES($1,'Avatar in feed')", [
          owner.id,
        ]);
        const page = await (await fetch(`${host}/api/v1/posts/all/0`)).json();
        assert.equal(page.items[0].avatarOwner, avatar.url);
      },
    );

    await t.test(
      'failed profile update keeps the prior avatar and removes the unused new file',
      async () => {
        const id = await current();
        const before = (await readdir(join(directory, 'images'))).sort();
        await data!.query(
          "CREATE FUNCTION reject_avatar() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test avatar update failure'; END; $$",
        );
        await data!.query(
          'CREATE TRIGGER reject_avatar BEFORE UPDATE OF avatar_upload_id ON profiles FOR EACH ROW EXECUTE FUNCTION reject_avatar()',
        );
        try {
          assert.equal((await upload(jpeg, 'image/jpeg')).status, 500);
          assert.equal(await current(), id);
          assert.equal((await fetch(host + avatar.url)).status, 200);
          assert.deepEqual((await readdir(join(directory, 'images'))).sort(), before);
          assert.equal((await data!.query('SELECT id FROM post_image_uploads')).rowCount, 1);
          assert.equal((await remove()).status, 500);
          assert.equal(await current(), id);
        } finally {
          await data!.query('DROP TRIGGER reject_avatar ON profiles');
        }
      },
    );

    await t.test(
      'uncertain COMMIT response never unlinks the committed current avatar',
      async () => {
        await cleanup.processBatch();
        const db = app!.get(DatabaseService).db;
        const original = db.transaction.bind(db);
        let uncertain = true;
        Object.defineProperty(db, 'transaction', {
          configurable: true,
          value: async (...args: Parameters<typeof db.transaction>) => {
            const result = await original(...args);
            if (uncertain) {
              uncertain = false;
              throw new Error('test lost COMMIT response');
            }
            return result;
          },
        });
        try {
          assert.equal((await upload(jpeg, 'image/jpeg')).status, 500);
          const own = await (
            await fetch(`${host}/api/v1/users/profile`, { headers: { Cookie: owner.cookie } })
          ).json();
          avatar = own.avatars[0] as Avatar;
          assert.ok(avatar);
          assert.equal((await fetch(host + avatar.url)).status, 200);
        } finally {
          Object.defineProperty(db, 'transaction', { configurable: true, value: original });
        }
        await cleanup.processBatch();
      },
    );

    await t.test(
      'replacement hides the old URL immediately and retries failed file cleanup',
      async () => {
        const id = await current();
        const original = storage.remove.bind(storage);
        storage.remove = async (target) => {
          if (target === id) throw new Error('test unlink failure');
          await original(target);
        };
        try {
          const response = await upload(jpeg, 'image/jpeg');
          assert.equal(response.status, 201);
          const next = ((await response.json()) as { avatars: Avatar[] }).avatars[0];
          assert.notEqual(next.url, avatar.url);
          assert.equal((await fetch(host + avatar.url)).status, 404);
          assert.equal((await fetch(host + next.url)).status, 200);
          await cleanup.processBatch();
          assert.ok(
            (await data!.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [id]))
              .rows[0].expires_at,
          );
          avatar = next;
        } finally {
          storage.remove = original;
        }
        await cleanup.processBatch();
        assert.equal(
          (await data!.query('SELECT id FROM post_image_uploads WHERE id=$1', [id])).rowCount,
          0,
        );
      },
    );

    await t.test(
      'deletion affects only the session owner, is CSRF-protected and idempotent',
      async () => {
        assert.equal((await remove(stranger.cookie)).status, 204);
        assert.equal((await fetch(host + avatar.url)).status, 200);
        assert.equal((await remove('')).status, 401);
        assert.equal(
          (
            await fetch(base, {
              method: 'DELETE',
              headers: { Cookie: owner.cookie, Origin: origin, 'Content-Type': 'application/json' },
            })
          ).status,
          403,
        );
        assert.equal((await remove()).status, 204);
        assert.equal((await remove()).status, 204);
        assert.equal(await current(), null);
        assert.equal((await fetch(host + avatar.url)).status, 404);
        await cleanup.processBatch();
        assert.equal((await data!.query('SELECT id FROM post_image_uploads')).rowCount, 0);
      },
    );

    await t.test('concurrent replacements and deletion retain only the current file', async () => {
      const responses = await Promise.all([upload(), upload(jpeg, 'image/jpeg'), remove()]);
      assert.deepEqual(
        responses.map((r) => r.status),
        [201, 201, 204],
      );
      await cleanup.processBatch();
      // Concurrent mutations can join a pass started before the last commit; the next pass sees all expirations.
      await cleanup.processBatch();
      const id = await current();
      const { rows } = await data!.query('SELECT id,expires_at FROM post_image_uploads');
      assert.deepEqual(
        rows.map((r) => r.id),
        id ? [id] : [],
      );
      if (id) {
        assert.equal(rows[0].expires_at, null);
        assert.equal((await fetch(`${base}/${id}`)).status, 200);
      }
      await remove();
      await cleanup.processBatch();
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
