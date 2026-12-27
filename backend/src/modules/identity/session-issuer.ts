import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { DatabaseService } from '../../infrastructure/database/database.service';
import { sessions } from '../../infrastructure/database/schema';

export type SessionTransaction = Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0];

export interface SessionMetadata {
  ipAddress?: string;
  userAgent?: string;
}

// Trusted callers verify the account/proof under their row lock before issuing a session.
export async function issueSession(
  tx: SessionTransaction,
  accountId: string,
  previousSecret?: string,
  metadata: SessionMetadata = {},
): Promise<{ secret: string; expiresAt: Date }> {
  const secret = randomBytes(32).toString('base64url');
  const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
  // Only the presented previous session is replaced, not other devices. Logout/renew
  // never lock account rows, so cross-account replacement cannot invert their order.
  if (previousSecret) {
    await tx
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.tokenHash, tokenHash(previousSecret)), isNull(sessions.revokedAt)));
  }
  const [created] = await tx
    .insert(sessions)
    .values({
      accountId,
      tokenHash: tokenHash(secret),
      ipAddress: metadata.ipAddress && isIP(metadata.ipAddress) ? metadata.ipAddress : null,
      userAgent: metadata.userAgent?.slice(0, 512) || null,
    })
    .returning({ expiresAt: sessions.expiresAt });
  return { secret, expiresAt: created.expiresAt };
}
