import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  notifications,
  postLikes,
  posts,
  profiles,
} from '../../infrastructure/database/schema';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';

export interface PostReaction {
  likesCount: number;
  isLiked: boolean;
  likesAvatars: string[];
  likesUserName: string | null;
}

@Injectable()
export class PostLikesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async set(accountId: string, postId: number, liked: boolean): Promise<PostReaction> {
    let recipient: string | undefined;
    let notificationId: number | undefined;
    const reaction = await this.database.db.transaction(async (tx) => {
      const [post] = await tx
        .select({ id: posts.id, ownerId: posts.accountId })
        .from(posts)
        .innerJoin(accounts, eq(accounts.id, posts.accountId))
        .innerJoin(profiles, eq(profiles.accountId, posts.accountId))
        .where(
          and(
            eq(posts.id, postId),
            isNull(accounts.blockedAt),
            isNotNull(accounts.emailVerifiedAt),
          ),
        )
        .for('update', { of: posts });
      if (!post) throw new PublicHttpError(404, 'POST_NOT_FOUND', 'Post not found');
      if (liked) {
        const inserted = await tx
          .insert(postLikes)
          .values({ postId, accountId })
          .onConflictDoNothing()
          .returning({ postId: postLikes.postId });
        if (inserted.length && post.ownerId !== accountId) {
          const [actor] = await tx
            .select({ name: profiles.userName })
            .from(profiles)
            .where(eq(profiles.accountId, accountId));
          if (!actor) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
          const created = await tx
            .insert(notifications)
            .values({
              recipientId: post.ownerId,
              actorId: accountId,
              postId,
              actorName: actor.name,
            })
            .onConflictDoNothing()
            .returning({ id: notifications.id });
          if (created.length) {
            recipient = post.ownerId;
            notificationId = created[0].id;
          }
        }
      } else
        await tx
          .delete(postLikes)
          .where(and(eq(postLikes.postId, postId), eq(postLikes.accountId, accountId)));
      return (await this.states([postId], accountId, tx)).get(postId)!;
    });
    if (recipient) this.events.changed(recipient, notificationId);
    return reaction;
  }

  async states(
    ids: number[],
    viewerId?: string,
    db: Pick<DatabaseService['db'], 'select'> = this.database.db,
  ): Promise<Map<number, PostReaction>> {
    const result = new Map<number, PostReaction>(
      ids.map((id) => [
        id,
        { likesCount: 0, isLiked: false, likesAvatars: [], likesUserName: null },
      ]),
    );
    if (!ids.length) return result;
    const ranked = db
      .select({
        postId: postLikes.postId,
        avatar: profiles.avatarUploadId,
        userName: profiles.userName,
        rank: sql<number>`row_number() over (partition by ${postLikes.postId} order by ${postLikes.createdAt} desc, ${postLikes.accountId} desc)`
          .mapWith(Number)
          .as('rank'),
        avatarRank:
          sql<number>`count(${profiles.avatarUploadId}) over (partition by ${postLikes.postId} order by ${postLikes.createdAt} desc, ${postLikes.accountId} desc)`.as(
            'avatar_rank',
          ),
      })
      .from(postLikes)
      .innerJoin(profiles, eq(profiles.accountId, postLikes.accountId))
      .innerJoin(accounts, eq(accounts.id, postLikes.accountId))
      .where(
        and(
          inArray(postLikes.postId, ids),
          isNull(accounts.blockedAt),
          isNotNull(accounts.emailVerifiedAt),
        ),
      )
      .as('ranked_likes');
    const [counts, avatars] = await Promise.all([
      db
        .select({
          postId: postLikes.postId,
          likesCount: sql<number>`count(*)::integer`,
          isLiked: sql<boolean>`coalesce(bool_or(${postLikes.accountId} = ${viewerId ?? null}), false)`,
        })
        .from(postLikes)
        .where(inArray(postLikes.postId, ids))
        .groupBy(postLikes.postId),
      db
        .select({
          postId: ranked.postId,
          avatar: ranked.avatar,
          userName: ranked.userName,
          rank: ranked.rank,
        })
        .from(ranked)
        .where(
          sql`${ranked.rank} = 1 OR (${ranked.avatar} IS NOT NULL AND ${ranked.avatarRank} <= 3)`,
        )
        .orderBy(ranked.postId, ranked.rank),
    ]);
    for (const row of counts)
      Object.assign(result.get(row.postId)!, { likesCount: row.likesCount, isLiked: row.isLiked });
    for (const row of avatars) {
      if (row.rank === 1) result.get(row.postId)!.likesUserName = row.userName;
      if (row.avatar) result.get(row.postId)!.likesAvatars.push(profileAvatarUrl(row.avatar));
    }
    return result;
  }
}
