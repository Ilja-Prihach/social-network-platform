import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('Google OAuth schema enforces isolated identity and intent constraints', async (t) => {
  const f = await discoveryFixture();
  const rejects = (sql: string, values: unknown[], code: string) =>
    assert.rejects(f.db.query(sql, values), (error: unknown) =>
      typeof error === 'object' && error !== null && 'code' in error && error.code === code);
  try {
    const before = (await f.db.query('SELECT count(*)::int AS count FROM accounts')).rows;
    await t.test('subject and account are independently unique with a real account FK', async () => {
      const insert = 'INSERT INTO google_identities(sub,account_id) VALUES($1,$2)';
      await f.db.query(insert, ['google-subject', f.owner.id]);
      await rejects(insert, ['google-subject', f.other.id], '23505');
      await rejects(insert, ['different-subject', f.owner.id], '23505');
      await rejects(insert, ['unknown-account', randomUUID()], '23503');
      await rejects(insert, ['', f.other.id], '23514');
    });
    await t.test('intent hashes, expiry, stage and attempt limits stay consistent', async () => {
      const insert = `INSERT INTO google_oauth_intents(state_hash,browser_hash,nonce_hash,code_verifier,locale)
        VALUES($1,$2,$3,$4,$5) RETURNING id,phase,expires_at>created_at AS valid_ttl`;
      const values = ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64), 'v'.repeat(43), 'ru'];
      const { rows: [intent] } = await f.db.query(insert, values);
      assert.equal(intent.phase, 'authorization');
      assert.equal(intent.valid_ttl, true);
      await rejects(insert, values, '23505');
      await rejects(insert, ['bad', 'd'.repeat(64), ...values.slice(2)], '23514');
      await rejects(insert, ['e'.repeat(64), 'f'.repeat(64), values[2], values[3], 'xx'], '23514');
      await rejects('UPDATE google_oauth_intents SET expires_at=created_at WHERE id=$1', [intent.id], '23514');
      await rejects('UPDATE google_oauth_intents SET phase=$2 WHERE id=$1', [intent.id, 'link'], '23514');
      await f.db.query(`UPDATE google_oauth_intents SET phase='exchanging',consumed_at=clock_timestamp(),code_verifier=NULL WHERE id=$1`, [intent.id]);
      await f.db.query(`UPDATE google_oauth_intents SET phase='link',google_sub=$2,google_email=$3,account_id=$4 WHERE id=$1`,
        [intent.id, 'new-subject', 'FeedOwner@example.test', f.owner.id]);
      await rejects('UPDATE google_oauth_intents SET link_attempts=6 WHERE id=$1', [intent.id], '23514');
      await rejects('UPDATE google_oauth_intents SET account_id=$2 WHERE id=$1', [intent.id, randomUUID()], '23503');
    });
    assert.deepEqual((await f.db.query('SELECT count(*)::int AS count FROM accounts')).rows, before);
    assert.equal((await f.db.query('SELECT user_name FROM profiles WHERE account_id=$1', [f.owner.id])).rows[0].user_name, 'FeedOwner');
  } finally { await f.close(); }
});
