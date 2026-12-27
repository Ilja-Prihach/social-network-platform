import assert from 'node:assert/strict';
import crypto, { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import * as schema from '../src/infrastructure/database/schema';
import { GoogleSigninService } from '../src/modules/identity/google-signin.service';
import { PublicHttpError } from '../src/shared/public-http-error';
import { discoveryFixture } from './discovery.fixture';

const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
const errorCode = (code: string) => (error: unknown) => {
  assert.ok(error instanceof PublicHttpError);
  assert.equal(error.getStatus(), 400);
  assert.equal((error.getResponse() as { error: { code: string } }).error.code, code);
  return true;
};

test('Google signin resolves subjects atomically without merging local accounts', async (t) => {
  const f = await discoveryFixture();
  const db = drizzle({ client: f.db, schema });
  const service = new GoogleSigninService({ db } as unknown as DatabaseService);
  async function intent() {
    const [row] = await db.insert(schema.googleOAuthIntents).values({
      stateHash: randomBytes(32).toString('hex'), browserHash: randomBytes(32).toString('hex'),
      nonceHash: randomBytes(32).toString('hex'), locale: 'ru', phase: 'exchanging',
      consumedAt: sql`now()`,
    }).returning({ id: schema.googleOAuthIntents.id });
    return { id: row.id, locale: 'ru' as const };
  }
  const counts = async () => (await f.db.query(`SELECT
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM profiles) AS profiles,
    (SELECT count(*)::int FROM sessions) AS sessions,
    (SELECT count(*)::int FROM google_identities) AS identities`)).rows[0];
  try {
    await t.test('new subject creates verified profile and ordinary session without password credential', async () => {
      const proof = await intent();
      const result = await service.resolve(proof, { sub: 'first-sub', email: 'New@example.test' },
        undefined, { ipAddress: '203.0.113.42', userAgent: 'Google browser' });
      assert.equal(result.kind, 'session');
      if (result.kind !== 'session') return;
      const { rows: [account] } = await f.db.query(`SELECT a.*,p.user_name,p.public_id,p.username_setup_required,
        (SELECT count(*)::int FROM password_credentials pc WHERE pc.account_id=a.id) AS credentials
        FROM accounts a JOIN profiles p ON p.account_id=a.id
        JOIN google_identities g ON g.account_id=a.id WHERE g.sub='first-sub'`);
      assert.equal(account.email, 'New@example.test');
      assert.ok(account.email_verified_at instanceof Date);
      assert.equal(account.blocked_at, null);
      assert.match(account.user_name, /^user_[a-f0-9]{1,25}$/);
      assert.ok(account.public_id > 0);
      assert.equal(account.credentials, 0);
      assert.equal(account.username_setup_required, true);
      assert.equal((await f.db.query('SELECT username_setup_required FROM profiles WHERE account_id=$1', [f.owner.id])).rows[0].username_setup_required, false);
      assert.equal(account.user_name.includes(account.id.replaceAll('-', '')), false);
      const { rows: [session] } = await f.db.query('SELECT * FROM sessions WHERE token_hash=$1', [digest(result.secret)]);
      assert.equal(session.account_id, account.id);
      assert.equal(session.ip_address, '203.0.113.42');
      assert.equal(session.user_agent, 'Google browser');
      assert.equal(session.expires_at.getTime(), result.expiresAt.getTime());
      assert.equal((await f.db.query('SELECT id FROM google_oauth_intents WHERE id=$1', [proof.id])).rowCount, 0);
      const returning = await service.resolve(await intent(), { sub: 'first-sub', email: 'FeedOther@example.test' });
      assert.equal(returning.kind, 'session');
      if (returning.kind !== 'session') return;
      assert.equal((await f.db.query('SELECT account_id FROM sessions WHERE token_hash=$1', [digest(returning.secret)])).rows[0].account_id, account.id);
      assert.equal((await f.db.query('SELECT email FROM accounts WHERE id=$1', [account.id])).rows[0].email, 'New@example.test');
    });
    await t.test('canonical email collision enters link stage without changing accounts or sessions', async () => {
      const before = await counts();
      const proof = await intent();
      const previous = f.owner.headers.Cookie.slice(8);
      assert.deepEqual(await service.resolve(proof, { sub: 'needs-link', email: 'FeedOwner@EXAMPLE.TEST' }, previous), { kind: 'link' });
      assert.deepEqual(await counts(), before);
      const { rows: [link] } = await f.db.query('SELECT * FROM google_oauth_intents WHERE id=$1', [proof.id]);
      assert.equal(link.phase, 'link');
      assert.equal(link.account_id, f.owner.id);
      assert.equal(link.google_sub, 'needs-link');
      assert.equal(link.google_email, 'FeedOwner@EXAMPLE.TEST');
      assert.equal((await f.db.query('SELECT revoked_at FROM sessions WHERE token_hash=$1', [digest(previous)])).rows[0].revoked_at, null);
    });
    await t.test('email local part remains case-sensitive', async () => {
      const result = await service.resolve(await intent(), { sub: 'local-case', email: 'feedowner@example.test' });
      assert.equal(result.kind, 'session');
    });
    await t.test('blocked and pending accounts cannot sign in by known subject or matching email', async () => {
      for (const [actor, subject] of [[f.other, 'blocked-sub'], [f.followed, 'pending-sub']] as const) {
        await f.db.query('INSERT INTO google_identities(sub,account_id) VALUES($1,$2)', [subject, actor.id]);
        await f.db.query(actor === f.other ? 'UPDATE accounts SET blocked_at=now() WHERE id=$1'
          : 'UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [actor.id]);
        const before = await counts();
        for (const identity of [
          { sub: subject, email: 'Different@example.test' },
          { sub: `unknown-${subject}`, email: `${actor === f.other ? 'FeedOther' : 'FeedFriend'}@example.test` },
        ]) {
          await assert.rejects(service.resolve(await intent(), identity), errorCode('GOOGLE_IDENTITY_INVALID'));
        }
        assert.deepEqual(await counts(), before);
      }
    });
    await t.test('expired, wrong-locale and replayed intents leave no account or previous-session side effects', async () => {
      const proof = await intent();
      await f.db.query(`UPDATE google_oauth_intents SET created_at=now()-interval '11 minutes',
        expires_at=now()-interval '1 minute' WHERE id=$1`, [proof.id]);
      const before = await counts();
      const previous = f.owner.headers.Cookie.slice(8);
      const identity = { sub: 'expired-sub', email: 'Expired@example.test' };
      await assert.rejects(service.resolve(proof, identity, previous), errorCode('GOOGLE_FLOW_INVALID'));
      await assert.rejects(service.resolve({ ...await intent(), locale: 'en' }, identity, previous), errorCode('GOOGLE_FLOW_INVALID'));
      assert.deepEqual(await counts(), before);
      assert.equal((await f.db.query('SELECT revoked_at FROM sessions WHERE token_hash=$1', [digest(previous)])).rows[0].revoked_at, null);
      const good = await intent();
      await service.resolve(good, { sub: 'once-sub', email: 'Once@example.test' });
      const after = await counts();
      await assert.rejects(service.resolve(good, { sub: 'once-sub', email: 'Once@example.test' }), errorCode('GOOGLE_FLOW_INVALID'));
      assert.deepEqual(await counts(), after);
    });
    await t.test('concurrent same subjects with different new emails create one account and no orphan loser', async () => {
      const before = await counts();
      const proofs = await Promise.all([intent(), intent()]);
      const outcomes = await Promise.all(proofs.map((proof, index) => service.resolve(proof, {
        sub: 'concurrent-sub', email: `Concurrent${index}@example.test`,
      })));
      assert.deepEqual(outcomes.map((item) => item.kind), ['session', 'session']);
      const after = await counts();
      assert.equal(after.accounts, before.accounts + 1);
      assert.equal(after.profiles, before.profiles + 1);
      assert.equal(after.identities, before.identities + 1);
      assert.equal(after.sessions, before.sessions + 2);
      const accountIds = await Promise.all(outcomes.map(async (result) => {
        assert.equal(result.kind, 'session');
        if (result.kind !== 'session') return;
        return (await f.db.query('SELECT account_id FROM sessions WHERE token_hash=$1', [digest(result.secret)])).rows[0].account_id;
      }));
      assert.equal(accountIds[0], accountIds[1]);
    });
    await t.test('concurrent distinct subjects sharing email produce one session and explicit link', async () => {
      const before = await counts();
      const proofs = await Promise.all([intent(), intent()]);
      const outcomes = await Promise.all(proofs.map((proof, index) => service.resolve(proof, {
        sub: `same-email-${index}`, email: 'Shared@example.test',
      })));
      assert.deepEqual(outcomes.map((item) => item.kind).sort(), ['link', 'session']);
      const after = await counts();
      assert.equal(after.accounts, before.accounts + 1);
      assert.equal(after.profiles, before.profiles + 1);
      assert.equal(after.identities, before.identities + 1);
      assert.equal(after.sessions, before.sessions + 1);
    });
    await t.test('generated username collision retries the whole transaction without orphan accounts', async (context) => {
      const existing = `user_${'a'.repeat(24)}`;
      await f.db.query('UPDATE profiles SET user_name=$1 WHERE account_id=$2', [existing, f.owner.id]);
      const original = crypto.randomBytes;
      let collision = true;
      context.mock.method(crypto, 'randomBytes', ((size: number) => {
        if (size === 12 && collision) { collision = false; return Buffer.from('a'.repeat(24), 'hex'); }
        return original(size);
      }) as typeof crypto.randomBytes);
      const before = await counts();
      assert.equal((await service.resolve(await intent(), { sub: 'username-retry', email: 'Username@example.test' })).kind, 'session');
      const after = await counts();
      assert.equal(after.accounts, before.accounts + 1);
      assert.equal(after.profiles, before.profiles + 1);
      assert.equal(after.identities, before.identities + 1);
    });
  } finally { await f.close(); }
});
