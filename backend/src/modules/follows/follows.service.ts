import { Injectable } from '@nestjs/common';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  profiles,
  userFollows,
  notifications,
  postImageUploads,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { parseProfileId } from '../identity/profile.validation';
import { profileAvatar } from '../identity/profile-avatar';
import type { FollowListKind, FollowPageInput } from './follows.validation';

export interface FollowPage {
  items: { id: number; userName: string; avatars: ReturnType<typeof profileAvatar>[] }[];
  nextCursor: string | null;
}

@Injectable()
export class FollowsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async page(accountId: string, kind: FollowListKind, input: FollowPageInput): Promise<FollowPage> {
    const owner = kind === 'followers' ? userFollows.followedId : userFollows.followerId;
    const member = kind === 'followers' ? userFollows.followerId : userFollows.followedId;
    const rows = await this.database.db
      .select({
        id: profiles.publicId,
        userName: profiles.userName,
        avatar: {
          id: postImageUploads.id,
          width: postImageUploads.width,
          height: postImageUploads.height,
          fileSize: postImageUploads.fileSize,
          createdAt: postImageUploads.createdAt,
        },
        // PostgreSQL has microseconds; converting through JS Date would lose cursor precision.
        position: sql<string>`to_char(${userFollows.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(userFollows)
      .innerJoin(accounts, eq(accounts.id, member))
      .innerJoin(profiles, eq(profiles.accountId, member))
      .leftJoin(postImageUploads, eq(postImageUploads.id, profiles.avatarUploadId))
      .where(
        and(
          eq(owner, accountId),
          isNotNull(accounts.emailVerifiedAt),
          isNull(accounts.blockedAt),
          input.cursor &&
            sql`(${userFollows.createdAt}, ${profiles.publicId}) < (${input.cursor.createdAt}::timestamptz, ${input.cursor.profileId}::integer)`,
        ),
      )
      .orderBy(desc(userFollows.createdAt), desc(profiles.publicId))
      .limit(input.pageSize + 1);
    const selected = rows.slice(0, input.pageSize);
    const last = selected.at(-1);
    return {
      items: selected.map(({ id, userName, avatar }) => ({
        id,
        userName,
        avatars: avatar ? [profileAvatar(avatar)] : [],
      })),
      nextCursor: rows.length > input.pageSize && last ? `${last.position}|${last.id}` : null,
    };
  }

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
