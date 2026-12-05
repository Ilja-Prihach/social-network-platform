import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  profiles,
  userFollows,
  notifications,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { parseProfileId } from '../identity/profile.validation';

@Injectable()
export class FollowsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async set(actorId: string, rawId: string, following: boolean): Promise<void> {
    const id = parseProfileId(rawId);
    let created: { id: number; recipientId: string } | undefined;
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
        const inserted = await tx
          .insert(userFollows)
          .values({ followerId: actorId, followedId: target.accountId })
          .onConflictDoNothing()
          .returning({ id: userFollows.followerId });
        if (inserted.length) {
          const [actor] = await tx
            .select({ name: profiles.userName })
            .from(profiles)
            .where(eq(profiles.accountId, actorId));
          if (!actor) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
          const [notification] = await tx
            .insert(notifications)
            .values({
              kind: 'follow',
              actorId,
              recipientId: target.accountId,
              actorName: actor.name,
            })
            .returning({ id: notifications.id });
          created = { id: notification.id, recipientId: target.accountId };
        }
      } else {
        await tx
          .delete(userFollows)
          .where(
            and(eq(userFollows.followerId, actorId), eq(userFollows.followedId, target.accountId)),
          );
      }
    });
    if (created) this.events.changed(created.recipientId, created.id);
  }
}
