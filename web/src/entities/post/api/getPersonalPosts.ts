import { baseApi } from '@/shared/api/baseApi';
import { buildPersonalPostsPath } from './publicPosts.shared';
import type { GetPublicPostsParams, PublicPostsPageDto } from './publicPosts.shared';

export function getPersonalPostsPage(
  params: Pick<GetPublicPostsParams, 'endCursorPostId' | 'pageSize'> = {},
  signal?: AbortSignal,
  expectedViewerId?: string | null,
): Promise<PublicPostsPageDto> {
  return baseApi<PublicPostsPageDto>(buildPersonalPostsPath(params), {
    signal,
    headers:
      expectedViewerId === undefined
        ? undefined
        : { 'X-Expected-Viewer': expectedViewerId ?? 'guest' },
  });
}
