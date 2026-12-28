import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { PasswordHasher } from '../src/modules/identity/password-hasher';
import { SessionsService } from '../src/modules/identity/sessions.service';

const origin = 'http://localhost:3000';
const password = 'Password123!';
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');

interface AccountFixture {
  id: string;
  profileId: number;
  email: string;
  userName: string;
}

interface SessionRow {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  token_hash: string;
  created_at: Date;
  last_active_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  version: string;
}

function sessionCookie(response: Response, name = 'session'): string {
  const header = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(header, 'Successful login must set its HttpOnly session cookie');
  return header.split(';', 1)[0];
}

function secretFrom(cookie: string): string {
  const secret = cookie.slice(cookie.indexOf('=') + 1);
  assert.match(secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(secret, 'base64url').length, 32);
  return secret;
}

test('server sessions: authentication, expiry, renewal, revocation and HTTP boundaries', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to isolated PostgreSQL');
  const admin = new Pool({
    connectionString: process.env.TEST_DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 3000,
  });
  const databaseName = `sessions_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${databaseName}`;
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  let base = '';
  let fixtureHash = '';
  let sequence = 0;

  async function start(webOrigin = origin) {
    app = await createApp(
      readConfig({ DATABASE_URL: databaseUrl.toString(), PUBLIC_WEB_URL: webOrigin }),
    );
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  }

  function post(
    path: string,
    body: unknown = {},
    cookie?: string,
    headers: Record<string, string> = {},
  ) {
    return fetch(`${base}/api/v1/auth/${path}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Protection': '1',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
  }

  function me(cookie?: string) {
    return fetch(`${base}/api/v1/auth/me`, {
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(10000),
    });
  }

  function listSessions(cookie?: string, query = '') {
    return fetch(`${base}/api/v1/sessions${query}`, {
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(10000),
    });
  }

  function terminateSessions(path: string, cookie?: string, headers: Record<string, string> = {}) {
    return fetch(`${base}/api/v1/sessions/${path}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10000),
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Protection': '1',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
    });
  }

  function profileExists(profileId: number | string, cookie?: string) {
    return fetch(`${base}/api/v1/profiles/${profileId}`, {
      method: 'HEAD',
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(10000),
    });
  }

  function ownProfile(cookie?: string, query = '') {
    return fetch(`${base}/api/v1/users/profile${query}`, {
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(10000),
    });
  }

  function profileInput(account: AccountFixture) {
    return {
      userName: account.userName,
      firstName: 'Иван',
      lastName: 'Иванов',
      country: 'belarus',
      city: 'minsk',
      region: '',
      dateOfBirth: '2000-02-29',
      aboutMe: 'О себе',
    };
  }

  function putProfile(
    body: unknown,
    cookie?: string,
    headers: Record<string, string> = {},
    query = '',
  ) {
    return fetch(`${base}/api/v1/users/profile${query}`, {
      method: 'PUT',
      signal: AbortSignal.timeout(10000),
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Protection': '1',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
  }

  async function seed(options: { email?: string; verified?: boolean; blocked?: boolean } = {}) {
    sequence++;
    const account: AccountFixture = {
      id: randomUUID(),
      profileId: 0,
      email: options.email ?? `User_${sequence}@example.test`,
      userName: `SessionUser_${sequence}`,
    };
    const profile = await data!.query<{ public_id: number }>(
      `WITH account AS (
        INSERT INTO accounts (id,email,email_verified_at,blocked_at)
        VALUES ($1,$2,CASE WHEN $3 THEN now() ELSE NULL END,CASE WHEN $4 THEN now() ELSE NULL END)
        RETURNING id
      ), credential AS (
        INSERT INTO password_credentials (account_id,password_hash)
        SELECT id,$5 FROM account
      ) INSERT INTO profiles (account_id,user_name) SELECT id,$6 FROM account RETURNING public_id`,
      [
        account.id,
        account.email,
        options.verified ?? true,
        options.blocked ?? false,
        fixtureHash,
        account.userName,
      ],
    );
    account.profileId = profile.rows[0].public_id;
    return account;
  }

  async function login(account: AccountFixture, previous?: string) {
    const response = await post('login', { email: account.email, password }, previous);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return sessionCookie(response);
  }

  async function row(cookie: string): Promise<SessionRow> {
    const result = await data!.query<SessionRow>(
      'SELECT *,xmin::text AS version FROM sessions WHERE token_hash=$1',
      [digest(secretFrom(cookie))],
    );
    assert.equal(result.rowCount, 1);
    return result.rows[0];
  }

  async function agedSession(account: AccountFixture) {
    const secret = randomBytes(32).toString('base64url');
    await data!.query(
      `INSERT INTO sessions (account_id,token_hash,created_at,last_active_at,expires_at)
       VALUES ($1,$2,now()-interval '2 days',now()-interval '25 hours',now()+interval '89 days')`,
      [account.id, digest(secret)],
    );
    return `session=${secret}`;
  }

  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    data = new Pool({
      connectionString: databaseUrl.toString(),
      max: 2,
      connectionTimeoutMillis: 3000,
    });
    await migrate(drizzle(data), { migrationsFolder: resolve(__dirname, '../../migrations') });
    fixtureHash = await new PasswordHasher().hash(password);
    t.beforeEach(() => start());
    t.afterEach(async () => {
      await app?.close();
      app = undefined;
    });

    await t.test(
      'login stores bounded connection metadata without trusting forwarded IP',
      async () => {
        const account = await seed();
        for (const agent of ['Test browser', 'x'.repeat(700), '']) {
          const response = await post('login', { email: account.email, password }, undefined, {
            'User-Agent': agent,
            'X-Forwarded-For': '203.0.113.42',
          });
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), { ok: true });
          const record = await row(sessionCookie(response));
          assert.equal(record.ip_address, '127.0.0.1');
          assert.equal(record.user_agent, agent.slice(0, 512) || null);
        }
      },
    );

    await t.test(
      'session list isolates owners, keeps UUID identities and never writes',
      async () => {
        const owner = await seed();
        const foreign = await seed();
        const cookie = await login(owner);
        const second = await login(owner);
        const old = await agedSession(owner);
        await agedSession(foreign);
        const expired = await agedSession(owner);
        const revoked = await agedSession(owner);
        await data!.query(
          "UPDATE sessions SET created_at=now()-interval '92 days',last_active_at=now()-interval '91 days',expires_at=now()-interval '1 second' WHERE token_hash=$1",
          [digest(secretFrom(expired))],
        );
        await data!.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [
          digest(secretFrom(revoked)),
        ]);
        const before = await Promise.all([row(cookie), row(second), row(old)]);
        const response = await listSessions(cookie, `?accountId=${foreign.id}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('set-cookie'), null);
        const body = await response.json();
        assert.deepEqual(body, {
          current: {
            id: before[0].id,
            ip: before[0].ip_address,
            userAgent: before[0].user_agent,
            lastActive: before[0].last_active_at.toISOString(),
          },
          others: before.slice(1).map((record) => ({
            id: record.id,
            ip: record.ip_address,
            userAgent: record.user_agent,
            lastActive: record.last_active_at.toISOString(),
          })),
        });
        assert.equal(body.current.ip, body.others[0].ip);
        assert.equal(body.current.userAgent, body.others[0].userAgent);
        assert.equal(body.others[1].ip, null);
        assert.equal(body.others[1].userAgent, null);
        assert.deepEqual(await Promise.all([row(cookie), row(second), row(old)]), before);
        const swapped = await listSessions(second);
        assert.equal((await swapped.json()).current.id, before[1].id);
        await data!.query(
          `INSERT INTO sessions(account_id,token_hash)
         SELECT $1::uuid,md5($1::text || n::text) || md5(n::text || $1::text)
         FROM generate_series(1,128) AS n`,
          [owner.id],
        );
        assert.equal((await (await listSessions(cookie)).json()).others.length, 130);
      },
    );

    await t.test(
      'session revocation is owner-only and preserves current and foreign sessions',
      async () => {
        const owner = await seed();
        const cookie = await agedSession(owner);
        const other = await agedSession(owner);
        const third = await agedSession(owner);
        const foreign = await agedSession(await seed());
        const currentBefore = await row(cookie);
        const foreignBefore = await row(foreign);
        const target = (await row(other)).id;
        for (const id of [(await row(foreign)).id, randomUUID()])
          assert.equal((await terminateSessions(id, cookie)).status, 404);
        for (const id of ['bad', currentBefore.id.toUpperCase()])
          assert.equal((await terminateSessions(id, cookie)).status, 400);
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await terminateSessions(target, cookie);
          assert.equal(response.status, 204);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          assert.equal(await response.text(), '');
        }
        assert.equal((await me(other)).status, 401);
        assert.equal((await me(third)).status, 200);
        assert.equal((await terminateSessions('terminate-all', cookie)).status, 204);
        assert.equal((await terminateSessions('terminate-all', cookie)).status, 204);
        assert.equal((await me(third)).status, 401);
        assert.equal((await me(cookie)).status, 200);
        assert.equal((await me(foreign)).status, 200);
        assert.deepEqual(await row(cookie), currentBefore);
        assert.deepEqual(await row(foreign), foreignBefore);
        assert.equal((await (await listSessions(cookie)).json()).others.length, 0);
      },
    );

    await t.test('session revocation requires Origin, CSRF, JSON and a live session', async () => {
      const owner = await seed();
      const cookie = await agedSession(owner);
      const other = await agedSession(owner);
      const before = await row(other);
      assert.equal(
        (await terminateSessions('terminate-all', cookie, { 'X-Session-Id': randomUUID() })).status,
        409,
      );
      assert.equal(
        (await terminateSessions(before.id, cookie, { 'X-Session-Id': randomUUID() })).status,
        409,
      );
      for (const path of ['terminate-all', before.id]) {
        for (const headers of [
          { Origin: '' },
          { Origin: 'https://other.example' },
          { 'X-CSRF-Protection': '' },
        ] as Record<string, string>[]) {
          const response = await terminateSessions(path, cookie, headers);
          assert.equal(response.status, 403);
          assert.equal(response.headers.get('cache-control'), 'no-store');
        }
        assert.equal(
          (await terminateSessions(path, cookie, { 'Content-Type': 'text/plain' })).status,
          415,
        );
        assert.equal((await terminateSessions(path)).status, 401);
      }
      assert.deepEqual(await row(other), before);
    });

    await t.test(
      'revocation returns 401 when current session is revoked between authorization and update',
      async (context) => {
        const service = app!.get(SessionsService) as unknown as {
          activeSession(secret?: string): Promise<unknown>;
        };
        const original = service.activeSession.bind(service);
        for (const bulk of [false, true]) {
          const owner = await seed();
          const cookie = await agedSession(owner);
          const other = await agedSession(owner);
          const target = await row(other);
          let authorized = false;
          const stub = context.mock.method(service, 'activeSession', async (secret?: string) => {
            const actor = await original(secret);
            if (!authorized) {
              authorized = true;
              await data!.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [
                digest(secretFrom(cookie)),
              ]);
            }
            return actor;
          });
          try {
            assert.equal(
              (await terminateSessions(bulk ? 'terminate-all' : target.id, cookie)).status,
              401,
            );
            assert.equal((await row(other)).revoked_at, null);
          } finally {
            stub.mock.restore();
          }
        }
      },
    );

    await t.test(
      'session list rejects absent or malformed cookies without private data',
      async () => {
        for (const cookie of [undefined, 'session=bad']) {
          const response = await listSessions(cookie);
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
        }
      },
    );

    await t.test(
      'login works without SMTP, creates a private cookie and reads UUID identity',
      async () => {
        const account = await seed();
        const response = await post('login', { email: account.email, password });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { ok: true });
        const cookie = sessionCookie(response);
        const header = response.headers.getSetCookie()[0];
        assert.match(header, /;\s*HttpOnly/i);
        assert.match(header, /;\s*SameSite=Lax/i);
        assert.match(header, /;\s*Path=\//i);
        assert.doesNotMatch(header, /;\s*(Domain|Secure)(?:=|;|$)/i);
        const maxAge = Number(/Max-Age=(\d+)/i.exec(header)?.[1]);
        assert.ok(maxAge >= 90 * 86400 - 5 && maxAge <= 90 * 86400);
        const record = await row(cookie);
        assert.equal(record.token_hash, digest(secretFrom(cookie)));
        assert.notEqual(record.token_hash, secretFrom(cookie));
        assert.equal(record.revoked_at, null);
        assert.ok(record.expires_at.getTime() - record.created_at.getTime() <= 90 * 86400_000);
        assert.ok(record.expires_at.getTime() - record.created_at.getTime() > 89 * 86400_000);
        const current = await me(cookie);
        assert.equal(current.status, 200);
        assert.equal(current.headers.get('cache-control'), 'no-store');
        assert.equal(current.headers.get('set-cookie'), null);
        assert.deepEqual(await current.json(), {
          userId: account.id,
          profileId: account.profileId,
          userName: account.userName,
          email: account.email,
          isBlocked: false,
          usernameSetupRequired: false,
        });
        const signup = await post('registration', {
          email: 'NoMail@example.test',
          userName: 'NoMail',
          password,
        });
        assert.equal(
          signup.status,
          503,
          'Auth origin alone must not enable unconfigured email delivery',
        );
      },
    );

    await t.test(
      'own profile is selected only by the session and reads without writes',
      async () => {
        const owner = await seed();
        const other = await seed();
        const cookie = await agedSession(owner);
        const before = await row(cookie);
        const initial = await ownProfile(cookie);
        assert.equal(initial.status, 200);
        const defaults = await initial.json();
        assert.deepEqual(defaults, {
          id: owner.profileId,
          userName: owner.userName,
          firstName: '',
          lastName: '',
          country: null,
          city: null,
          region: '',
          dateOfBirth: null,
          aboutMe: '',
          avatars: [],
          createdAt: defaults.createdAt,
          userMetadata: { following: 0, followers: 0 },
        });
        assert.ok(Number.isFinite(Date.parse(defaults.createdAt)));
        await data!.query(
          `UPDATE profiles SET first_name='Иван',last_name='Иванов',country='belarus',city='minsk',
         region='',date_of_birth='2000-02-29',about_me='О себе' WHERE account_id=$1`,
          [owner.id],
        );
        for (const query of [
          '',
          `?accountId=${other.id}&profileId=${other.profileId}&userId=${other.id}`,
        ]) {
          const response = await ownProfile(cookie, query);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          const payload = await response.text();
          assert.deepEqual(JSON.parse(payload), {
            ...defaults,
            firstName: 'Иван',
            lastName: 'Иванов',
            country: 'belarus',
            city: 'minsk',
            dateOfBirth: '2000-02-29',
            aboutMe: 'О себе',
          });
          for (const privateValue of [
            owner.email,
            other.email,
            other.userName,
            owner.id,
            secretFrom(cookie),
            fixtureHash,
          ])
            assert.ok(
              !payload.includes(privateValue),
              'Profile must not disclose unrelated identity or credentials',
            );
        }
        assert.deepEqual(
          await row(cookie),
          before,
          'Profile GET must not renew or write the session',
        );
        for (const invalidCookie of [undefined, 'session=bad', `${cookie}; ${cookie}`]) {
          const response = await ownProfile(invalidCookie);
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.deepEqual(await response.json(), {
            error: { code: 'UNAUTHENTICATED', message: 'Authentication is required' },
          });
        }
      },
    );

    await t.test(
      'profile PUT updates only its owner, clears fields and preserves session/identity',
      async () => {
        const owner = await seed();
        const other = await seed();
        const cookie = await agedSession(owner);
        const sessionBefore = await row(cookie);
        const before = await (await ownProfile(cookie)).json();
        const otherBefore = (
          await data!.query('SELECT * FROM profiles WHERE account_id=$1', [other.id])
        ).rows;
        const updatedName = `Updated_${sequence}`;
        const response = await putProfile(
          { ...profileInput(owner), userName: updatedName },
          cookie,
          {},
          `?accountId=${other.id}&profileId=${other.profileId}`,
        );
        assert.equal(response.status, 204);
        assert.equal(await response.text(), '');
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('set-cookie'), null);
        const after = await (await ownProfile(cookie)).json();
        assert.deepEqual(after, { ...before, ...profileInput(owner), userName: updatedName });
        assert.equal((await (await me(cookie)).json()).userName, updatedName);
        assert.deepEqual(
          (await data!.query('SELECT * FROM profiles WHERE account_id=$1', [other.id])).rows,
          otherBefore,
        );
        const invalid = await putProfile(
          { ...profileInput(owner), accountId: other.id, email: other.email },
          cookie,
        );
        assert.equal(invalid.status, 400);
        assert.deepEqual(await (await ownProfile(cookie)).json(), after);
        assert.equal(
          (
            await putProfile(
              { userName: updatedName, firstName: 'Иван', lastName: 'Иванов' },
              cookie,
            )
          ).status,
          204,
        );
        const cleared = await (await ownProfile(cookie)).json();
        assert.equal(cleared.dateOfBirth, null);
        assert.equal(cleared.country, null);
        assert.equal(cleared.city, null);
        assert.equal(cleared.aboutMe, '');
        assert.deepEqual(await row(cookie), sessionBefore);
      },
    );

    await t.test(
      'profile PUT rejects guest, CSRF, invalid fields and taken names without partial writes',
      async () => {
        const owner = await seed();
        const other = await seed();
        const cookie = await agedSession(owner);
        const before = await (await ownProfile(cookie)).json();
        assert.equal((await putProfile(profileInput(owner))).status, 401);
        assert.equal((await putProfile(profileInput(owner), 'session=bad')).status, 401);
        const csrfHeaders: Array<Record<string, string>> = [
          { Origin: '' },
          { Origin: 'null' },
          { Origin: 'https://attacker.example.test' },
          { 'X-CSRF-Protection': '' },
        ];
        for (const headers of csrfHeaders) {
          const response = await putProfile(profileInput(owner), cookie, headers);
          assert.equal(response.status, 403);
          assert.equal(response.headers.get('cache-control'), 'no-store');
        }
        assert.equal(
          (await putProfile(profileInput(owner), cookie, { 'Content-Type': 'text/plain' })).status,
          415,
        );
        const invalid = await putProfile(
          { ...profileInput(owner), firstName: ' ', country: 'poland', city: 'minsk' },
          cookie,
        );
        assert.equal(invalid.status, 400);
        const fields = (await invalid.json()).error.fields;
        assert.ok(fields.firstName && fields.city);
        const conflict = await putProfile(
          { ...profileInput(owner), userName: other.userName.toLowerCase() },
          cookie,
        );
        assert.equal(conflict.status, 409);
        assert.equal(conflict.headers.get('cache-control'), 'no-store');
        assert.equal((await conflict.json()).error.code, 'USERNAME_UNAVAILABLE');
        assert.deepEqual(await (await ownProfile(cookie)).json(), before);
      },
    );

    await t.test(
      'concurrent profile username claims have one winner and one complete rollback',
      async () => {
        const first = await seed();
        const second = await seed();
        const cookies = await Promise.all([agedSession(first), agedSession(second)]);
        const sharedName = `Shared_${sequence}`;
        const responses = await Promise.all(
          [first, second].map((account, index) =>
            putProfile({ ...profileInput(account), userName: sharedName }, cookies[index]),
          ),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [204, 409]);
        for (let index = 0; index < 2; index++) {
          const profile = await (await ownProfile(cookies[index])).json();
          if (responses[index].status === 204) {
            assert.equal(profile.userName, sharedName);
            assert.equal(profile.firstName, 'Иван');
          } else {
            assert.equal(profile.userName, [first, second][index].userName);
            assert.equal(profile.firstName, '');
          }
        }
      },
    );

    await t.test(
      'profile existence reveals no private data and never renews the session',
      async () => {
        const owner = await seed();
        const other = await seed();
        assert.ok(Number.isInteger(owner.profileId) && owner.profileId > 0);
        assert.notEqual(owner.profileId, other.profileId);
        const cookie = await agedSession(owner);
        const before = await row(cookie);
        for (const target of [owner, other]) {
          const response = await profileExists(target.profileId, cookie);
          assert.equal(response.status, 200);
          assert.equal(await response.text(), '');
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('set-cookie'), null);
          const headers = JSON.stringify([...response.headers]);
          for (const privateValue of [target.email, target.userName, target.id, secretFrom(cookie)])
            assert.ok(
              !headers.includes(privateValue),
              'HEAD must not disclose identity or secrets',
            );
        }
        assert.deepEqual(
          await row(cookie),
          before,
          'Existence checks must not renew or write sessions',
        );
        for (const invalid of [
          '0',
          '-1',
          '1.5',
          '1e2',
          'abc',
          '2147483648',
          '9'.repeat(100),
          randomUUID(),
        ]) {
          const response = await profileExists(invalid, cookie);
          assert.equal(response.status, 404, invalid);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(await response.text(), '');
        }
        const missing = await profileExists(2147483647, cookie);
        assert.equal(missing.status, 404);
        assert.equal(missing.headers.get('cache-control'), 'no-store');
        assert.equal(await missing.text(), '');
      },
    );

    await t.test(
      'profile existence requires a live session and hides inactive target accounts',
      async () => {
        const owner = await seed();
        const target = await seed();
        const cookie = await agedSession(owner);
        for (const options of [{ blocked: true }, { verified: false }]) {
          const inactive = await seed(options);
          const response = await profileExists(inactive.profileId, cookie);
          assert.equal(response.status, 404);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(await response.text(), '');
        }
        for (const invalidCookie of [undefined, 'session=bad', `${cookie}; ${cookie}`]) {
          for (const targetId of [target.profileId, 'invalid']) {
            const response = await profileExists(targetId, invalidCookie);
            assert.equal(response.status, 401);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.equal(await response.text(), '');
          }
        }
        for (const kind of ['expired', 'revoked', 'blocked', 'unverified']) {
          const actor = await seed();
          const actorCookie = await agedSession(actor);
          if (kind === 'expired')
            await data!.query(
              "UPDATE sessions SET created_at=now()-interval '92 days',last_active_at=now()-interval '91 days',expires_at=now()-interval '1 second' WHERE token_hash=$1",
              [digest(secretFrom(actorCookie))],
            );
          if (kind === 'revoked')
            await data!.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [
              digest(secretFrom(actorCookie)),
            ]);
          if (kind === 'blocked')
            await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [actor.id]);
          if (kind === 'unverified')
            await data!.query('UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [actor.id]);
          const response = await profileExists(target.profileId, actorCookie);
          assert.equal(response.status, 401, kind);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(await response.text(), '');
          const own = await ownProfile(actorCookie);
          assert.equal(own.status, 401, kind);
          assert.equal(own.headers.get('cache-control'), 'no-store');
          const listed = await listSessions(actorCookie);
          assert.equal(listed.status, 401, kind);
          assert.equal(listed.headers.get('cache-control'), 'no-store');
          assert.equal((await terminateSessions('terminate-all', actorCookie)).status, 401, kind);
          assert.equal((await terminateSessions(randomUUID(), actorCookie)).status, 401, kind);
          const deniedUpdate = await putProfile(profileInput(actor), actorCookie);
          assert.equal(deniedUpdate.status, 401, kind);
          assert.equal(deniedUpdate.headers.get('cache-control'), 'no-store');
        }
      },
    );

    await t.test(
      'bad, unknown, unverified and blocked credentials have the same public denial',
      async () => {
        const valid = await seed();
        const pending = await seed({ verified: false });
        const blocked = await seed({ blocked: true });
        let expected: unknown;
        for (const input of [
          { email: valid.email, password: 'Incorrect123' },
          { email: 'Unknown@example.test', password },
          { email: pending.email, password },
          { email: blocked.email, password },
        ]) {
          const response = await post('login', input);
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('set-cookie'), null);
          const body = (await response.json()) as { error: { code: string } };
          assert.equal(body.error.code, 'INVALID_CREDENTIALS');
          if (expected) assert.deepEqual(body, expected);
          expected = body;
        }
        const records = await data!.query(
          'SELECT count(*)::integer AS total FROM sessions WHERE account_id=ANY($1::uuid[])',
          [[valid.id, pending.id, blocked.id]],
        );
        assert.equal(records.rows[0].total, 0);
      },
    );

    await t.test('email domains ignore case while local parts preserve it', async () => {
      const upper = await seed({ email: 'CaseUser@example.test' });
      const lower = await seed({ email: 'caseuser@example.test' });
      for (const account of [upper, lower]) {
        const response = await post('login', {
          email: account.email.replace('example.test', 'EXAMPLE.TEST'),
          password,
        });
        assert.equal(response.status, 200);
        assert.equal(
          ((await (await me(sessionCookie(response))).json()) as { userId: string }).userId,
          account.id,
        );
      }
      assert.equal((await post('login', { email: 'CASEUSER@example.test', password })).status, 401);
    });

    await t.test('login attempts are bounded per email identity and per client IP', async () => {
      const account = await seed();
      for (let attempt = 0; attempt < 5; attempt++) {
        const email =
          attempt % 2 ? account.email.replace('example.test', 'EXAMPLE.TEST') : account.email;
        assert.equal((await post('login', { email, password: 'WrongPassword1' })).status, 401);
      }
      assert.equal((await post('login', { email: account.email, password })).status, 429);
      for (let attempt = 0; attempt < 4; attempt++) {
        assert.equal(
          (await post('login', { email: `Unknown_${attempt}@example.test`, password })).status,
          401,
        );
      }
      assert.equal(
        (await post('login', { email: 'AnotherUnknown@example.test', password })).status,
        429,
      );
      const records = await data!.query(
        'SELECT count(*)::integer AS total FROM sessions WHERE account_id=$1',
        [account.id],
      );
      assert.equal(records.rows[0].total, 0);
    });

    await t.test(
      '/me is pure reading; renewal writes daily and returns the remaining server cooldown',
      async () => {
        const cookie = await agedSession(await seed());
        const before = await row(cookie);
        assert.equal((await me(cookie)).status, 200);
        assert.deepEqual(await row(cookie), before, '/me must not touch the row or its expiry');
        const renewed = await post('session/renew', {}, cookie);
        assert.equal(renewed.status, 200);
        const renewedBody = (await renewed.json()) as { renewAfterSeconds: number };
        assert.ok(renewedBody.renewAfterSeconds >= 86395 && renewedBody.renewAfterSeconds <= 86400);
        const after = await row(cookie);
        assert.ok(after.last_active_at > before.last_active_at);
        assert.ok(after.expires_at > before.expires_at);
        assert.equal(after.expires_at.getTime() - after.last_active_at.getTime(), 90 * 86400_000);
        const maxAge = Number(/Max-Age=(\d+)/i.exec(renewed.headers.get('set-cookie') ?? '')?.[1]);
        assert.ok(maxAge > 89 * 86400 && maxAge <= 90 * 86400);
        const repeated = await Promise.all([
          post('session/renew', {}, cookie),
          post('session/renew', {}, cookie),
        ]);
        assert.ok(repeated.every((response) => response.status === 200));
        assert.deepEqual(
          await row(cookie),
          after,
          'Parallel tabs must not bypass the daily write cap',
        );
        await data!.query(
          "UPDATE sessions SET last_active_at=now()-interval '12 hours' WHERE token_hash=$1",
          [digest(secretFrom(cookie))],
        );
        const halfway = await row(cookie);
        const noOp = await post('session/renew', {}, cookie);
        assert.equal(noOp.status, 200);
        assert.equal(noOp.headers.get('set-cookie'), null);
        const remaining = (await noOp.json()) as { renewAfterSeconds: number };
        assert.ok(remaining.renewAfterSeconds >= 43195 && remaining.renewAfterSeconds <= 43200);
        assert.deepEqual(await row(cookie), halfway);
      },
    );

    await t.test(
      'expiry, revocation and account state are checked on every read and renewal',
      async () => {
        for (const kind of ['expired', 'revoked', 'blocked', 'unverified']) {
          const account = await seed();
          const cookie = await agedSession(account);
          if (kind === 'expired')
            await data!.query(
              "UPDATE sessions SET created_at=now()-interval '92 days',last_active_at=now()-interval '91 days',expires_at=now()-interval '1 second' WHERE token_hash=$1",
              [digest(secretFrom(cookie))],
            );
          if (kind === 'revoked')
            await data!.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [
              digest(secretFrom(cookie)),
            ]);
          if (kind === 'blocked')
            await data!.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [account.id]);
          if (kind === 'unverified')
            await data!.query('UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [
              account.id,
            ]);
          const before = await row(cookie);
          assert.equal((await me(cookie)).status, 401, kind);
          assert.equal((await post('session/renew', {}, cookie)).status, 401, kind);
          assert.deepEqual(
            await row(cookie),
            before,
            'Rejected renew must not modify or revive the row',
          );
        }
        for (const cookie of [
          undefined,
          'session=bad',
          `session=${randomBytes(32).toString('base64url')}`,
        ]) {
          assert.equal((await me(cookie)).status, 401);
          assert.equal((await post('session/renew', {}, cookie)).status, 401);
        }
      },
    );

    await t.test(
      'logout revokes the server session, clears the cookie and is idempotent',
      async () => {
        const cookie = await login(await seed());
        const response = await post('logout', {}, cookie);
        assert.equal(response.status, 204);
        assert.match(response.headers.get('set-cookie') ?? '', /session=;.*Max-Age=0/i);
        assert.ok((await row(cookie)).revoked_at instanceof Date);
        assert.equal((await me(cookie)).status, 401);
        assert.equal((await post('session/renew', {}, cookie)).status, 401);
        assert.equal((await post('logout', {}, cookie)).status, 204);
        assert.equal((await post('logout')).status, 204);
      },
    );

    await t.test(
      're-login replaces the presented session and concurrent account swaps do not deadlock',
      async () => {
        const first = await seed();
        const second = await seed();
        const firstCookie = await login(first);
        const secondCookie = await login(second);
        const responses = await Promise.all([
          post('login', { email: first.email, password }, secondCookie),
          post('login', { email: second.email, password }, firstCookie),
        ]);
        for (const response of responses) assert.equal(response.status, 200);
        const newCookies = responses.map((response) => sessionCookie(response));
        assert.ok(newCookies.every((cookie) => cookie !== firstCookie && cookie !== secondCookie));
        assert.equal((await me(firstCookie)).status, 401);
        assert.equal((await me(secondCookie)).status, 401);
        for (const cookie of newCookies) assert.equal((await me(cookie)).status, 200);
        const same = await Promise.all([
          post('login', { email: first.email, password }, newCookies[0]),
          post('login', { email: first.email, password }, newCookies[0]),
        ]);
        assert.ok(same.every((response) => response.status === 200));
        assert.equal((await me(newCookies[0])).status, 401);
      },
    );

    await t.test('a credential change during scrypt prevents session creation', async (context) => {
      const account = await seed();
      const hasher = app!.get(PasswordHasher);
      const verify = hasher.verify.bind(hasher);
      let verified!: () => void;
      let resume!: () => void;
      const entered = new Promise<void>((resolve) => {
        verified = resolve;
      });
      const continuation = new Promise<void>((resolve) => {
        resume = resolve;
      });
      context.mock.method(hasher, 'verify', async (candidate: string, encoded: string) => {
        const result = await verify(candidate, encoded);
        verified();
        await continuation;
        return result;
      });
      const pending = post('login', { email: account.email, password });
      try {
        await Promise.race([
          entered,
          pending.then(() => assert.fail('Login completed without the password-check barrier')),
        ]);
        await data!.query(
          "UPDATE password_credentials SET password_hash=password_hash||'changed',updated_at=now() WHERE account_id=$1",
          [account.id],
        );
      } finally {
        resume();
      }
      assert.equal((await pending).status, 401);
      assert.equal(
        (
          await data!.query('SELECT count(*)::integer AS total FROM sessions WHERE account_id=$1', [
            account.id,
          ])
        ).rows[0].total,
        0,
      );
    });

    await t.test('renewal racing logout never restores access', async () => {
      const cookie = await agedSession(await seed());
      const lock = await data!.connect();
      let responses: Promise<Response[]> | undefined;
      try {
        await lock.query('BEGIN');
        await lock.query('SELECT id FROM sessions WHERE token_hash=$1 FOR UPDATE', [
          digest(secretFrom(cookie)),
        ]);
        responses = Promise.all([post('session/renew', {}, cookie), post('logout', {}, cookie)]);
        let blocked = false;
        for (let attempt = 0; attempt < 100; attempt++) {
          const waiting = await data!.query(
            "SELECT count(*)::integer AS total FROM pg_stat_activity WHERE datname=current_database() AND application_name='social-network-backend' AND wait_event_type='Lock'",
          );
          if (waiting.rows[0].total >= 2) {
            blocked = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.ok(blocked, 'Both HTTP operations must overlap while waiting on the session lock');
      } finally {
        await lock.query('ROLLBACK');
        lock.release();
      }
      assert.ok(responses);
      const [renewed, logout] = await responses;
      assert.ok([200, 401].includes(renewed.status));
      assert.equal(logout.status, 204);
      assert.ok((await row(cookie)).revoked_at);
      assert.equal((await me(cookie)).status, 401);
      assert.equal((await post('session/renew', {}, cookie)).status, 401);
    });

    await t.test(
      'CSRF, cookie ambiguity and HTTPS cookie attributes enforce the browser boundary',
      async () => {
        const account = await seed();
        const cookie = await login(account);
        const deniedHeaders: Array<Record<string, string>> = [
          { Origin: '' },
          { Origin: 'null' },
          { Origin: 'https://attacker.example.test', 'X-Forwarded-Host': 'localhost:3000' },
          { 'X-CSRF-Protection': '' },
        ];
        for (const path of ['login', 'logout', 'session/renew']) {
          for (const headers of deniedHeaders)
            assert.equal(
              (await post(path, { email: account.email, password }, cookie, headers)).status,
              403,
            );
        }
        const duplicate = `${cookie}; ${cookie}`;
        assert.equal((await me(duplicate)).status, 401);
        assert.equal((await post('session/renew', {}, duplicate)).status, 401);
        await app!.close();
        app = undefined;
        await start('https://social.example.test');
        const secure = await post('login', { email: account.email, password }, undefined, {
          Origin: 'https://social.example.test',
        });
        assert.equal(secure.status, 200);
        const header = secure.headers
          .getSetCookie()
          .find((value) => value.startsWith('__Host-session='));
        assert.ok(header);
        assert.match(header, /;\s*Secure/i);
        assert.match(header, /;\s*HttpOnly/i);
        assert.match(header, /;\s*Path=\//i);
        assert.doesNotMatch(header, /;\s*Domain=/i);
      },
    );

    await t.test('database failure cannot be reported as successful server logout', async () => {
      const account = await seed();
      const cookie = await login(account);
      const profileBefore = await (await ownProfile(cookie)).json();
      const pool = app!.get(DatabaseService).pool;
      const clients: PoolClient[] = [];
      try {
        for (let index = 0; index < pool.options.max!; index++) clients.push(await pool.connect());
        const response = await post('logout', {}, cookie);
        assert.ok(response.status >= 500);
        assert.equal(response.headers.get('set-cookie'), null);
        const [existence, own, update, listed, terminateOne, terminateAll] = await Promise.all([
          profileExists(2147483647, cookie),
          ownProfile(cookie),
          putProfile(profileInput(account), cookie),
          listSessions(cookie),
          terminateSessions(randomUUID(), cookie),
          terminateSessions('terminate-all', cookie),
        ]);
        assert.ok(existence.status >= 500, 'Database failure is not a missing profile');
        assert.equal(existence.headers.get('cache-control'), 'no-store');
        assert.equal(await existence.text(), '');
        assert.ok(own.status >= 500, 'Database failure is not a guest or missing own profile');
        assert.equal(own.headers.get('cache-control'), 'no-store');
        assert.equal(own.headers.get('set-cookie'), null);
        assert.ok(update.status >= 500, 'Database failure is not a successful profile save');
        assert.equal(update.headers.get('cache-control'), 'no-store');
        assert.ok(listed.status >= 500, 'Database failure is not an empty session list');
        assert.equal(listed.headers.get('cache-control'), 'no-store');
        assert.equal(listed.headers.get('set-cookie'), null);
        for (const failed of [terminateOne, terminateAll]) {
          assert.ok(failed.status >= 500, 'Database failure is not successful revocation');
          assert.equal(failed.headers.get('cache-control'), 'no-store');
          assert.equal(failed.headers.get('set-cookie'), null);
        }
      } finally {
        for (const client of clients) client.release();
      }
      assert.deepEqual(await (await ownProfile(cookie)).json(), profileBefore);
      assert.equal(
        (await me(cookie)).status,
        200,
        'Failed logout must not silently destroy client identity',
      );
    });
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        await data?.end();
      } finally {
        try {
          if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
        } finally {
          await admin.end();
        }
      }
    }
  }
});
