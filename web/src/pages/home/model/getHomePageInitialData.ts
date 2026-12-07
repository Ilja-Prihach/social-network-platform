import 'server-only';

import { getMeServerSafe } from '@/entities/user/api/me.server';
import type { PublicPostsPageDto } from '@/entities/post';
import {
  buildBackendPublicPostsPath,
  buildPersonalPostsPath,
  normalizeCursorPageItems,
  resolveNextCursor,
} from '@/entities/post/api/publicPosts.shared';
import { mapPublicPostsToPostCardVM } from '@/widgets/post-card';
import type { PostCardVM } from '@/widgets/post-card';
import { serverApi } from '@/shared/api/server/serverApi';
import { HOME_PREVIEW_PAGE_SIZE } from '@/shared/config/pagination';

type PublicUsersResponse = {
  totalCount: number;
};

type HomePageInitialData = {
  posts: PostCardVM[];
  nextCursorPostId: number | null;
  peopleCount: number | null;
  viewerId: string | null | undefined;
  postsError: boolean;
};

export async function getHomePageInitialData(
  pageSize: number = HOME_PREVIEW_PAGE_SIZE,
  mode: 'preview' | 'feed' = 'preview',
): Promise<HomePageInitialData> {
  const viewer = await getMeServerSafe().catch(() => undefined);
  const viewerId = viewer === undefined ? undefined : (viewer?.userId ?? null);
  let postsResponse: PublicPostsPageDto | null = null;
  let peopleResponse: PublicUsersResponse | null = null;

  if (viewerId !== undefined || mode === 'preview') {
    const personal = mode === 'feed' && viewerId !== null;
    const path = personal ? buildPersonalPostsPath : buildBackendPublicPostsPath;
    try {
      postsResponse = await serverApi<PublicPostsPageDto>(path({ endCursorPostId: 0, pageSize }), {
        session: personal ? true : 'optional',
      });
    } catch {
      postsResponse = null;
    }
  }

  try {
    peopleResponse = await serverApi<PublicUsersResponse>('/api/v1/public-user');
  } catch {
    peopleResponse = null;
  }

  const normalizedItems = normalizeCursorPageItems(postsResponse?.items, 0, pageSize);
  const posts = mapPublicPostsToPostCardVM(normalizedItems);
  const nextCursorPostId =
    postsResponse?.nextCursor === null
      ? null
      : resolveNextCursor(normalizedItems, postsResponse?.nextCursor, pageSize, 0);
  const peopleCount =
    typeof peopleResponse?.totalCount === 'number' ? peopleResponse.totalCount : null;

  return { posts, nextCursorPostId, peopleCount, viewerId, postsError: postsResponse === null };
}
