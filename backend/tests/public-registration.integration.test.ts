import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:net';
import type { Socket } from 'node:net';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { VerificationTokens } from '../src/infrastructure/mail/verification-tokens';
import { RegistrationMailWorker } from '../src/infrastructure/mail/registration-mail.worker';
import { PasswordHasher } from '../src/modules/identity/password-hasher';

async function localSmtp() {
  const sockets = new Set<Socket>();
  const rejectedRecipients = new Set<string>();
  const accepted: Array<{ to: string; content: string }> = [];
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    socket.setEncoding('utf8');
    socket.write('220 localhost test SMTP\r\n');
    let buffer = '';
    let recipient = '';
    let data: string[] | undefined;
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let boundary: number;
      while ((boundary = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (data) {
          if (line !== '.') {
            data.push(line);
            continue;
          }
          if (rejectedRecipients.has(recipient)) socket.write('451 Temporary test failure\r\n');
          else {
            accepted.push({ to: recipient, content: data.join('\r\n') });
            socket.write('250 Accepted\r\n');
          }
          data = undefined;
        } else if (/^(EHLO|HELO) /i.test(line))
          socket.write('250-localhost\r\n250 SIZE 1048576\r\n');
        else if (/^MAIL FROM:/i.test(line)) {
          recipient = '';
          socket.write('250 OK\r\n');
        } else if (/^RCPT TO:/i.test(line)) {
          recipient = /<([^>]*)>/.exec(line)?.[1] ?? '';
          socket.write('250 OK\r\n');
        } else if (line === 'DATA') {
          data = [];
          socket.write('354 End with a dot\r\n');
        } else if (line === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    url: `smtp://127.0.0.1:${address.port}`,
    accepted,
    rejectedRecipients,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

interface VerificationRow {
  id: string;
  account_id: string;
  encrypted_payload: string;
  token_hash: string;
  delivered_at: Date | null;
  attempts: number;
  next_attempt_at: Date;
  locked_until: Date | null;
}

test('public registration, confirmation and durable SMTP delivery', async (t) => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to an isolated PostgreSQL server with CREATE DATABASE rights',
  );
  const admin = new Pool({
    connectionString: process.env.TEST_DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 3000,
  });
  const databaseName = `public_registration_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${databaseName}`;
  const smtp = await localSmtp();
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let unconfigured: Awaited<ReturnType<typeof createApp>> | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    app = await createApp({
      ...readConfig({ DATABASE_URL: databaseUrl.toString() }),
      registration: {
        webUrl: 'http://127.0.0.1:3000',
        smtpUrl: smtp.url,
        from: 'no-reply@example.test',
        outboxKey: randomBytes(32).toString('base64'),
      },
    });
    const db = app.get(DatabaseService);
    await migrate(db.db, { migrationsFolder: resolve(__dirname, '../../migrations') });
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const tokens = app.get(VerificationTokens);
    const worker = app.get(RegistrationMailWorker);
    const password = 'Password123!';
    const post = (route: string, body: unknown) =>
      fetch(`${base}/api/v1/auth/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    async function register(email: string, userName: string) {
      const response = await post('registration', {
        email,
        userName,
        password,
        baseUrl: 'https://untrusted.example/',
      });
      assert.equal(response.status, 202);
      assert.deepEqual(await response.json(), { ok: true });
    }
    async function emailConflict(email: string, userName: string) {
      const response = await post('registration', {
        email,
        userName,
        password: 'AnotherPassword123!',
      });
      assert.equal(response.status, 409);
      assert.equal(response.headers.get('set-cookie'), null);
      assert.deepEqual(await response.json(), {
        error: {
          code: 'EMAIL_ALREADY_REGISTERED',
          message: 'Email is already registered',
          fields: { email: 'Email is already registered' },
        },
      });
    }
    async function latest(email: string): Promise<VerificationRow> {
      const result = await db.pool.query<VerificationRow>(
        `SELECT v.id, v.account_id, v.token_hash, o.encrypted_payload,
        o.delivered_at, o.attempts, o.next_attempt_at, o.locked_until FROM email_verifications v
        JOIN accounts a ON a.id = v.account_id JOIN registration_mail_outbox o ON o.verification_id = v.id
        WHERE a.email = $1 ORDER BY v.created_at DESC, v.id DESC LIMIT 1`,
        [email],
      );
      assert.equal(result.rowCount, 1);
      return result.rows[0];
    }
    function code(record: VerificationRow): string {
      const payload = tokens.decrypt(record.encrypted_payload);
      const link = new URL(payload.link);
      assert.equal(link.origin, 'http://127.0.0.1:3000');
      return link.searchParams.get('code')!;
    }
    async function pumpUntil(check: () => Promise<boolean>) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await check()) return;
        await worker.processOne();
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      assert.fail('Registration mail did not reach its expected durable state');
    }

    await t.test('validation, original identity and encrypted outbox', async () => {
      for (const body of [
        null,
        { email: 'User@example.test', userName: 'MainUser', password: 'short1' },
      ]) {
        const response = await post('registration', body);
        assert.equal(response.status, 400);
        const error = (await response.json()) as { error: { code: string } };
        // Express rejects primitive JSON before the route's field validator runs.
        assert.equal(error.error.code, body === null ? 'HTTP_400' : 'VALIDATION_ERROR');
      }
      const empty = await db.pool.query('SELECT count(*)::integer AS count FROM accounts');
      assert.deepEqual(empty.rows, [{ count: 0 }]);
      await register('User@example.test', 'MainUser');
      const profile = await db.pool.query('SELECT user_name FROM profiles');
      assert.deepEqual(profile.rows, [{ user_name: 'MainUser' }]);
      const record = await latest('User@example.test');
      const secret = code(record);
      assert.equal(record.encrypted_payload.includes(secret), false);
      assert.equal(record.encrypted_payload.includes('User@example.test'), false);
      assert.equal(createHash('sha256').update(secret).digest('hex'), record.token_hash);
      await pumpUntil(async () => (await latest('User@example.test')).delivered_at !== null);
      assert.ok(
        smtp.accepted.some(
          (mail) =>
            mail.to === 'User@example.test' && mail.content.includes('Subject: Confirm your email'),
        ),
      );

      const credential = await db.pool.query(
        'SELECT password_hash FROM password_credentials WHERE account_id = $1',
        [record.account_id],
      );
      assert.ok(
        credential.rows[0].password_hash !== password,
        'Public registration must hash the password',
      );
      assert.equal(
        await app!.get(PasswordHasher).verify(password, credential.rows[0].password_hash),
        true,
      );
      assert.deepEqual(
        (
          await db.pool.query(
            "SELECT expires_at = created_at + interval '24 hours' AS expected_expiry FROM email_verifications WHERE id=$1",
            [record.id],
          )
        ).rows,
        [{ expected_expiry: true }],
      );
      await emailConflict('User@EXAMPLE.TEST', 'UnusedName');
      assert.deepEqual((await db.pool.query('SELECT user_name FROM profiles')).rows, profile.rows);
      assert.deepEqual(
        (
          await db.pool.query(
            'SELECT password_hash FROM password_credentials WHERE account_id = $1',
            [record.account_id],
          )
        ).rows,
        credential.rows,
      );
      assert.deepEqual(
        (await db.pool.query('SELECT count(*)::integer AS count FROM registration_mail_outbox'))
          .rows,
        [{ count: 1 }],
      );
      const conflict = await post('registration', {
        email: 'other@example.test',
        userName: 'mainuser',
        password,
      });
      assert.equal(conflict.status, 409);
      assert.deepEqual(
        (
          await db.pool.query(
            "SELECT count(*)::integer AS count FROM accounts WHERE email = 'other@example.test'",
          )
        ).rows,
        [{ count: 0 }],
      );
      await register('user@example.test', 'LocalCaseUser');
    });

    await t.test(
      'confirmation is single-use and rejects expired, revoked, mismatched or blocked accounts',
      async () => {
        const first = await latest('User@example.test');
        assert.equal(
          (await post('registration-confirmation', { confirmationCode: code(first) })).status,
          204,
        );
        await emailConflict('User@example.test', 'UnusedConfirmedName');
        assert.deepEqual(await latest('User@example.test'), first);
        assert.equal(
          (await post('registration-confirmation', { confirmationCode: code(first) })).status,
          400,
        );
        const confirmed = await db.pool.query(
          'SELECT email_verified_at FROM accounts WHERE id = $1',
          [first.account_id],
        );
        assert.ok(confirmed.rows[0].email_verified_at instanceof Date);
        for (const kind of ['expired', 'revoked', 'mismatch', 'blocked']) {
          const email = `${kind}@example.test`;
          await register(email, `${kind}User`);
          const record = await latest(email);
          if (kind === 'expired')
            await db.pool.query(
              "UPDATE email_verifications SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1",
              [record.id],
            );
          if (kind === 'revoked')
            await db.pool.query('UPDATE email_verifications SET revoked_at=now() WHERE id=$1', [
              record.id,
            ]);
          if (kind === 'mismatch')
            await db.pool.query(
              "UPDATE email_verifications SET email='different@example.test' WHERE id=$1",
              [record.id],
            );
          if (kind === 'blocked')
            await db.pool.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [
              record.account_id,
            ]);
          assert.equal(
            (await post('registration-confirmation', { confirmationCode: code(record) })).status,
            400,
          );
          assert.deepEqual(
            (
              await db.pool.query('SELECT email_verified_at FROM accounts WHERE id=$1', [
                record.account_id,
              ])
            ).rows,
            [{ email_verified_at: null }],
          );
        }
        assert.deepEqual(
          (await db.pool.query('SELECT count(*)::integer AS count FROM sessions')).rows,
          [{ count: 0 }],
        );
      },
    );

    await t.test('resend uses generic responses, cooldown, revocation and hourly cap', async () => {
      const email = 'resend@example.test';
      await register(email, 'ResendUser');
      const first = await latest(email);
      for (const address of [email, 'unknown@example.test']) {
        const response = await post('registration-email-resending', { email: address });
        assert.equal(response.status, 202);
        assert.deepEqual(await response.json(), { ok: true });
      }
      for (let expected = 2; expected <= 5; expected++) {
        await db.pool.query(
          "UPDATE email_verifications SET created_at=now()-interval '61 seconds' WHERE account_id=$1",
          [first.account_id],
        );
        assert.equal(
          (await post('registration-email-resending', { email: 'resend@EXAMPLE.TEST' })).status,
          202,
        );
        const count = await db.pool.query(
          'SELECT count(*)::integer AS count FROM email_verifications WHERE account_id=$1',
          [first.account_id],
        );
        assert.deepEqual(count.rows, [{ count: expected }]);
      }
      await db.pool.query(
        "UPDATE email_verifications SET created_at=now()-interval '61 seconds' WHERE account_id=$1",
        [first.account_id],
      );
      assert.equal((await post('registration-email-resending', { email })).status, 202);
      assert.deepEqual(
        (
          await db.pool.query(
            'SELECT count(*)::integer AS count FROM email_verifications WHERE account_id=$1',
            [first.account_id],
          )
        ).rows,
        [{ count: 5 }],
      );
      assert.equal(
        (await post('registration-confirmation', { confirmationCode: code(first) })).status,
        400,
      );
    });

    await t.test('SMTP failure remains durable and succeeds on a later retry', async () => {
      const email = 'retry@example.test';
      smtp.rejectedRecipients.add(email);
      await register(email, 'RetryUser');
      await pumpUntil(async () => {
        const record = await latest(email);
        return record.attempts > 0 && record.locked_until === null;
      });
      const failed = await latest(email);
      assert.equal(failed.delivered_at, null);
      assert.ok(failed.next_attempt_at.getTime() > Date.now());
      smtp.rejectedRecipients.delete(email);
      await db.pool.query(
        "UPDATE registration_mail_outbox SET next_attempt_at=now()-interval '1 second' WHERE verification_id=$1",
        [failed.id],
      );
      await pumpUntil(async () => (await latest(email)).delivered_at !== null);
      assert.ok(smtp.accepted.some((mail) => mail.to === email));
    });

    await t.test(
      'missing mail configuration disables registration without side effects',
      async () => {
        unconfigured = await createApp(readConfig({ DATABASE_URL: databaseUrl.toString() }));
        await unconfigured.listen(0, '127.0.0.1');
        const response = await fetch(`${await unconfigured.getUrl()}/api/v1/auth/registration`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'disabled@example.test',
            userName: 'DisabledUser',
            password,
          }),
        });
        assert.equal(response.status, 503);
        assert.deepEqual(
          (
            await db.pool.query(
              "SELECT count(*)::integer AS count FROM accounts WHERE email='disabled@example.test'",
            )
          ).rows,
          [{ count: 0 }],
        );
      },
    );
  } finally {
    try {
      await unconfigured?.close();
    } finally {
      try {
        await app?.close();
      } finally {
        try {
          await smtp.close();
        } finally {
          try {
            if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
          } finally {
            await admin.end();
          }
        }
      }
    }
  }
});
