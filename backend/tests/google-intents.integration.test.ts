import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { PublicHttpError } from '../src/shared/public-http-error';
import type { DatabaseService } from '../src/infrastructure/database/database.service';
import { discoveryFixture } from './discovery.fixture';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const authorization = { codeVerifier: 'v'.repeat(43), nonceHash: hash('nonce') };

test('Google intent store binds, consumes, limits and expires flows independently', async (t) => {
  const f = await discoveryFixture();
  try {
    const modulePath = '../src/modules/identity/google-intents.service';
    const { GoogleIntentsService } = await import(modulePath);
    const store = new GoogleIntentsService({ pool: f.db } as DatabaseService);
    const invalid = (action: Promise<unknown>) => assert.rejects(action,
      (error: unknown) => error instanceof PublicHttpError && (error.getResponse() as { error: { code: string } }).error.code === 'GOOGLE_FLOW_INVALID');

    await t.test('hashes browser/state, consumes once even concurrently, then clears verifier', async () => {
      await store.start('state-A', 'browser-A', authorization, 'ru');
      const { rows: [saved] } = await f.db.query('SELECT * FROM google_oauth_intents');
      assert.equal(saved.state_hash, hash('state-A'));
      assert.equal(saved.browser_hash, hash('browser-A'));
      assert.equal(saved.nonce_hash, hash('nonce'));
      await invalid(store.consume('state-A', 'wrong-browser'));
      await invalid(store.consume('wrong-state', 'browser-A'));
      const outcomes = await Promise.allSettled([
        store.consume('state-A', 'browser-A'), store.consume('state-A', 'browser-A'),
      ]);
      const success = outcomes.find((outcome) => outcome.status === 'fulfilled');
      assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
      assert.ok(success?.status === 'fulfilled');
      assert.equal(success.value.codeVerifier, authorization.codeVerifier);
      assert.equal(success.value.nonceHash, authorization.nonceHash);
      assert.equal(success.value.locale, 'ru');
      const { rows: [consumed] } = await f.db.query('SELECT * FROM google_oauth_intents WHERE id=$1', [saved.id]);
      assert.equal(consumed.phase, 'exchanging');
      assert.equal(consumed.code_verifier, null);
      await invalid(store.consume('state-A', 'browser-A'));
    });

    await t.test('new intent supersedes old browser flow and malformed replacement rolls back', async () => {
      await store.start('state-B', 'browser-B', authorization, 'en');
      await assert.rejects(store.start('bad-state', 'bad-browser', { ...authorization, codeVerifier: '' }, 'en', 'browser-B'));
      assert.equal((await f.db.query('SELECT count(*)::int AS count FROM google_oauth_intents WHERE browser_hash=$1', [hash('browser-B')])).rows[0].count, 1);
      await store.start('state-C', 'browser-C', authorization, 'fr', 'browser-B');
      await invalid(store.consume('state-B', 'browser-B'));
      assert.equal((await store.consume('state-C', 'browser-C')).locale, 'fr');
    });

    await t.test('link proof stays browser bound and reserves at most five attempts', async () => {
      await store.start('state-link', 'browser-link', authorization, 'he');
      const intent = await store.consume('state-link', 'browser-link');
      await f.db.query(`UPDATE google_oauth_intents SET phase='link',google_sub=$2,google_email=$3,account_id=$4 WHERE id=$1`,
        [intent.id, 'google-sub', 'FeedOwner@example.test', f.owner.id]);
      await invalid(store.readLink('other-browser'));
      assert.equal((await store.readLink('browser-link')).email, 'FeedOwner@example.test');
      for (let attempt = 1; attempt <= 5; attempt++) {
        const proof = await store.reserveLinkAttempt('browser-link');
        assert.equal(proof.attempt, attempt);
        assert.equal(proof.accountId, f.owner.id);
        assert.equal(proof.sub, 'google-sub');
      }
      await assert.rejects(store.reserveLinkAttempt('browser-link'),
        (error: unknown) => error instanceof PublicHttpError && error.getStatus() === 429);
    });

    await t.test('expired proof cannot be used; cleanup is bounded and keeps live intent', async () => {
      await store.start('expired', 'expired-browser', authorization, 'es');
      await f.db.query(`UPDATE google_oauth_intents SET created_at=now()-interval '12 minutes',expires_at=now()-interval '2 minutes' WHERE state_hash=$1`, [hash('expired')]);
      await invalid(store.consume('expired', 'expired-browser'));
      await f.db.query(`INSERT INTO google_oauth_intents(state_hash,browser_hash,nonce_hash,code_verifier,locale,created_at,expires_at)
        SELECT lpad(to_hex(n),64,'0'),lpad(to_hex(n+1000),64,'0'),$1,$2,'en',now()-interval '12 minutes',now()-interval '2 minutes' FROM generate_series(1,105) n`, [authorization.nonceHash, authorization.codeVerifier]);
      await store.start('live', 'live-browser', authorization, 'it');
      assert.equal(await store.cleanup(), 100);
      assert.equal((await f.db.query('SELECT count(*)::int AS count FROM google_oauth_intents WHERE expires_at<now()')).rows[0].count, 6);
      assert.equal((await store.consume('live', 'live-browser')).locale, 'it');
    });
  } finally { await f.close(); }
});
