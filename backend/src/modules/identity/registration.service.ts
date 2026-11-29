import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, count, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import {
  AccountsRepository,
  EmailAlreadyRegisteredError,
  UserNameUnavailableError,
} from './accounts.repository';
import type { PendingAccount } from './accounts.repository';
import { PasswordHasher } from './password-hasher';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  emailVerifications,
  profiles,
  registrationMailOutbox,
} from '../../infrastructure/database/schema';
import { VerificationTokens } from '../../infrastructure/mail/verification-tokens';
import { AuthRequestError } from './registration.validation';

export interface RegisterAccountCommand {
  email: string;
  password: string;
}

@Injectable()
export class RegistrationService {
  private hashing = 0;
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: VerificationTokens,
    private readonly database: DatabaseService,
  ) {}

  // Internal use case: the public DTO's email syntax/password policy and mail flow come next.
  async register(command: RegisterAccountCommand): Promise<PendingAccount> {
    if (
      typeof command.email !== 'string' ||
      !command.email ||
      command.email.trim() !== command.email ||
      /[\r\n\t\0]/.test(command.email)
    ) {
      throw new Error(
        'Email must be nonempty and contain no surrounding whitespace or control characters',
      );
    }
    const passwordHash = await this.hashPassword(command.password);
    return this.accounts.createWithPassword(command.email, passwordHash);
  }

  private async hashPassword(password: string): Promise<string> {
    if (this.hashing >= 2)
      throw new AuthRequestError(429, 'REGISTRATION_BUSY', 'Please try again shortly');
    this.hashing++;
    try {
      return await this.passwords.hash(password);
    } finally {
      this.hashing--;
    }
  }

  async registerPublic(input: RegisterAccountCommand & { userName: string }): Promise<void> {
    this.tokens.ensureConfigured();
    // Username availability is public; check it independently of whether the email exists.
    const [name] = await this.database.db
      .select({ id: profiles.accountId })
      .from(profiles)
      .where(sql`lower(${profiles.userName}) = lower(${input.userName})`)
      .limit(1);
    if (name)
      throw new AuthRequestError(409, 'USERNAME_UNAVAILABLE', 'User name is unavailable', {
        userName: 'User name is unavailable',
      });
    const passwordHash = await this.hashPassword(input.password);
    const verification = this.tokens.create(input.email);
    try {
      await this.accounts.createWithPassword(input.email, passwordHash, {
        userName: input.userName,
        ...verification,
      });
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) return;
      if (error instanceof UserNameUnavailableError)
        throw new AuthRequestError(409, 'USERNAME_UNAVAILABLE', 'User name is unavailable', {
          userName: 'User name is unavailable',
        });
      throw error;
    }
  }

  async confirm(code: string): Promise<void> {
    const tokenHash = createHash('sha256').update(code).digest('hex');
    const invalid = () =>
      new AuthRequestError(400, 'INVALID_CONFIRMATION', 'Confirmation link is invalid or expired');
    await this.database.db.transaction(async (tx) => {
      const [record] = await tx
        .select({ accountId: emailVerifications.accountId })
        .from(emailVerifications)
        .where(eq(emailVerifications.tokenHash, tokenHash));
      if (!record) throw invalid();
      // Account first: confirmation and resend use the same lock order.
      const [account] = await tx
        .select()
        .from(accounts)
        .where(eq(accounts.id, record.accountId))
        .for('update');
      if (!account || account.blockedAt || account.emailVerifiedAt) throw invalid();
      const [used] = await tx
        .update(emailVerifications)
        .set({ consumedAt: sql`now()` })
        .where(
          and(
            eq(emailVerifications.tokenHash, tokenHash),
            eq(emailVerifications.accountId, account.id),
            eq(emailVerifications.email, account.email),
            isNull(emailVerifications.consumedAt),
            isNull(emailVerifications.revokedAt),
            gt(emailVerifications.expiresAt, sql`now()`),
          ),
        )
        .returning({ id: emailVerifications.id });
      if (!used) throw invalid();
      await tx
        .update(accounts)
        .set({ emailVerifiedAt: sql`now()` })
        .where(eq(accounts.id, account.id));
      await tx
        .update(emailVerifications)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(emailVerifications.accountId, account.id),
            ne(emailVerifications.id, used.id),
            isNull(emailVerifications.consumedAt),
            isNull(emailVerifications.revokedAt),
          ),
        );
    });
  }

  async resend(email: string): Promise<void> {
    this.tokens.ensureConfigured();
    const separator = email.lastIndexOf('@');
    const local = email.slice(0, separator);
    const domain = email.slice(separator + 1).toLowerCase();
    await this.database.db.transaction(async (tx) => {
      const [account] = await tx
        .select()
        .from(accounts)
        .where(
          and(
            sql`regexp_replace(${accounts.email}, '@[^@]*$', '') = ${local}`,
            sql`lower(substring(${accounts.email} from '[^@]*$')) = ${domain}`,
          ),
        )
        .for('update');
      if (!account || account.emailVerifiedAt || account.blockedAt) return;
      const [recent] = await tx
        .select({ total: count() })
        .from(emailVerifications)
        .where(
          and(
            eq(emailVerifications.accountId, account.id),
            gt(emailVerifications.createdAt, sql`now() - interval '60 seconds'`),
          ),
        );
      const [hour] = await tx
        .select({ total: count() })
        .from(emailVerifications)
        .where(
          and(
            eq(emailVerifications.accountId, account.id),
            gt(emailVerifications.createdAt, sql`now() - interval '1 hour'`),
          ),
        );
      if (recent.total > 0 || hour.total >= 5) return;
      const verification = this.tokens.create(account.email);
      await tx
        .update(emailVerifications)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(emailVerifications.accountId, account.id),
            isNull(emailVerifications.consumedAt),
            isNull(emailVerifications.revokedAt),
          ),
        );
      const [record] = await tx
        .insert(emailVerifications)
        .values({
          accountId: account.id,
          email: account.email,
          tokenHash: verification.tokenHash,
          expiresAt: sql`now() + interval '24 hours'`,
        })
        .returning({ id: emailVerifications.id });
      await tx
        .insert(registrationMailOutbox)
        .values({ verificationId: record.id, encryptedPayload: verification.encryptedPayload });
    });
  }
}
