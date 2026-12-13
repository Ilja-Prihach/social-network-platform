import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { messagingFixture } from './messaging-context.fixture';

test('push schema preserves messages, isolates devices and bounds durable jobs', async () => messagingFixture(async ({ pool, actors, messages, conversationId }) => {
  const message = await messages.append(actors[0].id, conversationId, randomUUID(), 'Preserved');
  const { rows: [session] } = await pool.query('SELECT id FROM sessions WHERE account_id=$1', [actors[1].id]);
  const hash = createHash('sha256').update('https://fcm.googleapis.com/fcm/send/schema').digest('hex');
  const insert = () => pool.query(`INSERT INTO push_subscriptions(account_id,session_id,endpoint_hash,endpoint,public_key,auth_key)
    VALUES($1,$2,$3,'https://fcm.googleapis.com/fcm/send/schema','key','auth') RETURNING id`, [actors[1].id, session.id, hash]);
  const { rows: [sub] } = await insert();
  await assert.rejects(insert(), { code: '23505' });
  await pool.query('UPDATE push_subscriptions SET revoked_at=clock_timestamp() WHERE id=$1', [sub.id]);
  const { rows: [replacement] } = await insert();
  assert.notEqual(replacement.id, sub.id, 'retired endpoint does not retain jobs for a new binding');
  await pool.query('INSERT INTO push_preferences(account_id) VALUES($1)', [actors[1].id]);
  assert.deepEqual((await pool.query('SELECT show_preview,version FROM push_preferences WHERE account_id=$1', [actors[1].id])).rows[0], { show_preview: false, version: 0 });
  const { rows: [notice] } = await pool.query('SELECT id FROM notifications WHERE message_id=$1', [message.id]);
  const { rows: [job] } = await pool.query('INSERT INTO push_deliveries(notice_id,subscription_id) VALUES($1,$2) RETURNING id,status,attempts', [notice.id, replacement.id]);
  assert.equal(job.status, 'pending'); assert.equal(job.attempts, 0);
  await assert.rejects(pool.query('INSERT INTO push_deliveries(notice_id,subscription_id) VALUES($1,$2)', [notice.id, replacement.id]), { code: '23505' });
  await assert.rejects(pool.query('UPDATE push_deliveries SET attempts=4 WHERE id=$1', [job.id]), { code: '23514' });
  assert.equal((await pool.query('SELECT text FROM messages WHERE id=$1', [message.id])).rows[0].text, 'Preserved');
  await pool.query('DELETE FROM push_subscriptions WHERE id=$1', [replacement.id]);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries WHERE id=$1', [job.id])).rows[0].n, 0);
}));
