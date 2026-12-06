import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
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
import { commentCount, visibleComment, visibleCommentAuthor } from './post-comments.queries';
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

const requestHash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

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
    const [rows, commentsCount] = await Promise.all([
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
        .where(and(eq(postComments.postId, postId), visibleComment(), boundary))
        .orderBy(desc(postComments.createdAt), desc(postComments.id))
        .limit(input.pageSize + 1),
      this.count(postId),
    ]);
    const selected = rows.slice(0, input.pageSize);
    return {
      items: selected.map(({ avatar, createdAt, ...item }) => ({
        ...item,
        avatarOwner: avatar ? profileAvatarUrl(avatar) : null,
        createdAt: createdAt.toISOString(),
      })),
      nextCursor: rows.length > input.pageSize ? selected.at(-1)!.id : null,
      commentsCount,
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
        .values({ postId, accountId: actorId, ...input, requestHash: requestHash(input.text) })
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
      if (
        !comment ||
        comment.deletedAt ||
        comment.postId !== postId ||
        comment.requestHash !== requestHash(input.text)
      )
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
      return {
        comment: {
          id: comment.id,
          ownerId: actor.id,
          userName: actor.name,
          avatarOwner: actor.avatar ? profileAvatarUrl(actor.avatar) : null,
          text: comment.text,
          createdAt: comment.createdAt.toISOString(),
        },
        commentsCount: await this.count(postId, tx),
      };
    });
    if (event) this.events.changed(event.recipient, event.id);
    return result;
  }

  update(
    actorId: string,
    postId: number,
    commentId: number,
    text: string,
  ): Promise<{ comment: PostComment; commentsCount: number }> {
    return this.change(actorId, postId, commentId, text);
  }

  async remove(
    actorId: string,
    postId: number,
    commentId: number,
  ): Promise<{ commentsCount: number }> {
    const result = await this.change(actorId, postId, commentId);
    return { commentsCount: result.commentsCount };
  }

  private async change(
    actorId: string,
    postId: number,
    commentId: number,
    text?: string,
  ): Promise<{ comment: PostComment; commentsCount: number }> {
    return this.database.db.transaction(async (tx) => {
      const [post] = await tx
        .select({ owner: posts.accountId })
        .from(posts)
        .innerJoin(accounts, eq(accounts.id, posts.accountId))
        .where(and(eq(posts.id, postId), visibleCommentAuthor()))
        .for('share', { of: [posts, accounts] });
      if (!post) throw this.notFound();
      const [comment] = await tx
        .select({
          id: postComments.id,
          accountId: postComments.accountId,
          text: postComments.text,
          deletedAt: postComments.deletedAt,
          createdAt: postComments.createdAt,
          ownerId: profiles.publicId,
          userName: profiles.userName,
          avatar: profiles.avatarUploadId,
        })
        .from(postComments)
        .innerJoin(profiles, eq(profiles.accountId, postComments.accountId))
        .innerJoin(accounts, eq(accounts.id, postComments.accountId))
        .where(
          and(
            eq(postComments.postId, postId),
            eq(postComments.id, commentId),
            visibleCommentAuthor(),
          ),
        )
        .for('update', { of: postComments });
      const deleting = text === undefined;
      if (
        !comment ||
        (actorId !== comment.accountId && !(deleting && actorId === post.owner)) ||
        (!deleting && comment.deletedAt)
      )
        throw new PublicHttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
      if (!comment.deletedAt)
        await tx
          .update(postComments)
          .set(deleting ? { text: '', deletedAt: sql`clock_timestamp()` } : { text })
          .where(eq(postComments.id, commentId));
      return {
        comment: {
          id: comment.id,
          ownerId: comment.ownerId,
          userName: comment.userName,
          avatarOwner: comment.avatar ? profileAvatarUrl(comment.avatar) : null,
          text: text ?? '',
          createdAt: comment.createdAt.toISOString(),
        },
        commentsCount: await this.count(postId, tx),
      };
    });
  }

  private async count(
    postId: number,
    db: Pick<DatabaseService['db'], 'execute'> = this.database.db,
  ): Promise<number> {
    const {
      rows: [count],
    } = await db.execute<{ n: number }>(
      sql`SELECT ${commentCount(postId)} AS n FROM ${posts} WHERE ${posts.id} = ${postId}`,
    );
    if (!count) throw this.notFound();
    return count.n;
  }

  private notFound() {
    return new PublicHttpError(404, 'POST_NOT_FOUND', 'Post not found');
  }
}
