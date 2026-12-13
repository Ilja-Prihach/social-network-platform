import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, messages, notifications, postComments, posts } from '../../infrastructure/database/schema';
import { NotificationEventsService } from './notification-events.service';
import { PublicHttpError } from '../../shared/public-http-error';
import type { NotificationPageInput } from './notifications.validation';

export interface NotificationItem {
  id: number;
  kind: 'post-like' | 'follow' | 'post-comment' | 'comment-reply' | 'comment-reaction' | 'message';
  actorName: string;
  message: string;
  isRead: boolean;
  notifyAt: string;
  createdAt: string;
  target: { postId: number; commentId: number | null } | { conversationId: string } | null;
}

export interface NotificationPage {
  items: NotificationItem[];
  pageSize: number;
  totalCount: number;
  notReadCount: number;
  nextCursor: number | null;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async page(accountId: string, input: NotificationPageInput): Promise<NotificationPage> {
    const owner = eq(notifications.recipientId, accountId);
    const filter =
      input.isRead === undefined
        ? undefined
        : input.isRead
          ? isNotNull(notifications.readAt)
          : isNull(notifications.readAt);
    let boundary: SQL | undefined;
    if (input.cursor !== undefined) {
      const [cursor] = await this.database.db
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(owner, eq(notifications.id, input.cursor)));
      if (!cursor) throw new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the notification list');
      // Keep DB timestamp precision; a cursor remains valid after its read state changes.
      const position = sql`(SELECT ${notifications.createdAt}, ${notifications.id} FROM ${notifications} WHERE ${notifications.id} = ${input.cursor} AND ${owner})`;
      boundary =
        input.direction === 'asc'
          ? sql`(${notifications.createdAt}, ${notifications.id}) > ${position}`
          : sql`(${notifications.createdAt}, ${notifications.id}) < ${position}`;
    }
    const order = input.direction === 'asc' ? asc : desc;
    const [rows, [counts]] = await Promise.all([
      this.database.db
        .select({
          id: notifications.id,
          actorName: notifications.actorName,
          kind: notifications.kind,
          createdAt: notifications.createdAt,
          readAt: notifications.readAt,
          postId: sql<
            number | null
          >`CASE WHEN ${accounts.blockedAt} IS NULL AND ${accounts.emailVerifiedAt} IS NOT NULL THEN ${posts.id} ELSE NULL END`,
          sourceCommentId: postComments.id,
          groupTitle: sql<string|null>`(SELECT c.title FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=${messages.conversationId} AND c.kind='group' AND c.deleted_at IS NULL AND cm.account_id=${accountId} AND cm.left_at IS NULL)`,
          conversationId: sql<string|null>`CASE WHEN ${messages.deletedAt} IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=${messages.id} AND h.account_id=${accountId}) AND EXISTS(SELECT 1 FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=${messages.conversationId} AND c.deleted_at IS NULL AND cm.account_id=${accountId} AND cm.left_at IS NULL) THEN ${messages.conversationId} ELSE NULL END`,
        })
        .from(notifications)
        .leftJoin(messages, eq(messages.id, notifications.messageId))
        .leftJoin(posts, eq(posts.id, notifications.postId))
        .leftJoin(accounts, eq(accounts.id, posts.accountId))
        .leftJoin(
          postComments,
          and(
            eq(postComments.id, notifications.sourceCommentId),
            eq(postComments.postId, posts.id),
          ),
        )
        .where(and(owner, filter, boundary))
        .orderBy(order(notifications.createdAt), order(notifications.id))
        .limit(input.pageSize + 1),
      this.database.db
        .select({
          totalCount: sql<number>`(count(*) FILTER (WHERE ${filter ?? sql`true`}))::integer`,
          notReadCount: sql<number>`(count(*) FILTER (WHERE ${notifications.readAt} IS NULL))::integer`,
        })
        .from(notifications)
        .where(owner),
    ]);
    const selected = rows.slice(0, input.pageSize);
    return {
      items: selected.map((row) => ({
        id: row.id,
        kind: row.kind,
        actorName: row.actorName,
        message:
          row.kind === 'message'
            ? `${row.actorName} sent you a message`
            : row.kind === 'follow'
            ? `${row.actorName} started following you`
            : row.kind === 'post-comment'
              ? `${row.actorName} commented on your post`
              : row.kind === 'comment-reply'
                ? `${row.actorName} replied to your comment`
                : row.kind === 'comment-reaction'
                  ? `${row.actorName} reacted to your comment`
                  : `${row.actorName} liked your post`,
        isRead: row.readAt !== null,
        notifyAt: row.createdAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        target:
          row.kind === 'message' && row.conversationId !== null
            ? { conversationId: row.conversationId,...(row.groupTitle?{group:{title:row.groupTitle}}:{}) }
            : row.postId !== null && row.kind !== 'follow'
            ? { postId: row.postId, commentId: row.sourceCommentId }
            : null,
      })),
      pageSize: input.pageSize,
      totalCount: counts.totalCount,
      notReadCount: counts.notReadCount,
      nextCursor: rows.length > input.pageSize ? selected.at(-1)!.id : null,
    };
  }

  async markRead(accountId: string, ids: number[]): Promise<number> {
    const updated = await this.database.db
      .update(notifications)
      .set({ readAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(notifications.recipientId, accountId),
          inArray(notifications.id, ids),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });
    if (updated.length) this.events.changed(accountId);
    return updated.length;
  }
}
