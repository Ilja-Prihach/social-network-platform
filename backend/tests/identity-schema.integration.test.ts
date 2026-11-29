import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const token = 'a'.repeat(64);

async function rejected(
  client: PoolClient,
  text: string,
  values: unknown[],
  code: string,
  constraint: string,
): Promise<void> {
  await client.query('SAVEPOINT expected_failure');
  try {
    await assert.rejects(client.query(text, values), { code, constraint });
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT expected_failure');
    await client.query('RELEASE SAVEPOINT expected_failure');
  }
}

test('identity migration and PostgreSQL integrity constraints', async (t) => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to an isolated PostgreSQL server with permission to create test databases',
  );
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const databaseName = `identity_test_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${databaseName}`;
  let database: Pool | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    database = new Pool({ connectionString: databaseUrl.toString(), max: 1 });
    const db = drizzle({ client: database });
    const migrationsFolder = resolve(__dirname, '../../migrations');
    await migrate(db, { migrationsFolder });
    await migrate(db, { migrationsFolder });
    const journal = await database.query(
      'SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations',
    );
    assert.deepEqual(journal.rows, [{ count: 2 }]);
    const tables = await database.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    assert.deepEqual(
      tables.rows.map((row: { table_name: string }) => row.table_name),
      [
        'accounts',
        'email_verifications',
        'password_credentials',
        'profiles',
        'registration_mail_outbox',
        'sessions',
      ],
    );

    const client = await database.connect();
    try {
      async function scenario(name: string, run: (accountId: string) => Promise<void>) {
        await t.test(name, async () => {
          await client.query('BEGIN');
          try {
            const account = await client.query(
              "INSERT INTO accounts (email) VALUES ('User@example.test') RETURNING *",
            );
            const row = account.rows[0];
            assert.match(row.id, uuidPattern);
            assert.ok(row.created_at instanceof Date);
            assert.equal(row.email_verified_at, null);
            assert.equal(row.blocked_at, null);
            await run(row.id);
          } finally {
            await client.query('ROLLBACK');
          }
        });
      }

      await scenario('account email and password credentials integrity', async (accountId) => {
        for (const email of [
          'user@example.test',
          '"User@host"@Example.test',
          '"user@host"@Example.test',
        ]) {
          const inserted = await client.query(
            'INSERT INTO accounts (email) VALUES ($1) RETURNING email',
            [email],
          );
          assert.deepEqual(inserted.rows, [{ email }]);
        }
        await rejected(
          client,
          'INSERT INTO accounts (email) VALUES ($1)',
          ['User@EXAMPLE.TEST'],
          '23505',
          'accounts_email_unique',
        );
        await rejected(
          client,
          'INSERT INTO accounts (email) VALUES ($1)',
          ['"User@host"@EXAMPLE.TEST'],
          '23505',
          'accounts_email_unique',
        );
        for (const email of [
          '',
          ' ',
          '\t',
          '\n',
          ' leading@example.test',
          'trailing@example.test ',
          '\tuser@example.test',
        ]) {
          await rejected(
            client,
            'INSERT INTO accounts (email) VALUES ($1)',
            [email],
            '23514',
            'accounts_email_trimmed',
          );
        }
        for (const hash of ['', '   ', '\t\n']) {
          await rejected(
            client,
            'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
            [accountId, hash],
            '23514',
            'password_credentials_hash_nonempty',
          );
        }
        const credential = await client.query(
          'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2) RETURNING *',
          [accountId, 'opaque-password-hash'],
        );
        assert.ok(credential.rows[0].created_at instanceof Date);
        assert.deepEqual(credential.rows[0].updated_at, credential.rows[0].created_at);
        await rejected(
          client,
          'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
          [accountId, 'another-hash'],
          '23505',
          'password_credentials_pkey',
        );
        await rejected(
          client,
          "UPDATE password_credentials SET updated_at = created_at - interval '1 second' WHERE account_id = $1",
          [accountId],
          '23514',
          'password_credentials_dates',
        );
      });

      await scenario(
        'token records, session defaults and chronological constraints',
        async (accountId) => {
          const verification = await client.query(
            "INSERT INTO email_verifications (account_id,email,token_hash,expires_at) VALUES ($1,'User@example.test',$2,now() + interval '1 day') RETURNING *",
            [accountId, token],
          );
          assert.match(verification.rows[0].id, uuidPattern);
          assert.ok(verification.rows[0].created_at instanceof Date);
          assert.ok(verification.rows[0].expires_at instanceof Date);
          assert.equal(verification.rows[0].consumed_at, null);
          assert.equal(verification.rows[0].revoked_at, null);

          const session = await client.query(
            "INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2) RETURNING *, expires_at = created_at + interval '90 days' AS default_expiry",
            [accountId, token],
          );
          assert.match(session.rows[0].id, uuidPattern);
          assert.ok(session.rows[0].created_at instanceof Date);
          assert.deepEqual(session.rows[0].last_active_at, session.rows[0].created_at);
          assert.equal(session.rows[0].default_expiry, true);
          assert.equal(session.rows[0].revoked_at, null);
          await client.query('INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)', [
            accountId,
            'b'.repeat(64),
          ]);

          for (const table of ['sessions', 'email_verifications']) {
            const insert =
              table === 'sessions'
                ? 'INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)'
                : "INSERT INTO email_verifications (account_id,token_hash,email,expires_at) VALUES ($1,$2,'User@example.test',now() + interval '1 day')";
            await rejected(client, insert, [accountId, token], '23505', `${table}_token_unique`);
            for (const hash of [
              '',
              'a'.repeat(63),
              'a'.repeat(65),
              'A'.repeat(64),
              'g'.repeat(64),
            ]) {
              await rejected(client, insert, [accountId, hash], '23514', `${table}_hash_format`);
            }
          }
          for (const [column, constraint, value] of [
            ['last_active_at', 'sessions_activity', "created_at - interval '1 second'"],
            ['expires_at', 'sessions_expiry', 'last_active_at'],
            ['revoked_at', 'sessions_revoked', "created_at - interval '1 second'"],
          ]) {
            await rejected(
              client,
              `UPDATE sessions SET ${column} = ${value} WHERE account_id = $1`,
              [accountId],
              '23514',
              constraint,
            );
          }
          for (const [column, constraint, value] of [
            ['expires_at', 'email_verifications_expiry', 'created_at'],
            ['consumed_at', 'email_verifications_consumed', "created_at - interval '1 second'"],
            ['revoked_at', 'email_verifications_revoked', "created_at - interval '1 second'"],
          ]) {
            await rejected(
              client,
              `UPDATE email_verifications SET ${column} = ${value} WHERE account_id = $1`,
              [accountId],
              '23514',
              constraint,
            );
          }
          for (const email of ['', ' ', '\t\n', ' User@example.test', 'User@example.test\n']) {
            await rejected(
              client,
              'UPDATE email_verifications SET email = $1 WHERE account_id = $2',
              [email, accountId],
              '23514',
              'email_verifications_email_trimmed',
            );
          }
        },
      );

      await scenario(
        'all child records require accounts and independently restrict account deletion',
        async (accountId) => {
          const missingId = randomUUID();
          for (const [table, insert, values] of [
            [
              'password_credentials',
              'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
              ['opaque-password-hash'],
            ],
            ['sessions', 'INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)', [token]],
            [
              'email_verifications',
              "INSERT INTO email_verifications (account_id,token_hash,email,expires_at) VALUES ($1,$2,'User@example.test',now() + interval '1 day')",
              [token],
            ],
          ] as const) {
            const constraint = `${table}_account_id_accounts_id_fk`;
            await rejected(client, insert, [missingId, ...values], '23503', constraint);
            await client.query(insert, [accountId, ...values]);
            await rejected(
              client,
              'DELETE FROM accounts WHERE id = $1',
              [accountId],
              '23503',
              constraint,
            );
            await client.query(`DELETE FROM ${table} WHERE account_id = $1`, [accountId]);
          }
          await client.query('DELETE FROM accounts WHERE id = $1', [accountId]);
        },
      );
    } finally {
      client.release();
    }
  } finally {
    try {
      await database?.end();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
      } finally {
        await admin.end();
      }
    }
  }
});
