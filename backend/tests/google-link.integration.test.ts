import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import * as schema from '../src/infrastructure/database/schema';
import { GoogleIntentsService } from '../src/modules/identity/google-intents.service';
import { GoogleLinkService } from '../src/modules/identity/google-link.service';
import { PasswordHasher } from '../src/modules/identity/password-hasher';
import { PublicHttpError } from '../src/shared/public-http-error';
import { discoveryFixture } from './discovery.fixture';

const password = 'Password123!';
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
const publicCode = (code: string, status = 400) => (error: unknown) => {
  assert.ok(error instanceof PublicHttpError);
  assert.equal(error.getStatus(), status);
  assert.equal((error.getResponse() as { error: { code: string } }).error.code, code);
  assert.equal(error.cause, undefined);
  return true;
};

test('Google linking requires current password proof and commits exactly one binding and session', async (t) => {
  const f = await discoveryFixture();
  const database = { db: drizzle({ client: f.db, schema }), pool: f.db } as unknown as DatabaseService;
  const hasher = new PasswordHasher();
  const service = new GoogleLinkService(database, new GoogleIntentsService(database), hasher);
  const hash = await hasher.hash(password);
  let sequence = 0;
  async function actor(credential = true) {
    const userName = `LinkTest${++sequence}`;
    const { rows: [account] } = await f.db.query(
      'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id,email', [`${userName}@example.test`],
    );
    await f.db.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [account.id, userName]);
    if (credential) await f.db.query('INSERT INTO password_credentials(account_id,password_hash) VALUES($1,$2)', [account.id, hash]);
    return account as { id: string; email: string };
  }
  async function proof(account: { id: string; email: string }, sub = `subject-${++sequence}`) {
    const browser = randomBytes(32).toString('base64url');
    const { rows: [intent] } = await f.db.query(`INSERT INTO google_oauth_intents
      (state_hash,browser_hash,nonce_hash,locale,phase,consumed_at,google_sub,google_email,account_id)
      VALUES($1,$2,$3,'ru','link',now(),$4,$5,$6) RETURNING id`,
    [randomBytes(32).toString('hex'), digest(browser), randomBytes(32).toString('hex'), sub, account.email, account.id]);
    return { id: intent.id as string, browser, sub };
  }
  const counts = async () => (await f.db.query(`SELECT
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM profiles) AS profiles,
    (SELECT count(*)::int FROM sessions) AS sessions,
    (SELECT count(*)::int FROM google_identities) AS identities`)).rows[0];
  const previous = f.owner.headers.Cookie.slice(8);
  try {
    await t.test('valid password links the existing profile and replaces only the presented session', async () => {
      const account = await actor(); const flow = await proof(account);
      const before = await counts();
      const profile = (await f.db.query('SELECT * FROM profiles WHERE account_id=$1', [account.id])).rows;
      const issued = await service.complete(flow.browser, password, previous, { ipAddress: '203.0.113.42', userAgent: 'Linked browser' });
      const after = await counts();
      assert.deepEqual(after, { ...before, sessions: before.sessions + 1, identities: before.identities + 1 });
      assert.deepEqual((await f.db.query('SELECT * FROM profiles WHERE account_id=$1', [account.id])).rows, profile);
      const { rows: [stored] } = await f.db.query('SELECT * FROM sessions WHERE token_hash=$1', [digest(issued.secret)]);
      assert.equal(stored.account_id, account.id);
      assert.equal(stored.ip_address, '203.0.113.42');
      assert.equal(stored.user_agent, 'Linked browser');
      assert.equal(stored.expires_at.getTime(), issued.expiresAt.getTime());
      assert.equal((await f.db.query('SELECT account_id FROM google_identities WHERE sub=$1', [flow.sub])).rows[0].account_id, account.id);
      assert.equal((await f.db.query('SELECT id FROM google_oauth_intents WHERE id=$1', [flow.id])).rowCount, 0);
      assert.ok((await f.db.query('SELECT revoked_at FROM sessions WHERE token_hash=$1', [digest(previous)])).rows[0].revoked_at);
      assert.equal((await f.db.query('SELECT revoked_at FROM sessions WHERE token_hash=$1', [digest(f.other.headers.Cookie.slice(8))])).rows[0].revoked_at, null);
      await assert.rejects(service.complete(flow.browser, password), publicCode('GOOGLE_FLOW_INVALID'));
    });
    await t.test('wrong password and absent credential consume attempts without binding or session changes', async (context) => {
      const verify = context.mock.method(hasher, 'verify', hasher.verify.bind(hasher));
      for (const credential of [true, false]) {
        const account = await actor(credential); const flow = await proof(account); const before = await counts();
        await assert.rejects(service.complete(flow.browser, 'Wrong123!', previous), publicCode('GOOGLE_LINK_PASSWORD_INVALID'));
        assert.deepEqual(await counts(), before);
        assert.equal((await f.db.query('SELECT link_attempts FROM google_oauth_intents WHERE id=$1', [flow.id])).rows[0].link_attempts, 1);
        assert.equal((await f.db.query('SELECT count(*)::int AS count FROM password_credentials WHERE account_id=$1', [account.id])).rows[0].count, Number(credential));
      }
      assert.equal(verify.mock.callCount(), 2);
      assert.match(verify.mock.calls[1].arguments[1], /^scrypt\$131072\$8\$1\$/);
    });
    await t.test('fifth correct attempt works while a sixth attempt is rejected before hashing', async (context) => {
      const account = await actor(); const flow = await proof(account);
      await f.db.query('UPDATE google_oauth_intents SET link_attempts=4 WHERE id=$1', [flow.id]);
      await service.complete(flow.browser, password);
      const exhausted = await proof(await actor());
      await f.db.query('UPDATE google_oauth_intents SET link_attempts=4 WHERE id=$1', [exhausted.id]);
      await assert.rejects(service.complete(exhausted.browser, 'Wrong123!'), publicCode('GOOGLE_LINK_PASSWORD_INVALID'));
      const verify = context.mock.method(hasher, 'verify', hasher.verify.bind(hasher));
      await assert.rejects(service.complete(exhausted.browser, password), publicCode('GOOGLE_LINK_LIMIT', 429));
      assert.equal(verify.mock.callCount(), 0);
    });
    await t.test('missing, wrong and expired browser proofs fail without account changes', async () => {
      const flow = await proof(await actor()); const before = await counts();
      await assert.rejects(service.complete(undefined, password), publicCode('GOOGLE_FLOW_INVALID'));
      await assert.rejects(service.complete('wrong-browser', password), publicCode('GOOGLE_FLOW_INVALID'));
      await f.db.query(`UPDATE google_oauth_intents SET created_at=now()-interval '11 minutes',expires_at=now()-interval '1 minute' WHERE id=$1`, [flow.id]);
      await assert.rejects(service.complete(flow.browser, password), publicCode('GOOGLE_FLOW_INVALID'));
      assert.deepEqual(await counts(), before);
    });
    await t.test('blocked and pending accounts cannot link even with the correct password', async () => {
      for (const blocked of [true, false]) {
        const account = await actor(); const flow = await proof(account);
        await f.db.query(blocked ? 'UPDATE accounts SET blocked_at=now() WHERE id=$1'
          : 'UPDATE accounts SET email_verified_at=NULL WHERE id=$1', [account.id]);
        const before = await counts();
        await assert.rejects(service.complete(flow.browser, password), publicCode('GOOGLE_FLOW_INVALID'));
        assert.deepEqual(await counts(), before);
      }
    });
    await t.test('credential, email and block changes during scrypt invalidate the candidate proof', async (context) => {
      const original = hasher.verify.bind(hasher);
      const changedHash = await hasher.hash('Changed123!');
      for (const change of ['password', 'email', 'blocked'] as const) {
        const account = await actor(); const flow = await proof(account); const before = await counts();
        const verify = context.mock.method(hasher, 'verify', async (input: string, encoded: string) => {
          const matches = await original(input, encoded);
          if (change === 'password') await f.db.query('UPDATE password_credentials SET password_hash=$1,updated_at=now() WHERE account_id=$2', [changedHash, account.id]);
          if (change === 'email') await f.db.query('UPDATE accounts SET email=$1 WHERE id=$2', ['Changed@example.test', account.id]);
          if (change === 'blocked') await f.db.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [account.id]);
          return matches;
        });
        await assert.rejects(service.complete(flow.browser, password), publicCode('GOOGLE_FLOW_INVALID'));
        assert.deepEqual(await counts(), before);
        verify.mock.restore();
      }
    });
    await t.test('conflicting account or subject bindings are rejected without replacement', async () => {
      for (const byAccount of [true, false]) {
        const account = await actor(); const other = await actor(); const flow = await proof(account);
        await f.db.query('INSERT INTO google_identities(sub,account_id) VALUES($1,$2)', [byAccount ? `other-${flow.sub}` : flow.sub, byAccount ? account.id : other.id]);
        const bindings = (await f.db.query('SELECT * FROM google_identities ORDER BY sub')).rows;
        const before = await counts();
        await assert.rejects(service.complete(flow.browser, password), publicCode('GOOGLE_IDENTITY_CONFLICT', 409));
        assert.deepEqual(await counts(), before);
        assert.deepEqual((await f.db.query('SELECT * FROM google_identities ORDER BY sub')).rows, bindings);
      }
    });
    await t.test('an identical binding still requires valid password and issues a session once', async () => {
      const account = await actor(); const flow = await proof(account);
      await f.db.query('INSERT INTO google_identities(sub,account_id) VALUES($1,$2)', [flow.sub, account.id]);
      await assert.rejects(service.complete(flow.browser, 'Wrong123!'), publicCode('GOOGLE_LINK_PASSWORD_INVALID'));
      const before = await counts();
      await service.complete(flow.browser, password);
      assert.deepEqual(await counts(), { ...before, sessions: before.sessions + 1 });
    });
    await t.test('parallel submissions for one intent produce one session and one binding', async () => {
      const account = await actor(); const flow = await proof(account); const before = await counts();
      const results = await Promise.allSettled([service.complete(flow.browser, password), service.complete(flow.browser, password)]);
      assert.equal(results.filter((item) => item.status === 'fulfilled').length, 1);
      const loser = results.find((item) => item.status === 'rejected');
      assert.ok(loser?.status === 'rejected'); publicCode('GOOGLE_FLOW_INVALID')(loser.reason);
      assert.deepEqual(await counts(), { ...before, identities: before.identities + 1, sessions: before.sessions + 1 });
    });
    await t.test('parallel conflicting subject claims leave only the winning account binding and session', async () => {
      const accounts = await Promise.all([actor(), actor()]);
      const flows = await Promise.all(accounts.map((account) => proof(account, 'racing-link-subject')));
      const before = await counts();
      const results = await Promise.allSettled(flows.map((flow) => service.complete(flow.browser, password)));
      assert.equal(results.filter((item) => item.status === 'fulfilled').length, 1);
      const loser = results.find((item) => item.status === 'rejected');
      assert.ok(loser?.status === 'rejected'); publicCode('GOOGLE_IDENTITY_CONFLICT', 409)(loser.reason);
      assert.deepEqual(await counts(), { ...before, identities: before.identities + 1, sessions: before.sessions + 1 });
    });
    await t.test('AUTH_BUSY is preserved without linking or session changes', async (context) => {
      const flow = await proof(await actor()); const before = await counts();
      context.mock.method(hasher, 'verify', async () => { throw new PublicHttpError(429, 'AUTH_BUSY', 'Please try again shortly'); });
      await assert.rejects(service.complete(flow.browser, password), publicCode('AUTH_BUSY', 429));
      assert.deepEqual(await counts(), before);
    });
    await t.test('expiry during session issuance rolls back identity, new session and previous-session revocation', async (context) => {
      const account = await actor(); const flow = await proof(account);
      const original = hasher.verify.bind(hasher);
      context.mock.method(hasher, 'verify', async (input: string, encoded: string) => {
        const matches = await original(input, encoded);
        await f.db.query("UPDATE google_oauth_intents SET expires_at=clock_timestamp()+interval '100 milliseconds' WHERE id=$1", [flow.id]);
        return matches;
      });
      await f.db.query(`CREATE FUNCTION delay_link_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.account_id='${account.id}'::uuid THEN PERFORM pg_sleep(0.2); END IF; RETURN NEW; END $$;
        CREATE TRIGGER delay_link_issuance BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION delay_link_issuance()`);
      const before = await counts();
      const old = f.other.headers.Cookie.slice(8);
      try {
        await assert.rejects(service.complete(flow.browser, password, old), publicCode('GOOGLE_FLOW_INVALID'));
        assert.deepEqual(await counts(), before);
        assert.equal((await f.db.query('SELECT revoked_at FROM sessions WHERE token_hash=$1', [digest(old)])).rows[0].revoked_at, null);
      } finally { await f.db.query('DROP TRIGGER delay_link_issuance ON sessions; DROP FUNCTION delay_link_issuance()'); }
    });
  } finally { await f.close(); }
});
