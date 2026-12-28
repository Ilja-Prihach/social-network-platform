import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, googleIdentities, googleOAuthIntents, profiles } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { invalidGoogleFlow, type GoogleLocale } from './google-intents.service';
import type { GoogleIdentity } from './google-provider';
import { issueSession, type SessionMetadata } from './session-issuer';

export type GoogleSigninResult =
  | { kind: 'session'; secret: string; expiresAt: Date }
  | { kind: 'link' };

class ResolutionChanged extends Error {}

function retryable(error: unknown): boolean {
  if (error instanceof ResolutionChanged) return true;
  for (let depth = 0; depth < 4 && typeof error === 'object' && error !== null; depth++) {
    const failure = error as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (failure.code === '23505' && [
      'accounts_email_unique', 'profiles_username_unique',
      'google_identities_pkey', 'google_identities_account_unique',
    ].includes(String(failure.constraint))) return true;
    error = failure.cause;
  }
  return false;
}

@Injectable()
export class GoogleSigninService {
  constructor(private readonly database: DatabaseService) {}

  async resolve(
    intent: { id: string; locale: GoogleLocale },
    identity: GoogleIdentity,
    previousSecret?: string,
    metadata: SessionMetadata = {},
  ): Promise<GoogleSigninResult> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.database.db.transaction(async (tx): Promise<GoogleSigninResult> => {
          const [binding] = await tx.select().from(googleIdentities).where(eq(googleIdentities.sub, identity.sub));
          const separator = identity.email.lastIndexOf('@');
          const [existing] = await tx.select().from(accounts).where(binding
            ? eq(accounts.id, binding.accountId)
            : and(
              sql`regexp_replace(${accounts.email}, '@[^@]*$', '') = ${identity.email.slice(0, separator)}`,
              sql`lower(substring(${accounts.email} from '[^@]*$')) = ${identity.email.slice(separator + 1).toLowerCase()}`,
            )).for('update');
          if (binding && !existing) throw new ResolutionChanged();
          if (existing && (!existing.emailVerifiedAt || existing.blockedAt)) {
            throw new PublicHttpError(400, 'GOOGLE_IDENTITY_INVALID', 'The Google identity could not be verified');
          }
          const account = existing ?? (await tx.insert(accounts).values({
            email: identity.email, emailVerifiedAt: sql`now()`,
          }).returning())[0];
          // A concurrent link may have committed while this account lock was acquired.
          const [currentBinding] = await tx.select().from(googleIdentities).where(eq(googleIdentities.sub, identity.sub));
          if (currentBinding && currentBinding.accountId !== account.id) throw new ResolutionChanged();
          // Keep the shared order account -> intent; remote verification happened before this call.
          const liveIntent = and(
            eq(googleOAuthIntents.id, intent.id), eq(googleOAuthIntents.locale, intent.locale),
            eq(googleOAuthIntents.phase, 'exchanging'), gt(googleOAuthIntents.expiresAt, sql`clock_timestamp()`),
          );
          const [flow] = await tx.select({ id: googleOAuthIntents.id }).from(googleOAuthIntents)
            .where(liveIntent).for('update');
          if (!flow) throw invalidGoogleFlow();
          if (existing && !currentBinding) {
            const [linked] = await tx.update(googleOAuthIntents).set({
              phase: 'link', googleSub: identity.sub, googleEmail: identity.email, accountId: account.id,
            }).where(liveIntent).returning({ id: googleOAuthIntents.id });
            if (!linked) throw invalidGoogleFlow();
            return { kind: 'link' };
          }
          if (!existing) {
            await tx.insert(profiles).values({ accountId: account.id, userName: `user_${randomBytes(12).toString('hex')}`, usernameSetupRequired: true });
            await tx.insert(googleIdentities).values({ sub: identity.sub, accountId: account.id });
          }
          const issued = await issueSession(tx, account.id, previousSecret, metadata);
          const [consumed] = await tx.delete(googleOAuthIntents).where(liveIntent)
            .returning({ id: googleOAuthIntents.id });
          if (!consumed) throw invalidGoogleFlow();
          return { kind: 'session', ...issued };
        });
      } catch (error) {
        if (!retryable(error)) throw error;
      }
    }
    throw new PublicHttpError(409, 'GOOGLE_IDENTITY_CONFLICT', 'Start Google sign-in again');
  }
}
