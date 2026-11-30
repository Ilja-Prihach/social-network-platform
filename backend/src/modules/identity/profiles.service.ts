import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';

@Injectable()
export class ProfilesService {
  constructor(private readonly database: DatabaseService) {}

  async requireVisibleProfile(rawId: string): Promise<void> {
    const id = /^[1-9][0-9]*$/.test(rawId) ? Number(rawId) : NaN;
    if (Number.isSafeInteger(id) && id <= 2147483647) {
      const [profile] = await this.database.db
        .select({ id: profiles.publicId })
        .from(profiles)
        .innerJoin(accounts, eq(accounts.id, profiles.accountId))
        .where(
          and(
            eq(profiles.publicId, id),
            isNotNull(accounts.emailVerifiedAt),
            isNull(accounts.blockedAt),
          ),
        );
      if (profile) return;
    }
    throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
  }
}
