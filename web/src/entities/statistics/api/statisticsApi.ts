import { baseApi } from '@/shared/api/baseApi';

export interface AuthorStatistics {
  postsCount: number;
  followersCount: number;
  likesCount: number;
  commentsCount: number;
}

const fields = ['postsCount', 'followersCount', 'likesCount', 'commentsCount'] as const;

function isStatistics(data: unknown): data is AuthorStatistics {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const value = data as Record<string, unknown>;
  return (
    Object.keys(value).length === fields.length &&
    fields.every((field) => {
      const count = value[field];
      return (
        Object.hasOwn(value, field) &&
        typeof count === 'number' &&
        Number.isSafeInteger(count) &&
        count >= 0
      );
    })
  );
}

export async function getAuthorStatistics(
  viewerId: string,
  signal?: AbortSignal,
): Promise<AuthorStatistics> {
  if (!viewerId) throw new Error('A viewer is required for statistics');
  const data = await baseApi<unknown>('/api/v1/statistics', {
    method: 'GET',
    headers: { 'X-Expected-Viewer': viewerId },
    signal,
  });
  if (!isStatistics(data)) throw new Error('Invalid statistics response');
  return data;
}
