import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { messageFields, messagingId } from '../messaging/messaging.validation';
import { pushEndpoint } from './push-endpoint';
import { pushMissing, type PushActor } from './push-http-access';
const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check notification settings');
export function subscriptionBody(body: unknown) {
  const input = messageFields(body, ['endpoint', 'keys', 'locale']);
  const keys = messageFields(input.keys, ['p256dh', 'auth']);
  if (typeof input.endpoint !== 'string' || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' ||
    typeof input.locale !== 'string' || !['ru','en','fr','es','it','he'].includes(input.locale)) throw invalid();
  let endpoint:string;
  try { endpoint=pushEndpoint(input.endpoint).href; } catch { throw invalid(); }
  for (const [value, length] of [[keys.p256dh, 65], [keys.auth, 16]] as const) {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.length !== length || bytes.toString('base64url') !== value) throw invalid();
  }
  if (Buffer.from(keys.p256dh, 'base64url')[0] !== 4) throw invalid();
  return { endpoint, publicKey: keys.p256dh, authKey: keys.auth, locale: input.locale,
    hash: createHash('sha256').update(endpoint).digest('hex') };
}
@Injectable()
export class PushSubscriptionsService {
  constructor(private readonly database: DatabaseService) {}
  async bind(actor: PushActor, body: unknown) {
    const input = subscriptionBody(body), client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [actor.accountId]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [input.hash]);
      const { rows: [existing] } = await client.query(`SELECT id,account_id,session_id,public_key,auth_key FROM push_subscriptions WHERE endpoint_hash=$1 AND revoked_at IS NULL`, [input.hash]);
      if (existing?.account_id === actor.accountId && existing.session_id === actor.sessionId && existing.public_key === input.publicKey && existing.auth_key === input.authKey) {
        await client.query('UPDATE push_subscriptions SET locale=$2 WHERE id=$1', [existing.id, input.locale]);
        await client.query('COMMIT'); return { id: existing.id, enabled: true };
      }
      const { rows: [count] } = await client.query('SELECT count(*)::int AS n FROM push_subscriptions p JOIN sessions s ON s.id=p.session_id AND s.account_id=p.account_id WHERE p.account_id=$1 AND p.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()', [actor.accountId]);
      if (count.n >= 10) throw new PublicHttpError(409, 'PUSH_DEVICE_LIMIT', 'Disable an old notification device');
      await client.query('UPDATE push_subscriptions SET revoked_at=clock_timestamp() WHERE endpoint_hash=$1 AND revoked_at IS NULL', [input.hash]);
      const { rows: [created] } = await client.query(`INSERT INTO push_subscriptions(account_id,session_id,endpoint_hash,endpoint,public_key,auth_key,locale)
        SELECT $1,$2,$3,$4,$5,$6,$7 FROM sessions WHERE id=$2 AND account_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id`,
        [actor.accountId, actor.sessionId, input.hash, input.endpoint, input.publicKey, input.authKey, input.locale]);
      if (!created) throw pushMissing();
      await client.query('COMMIT'); return { id: created.id, enabled: true };
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  async status(actor: PushActor, hash: unknown) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) throw invalid();
    const { rows } = await this.database.pool.query('SELECT id FROM push_subscriptions WHERE account_id=$1 AND session_id=$2 AND endpoint_hash=$3 AND revoked_at IS NULL', [actor.accountId, actor.sessionId, hash]);
    return { id: rows[0]?.id ?? null, enabled: !!rows[0] };
  }
  async remove(actor: PushActor, value: string) {
    const result = await this.database.pool.query('UPDATE push_subscriptions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1 AND account_id=$2 AND session_id=$3', [messagingId(value), actor.accountId, actor.sessionId]);
    if (!result.rowCount) throw pushMissing();
  }
}
