import { PublicHttpError } from '../../shared/public-http-error';

export type FollowListKind = 'followers' | 'following';
export type FollowPageInput = {
  pageSize: number;
  cursor?: { createdAt: string; profileId: number };
};

export function followPage(query: Record<string, unknown>): FollowPageInput {
  const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the list parameters');
  if (Object.keys(query).some((key) => !['pageSize', 'cursor'].includes(key))) throw invalid();
  const pageSize = query.pageSize === undefined ? 20 : Number(query.pageSize);
  if (
    (query.pageSize !== undefined &&
      (typeof query.pageSize !== 'string' || !/^[1-9][0-9]*$/.test(query.pageSize))) ||
    !Number.isInteger(pageSize) ||
    pageSize > 50
  )
    throw invalid();
  if (query.cursor === undefined) return { pageSize };
  if (typeof query.cursor !== 'string' || query.cursor.length > 50) throw invalid();
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([1-9][0-9]*)$/.exec(query.cursor);
  if (!match) throw invalid();
  const [, createdAt, rawId] = match;
  const date = new Date(createdAt);
  const profileId = Number(rawId);
  if (
    createdAt.startsWith('0000') ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 23) !== createdAt.slice(0, 23) ||
    !Number.isSafeInteger(profileId) ||
    profileId > 2147483647
  )
    throw invalid();
  return { pageSize, cursor: { createdAt, profileId } };
}
