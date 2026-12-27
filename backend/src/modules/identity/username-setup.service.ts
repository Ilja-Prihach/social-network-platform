import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { isUniqueConflict } from './accounts.repository';
import { validUserName } from './registration.validation';

export function validateUsernameSetup(body: unknown): string {
  const input = typeof body === 'object' && body !== null && !Array.isArray(body)
    ? body as Record<string, unknown> : {};
  if (Object.keys(input).some((key) => key !== 'userName') || typeof input.userName !== 'string' ||
    !validUserName(input.userName.trim())) {
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Choose a valid user name', {
      userName: 'Use 3–30 Latin letters, digits or underscores',
    });
  }
  return input.userName.trim();
}

@Injectable()
export class UsernameSetupService {
  constructor(private readonly database: DatabaseService) {}

  async complete(accountId: string, userName: string): Promise<void> {
    try {
      await this.database.db.transaction(async (tx) => {
        const [account] = await tx.select().from(accounts).where(eq(accounts.id, accountId)).for('update');
        if (!account?.emailVerifiedAt || account.blockedAt)
          throw new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication is required');
        const [profile] = await tx.select().from(profiles).where(eq(profiles.accountId, accountId)).for('update');
        if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
        if (!profile.usernameSetupRequired) {
          if (profile.userName === userName) return;
          throw new PublicHttpError(409, 'USERNAME_SETUP_COMPLETED', 'Username setup is already complete');
        }
        await tx.update(profiles).set({ userName, usernameSetupRequired: false })
          .where(eq(profiles.accountId, accountId));
      });
    } catch (error) {
      if (isUniqueConflict(error, 'profiles_username_unique'))
        throw new PublicHttpError(409, 'USERNAME_UNAVAILABLE', 'User name is unavailable', {
          userName: 'This user name is already taken',
        });
      throw error;
    }
  }
}
