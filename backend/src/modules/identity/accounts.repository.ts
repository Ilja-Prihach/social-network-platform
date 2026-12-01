import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { sql } from 'drizzle-orm';
import {
  accounts,
  passwordCredentials,
  profiles,
  emailVerifications,
  registrationMailOutbox,
} from '../../infrastructure/database/schema';

export interface PendingAccount {
  id: string;
  email: string;
  emailVerifiedAt: Date | null;
}

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('Email is already registered');
    this.name = 'EmailAlreadyRegisteredError';
  }
}

export class UserNameUnavailableError extends Error {}

interface RegistrationExtras {
  userName: string;
  tokenHash: string;
  encryptedPayload: string;
}

export function isUniqueConflict(error: unknown, constraint: string): boolean {
  // Drizzle wraps the driver's SQLSTATE in a cause; never match human-readable error text.
  let current = error;
  for (let depth = 0; depth < 8 && typeof current === 'object' && current !== null; depth++) {
    const entry = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (entry.code === '23505' && entry.constraint === constraint) return true;
    current = entry.cause;
  }
  return false;
}

@Injectable()
export class AccountsRepository {
  constructor(private readonly database: DatabaseService) {}

  async createWithPassword(
    email: string,
    passwordHash: string,
    extras?: RegistrationExtras,
  ): Promise<PendingAccount> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const [account] = await tx.insert(accounts).values({ email }).returning({
          id: accounts.id,
          email: accounts.email,
          emailVerifiedAt: accounts.emailVerifiedAt,
        });
        await tx.insert(passwordCredentials).values({ accountId: account.id, passwordHash });
        if (extras) {
          await tx.insert(profiles).values({ accountId: account.id, userName: extras.userName });
          const [verification] = await tx
            .insert(emailVerifications)
            .values({
              accountId: account.id,
              email,
              tokenHash: extras.tokenHash,
              expiresAt: sql`now() + interval '24 hours'`,
            })
            .returning({ id: emailVerifications.id });
          await tx.insert(registrationMailOutbox).values({
            verificationId: verification.id,
            encryptedPayload: extras.encryptedPayload,
          });
        }
        return account;
      });
    } catch (error) {
      if (isUniqueConflict(error, 'accounts_email_unique')) throw new EmailAlreadyRegisteredError();
      if (isUniqueConflict(error, 'profiles_username_unique'))
        throw new UserNameUnavailableError('User name is unavailable');
      throw error;
    }
  }
}
