import { Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  notifications,
  postComments,
  posts,
  profiles,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { commentCount, visibleCommentAuthor } from './post-comments.queries';
import type { CommentPageInput, NewComment } from './post-comments.validation';

export interface PostComment {
  id: number;
  ownerId: number;
  userName: string;
  avatarOwner: string | null;
  text: string;
  createdAt: string;
}
export interface CommentPage {
  items: PostComment[];
  nextCursor: number | null;
  commentsCount: number;
}

@Injectable()
export class PostCommentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async page(postId: number, input: CommentPageInput): Promise<CommentPage> {
    const [post] = await this.database.db
      .select({ id: posts.id })
      .from(posts)
      .innerJoin(accounts, eq(accounts.id, posts.accountId))
      .where(and(eq(posts.id, postId), visibleCommentAuthor()));
    if (!post) throw this.notFound();
    let boundary;
    if (input.cursor !== undefined) {
      const owner = and(eq(postComments.postId, postId), eq(postComments.id, input.cursor));
      const [cursor] = await this.database.db
        .select({ id: postComments.id })
        .from(postComments)
        .where(owner);
      if (!cursor) throw new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the comment list');
      boundary = sql`(${postComments.createdAt}, ${postComments.id}) < (SELECT ${postComments.createdAt}, ${postComments.id} FROM ${postComments} WHERE ${owner})`;
    }
    const [rows, counts] = await Promise.all([
      this.database.db
        .select({
          id: postComments.id,
          ownerId: profiles.publicId,
          userName: profiles.userName,
          avatar: profiles.avatarUploadId,
          text: postComments.text,
          createdAt: postComments.createdAt,
        })
        .from(postComments)
        .innerJoin(accounts, eq(accounts.id, postComments.accountId))
        .innerJoin(profiles, eq(profiles.accountId, postComments.accountId))
        .where(and(eq(postComments.postId, postId), visibleCommentAuthor(), boundary))
        .orderBy(desc(postComments.createdAt), desc(postComments.id))
        .limit(input.pageSize + 1),
      this.database.db.execute<{ n: number }>(
        sql`SELECT ${commentCount(postId)} AS n FROM ${posts} WHERE ${posts.id} = ${postId}`,
      ),
    ]);
    const count = counts.rows[0];
    if (!count) throw this.notFound();
    const selected = rows.slice(0, input.pageSize);
    return {
      items: selected.map(({ avatar, createdAt, ...item }) => ({
        ...item,
        avatarOwner: avatar ? profileAvatarUrl(avatar) : null,
        createdAt: createdAt.toISOString(),
      })),
      nextCursor: rows.length > input.pageSize ? selected.at(-1)!.id : null,
      commentsCount: count.n,
    };
  }

  async create(
    actorId: string,
    postId: number,
    input: NewComment,
  ): Promise<{ comment: PostComment; commentsCount: number }> {
    let event: { recipient: string; id: number } | undefined;
    const result = await this.database.db.transaction(async (tx) => {
      const [post] = await tx
        .select({ owner: posts.accountId })
        .from(posts)
        .innerJoin(accounts, eq(accounts.id, posts.accountId))
        .where(and(eq(posts.id, postId), visibleCommentAuthor()))
        .for('share', { of: [posts, accounts] });
      if (!post) throw this.notFound();
      const [actor] = await tx
        .select({ id: profiles.publicId, name: profiles.userName, avatar: profiles.avatarUploadId })
        .from(profiles)
        .innerJoin(accounts, eq(accounts.id, profiles.accountId))
        .where(and(eq(profiles.accountId, actorId), visibleCommentAuthor()))
        .for('share', { of: accounts });
      if (!actor) throw new PublicHttpError(401, 'SESSION_INVALID', 'Sign in again');
      const [inserted] = await tx
        .insert(postComments)
        .values({ postId, accountId: actorId, ...input })
        .onConflictDoNothing()
        .returning();
      const comment =
        inserted ??
        (
          await tx
            .select()
            .from(postComments)
            .where(
              and(eq(postComments.accountId, actorId), eq(postComments.requestId, input.requestId)),
            )
        )[0];
      if (!comment || comment.postId !== postId || comment.text !== input.text)
        throw new PublicHttpError(
          409,
          'COMMENT_REQUEST_CONFLICT',
          'Use a new request ID for changed text',
        );
      if (inserted && post.owner !== actorId) {
        const [notification] = await tx
          .insert(notifications)
          .values({
            kind: 'post-comment',
            postId,
            actorId,
            recipientId: post.owner,
            actorName: actor.name,
          })
          .returning({ id: notifications.id });
        event = { recipient: post.owner, id: notification.id };
      }
      const {
        rows: [count],
      } = await tx.execute<{ n: number }>(
        sql`SELECT ${commentCount(postId)} AS n FROM ${posts} WHERE ${posts.id} = ${postId}`,
      );
      return {
        comment: {
          id: comment.id,
          ownerId: actor.id,
          userName: actor.name,
          avatarOwner: actor.avatar ? profileAvatarUrl(actor.avatar) : null,
          text: comment.text,
          createdAt: comment.createdAt.toISOString(),
        },
        commentsCount: count.n,
      };
    });
    if (event) this.events.changed(event.recipient, event.id);
    return result;
  }

  private notFound() {
    return new PublicHttpError(404, 'POST_NOT_FOUND', 'Post not found');
  }
}
