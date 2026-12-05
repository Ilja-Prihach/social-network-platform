import { sql, type SQLWrapper } from 'drizzle-orm';
import { accounts, userFollows } from '../../infrastructure/database/schema';

export const isFollowingSql = (
  follower: string | SQLWrapper | undefined,
  followed: string | SQLWrapper | undefined,
) =>
  sql<boolean>`exists(select 1 from ${userFollows} where ${userFollows.followerId} = ${follower ?? null} and ${userFollows.followedId} = ${followed ?? null})`;

export const followCounts = (accountId: SQLWrapper) => ({
  following: sql<number>`(select count(*)::integer from ${userFollows}
    join ${accounts} on ${accounts.id} = ${userFollows.followedId}
    where ${userFollows.followerId} = ${accountId}
    and ${accounts.emailVerifiedAt} is not null and ${accounts.blockedAt} is null)`,
  followers: sql<number>`(select count(*)::integer from ${userFollows}
    join ${accounts} on ${accounts.id} = ${userFollows.followerId}
    where ${userFollows.followedId} = ${accountId}
    and ${accounts.emailVerifiedAt} is not null and ${accounts.blockedAt} is null)`,
});
