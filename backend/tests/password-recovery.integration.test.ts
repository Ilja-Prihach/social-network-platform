import { io } from 'socket.io-client';
import { RecoveryMailWorker } from '../src/infrastructure/mail/recovery-mail.worker';
import { RecoveryTokens } from '../src/infrastructure/mail/recovery-tokens';
import { PasswordRecoveryService } from '../src/modules/identity/password-recovery.service';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import assert from 'node:assert/strict';
import { createHash, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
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
import { PasswordHasher } from '../src/modules/identity/password-hasher';
import { SessionsService } from '../src/modules/identity/sessions.service';
import { localSmtp } from './recovery-smtp.fixture';

test('password recovery: neutral requests, one-time reset and durable delivery', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `recovery_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'recovery-'));
  const smtp = await localSmtp();
  const key = randomBytes(32);
  const closes: Promise<void>[] = [];
  const track = (pool: Pool) =>
    pool.on('connect', (client) =>
      closes.push(new Promise<void>((done) => client.once('end', done))),
    );
  await admin.query(`CREATE DATABASE "${name}"`);
  const db = new Pool({ connectionString: url.toString(), max: 4 });
  track(db);
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await migrate(drizzle({ client: db }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    const passwordHash = await new PasswordHasher().hash('OldPassword1');
    const {
      rows: [actor],
    } = await db.query(`INSERT INTO accounts(email,email_verified_at)
      VALUES('Recovery@example.test',now()) RETURNING id`);
    await db.query("INSERT INTO profiles(account_id,user_name) VALUES($1,'RecoveryUser')", [
      actor.id,
    ]);
    await db.query('INSERT INTO password_credentials(account_id,password_hash) VALUES($1,$2)', [
      actor.id,
      passwordHash,
    ]);
    const cfg = {
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: 'http://localhost:3000' }),
      postImagesDirectory: directory,
      registration: {
        webUrl: 'http://localhost:3000',
        smtpUrl: smtp.url,
        from: 'noreply@example.test',
        outboxKey: key.toString('base64'),
      },
    };
    app = await createApp(cfg);
    track(app.get(DatabaseService).pool);
    await app.listen(0, '127.0.0.1');
    const worker = app.get(RecoveryMailWorker);
    clearInterval((worker as unknown as { timer: ReturnType<typeof setInterval> }).timer);
    const base = `${await app.getUrl()}/api/v1/auth`;
    const post = (path: string, body: unknown, cookie?: string, origin = cfg.registration.webUrl) =>
      fetch(`${base}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-CSRF-Protection': '1',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
      });
    const requests = () =>
      db.query(`SELECT r.*,o.encrypted_payload FROM password_recoveries r
      JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id ORDER BY r.created_at,r.id`);
    const token = (payload: string) => {
      const [, nonce, encrypted, tag] = payload.split('.');
      const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'));
      cipher.setAAD(Buffer.from('password-recovery-mail:v1'));
      cipher.setAuthTag(Buffer.from(tag, 'base64url'));
      const mail = JSON.parse(
        Buffer.concat([
          cipher.update(Buffer.from(encrypted, 'base64url')),
          cipher.final(),
        ]).toString(),
      );
      const link = new URL(mail.link);
      assert.equal(link.origin, cfg.registration.webUrl);
      assert.equal(link.pathname, '/ru/create-password');
      return link.searchParams.get('code')!;
    };
    const request = () =>
      post('password-recovery', { email: 'Recovery@example.test', locale: 'ru' });
    const age = () =>
      db.query("UPDATE password_recoveries SET created_at=created_at-interval '61 seconds'");
    await t.test(
      'known, missing, blocked and unverified requests have the same empty response',
      async () => {
        for (const email of ['Recovery@example.test', 'missing@example.test']) {
          const res = await post('password-recovery', {
            email,
            locale: 'ru',
            baseUrl: 'https://evil.test',
          });
          assert.equal(res.status, 204);
          assert.equal(await res.text(), '');
          assert.equal(res.headers.get('cache-control'), 'no-store');
        }
        assert.equal((await requests()).rowCount, 1);
        await request();
        assert.equal((await requests()).rowCount, 1);
        const rows = (await requests()).rows;
        assert.equal(Date.parse(rows[0].expires_at) - Date.parse(rows[0].created_at), 1800000);
        assert.equal(
          createHash('sha256').update(token(rows[0].encrypted_payload)).digest('hex'),
          rows[0].token_hash,
        );
      },
    );
    await t.test(
      'resend revokes earlier links; invalid origin and password do not mutate',
      async () => {
        const first = token((await requests()).rows[0].encrypted_payload);
        await age();
        assert.equal((await request()).status, 204);
        assert.equal(
          (await post('new-password', { newPassword: 'NewPassword2', recoveryCode: first })).status,
          400,
        );
        const current = token((await requests()).rows[1].encrypted_payload);
        assert.equal(
          (await post('new-password', { newPassword: 'short', recoveryCode: current })).status,
          400,
        );
        assert.equal(
          (
            await post(
              'new-password',
              { newPassword: 'NewPassword2', recoveryCode: current },
              undefined,
              'https://evil.test',
            )
          ).status,
          403,
        );
      },
    );
    await t.test(
      'one concurrent reset wins, revokes all old sessions, and permits only the new password',
      async () => {
        const sessions = app!.get(SessionsService);
        const old = await sessions.login({
          email: 'Recovery@example.test',
          password: 'OldPassword1',
        });
        const old2 = await sessions.login({
          email: 'Recovery@example.test',
          password: 'OldPassword1',
        });
        const socket = io(await app!.getUrl(), {
          path: '/api/v1/messaging/socket',
          addTrailingSlash: false,
          transports: ['websocket'],
          reconnection: false,
          auth: { expectedViewer: actor.id },
          extraHeaders: { Cookie: `session=${old.secret}`, Origin: cfg.registration.webUrl },
          autoConnect: false,
        });
        try {
          await new Promise<void>((done, reject) => {
            const timeout = setTimeout(() => reject(new Error('WS connection timeout')), 3000);
            socket.once('connect', () => {
              clearTimeout(timeout);
              done();
            });
            socket.once('connect_error', (error) => {
              clearTimeout(timeout);
              reject(error);
            });
            socket.connect();
          });
          const disconnected = new Promise<void>((done, reject) => {
            const timeout = setTimeout(() => reject(new Error('WS revocation timeout')), 3000);
            socket.once('disconnect', () => {
              clearTimeout(timeout);
              done();
            });
          });
          let streamClosed = false;
          const stream = app!
            .get(NotificationEventsService)
            .open(actor.id, async () => {}, new AbortController().signal)
            .subscribe({
              complete: () => {
                streamClosed = true;
              },
            });
          let revoked = 0;
          // An active listener models an already authenticated connection; HTTP is checked below.
          const stop = (
            sessions as unknown as {
              subscribeRevocation(id: string, listener: () => void): () => void;
            }
          ).subscribeRevocation(actor.id, () => revoked++);
          const code = token((await requests()).rows[1].encrypted_payload);
          const results = await Promise.all([
            post(
              'new-password',
              { newPassword: 'NewPassword2', recoveryCode: code },
              `session=${old.secret}`,
            ),
            post('new-password', { newPassword: 'NewPassword2', recoveryCode: code }),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [204, 400]);
          assert.equal(revoked, 1);
          stop();
          await disconnected;
          assert.equal(streamClosed, true);
          stream.unsubscribe();
          await assert.rejects(sessions.me(old.secret));
          await assert.rejects(sessions.me(old2.secret));
          await assert.rejects(
            sessions.login({ email: 'Recovery@example.test', password: 'OldPassword1' }),
          );
          const fresh = await sessions.login({
            email: 'Recovery@example.test',
            password: 'NewPassword2',
          });
          assert.equal((await sessions.me(fresh.secret)).userId, actor.id);
          assert.equal(
            (await post('new-password', { newPassword: 'OtherPassword3', recoveryCode: code }))
              .status,
            400,
          );
        } finally {
          socket.disconnect();
        }
      },
    );
    await t.test('Google-only account sets its first password once and revokes existing sessions', async () => {
      const service = app!.get(PasswordRecoveryService);
      const sessions = app!.get(SessionsService);
      const { rows: [google] } = await db.query(`INSERT INTO accounts(email,email_verified_at)
        VALUES('GoogleRecovery@example.test',now()) RETURNING id`);
      await db.query("INSERT INTO profiles(account_id,user_name) VALUES($1,'GoogleRecovery')", [google.id]);
      await db.query("INSERT INTO google_identities(sub,account_id) VALUES('recovery-sub',$1)", [google.id]);
      const secret = randomBytes(32).toString('base64url');
      await db.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)',
        [google.id, createHash('sha256').update(secret).digest('hex')]);
      await service.request('GoogleRecovery@EXAMPLE.TEST', 'ru');
      const outbox = () => db.query(`SELECT r.*,o.encrypted_payload FROM password_recoveries r
        JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id WHERE r.account_id=$1`, [google.id]);
      assert.equal((await outbox()).rowCount, 1);
      await service.request('GoogleRecovery@example.test', 'ru');
      assert.equal((await outbox()).rowCount, 1);
      const code = token((await outbox()).rows[0].encrypted_payload);
      // The first credential must roll back together with a failed session revocation.
      await db.query(`CREATE FUNCTION fail_google_reset() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test first password rollback'; END $$`);
      await db.query('CREATE TRIGGER google_reset_failure BEFORE UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION fail_google_reset()');
      try { await assert.rejects(service.complete(code, 'FirstGooglePassword1', secret)); }
      finally {
        await db.query('DROP TRIGGER google_reset_failure ON sessions');
        await db.query('DROP FUNCTION fail_google_reset()');
      }
      assert.equal((await db.query('SELECT 1 FROM password_credentials WHERE account_id=$1', [google.id])).rowCount, 0);
      assert.equal((await outbox()).rows[0].consumed_at, null);
      assert.equal((await sessions.me(secret)).userId, google.id);
      const results = await Promise.allSettled([
        service.complete(code, 'FirstGooglePassword1', secret),
        service.complete(code, 'OtherGooglePassword2', secret),
      ]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      assert.ok(results.some((result) => result.status === 'fulfilled' && result.value === true));
      const { rows: credentials } = await db.query('SELECT password_hash FROM password_credentials WHERE account_id=$1', [google.id]);
      assert.equal(credentials.length, 1);
      const hasher = app!.get(PasswordHasher);
      const firstWon = await hasher.verify('FirstGooglePassword1', credentials[0].password_hash);
      const password = firstWon ? 'FirstGooglePassword1' : 'OtherGooglePassword2';
      assert.equal(await hasher.verify(password, credentials[0].password_hash), true);
      await assert.rejects(sessions.me(secret));
      await assert.rejects(service.complete(code, 'ReplayedPassword3'));
      assert.equal((await sessions.me((await sessions.login({ email: 'GoogleRecovery@example.test', password })).secret)).userId, google.id);
      assert.equal((await db.query('SELECT sub FROM google_identities WHERE account_id=$1', [google.id])).rows[0].sub, 'recovery-sub');
    });
    await t.test('Google-only recovery rejects blocked, pending and unbound accounts', async () => {
      const service = app!.get(PasswordRecoveryService);
      const { rows: [google] } = await db.query(`INSERT INTO accounts(email,email_verified_at)
        VALUES('GoogleGuard@example.test',now()) RETURNING id`);
      const requestsFor = () => db.query('SELECT * FROM password_recoveries WHERE account_id=$1', [google.id]);
      await service.request('GoogleGuard@example.test', 'ru');
      assert.equal((await requestsFor()).rowCount, 0); // No password or Google binding.
      await db.query("INSERT INTO google_identities(sub,account_id) VALUES('guard-sub',$1)", [google.id]);
      for (const assignment of ['blocked_at=now()', 'blocked_at=NULL,email_verified_at=NULL']) {
        await db.query(`UPDATE accounts SET ${assignment} WHERE id=$1`, [google.id]);
        await service.request('GoogleGuard@example.test', 'ru');
        assert.equal((await requestsFor()).rowCount, 0);
      }
      await db.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1', [google.id]);
      await service.request('GoogleGuard@example.test', 'ru');
      const { rows: [mail] } = await db.query(`SELECT o.encrypted_payload FROM password_recoveries r
        JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id WHERE r.account_id=$1`, [google.id]);
      const code = token(mail.encrypted_payload);
      await db.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [google.id]);
      await assert.rejects(service.complete(code, 'BlockedPassword1'));
      await db.query('UPDATE accounts SET blocked_at=NULL,email_verified_at=NULL WHERE id=$1', [google.id]);
      await assert.rejects(service.complete(code, 'PendingPassword1'));
      assert.equal((await requestsFor()).rows[0].consumed_at, null);
      assert.equal((await db.query('SELECT 1 FROM password_credentials WHERE account_id=$1', [google.id])).rowCount, 0);
    });
    await t.test(
      'eligibility, expiry, SMTP retry, rollback and foreign cookie preservation',
      async () => {
        const service = app!.get(PasswordRecoveryService);
        const sessions = app!.get(SessionsService);
        // A fresh actor isolates this flow from the HTTP IP limiter tested above.
        const {
          rows: [other],
        } = await db.query(
          "INSERT INTO accounts(email,email_verified_at) VALUES('Mail@example.test',now()) RETURNING id",
        );
        await db.query("INSERT INTO profiles(account_id,user_name) VALUES($1,'MailUser')", [
          other.id,
        ]);
        await db.query('INSERT INTO password_credentials(account_id,password_hash) VALUES($1,$2)', [
          other.id,
          passwordHash,
        ]);
        for (const field of ['blocked_at', 'email_verified_at']) {
          await db.query(
            `UPDATE accounts SET ${field}=${field === 'blocked_at' ? 'now()' : 'NULL'} WHERE id=$1`,
            [other.id],
          );
          await service.request('Mail@example.test', 'ru');
          assert.equal(
            (await db.query('SELECT 1 FROM password_recoveries WHERE account_id=$1', [other.id]))
              .rowCount,
            0,
          );
          await db.query(
            `UPDATE accounts SET ${field}=${field === 'blocked_at' ? 'NULL' : 'now()'} WHERE id=$1`,
            [other.id],
          );
        }
        smtp.rejectedRecipients.add('Mail@example.test');
        await service.request('Mail@example.test', 'ru');
        const {
          rows: [row],
        } = await db.query(
          `SELECT r.*,o.encrypted_payload,o.id AS mail_id FROM password_recoveries r JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id WHERE r.account_id=$1`,
          [other.id],
        );
        const code = token(row.encrypted_payload);
        await worker.processOne();
        assert.equal(
          (
            await db.query('SELECT delivered_at FROM password_recovery_mail_outbox WHERE id=$1', [
              row.mail_id,
            ])
          ).rows[0].delivered_at,
          null,
        );
        smtp.rejectedRecipients.clear();
        await db.query(
          'UPDATE password_recovery_mail_outbox SET next_attempt_at=now() WHERE id=$1',
          [row.mail_id],
        );
        await worker.processOne();
        assert.ok(
          (
            await db.query('SELECT delivered_at FROM password_recovery_mail_outbox WHERE id=$1', [
              row.mail_id,
            ])
          ).rows[0].delivered_at,
        );
        const delivered = smtp.accepted.find((mail) => mail.to === 'Mail@example.test');
        assert.ok(delivered);
        assert.ok(delivered.content.replace(/=\r\n/g, '').replace(/=3D/g, '=').includes(code));
        assert.equal(
          new URL(app!.get(RecoveryTokens).decrypt(row.encrypted_payload).link).searchParams.get(
            'code',
          ),
          code,
        );
        await db.query(
          "UPDATE password_recoveries SET created_at=now()-interval '31 minutes',expires_at=now()-interval '1 minute' WHERE id=$1",
          [row.id],
        );
        await assert.rejects(service.complete(code, 'NewPassword2'));
        await service.request('Mail@example.test', 'ru');
        const latest = (
          await db.query(
            `SELECT o.encrypted_payload FROM password_recoveries r JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id WHERE r.account_id=$1 AND r.revoked_at IS NULL`,
            [other.id],
          )
        ).rows[0];
        const freshCode = token(latest.encrypted_payload);
        await db.query(
          `CREATE FUNCTION fail_recovery_revoke() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END $$`,
        );
        await db.query(
          `CREATE TRIGGER test_revoke_failure BEFORE UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION fail_recovery_revoke()`,
        );
        const otherSession = await sessions.login({
          email: 'Mail@example.test',
          password: 'OldPassword1',
        });
        try {
          await assert.rejects(service.complete(freshCode, 'NewPassword2'));
        } finally {
          await db.query('DROP TRIGGER test_revoke_failure ON sessions');
          await db.query('DROP FUNCTION fail_recovery_revoke()');
        }
        assert.equal((await sessions.me(otherSession.secret)).userId, other.id);
        const foreign = await sessions.login({
          email: 'Recovery@example.test',
          password: 'NewPassword2',
        });
        const hasher = app!.get(PasswordHasher);
        const originalHash = hasher.hash.bind(hasher);
        let resetHashed!: () => void, releaseReset!: () => void;
        const hashReady = new Promise<void>((done) => {
          resetHashed = done;
        });
        const hashGate = new Promise<void>((done) => {
          releaseReset = done;
        });
        hasher.hash = async (password) => {
          const result = await originalHash(password);
          resetHashed();
          await hashGate;
          return result;
        };
        try {
          const resetting = post(
            'new-password',
            { newPassword: 'MailPassword2', recoveryCode: freshCode },
            `session=${foreign.secret}`,
          );
          await hashReady;
          // Force login's transaction to commit before reset's transaction starts.
          const racing = await sessions.login({
            email: 'Mail@example.test',
            password: 'OldPassword1',
          });
          releaseReset();
          const res = await resetting;
          assert.equal(res.status, 204);
          assert.equal(res.headers.get('set-cookie'), null);
          await assert.rejects(sessions.me(racing.secret));
        } finally {
          releaseReset();
          hasher.hash = originalHash;
        }
        assert.equal((await sessions.me(foreign.secret)).userId, actor.id);
        await assert.rejects(sessions.me(otherSession.secret));
        await db.query(
          "UPDATE password_recoveries SET created_at=created_at-interval '61 seconds' WHERE account_id=$1",
          [other.id],
        );
        await service.request('Mail@example.test', 'ru');
        const {
          rows: [last],
        } = await db.query(
          `SELECT o.encrypted_payload FROM password_recoveries r
          JOIN password_recovery_mail_outbox o ON o.recovery_id=r.id WHERE r.account_id=$1 AND r.revoked_at IS NULL AND r.consumed_at IS NULL`,
          [other.id],
        );
        const originalVerify = hasher.verify.bind(hasher);
        let loginVerified!: () => void, releaseLogin!: () => void;
        const loginReady = new Promise<void>((done) => {
          loginVerified = done;
        });
        const loginGate = new Promise<void>((done) => {
          releaseLogin = done;
        });
        hasher.verify = async (password, hash) => {
          const result = await originalVerify(password, hash);
          loginVerified();
          await loginGate;
          return result;
        };
        try {
          const racing = sessions
            .login({ email: 'Mail@example.test', password: 'MailPassword2' })
            .then(
              () => false,
              () => true,
            );
          await loginReady;
          // Force reset to commit after the old hash was verified, before login rechecks it.
          await service.complete(token(last.encrypted_payload), 'FinalPassword3');
          releaseLogin();
          assert.equal(await racing, true);
        } finally {
          releaseLogin();
          hasher.verify = originalVerify;
        }
        assert.equal(
          (
            await sessions.me(
              (await sessions.login({ email: 'Mail@example.test', password: 'FinalPassword3' }))
                .secret,
            )
          ).userId,
          other.id,
        );
        const limited = await request();
        assert.equal(limited.status, 204);
        assert.equal((await request()).status, 429);
      },
    );
  } finally {
    await app?.close();
    await db.end();
    await Promise.all(closes);
    await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
    await smtp.close();
    await rm(directory, { recursive: true, force: true });
  }
});
