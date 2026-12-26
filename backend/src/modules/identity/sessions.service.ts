import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { and, asc, desc, eq, gt, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  passwordCredentials,
  profiles,
  sessions,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { PasswordHasher } from './password-hasher';

// A fixed noncredential verifier performs the same scrypt work for an unknown account.
const dummyHash = `scrypt$131072$8$1$${Buffer.alloc(16).toString('base64url')}$${Buffer.alloc(64).toString('base64url')}`;
const tokenHash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const unauthenticated = () =>
  new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication is required');
const invalidCredentials = () =>
  new PublicHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

export interface SessionUser {
  userId: string;
  profileId: number;
  userName: string;
  email: string;
  isBlocked: false;
}

export interface SessionSummary {
  id: string;
  ip: string | null;
  userAgent: string | null;
  lastActive: string;
}

export interface SessionsList {
  current: SessionSummary;
  others: SessionSummary[];
}

@Injectable()
export class SessionsService {
  private readonly revocations = new Map<string, Set<() => void>>();
  subscribeRevocation(accountId: string, listener: () => void): () => void {
    const group = this.revocations.get(accountId) ?? new Set<() => void>();
    group.add(listener); this.revocations.set(accountId, group);
    return () => { group.delete(listener); if (!group.size) this.revocations.delete(accountId); };
  }
  revokeConnections(accountId: string): void {
    for (const listener of [...(this.revocations.get(accountId) ?? [])]) listener();
  }

  constructor(
    private readonly database: DatabaseService,
    private readonly passwords: PasswordHasher,
  ) {}

  async login(
    input: { email: string; password: string },
    previousSecret?: string,
    metadata: { ipAddress?: string; userAgent?: string } = {},
  ): Promise<{ secret: string; expiresAt: Date }> {
    const separator = input.email.lastIndexOf('@');
    const local = input.email.slice(0, separator);
    const domain = input.email.slice(separator + 1).toLowerCase();
    const projection = {
      id: accounts.id,
      email: accounts.email,
      verifiedAt: accounts.emailVerifiedAt,
      blockedAt: accounts.blockedAt,
      passwordHash: passwordCredentials.passwordHash,
    };
    const [candidate] = await this.database.db
      .select(projection)
      .from(accounts)
      .innerJoin(passwordCredentials, eq(passwordCredentials.accountId, accounts.id))
      .innerJoin(profiles, eq(profiles.accountId, accounts.id))
      .where(
        and(
          sql`regexp_replace(${accounts.email}, '@[^@]*$', '') = ${local}`,
          sql`lower(substring(${accounts.email} from '[^@]*$')) = ${domain}`,
        ),
      );
    const matches = await this.passwords.verify(
      input.password,
      candidate?.passwordHash ?? dummyHash,
    );
    if (!matches || !candidate || !candidate.verifiedAt || candidate.blockedAt)
      throw invalidCredentials();
    const secret = randomBytes(32).toString('base64url');
    return this.database.db.transaction(async (tx) => {
      // Account/credentials first; no scrypt or remote work while rows are locked.
      const [current] = await tx
        .select(projection)
        .from(accounts)
        .innerJoin(passwordCredentials, eq(passwordCredentials.accountId, accounts.id))
        .innerJoin(profiles, eq(profiles.accountId, accounts.id))
        .where(eq(accounts.id, candidate.id))
        .for('update');
      if (
        !current?.verifiedAt ||
        current.blockedAt ||
        current.passwordHash !== candidate.passwordHash ||
        current.email !== candidate.email
      )
        throw invalidCredentials();
      // Only the presented previous session is replaced, not other devices. Logout/renew
      // never lock account rows, so cross-account replacement cannot invert their order.
      if (previousSecret) {
        await tx
          .update(sessions)
          .set({ revokedAt: sql`now()` })
          .where(
            and(eq(sessions.tokenHash, tokenHash(previousSecret)), isNull(sessions.revokedAt)),
          );
      }
      const [created] = await tx
        .insert(sessions)
        .values({
          accountId: current.id,
          tokenHash: tokenHash(secret),
          ipAddress: metadata.ipAddress && isIP(metadata.ipAddress) ? metadata.ipAddress : null,
          userAgent: metadata.userAgent?.slice(0, 512) || null,
        })
        .returning({ expiresAt: sessions.expiresAt });
      return { secret, expiresAt: created.expiresAt };
    });
  }

  private async activeSession(secret?: string) {
    if (!secret) throw unauthenticated();
    const [session] = await this.database.db
      .select({
        sessionId: sessions.id,
        userId: accounts.id,
        profileId: profiles.publicId,
        userName: profiles.userName,
        email: accounts.email,
        expiresAt: sessions.expiresAt,
        renewAfterSeconds: sql<number>`greatest(0, ceil(extract(epoch from (${sessions.lastActiveAt} + interval '1 day' - now()))))::int`,
      })
      .from(sessions)
      .innerJoin(accounts, eq(accounts.id, sessions.accountId))
      .innerJoin(profiles, eq(profiles.accountId, accounts.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash(secret)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
          isNull(accounts.blockedAt),
          isNotNull(accounts.emailVerifiedAt),
        ),
      );
    if (!session) throw unauthenticated();
    return session;
  }

  async me(secret?: string): Promise<SessionUser> {
    const session = await this.activeSession(secret);
    return {
      userId: session.userId,
      profileId: session.profileId,
      userName: session.userName,
      email: session.email,
      isBlocked: false,
    };
  }

  async list(secret?: string): Promise<SessionsList> {
    const actor = await this.activeSession(secret);
    const rows = await this.database.db
      .select({
        id: sessions.id,
        ip: sessions.ipAddress,
        userAgent: sessions.userAgent,
        lastActive: sessions.lastActiveAt,
      })
      .from(sessions)
      .innerJoin(accounts, eq(accounts.id, sessions.accountId))
      .where(
        and(
          eq(sessions.accountId, actor.userId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
          isNull(accounts.blockedAt),
          isNotNull(accounts.emailVerifiedAt),
        ),
      )
      .orderBy(desc(sessions.lastActiveAt), asc(sessions.id));
    const items = rows.map((row) => ({ ...row, lastActive: row.lastActive.toISOString() }));
    const current = items.find((item) => item.id === actor.sessionId);
    if (!current) throw unauthenticated();
    return { current, others: items.filter((item) => item.id !== current.id) };
  }

  async terminate(secret?: string, targetId?: string, expectedSessionId?: string): Promise<void> {
    const actor = await this.activeSession(secret);
    if (expectedSessionId !== undefined && expectedSessionId !== actor.sessionId)
      throw new PublicHttpError(409, 'SESSION_CHANGED', 'The current session has changed');
    if (targetId !== undefined) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId))
        throw new PublicHttpError(400, 'INVALID_SESSION_ID', 'Invalid session identifier');
      targetId = targetId.toLowerCase();
      if (targetId === actor.sessionId)
        throw new PublicHttpError(400, 'CURRENT_SESSION', 'Use logout for the current session');
    }
    const updated = await this.database.db
      .update(sessions)
      .set({ revokedAt: sql`coalesce(${sessions.revokedAt}, now())` })
      .where(
        and(
          eq(sessions.accountId, actor.userId),
          ne(sessions.id, actor.sessionId),
          targetId ? eq(sessions.id, targetId) : isNull(sessions.revokedAt),
          targetId ? undefined : gt(sessions.expiresAt, sql`now()`),
          sql`exists (select 1 from ${sessions} as current_session join ${accounts} on ${accounts.id} = current_session.account_id where current_session.id = ${actor.sessionId} and current_session.revoked_at is null and current_session.expires_at > now() and ${accounts.blockedAt} is null and ${accounts.emailVerifiedAt} is not null)`,
        ),
      );
    if (!updated.rowCount) {
      await this.activeSession(secret);
      if (targetId) throw new PublicHttpError(404, 'SESSION_NOT_FOUND', 'Session not found');
    }
  }

  async renew(secret?: string): Promise<{ renewAfterSeconds: number; expiresAt?: Date }> {
    const current = await this.activeSession(secret);
    if (current.renewAfterSeconds > 0) return { renewAfterSeconds: current.renewAfterSeconds };
    const [renewed] = await this.database.db
      .update(sessions)
      .set({ lastActiveAt: sql`now()`, expiresAt: sql`now() + interval '90 days'` })
      .where(
        and(
          eq(sessions.tokenHash, tokenHash(secret!)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
          sql`${sessions.lastActiveAt} <= now() - interval '1 day'`,
          sql`exists (select 1 from ${accounts} where ${accounts.id} = ${sessions.accountId} and ${accounts.blockedAt} is null and ${accounts.emailVerifiedAt} is not null)`,
        ),
      )
      .returning({ expiresAt: sessions.expiresAt });
    if (renewed) return { expiresAt: renewed.expiresAt, renewAfterSeconds: 86400 };
    // Another request may have renewed or revoked the row while this request waited.
    const observed = await this.activeSession(secret);
    return { renewAfterSeconds: observed.renewAfterSeconds };
  }

  async logout(secret?: string): Promise<void> {
    if (!secret) return;
    await this.database.db
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.tokenHash, tokenHash(secret)), isNull(sessions.revokedAt)));
  }
}
