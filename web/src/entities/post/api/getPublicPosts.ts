import { baseApi } from '@/shared/api/baseApi';
import type { GetPublicPostsParams, PublicPostsPageDto } from './publicPosts.shared';
import { buildPublicPostsPath } from './publicPosts.shared';

export async function getPublicPostsPage(
  params: GetPublicPostsParams = {},
  signal?: AbortSignal,
  expectedViewerId?: string | null,
): Promise<PublicPostsPageDto> {
  return baseApi<PublicPostsPageDto>(buildPublicPostsPath(params), {
    signal,
    headers:
      expectedViewerId === undefined
        ? undefined
        : { 'X-Expected-Viewer': expectedViewerId ?? 'guest' },
  });
}
