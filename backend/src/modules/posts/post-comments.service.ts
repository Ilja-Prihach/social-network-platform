import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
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
import {
  PostCommentReactionsService,
  type CommentReactions,
} from './post-comment-reactions.service';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { commentCount, visibleComment, visibleCommentAuthor } from './post-comments.queries';
import type { CommentPageInput, NewComment } from './post-comments.validation';

export interface PostComment extends CommentReactions {
  id: number;
  ownerId: number;
  userName: string;
  avatarOwner: string | null;
  text: string;
  createdAt: string;
  rootId: number | null;
  replyToId: number | null;
  replyToName: string | null;
  repliesCount: number;
}
export interface CommentAnchor {
  id: number;
  unavailable: true;
  createdAt: string;
  repliesCount: number;
}
export type CommentEntry = PostComment | CommentAnchor;
export interface CommentResult {
  comment: PostComment;
  commentsCount: number;
  rootId: number;
  root: CommentEntry | null;
}
export interface CommentPage {
  items: CommentEntry[];
  nextCursor: number | null;
  commentsCount: number;
}
export interface CommentContext {
  root: CommentEntry | null;
  comment: PostComment | null;
  commentsCount: number;
}

const requestHash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

@Injectable()
export class PostCommentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
    private readonly reactions: PostCommentReactionsService,
  ) {}

  private async requirePost(postId: number): Promise<void> {
    const [post] = await this.database.db
      .select({ id: posts.id })
      .from(posts)
      .innerJoin(accounts, eq(accounts.id, posts.accountId))
      .where(and(eq(posts.id, postId), visibleCommentAuthor()));
    if (!post) throw this.notFound();
  }

  async context(postId: number, commentId: number, viewerId?: string): Promise<CommentContext> {
    await this.requirePost(postId);
    const [target] = await this.database.db
      .select({ rootId: postComments.rootId })
      .from(postComments)
      .where(and(eq(postComments.postId, postId), eq(postComments.id, commentId)));
    let root = target
      ? await this.root(postId, target.rootId ?? commentId, undefined, viewerId)
      : null;
    if (target && !root) {
      const [marker] = await this.database.db
        .select({ id: postComments.id, createdAt: postComments.createdAt })
        .from(postComments)
        .where(
          and(
            eq(postComments.postId, postId),
            eq(postComments.id, target.rootId ?? commentId),
            isNull(postComments.rootId),
          ),
        );
      if (marker)
        root = {
          id: marker.id,
          createdAt: marker.createdAt.toISOString(),
          unavailable: true,
          repliesCount: 0,
        };
    }
    const entry =
      root && target?.rootId !== null
        ? (
            await this.entries(
              sql`c.post_id = ${postId} AND c.id = ${commentId}`,
              1,
              undefined,
              viewerId,
            )
          )[0]
        : root;
    return {
      root,
      comment: entry && !('unavailable' in entry) ? entry : null,
      commentsCount: await this.count(postId),
    };
  }

  async page(
    postId: number,
    input: CommentPageInput,
    rootId?: number,
    viewerId?: string,
  ): Promise<CommentPage> {
    await this.requirePost(postId);
    if (rootId !== undefined && !(await this.root(postId, rootId, undefined, viewerId)))
      throw new PublicHttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    const partition = rootId === undefined ? sql`c.root_id IS NULL` : sql`c.root_id = ${rootId}`;
    let boundary: SQL | undefined;
    if (input.cursor !== undefined) {
      const cursor = await this.database.db.execute(sql`
        SELECT c.id FROM post_comments c WHERE c.post_id = ${postId}
        AND c.id = ${input.cursor} AND ${partition}`);
      if (!cursor.rowCount)
        throw new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the comment list');
      boundary = sql`(c.created_at, c.id) < (SELECT created_at, id FROM post_comments WHERE id = ${input.cursor})`;
    }
    const [rows, commentsCount] = await Promise.all([
      this.entries(
        sql`c.post_id = ${postId} AND ${partition} ${boundary ? sql`AND ${boundary}` : sql``}`,
        input.pageSize + 1,
        undefined,
        viewerId,
      ),
      this.count(postId),
    ]);
    const selected = rows.slice(0, input.pageSize);
    return {
      items: selected,
      nextCursor: rows.length > input.pageSize ? selected.at(-1)!.id : null,
      commentsCount,
    };
  }

  private async entries(
    condition: SQL,
    limit: number,
    db: Pick<DatabaseService['db'], 'execute'> = this.database.db,
    viewerId?: string,
  ): Promise<CommentEntry[]> {
    const available = sql`c.deleted_at IS NULL AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`;
    const replies = sql`(SELECT count(*)::integer FROM post_comments r
      JOIN accounts ra ON ra.id = r.account_id
      WHERE r.root_id = c.id AND r.deleted_at IS NULL AND ra.blocked_at IS NULL AND ra.email_verified_at IS NOT NULL)`;
    const { rows } = await db.execute<{
      id: number;
      ownerId: number;
      userName: string;
      avatar: string | null;
      text: string;
      createdAt: string;
      rootId: number | null;
      replyToId: number | null;
      replyToName: string | null;
      repliesCount: number;
      available: boolean;
    }>(sql`SELECT c.id, p.public_id AS "ownerId", p.user_name AS "userName",
      p.avatar_upload_id AS avatar, c.text, c.created_at AS "createdAt",
      c.root_id AS "rootId", c.reply_to_id AS "replyToId", ${replies} AS "repliesCount",
      CASE WHEN t.deleted_at IS NULL AND ta.blocked_at IS NULL AND ta.email_verified_at IS NOT NULL
        THEN tp.user_name ELSE NULL END AS "replyToName", ${available} AS available
      FROM post_comments c JOIN accounts a ON a.id = c.account_id
      JOIN profiles p ON p.account_id = c.account_id
      LEFT JOIN post_comments t ON t.id = c.reply_to_id
      LEFT JOIN accounts ta ON ta.id = t.account_id
      LEFT JOIN profiles tp ON tp.account_id = t.account_id
      WHERE ${condition} AND (${available} OR (c.root_id IS NULL AND ${replies} > 0))
      ORDER BY c.created_at DESC, c.id DESC LIMIT ${limit}`);
    const summaries = await this.reactions.summaries(
      rows.filter((row) => row.available).map((row) => row.id),
      viewerId,
      db,
    );
    return rows.map(({ available: visible, avatar, createdAt, ...row }) =>
      visible
        ? {
            ...row,
            ...summaries.get(row.id)!,
            createdAt: new Date(createdAt).toISOString(),
            avatarOwner: avatar ? profileAvatarUrl(avatar) : null,
          }
        : {
            id: row.id,
            unavailable: true,
            createdAt: new Date(createdAt).toISOString(),
            repliesCount: row.repliesCount,
          },
    );
  }

  private async root(
    postId: number,
    id: number,
    db?: Pick<DatabaseService['db'], 'execute'>,
    viewerId?: string,
  ) {
    return (
      (
        await this.entries(
          sql`c.post_id = ${postId} AND c.id = ${id} AND c.root_id IS NULL`,
          1,
          db,
          viewerId,
        )
      )[0] ?? null
    );
  }

  async create(
    actorId: string,
    postId: number,
    input: NewComment,
    targetId?: number,
  ): Promise<CommentResult> {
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
      let target: { id: number; rootId: number | null; accountId: string } | undefined;
      if (targetId !== undefined) {
        [target] = await tx
          .select({
            id: postComments.id,
            rootId: postComments.rootId,
            accountId: postComments.accountId,
          })
          .from(postComments)
          .innerJoin(accounts, eq(accounts.id, postComments.accountId))
          .where(
            and(eq(postComments.postId, postId), eq(postComments.id, targetId), visibleComment()),
          )
          .for('share', { of: [postComments, accounts] });
        if (!target) throw new PublicHttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
      }
      const rootId = target ? (target.rootId ?? target.id) : null;
      const [inserted] = await tx
        .insert(postComments)
        .values({
          postId,
          accountId: actorId,
          ...input,
          rootId,
          replyToId: targetId ?? null,
          requestHash: requestHash(input.text),
        })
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
        comment.replyToId !== (targetId ?? null) ||
        comment.requestHash !== requestHash(input.text)
      )
        throw new PublicHttpError(
          409,
          'COMMENT_REQUEST_CONFLICT',
          'Use a new request ID for changed text',
        );
      const recipient = target?.accountId ?? post.owner;
      if (inserted && recipient !== actorId) {
        const [notification] = await tx
          .insert(notifications)
          .values({
            kind: target ? 'comment-reply' : 'post-comment',
            commentId: target?.id ?? null,
            sourceCommentId: comment.id,
            postId,
            actorId,
            recipientId: recipient,
            actorName: actor.name,
          })
          .returning({ id: notifications.id });
        event = { recipient, id: notification.id };
      }
      return {
        comment: (await this.entries(sql`c.id = ${comment.id}`, 1, tx, actorId))[0] as PostComment,
        rootId: rootId ?? comment.id,
        root: await this.root(postId, rootId ?? comment.id, tx, actorId),
        commentsCount: await this.count(postId, tx),
      };
    });
    if (event) this.events.changed(event.recipient, event.id);
    return result;
  }

  update(actorId: string, postId: number, commentId: number, text: string): Promise<CommentResult> {
    return this.change(actorId, postId, commentId, text);
  }

  async remove(
    actorId: string,
    postId: number,
    commentId: number,
  ): Promise<Omit<CommentResult, 'comment'>> {
    const result = await this.change(actorId, postId, commentId);
    return { commentsCount: result.commentsCount, rootId: result.rootId, root: result.root };
  }

  private async change(
    actorId: string,
    postId: number,
    commentId: number,
    text?: string,
  ): Promise<CommentResult> {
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
          rootId: postComments.rootId,
          replyToId: postComments.replyToId,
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
      const refreshed =
        text === undefined
          ? undefined
          : ((await this.entries(sql`c.id = ${comment.id}`, 1, tx, actorId))[0] as PostComment);
      return {
        comment: refreshed ?? {
          id: comment.id,
          ownerId: comment.ownerId,
          userName: comment.userName,
          avatarOwner: comment.avatar ? profileAvatarUrl(comment.avatar) : null,
          text: text ?? '',
          reactions: [],
          myReaction: null,
          rootId: comment.rootId,
          replyToId: comment.replyToId,
          replyToName: null,
          repliesCount: 0,
          createdAt: comment.createdAt.toISOString(),
        },
        rootId: comment.rootId ?? comment.id,
        root: await this.root(postId, comment.rootId ?? comment.id, tx, actorId),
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
