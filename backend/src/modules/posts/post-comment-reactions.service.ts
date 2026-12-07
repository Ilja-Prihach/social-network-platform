import { Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  postCommentReactions,
  profiles,
  notifications,
} from '../../infrastructure/database/schema';
import type { ReactionEmoji } from '../../shared/reaction-emoji';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { visibleCommentAuthor } from './post-comments.queries';

export interface CommentReactions {
  reactions: { emoji: ReactionEmoji; count: number }[];
  myReaction: ReactionEmoji | null;
}
export type ReactionResult = CommentReactions & { commentId: number };

@Injectable()
export class PostCommentReactionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly events: NotificationEventsService,
  ) {}

  async summaries(
    ids: number[],
    viewerId?: string,
    db: Pick<DatabaseService['db'], 'execute'> = this.database.db,
  ): Promise<Map<number, CommentReactions>> {
    const result = new Map<number, CommentReactions>(
      ids.map((id) => [id, { reactions: [], myReaction: null }]),
    );
    if (!ids.length) return result;
    const { rows } = await db.execute<{
      commentId: number;
      emoji: ReactionEmoji;
      count: number;
      mine: boolean | null;
    }>(sql`
      SELECT r.comment_id AS "commentId", r.emoji, count(*)::integer AS count,
        bool_or(r.account_id = ${viewerId ?? null}::uuid) AS mine
      FROM post_comment_reactions r JOIN accounts a ON a.id = r.account_id
      WHERE r.comment_id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})
        AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL
      GROUP BY r.comment_id, r.emoji ORDER BY r.comment_id, r.emoji`);
    for (const row of rows) {
      const summary = result.get(row.commentId)!;
      summary.reactions.push({ emoji: row.emoji, count: row.count });
      if (row.mine) summary.myReaction = row.emoji;
    }
    return result;
  }

  async set(
    actorId: string,
    postId: number,
    commentId: number,
    emoji?: ReactionEmoji,
  ): Promise<ReactionResult> {
    let event: { recipient: string; id: number } | undefined;
    const result = await this.database.db.transaction(async (tx) => {
      const {
        rows: [target],
      } = await tx.execute<{ owner: string }>(sql`
        SELECT c.account_id AS owner FROM post_comments c
        JOIN posts p ON p.id = c.post_id JOIN accounts pa ON pa.id = p.account_id
        JOIN accounts ca ON ca.id = c.account_id
        WHERE c.id = ${commentId} AND c.post_id = ${postId} AND c.deleted_at IS NULL
          AND pa.blocked_at IS NULL AND pa.email_verified_at IS NOT NULL
          AND ca.blocked_at IS NULL AND ca.email_verified_at IS NOT NULL
        FOR SHARE OF c, p, pa, ca`);
      if (!target) throw new PublicHttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
      const [actor] = await tx
        .select({ id: accounts.id, name: profiles.userName })
        .from(accounts)
        .innerJoin(profiles, eq(profiles.accountId, accounts.id))
        .where(and(eq(accounts.id, actorId), visibleCommentAuthor()))
        .for('share', { of: accounts });
      if (!actor) throw new PublicHttpError(401, 'SESSION_INVALID', 'Sign in again');
      if (emoji === undefined) {
        await tx
          .delete(postCommentReactions)
          .where(
            and(
              eq(postCommentReactions.commentId, commentId),
              eq(postCommentReactions.accountId, actorId),
            ),
          );
      } else {
        await tx
          .insert(postCommentReactions)
          .values({ commentId, accountId: actorId, emoji })
          .onConflictDoUpdate({
            target: [postCommentReactions.commentId, postCommentReactions.accountId],
            set: { emoji },
          });
      }
      if (emoji !== undefined && target.owner !== actorId) {
        const [notice] = await tx
          .insert(notifications)
          .values({
            kind: 'comment-reaction',
            postId,
            commentId,
            sourceCommentId: commentId,
            actorId,
            recipientId: target.owner,
            actorName: actor.name,
          })
          .onConflictDoNothing()
          .returning({ id: notifications.id });
        if (notice) event = { recipient: target.owner, id: notice.id };
      }
      return { commentId, ...(await this.summaries([commentId], actorId, tx)).get(commentId)! };
    });
    if (event) this.events.changed(event.recipient, event.id);
    return result;
  }
}
