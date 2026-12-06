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
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';

test('profile views require a session and expose only permitted fields', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `profile_view_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'profile-view-'));
  const closedClients: Promise<void>[] = [];
  const trackClients = (pool: Pool) => {
    pool.on('connect', (client) => {
      closedClients.push(new Promise<void>((resolve) => client.once('end', resolve)));
    });
  };
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 1 });
    trackClients(data);
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`ProfileView${index}@example.test`],
      );
      const {
        rows: [profile],
      } = await data!.query(
        `INSERT INTO profiles(account_id,user_name,about_me,first_name,last_name,country,city,date_of_birth)
         VALUES($1,$2,'Visible about','Private first','Private last','germany','Berlin','2000-01-02') RETURNING public_id`,
        [account.id, `ProfileView${index}`],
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
    const viewer = await actor(1);
    const target = await actor(2);
    await data.query(
      "INSERT INTO posts(account_id,description) VALUES($1,'one'),($1,'two'),($2,'viewer')",
      [target.id, viewer.id],
    );
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: 'http://localhost:3000' }),
      postImagesDirectory: directory,
    });
    trackClients(app.get(DatabaseService).pool);
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/profiles`;
    const read = (id: number | string = target.profileId, cookie = viewer.cookie, method = 'GET') =>
      fetch(`${base}/${id}`, {
        method,
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(5000),
      });

    await t.test(
      'guest, invalid, revoked, expired and unavailable viewer cannot read profiles',
      async () => {
        for (const cookie of ['', 'session=bad']) {
          const response = await read(target.profileId, cookie);
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('cache-control'), 'no-store');
        }
        const before = (
          await data!.query('SELECT expires_at FROM sessions WHERE account_id=$1', [viewer.id])
        ).rows[0];
        for (const statement of [
          'UPDATE sessions SET revoked_at=now() WHERE account_id=$1',
          "UPDATE sessions SET expires_at=created_at+interval '1 microsecond' WHERE account_id=$1",
          'UPDATE accounts SET blocked_at=now() WHERE id=$1',
          'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
        ]) {
          try {
            await data!.query(statement, [viewer.id]);
            assert.equal((await read()).status, 401);
          } finally {
            await data!.query(
              'UPDATE sessions SET revoked_at=NULL,expires_at=$2 WHERE account_id=$1',
              [viewer.id, before.expires_at],
            );
            await data!.query(
              'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
              [viewer.id],
            );
          }
        }
      },
    );

    await t.test(
      'own and foreign views contain exactly the allowed DTO, real counts, and do not renew',
      async () => {
        const session = () =>
          data!.query(
            'SELECT token_hash,last_active_at,expires_at FROM sessions WHERE account_id=$1',
            [viewer.id],
          );
        const before = (await session()).rows;
        for (const [actor, count, userName] of [
          [target, 2, 'ProfileView2'],
          [viewer, 1, 'ProfileView1'],
        ] as const) {
          const response = await read(actor.profileId);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          assert.deepEqual(await response.json(), {
            id: actor.profileId,
            userName,
            aboutMe: 'Visible about',
            avatars: [],
            userMetadata: { publications: count, following: 0, followers: 0 },
            isFollowing: false,
            isFollowedBy: false,
          });
        }
        assert.equal((await read(target.profileId, viewer.cookie, 'HEAD')).status, 200);
        assert.equal(await (await read(target.profileId, viewer.cookie, 'HEAD')).text(), '');
        assert.deepEqual((await session()).rows, before);
        await data!.query('DELETE FROM posts WHERE account_id=$1', [target.id]);
        assert.equal((await (await read()).json()).userMetadata.publications, 0);
      },
    );

    await t.test(
      'avatar response reuses public file metadata without upload internals',
      async () => {
        const avatarId = randomUUID();
        const {
          rows: [image],
        } = await data!.query(
          `INSERT INTO post_image_uploads(id,account_id,mime_type,file_size,width,height,expires_at)
         VALUES($1,$2,'image/png',128,64,64,NULL) RETURNING created_at`,
          [avatarId, target.id],
        );
        await data!.query('UPDATE profiles SET avatar_upload_id=$1 WHERE account_id=$2', [
          avatarId,
          target.id,
        ]);
        const response = await (await read()).json();
        assert.deepEqual(response.avatars, [
          {
            url: `/api/v1/users/profile/avatar/${avatarId}`,
            width: 64,
            height: 64,
            fileSize: 128,
            createdAt: image.created_at.toISOString(),
          },
        ]);
        for (const privateValue of [
          target.id,
          viewer.id,
          'example.test',
          'Private first',
          'Berlin',
          '2000-01-02',
        ]) {
          assert.equal(JSON.stringify(response).includes(privateValue), false);
        }
      },
    );

    await t.test(
      'GET and existing HEAD agree on invalid, missing, blocked and unverified targets',
      async () => {
        for (const id of ['0', '-1', '01', 'bad', '1e2', '2147483648', '2147483647']) {
          for (const method of ['GET', 'HEAD']) {
            const response = await read(id, viewer.cookie, method);
            assert.equal(response.status, 404);
            assert.equal(response.headers.get('cache-control'), 'no-store');
          }
        }
        for (const statement of [
          'UPDATE accounts SET blocked_at=now() WHERE id=$1',
          'UPDATE accounts SET email_verified_at=NULL WHERE id=$1',
        ]) {
          try {
            await data!.query(statement, [target.id]);
            for (const method of ['GET', 'HEAD'])
              assert.equal((await read(target.profileId, viewer.cookie, method)).status, 404);
          } finally {
            await data!.query(
              'UPDATE accounts SET blocked_at=NULL,email_verified_at=now() WHERE id=$1',
              [target.id],
            );
          }
        }
      },
    );

    await t.test(
      'database failure is sanitized 500 while HEAD remains a lightweight existence check',
      async () => {
        await data!.query('ALTER TABLE posts RENAME TO unavailable_posts');
        try {
          const response = await read();
          assert.equal(response.status, 500);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          const text = await response.text();
          assert.equal(text.includes('select'), false);
          assert.equal(text.includes('unavailable_posts'), false);
          assert.equal(text.includes(target.id), false);
          assert.equal((await read(target.profileId, viewer.cookie, 'HEAD')).status, 200);
        } finally {
          await data!.query('ALTER TABLE unavailable_posts RENAME TO posts');
        }
      },
    );
  } finally {
    await app?.close();
    await data?.end();
    // Pool.end() may resolve before the sockets finish closing.
    await Promise.all(closedClients);
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
