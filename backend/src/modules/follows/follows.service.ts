import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles, userFollows } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { parseProfileId } from '../identity/profile.validation';

@Injectable()
export class FollowsService {
  constructor(private readonly database: DatabaseService) {}

  async set(actorId: string, rawId: string, following: boolean): Promise<void> {
    const id = parseProfileId(rawId);
    await this.database.db.transaction(async (tx) => {
      const [target] = await tx
        .select({ accountId: profiles.accountId })
        .from(profiles)
        .innerJoin(accounts, eq(accounts.id, profiles.accountId))
        .where(
          and(
            eq(profiles.publicId, id),
            isNotNull(accounts.emailVerifiedAt),
            isNull(accounts.blockedAt),
          ),
        )
        .for('share', { of: accounts });
      if (!target) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      if (target.accountId === actorId)
        throw new PublicHttpError(
          400,
          'SELF_FOLLOW_FORBIDDEN',
          'You cannot follow your own profile',
        );
      if (following) {
        await tx
          .insert(userFollows)
          .values({ followerId: actorId, followedId: target.accountId })
          .onConflictDoNothing();
      } else {
        await tx
          .delete(userFollows)
          .where(
            and(eq(userFollows.followerId, actorId), eq(userFollows.followedId, target.accountId)),
          );
      }
    });
  }
}
