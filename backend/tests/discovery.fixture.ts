import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';

export async function discoveryFixture() {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to isolated PostgreSQL');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `discovery_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'discovery-'));
  await admin.query(`CREATE DATABASE "${name}"`);
  const db = new Pool({ connectionString: url.toString(), max: 2 });
  const closedClients: Promise<void>[] = [];
  const trackClients = (pool: Pool) => {
    pool.on('connect', (client) => {
      closedClients.push(new Promise<void>((resolve) => client.once('end', resolve)));
    });
  };
  trackClients(db);
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  const close = async () => {
    await app?.close();
    await db.end();
    // Pool.end() can resolve before its sockets close; never terminate them with FORCE.
    await Promise.all(closedClients);
    await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  };
  try {
    await migrate(drizzle({ client: db }), { migrationsFolder: resolve(__dirname, '../../migrations') });
    async function actor(userName: string, state = 'visible') {
      const { rows: [a] } = await db.query(`INSERT INTO accounts(email,email_verified_at,blocked_at)
        VALUES($1,CASE WHEN $2='unverified' THEN NULL ELSE now() END,
        CASE WHEN $2='blocked' THEN now() ELSE NULL END) RETURNING id`, [`${userName}@example.test`, state]);
      const { rows: [p] } = await db.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2) RETURNING public_id', [a.id, userName]);
      const secret = randomBytes(32).toString('base64url');
      await db.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [a.id, createHash('sha256').update(secret).digest('hex')]);
      return { id: a.id as string, profileId: p.public_id as number, headers: { Cookie: `session=${secret}`, 'X-Expected-Viewer': a.id as string } };
    }
    const owner = await actor('FeedOwner');
    const followed = await actor('FeedFriend');
    const other = await actor('FeedOther');
    const blocked = await actor('FeedBlocked', 'blocked');
    const unverified = await actor('FeedUnverified', 'unverified');
    await db.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2)', [owner.id, followed.id]);
    async function post(accountId: string, description: string, age = '1 hour') {
      const { rows: [p] } = await db.query(`INSERT INTO posts(account_id,description,location,created_at)
        VALUES($1,$2,'',now()-$3::interval) RETURNING id`, [accountId, description, age]);
      return p.id as number;
    }
    const own = await post(owner.id, 'Свой #Минск #МИНСК #שלום #Café');
    const friend = await post(followed.id, 'Друг #Минск #שלום', '2 hours');
    const popular = await post(other.id, 'Популярный 100%_literal #Минск', '3 hours');
    const old = await post(other.id, 'Старый #old', '8 days');
    await post(blocked.id, 'Скрытый #hidden');
    await post(unverified.id, 'Неподтверждённый #hidden');
    await db.query('INSERT INTO post_likes(post_id,account_id) VALUES($1,$2),($1,$3),($4,$2)', [popular, owner.id, followed.id, friend]);
    app = await createApp({ ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: 'http://localhost:3000' }), postImagesDirectory: directory });
    trackClients(app.get(DatabaseService).pool);
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    const get = (path: string, headers?: Record<string, string>) => fetch(`${base}${path}`, { headers });
    return { db, base, get, close, owner, followed, other, own, friend, popular, old, post };
  } catch (error) {
    await close();
    throw error;
  }
}
