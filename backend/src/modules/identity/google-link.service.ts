import { Injectable } from '@nestjs/common';
import { and, eq, gt, gte, lte, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, googleIdentities, googleOAuthIntents, passwordCredentials } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { GoogleIntentsService, googleHash, invalidGoogleFlow } from './google-intents.service';
import { PasswordHasher } from './password-hasher';
import { issueSession, type SessionMetadata } from './session-issuer';

const dummyHash = `scrypt$131072$8$1$${Buffer.alloc(16).toString('base64url')}$${Buffer.alloc(64).toString('base64url')}`;
const canonicalEmail = (email: string) => {
  const separator = email.lastIndexOf('@');
  return email.slice(0, separator + 1) + email.slice(separator + 1).toLowerCase();
};

@Injectable()
export class GoogleLinkService {
  constructor(
    private readonly database: DatabaseService,
    private readonly intents: GoogleIntentsService,
    private readonly passwords: PasswordHasher,
  ) {}

  async complete(
    browserSecret: string | undefined,
    password: string,
    previousSecret?: string,
    metadata: SessionMetadata = {},
  ): Promise<{ secret: string; expiresAt: Date }> {
    const proof = await this.intents.reserveLinkAttempt(browserSecret);
    const [candidate] = await this.database.db.select({
      email: accounts.email, verifiedAt: accounts.emailVerifiedAt,
      blockedAt: accounts.blockedAt, passwordHash: passwordCredentials.passwordHash,
    }).from(accounts).leftJoin(passwordCredentials, eq(passwordCredentials.accountId, accounts.id))
      .where(eq(accounts.id, proof.accountId));
    // Scrypt and its busy limiter run before any transaction or row locks.
    const matches = await this.passwords.verify(password, candidate?.passwordHash ?? dummyHash);
    if (!matches || !candidate?.passwordHash) {
      throw new PublicHttpError(400, 'GOOGLE_LINK_PASSWORD_INVALID', 'Check the account password');
    }
    if (!candidate.verifiedAt || candidate.blockedAt ||
      canonicalEmail(candidate.email) !== canonicalEmail(proof.email)) throw invalidGoogleFlow();
    return this.database.db.transaction(async (tx) => {
      const [account] = await tx.select().from(accounts).where(eq(accounts.id, proof.accountId)).for('update');
      const [credential] = await tx.select().from(passwordCredentials)
        .where(eq(passwordCredentials.accountId, proof.accountId)).for('update');
      if (!account?.emailVerifiedAt || account.blockedAt || account.email !== candidate.email ||
        !credential || credential.passwordHash !== candidate.passwordHash) throw invalidGoogleFlow();
      // Share account -> credential -> intent lock order with the password flows.
      const liveIntent = and(
        eq(googleOAuthIntents.id, proof.id), eq(googleOAuthIntents.browserHash, googleHash(browserSecret ?? '')),
        eq(googleOAuthIntents.accountId, proof.accountId), eq(googleOAuthIntents.googleSub, proof.sub),
        eq(googleOAuthIntents.googleEmail, proof.email), eq(googleOAuthIntents.phase, 'link'),
        gt(googleOAuthIntents.expiresAt, sql`clock_timestamp()`),
        gte(googleOAuthIntents.linkAttempts, proof.attempt), lte(googleOAuthIntents.linkAttempts, 5),
      );
      const [flow] = await tx.select({ id: googleOAuthIntents.id }).from(googleOAuthIntents)
        .where(liveIntent).for('update');
      if (!flow) throw invalidGoogleFlow();
      // Unique constraints decide concurrent claims without exposing their raw errors.
      await tx.insert(googleIdentities).values({ sub: proof.sub, accountId: proof.accountId })
        .onConflictDoNothing();
      const [binding] = await tx.select({ sub: googleIdentities.sub }).from(googleIdentities)
        .where(and(eq(googleIdentities.sub, proof.sub), eq(googleIdentities.accountId, proof.accountId)));
      if (!binding) throw new PublicHttpError(409, 'GOOGLE_IDENTITY_CONFLICT', 'Start Google sign-in again');
      const issued = await issueSession(tx, proof.accountId, previousSecret, metadata);
      const [consumed] = await tx.delete(googleOAuthIntents).where(liveIntent)
        .returning({ id: googleOAuthIntents.id });
      if (!consumed) throw invalidGoogleFlow();
      return issued;
    });
  }
}
