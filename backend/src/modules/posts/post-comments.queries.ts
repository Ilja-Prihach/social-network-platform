import { and, isNotNull, isNull, sql, type SQLWrapper } from 'drizzle-orm';
import { accounts, postComments } from '../../infrastructure/database/schema';

export const visibleCommentAuthor = () =>
  and(isNull(accounts.blockedAt), isNotNull(accounts.emailVerifiedAt));

export const commentCount = (postId: number | SQLWrapper) => sql<number>`(
  SELECT count(*)::integer FROM ${postComments}
  JOIN ${accounts} ON ${accounts.id} = ${postComments.accountId}
  WHERE ${postComments.postId} = ${postId} AND ${visibleCommentAuthor()}
)`;
