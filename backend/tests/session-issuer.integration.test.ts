import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/infrastructure/database/schema';
import { issueSession } from '../src/modules/identity/session-issuer';
import { discoveryFixture } from './discovery.fixture';

const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
const secretFrom = (actor: { headers: { Cookie: string } }) => actor.headers.Cookie.slice(8);

test('session issuance preserves the transactional security boundary', async (t) => {
  const f = await discoveryFixture();
  const db = drizzle({ client: f.db, schema });
  try {
    await t.test('fresh secrets are stored only as hashes with bounded metadata and schema TTL', async () => {
      const issued = await db.transaction((tx) => issueSession(tx, f.owner.id, undefined, {
        ipAddress: '203.0.113.42', userAgent: 'x'.repeat(700),
      }));
      assert.match(issued.secret, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(Buffer.from(issued.secret, 'base64url').length, 32);
      const { rows: [stored] } = await f.db.query(
        `SELECT *,extract(epoch FROM(expires_at-created_at))::int AS ttl
         FROM sessions WHERE token_hash=$1`, [digest(issued.secret)],
      );
      assert.ok(stored);
      assert.equal(stored.account_id, f.owner.id);
      assert.equal(stored.token_hash, digest(issued.secret));
      assert.equal(stored.ip_address, '203.0.113.42');
      assert.equal(stored.user_agent, 'x'.repeat(512));
      assert.equal(stored.ttl, 7776000);
      assert.equal(issued.expiresAt.getTime(), stored.expires_at.getTime());
      assert.equal(JSON.stringify(stored).includes(issued.secret), false);
      const next = await db.transaction((tx) => issueSession(tx, f.owner.id));
      assert.notEqual(next.secret, issued.secret);
    });
    await t.test('invalid IP and empty metadata become null while IPv6 remains valid', async () => {
      for (const [ipAddress, userAgent, expectedIp] of [
        ['203.0.113.42, 127.0.0.1', '', null],
        [undefined, undefined, null],
        ['2001:db8::1', 'Browser', '2001:db8::1'],
      ] as const) {
        const issued = await db.transaction((tx) => issueSession(tx, f.owner.id, undefined, {
          ipAddress, userAgent,
        }));
        const { rows: [stored] } = await f.db.query(
          'SELECT ip_address,user_agent FROM sessions WHERE token_hash=$1', [digest(issued.secret)],
        );
        assert.equal(stored.ip_address, expectedIp);
        assert.equal(stored.user_agent, userAgent || null);
      }
    });
    await t.test('only the presented old session is revoked, including cross-account replacement', async () => {
      const previous = secretFrom(f.other);
      const before = (await f.db.query('SELECT id,revoked_at FROM sessions ORDER BY id')).rows;
      await db.transaction((tx) => issueSession(tx, f.owner.id, previous));
      const { rows: [replaced] } = await f.db.query(
        'SELECT id,revoked_at FROM sessions WHERE token_hash=$1', [digest(previous)],
      );
      assert.ok(replaced.revoked_at instanceof Date);
      const after = (await f.db.query('SELECT id,revoked_at FROM sessions ORDER BY id')).rows;
      for (const old of before) {
        const current = after.find((row) => row.id === old.id);
        assert.ok(current);
        if (old.id !== replaced.id) assert.deepEqual(current, old);
      }
      await db.transaction((tx) => issueSession(tx, f.owner.id, previous));
      assert.deepEqual((await f.db.query(
        'SELECT id,revoked_at FROM sessions WHERE token_hash=$1', [digest(previous)],
      )).rows[0], replaced);
    });
    await t.test('caller rollback removes issuance and account changes and restores prior session', async () => {
      const before = (await f.db.query('SELECT * FROM sessions ORDER BY id')).rows;
      const accountCount = (await f.db.query('SELECT count(*)::int AS count FROM accounts')).rows;
      await assert.rejects(db.transaction(async (tx) => {
        const [account] = await tx.insert(schema.accounts)
          .values({ email: 'Rollback@example.test', emailVerifiedAt: new Date() })
          .returning({ id: schema.accounts.id });
        await issueSession(tx, account.id, secretFrom(f.followed));
        throw new Error('caller rollback marker');
      }), /caller rollback marker/);
      assert.deepEqual((await f.db.query('SELECT * FROM sessions ORDER BY id')).rows, before);
      assert.deepEqual((await f.db.query('SELECT count(*)::int AS count FROM accounts')).rows, accountCount);
    });
  } finally {
    await f.close();
  }
});
