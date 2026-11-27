import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { PoolClient } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';

before(() => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to an isolated PostgreSQL test database before running integration tests',
  );
});

function testConfig() {
  return readConfig({ ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL });
}

test('PostgreSQL readiness succeeds and application shutdown closes the pool', async () => {
  const app = await createApp(testConfig());
  const database = app.get(DatabaseService);
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const ready = await fetch(`${url}/ready`);
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), { status: 'ready' });

    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
  } finally {
    await app.close();
  }
  await assert.rejects(database.pool.query('SELECT 1'), /Cannot use a pool after calling end/);
});

test('unavailable PostgreSQL fails readiness while the process remains healthy', async () => {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

  const config = testConfig();
  const unavailableUrl = new URL(config.databaseUrl);
  unavailableUrl.hostname = '127.0.0.1';
  unavailableUrl.port = String(port);
  const app = await createApp({ ...config, databaseUrl: unavailableUrl.toString() });
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const ready = await fetch(`${url}/ready`);
    assert.equal(ready.status, 503);
    assert.deepEqual(await ready.json(), {
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });

    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
  } finally {
    await app.close();
  }
});

test('exhausted pool bounds readiness failure and recovers after clients are released', async () => {
  const app = await createApp(testConfig());
  const database = app.get(DatabaseService);
  const clients: PoolClient[] = [];
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const maxConnections = database.pool.options.max;
    assert.ok(maxConnections && maxConnections > 0);
    for (let index = 0; index < maxConnections; index++) {
      clients.push(await database.pool.connect());
    }

    const started = performance.now();
    const unavailable = await fetch(`${url}/ready`, { signal: AbortSignal.timeout(6000) });
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), {
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    assert.ok(performance.now() - started < 6000, 'Pool exhaustion must have a bounded response');

    while (clients.length) clients.pop()!.release();
    const recovered = await fetch(`${url}/ready`, { signal: AbortSignal.timeout(6000) });
    assert.equal(recovered.status, 200);
    assert.deepEqual(await recovered.json(), { status: 'ready' });
  } finally {
    while (clients.length) clients.pop()!.release();
    await app.close();
  }
});

test('PostgreSQL migration journal prevents applying the same SQL twice', async () => {
  const app = await createApp(testConfig());
  const database = app.get(DatabaseService);
  const schema = `integration_${randomUUID().replaceAll('-', '')}`;
  const migrationsFolder = await mkdtemp(join(tmpdir(), 'backend-migrations-'));
  try {
    await app.init();
    await mkdir(join(migrationsFolder, 'meta'));
    await writeFile(
      join(migrationsFolder, 'meta', '_journal.json'),
      JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [{ idx: 0, version: '7', when: 1, tag: '0000_probe', breakpoints: true }],
      }),
    );
    await writeFile(
      join(migrationsFolder, '0000_probe.sql'),
      `CREATE TABLE "${schema}"."probe" (id integer PRIMARY KEY);\n` +
        `--> statement-breakpoint\nINSERT INTO "${schema}"."probe" (id) VALUES (1);\n`,
    );

    const migrationConfig = { migrationsFolder, migrationsSchema: schema };
    await migrate(database.db, migrationConfig);
    await migrate(database.db, migrationConfig);

    const result = await database.pool.query<{ id: number }>(`SELECT id FROM "${schema}"."probe"`);
    assert.deepEqual(result.rows, [{ id: 1 }]);
    const journal = await database.pool.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM "${schema}"."__drizzle_migrations"`,
    );
    assert.deepEqual(journal.rows, [{ count: 1 }]);
  } finally {
    try {
      await database.pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      try {
        await app.close();
      } finally {
        await rm(migrationsFolder, { recursive: true, force: true });
      }
    }
  }
});
