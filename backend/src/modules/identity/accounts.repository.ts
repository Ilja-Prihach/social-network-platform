import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, passwordCredentials } from '../../infrastructure/database/schema';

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

function isEmailConflict(error: unknown): boolean {
  // Drizzle wraps the driver's SQLSTATE in a cause; never match human-readable error text.
  let current = error;
  for (let depth = 0; depth < 8 && typeof current === 'object' && current !== null; depth++) {
    const entry = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (entry.code === '23505' && entry.constraint === 'accounts_email_unique') return true;
    current = entry.cause;
  }
  return false;
}

@Injectable()
export class AccountsRepository {
  constructor(private readonly database: DatabaseService) {}

  async createWithPassword(email: string, passwordHash: string): Promise<PendingAccount> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const [account] = await tx.insert(accounts).values({ email }).returning({
          id: accounts.id,
          email: accounts.email,
          emailVerifiedAt: accounts.emailVerifiedAt,
        });
        await tx.insert(passwordCredentials).values({ accountId: account.id, passwordHash });
        return account;
      });
    } catch (error) {
      if (isEmailConflict(error)) throw new EmailAlreadyRegisteredError();
      throw error;
    }
  }
}
