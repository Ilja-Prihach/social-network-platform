import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import {
  AccountsRepository,
  EmailAlreadyRegisteredError,
} from '../src/modules/identity/accounts.repository';
import { PasswordHasher } from '../src/modules/identity/password-hasher';
import { RegistrationService } from '../src/modules/identity/registration.service';

test('internal registration uses real PostgreSQL transactions and Nest dependencies', async (t) => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to an isolated PostgreSQL server with permission to create test databases',
  );
  const admin = new Pool({
    connectionString: process.env.TEST_DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 3000,
  });
  const databaseName = `registration_test_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${databaseName}`;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    app = await createApp(readConfig({ DATABASE_URL: databaseUrl.toString() }));
    await app.init();
    const database = app.get(DatabaseService);
    await migrate(database.db, { migrationsFolder: resolve(__dirname, '../../migrations') });
    const registration = app.get(RegistrationService);
    const repository = app.get(AccountsRepository);
    const hasher = app.get(PasswordHasher);

    await t.test('registration stores a verifiable credential without issuing tokens', async () => {
      const email = 'User@Example.test';
      const password = 'integration-only original password';
      const account = await registration.register({ email, password });
      assert.deepEqual(account, { id: account.id, email, emailVerifiedAt: null });
      const stored = await database.pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM password_credentials WHERE account_id = $1',
        [account.id],
      );
      assert.equal(stored.rowCount, 1);
      const originalHash = stored.rows[0].password_hash;
      assert.ok(originalHash !== password, 'The stored credential must not be plaintext');
      assert.equal(await hasher.verify(password, originalHash), true);
      const tokens = await database.pool.query(
        'SELECT (SELECT count(*)::integer FROM sessions WHERE account_id = $1) AS sessions, ' +
          '(SELECT count(*)::integer FROM email_verifications WHERE account_id = $1) AS verifications',
        [account.id],
      );
      assert.deepEqual(tokens.rows, [{ sessions: 0, verifications: 0 }]);

      for (const duplicateEmail of [email, 'User@EXAMPLE.TEST']) {
        await assert.rejects(
          registration.register({
            email: duplicateEmail,
            password: 'integration-only replacement password',
          }),
          EmailAlreadyRegisteredError,
        );
      }
      const unchanged = await database.pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM password_credentials WHERE account_id = $1',
        [account.id],
      );
      assert.ok(
        unchanged.rows[0].password_hash === originalHash,
        'Duplicate registration must preserve the original credential',
      );
      const distinct = await registration.register({ email: 'user@example.test', password });
      assert.ok(distinct.id !== account.id);
      assert.equal(distinct.email, 'user@example.test');
    });

    await t.test(
      'concurrent duplicate registration commits exactly one account and credential',
      async () => {
        const email = 'race@example.test';
        const outcomes = await Promise.allSettled([
          registration.register({ email, password: 'integration-only race password one' }),
          registration.register({ email, password: 'integration-only race password two' }),
        ]);
        assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
        const failures = outcomes.filter((outcome) => outcome.status === 'rejected');
        assert.equal(failures.length, 1);
        assert.ok(failures[0].reason instanceof EmailAlreadyRegisteredError);
        const rows = await database.pool.query(
          'SELECT count(*)::integer AS accounts, count(p.account_id)::integer AS credentials ' +
            'FROM accounts a LEFT JOIN password_credentials p ON p.account_id = a.id WHERE a.email = $1',
          [email],
        );
        assert.deepEqual(rows.rows, [{ accounts: 1, credentials: 1 }]);
      },
    );

    await t.test(
      'credential constraint failure rolls back the account and remains a database error',
      async () => {
        const email = 'rollback@example.test';
        await assert.rejects(repository.createWithPassword(email, ''), (error: unknown) => {
          assert.ok(!(error instanceof EmailAlreadyRegisteredError));
          let current = error;
          for (
            let depth = 0;
            depth < 8 && typeof current === 'object' && current !== null;
            depth++
          ) {
            const entry = current as { code?: unknown; constraint?: unknown; cause?: unknown };
            if (
              entry.code === '23514' &&
              entry.constraint === 'password_credentials_hash_nonempty'
            ) {
              return true;
            }
            current = entry.cause;
          }
          return false;
        });
        const remaining = await database.pool.query(
          'SELECT count(*)::integer AS count FROM accounts WHERE email = $1',
          [email],
        );
        assert.deepEqual(remaining.rows, [{ count: 0 }]);
      },
    );
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
      } finally {
        await admin.end();
      }
    }
  }
});
