import { createHash } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { SessionsService } from '../identity/sessions.service';
import { assertSessionMutation, readSessionSecret, sessionCookieName } from '../identity/session-http';
import { messagingId } from '../messaging/messaging.validation';
export const PUSH_CONFIG = Symbol('PUSH_CONFIG');
export interface PushActor { accountId: string; sessionId: string }
export const pushMissing = () => new PublicHttpError(404, 'PUSH_NOT_FOUND', 'Notification unavailable');
export async function pushActor(sessions: SessionsService, database: DatabaseService, origin: string | null,
  req: { headers: IncomingHttpHeaders }, res: { setHeader(name: string, value: string): void }, mutation: boolean): Promise<PushActor> {
  res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!origin) throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication unavailable');
  const secret = readSessionSecret(req.headers.cookie, sessionCookieName(origin));
  const user = await sessions.me(secret);
  if (messagingId(req.headers['x-expected-viewer']) !== user.userId) throw new PublicHttpError(409, 'VIEWER_MISMATCH', 'Reload your account');
  if (mutation) assertSessionMutation(req.headers, origin);
  const { rows } = await database.pool.query(`SELECT s.id FROM sessions s JOIN accounts a ON a.id=s.account_id
    WHERE s.token_hash=$1 AND s.account_id=$2 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`, [createHash('sha256').update(secret!).digest('hex'), user.userId]);
  if (!rows[0]) throw new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  return { accountId: user.userId, sessionId: rows[0].id };
}
