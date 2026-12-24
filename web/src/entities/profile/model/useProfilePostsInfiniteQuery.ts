'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { getPublicProfilePostsPage, PROFILE_POSTS_PAGE_SIZE } from '@/entities/profile';
import type { ProfilePostsPage } from './types';
import { isApiError } from '@/shared/api/types';
import type { ApiError } from '@/shared/api/types';
import type { InfiniteData } from '@tanstack/react-query';

export const useProfilePostsInfiniteQuery = (
  profileId: number | null,
  enabled: boolean = true,
  initialPage?: ProfilePostsPage,
  viewerId?: string | null,
) => {
  const queryClient = useQueryClient();
  return useInfiniteQuery<
    ProfilePostsPage,
    ApiError,
    InfiniteData<ProfilePostsPage>,
    [string, number | null, string | null | undefined],
    number | null
  >({
    queryKey: ['profile-posts', profileId, viewerId],
    queryFn: async ({ pageParam, signal }) => {
      const sameActor = () => {
        const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
        return current !== undefined && (current?.userId ?? null) === viewerId;
      };
      if (viewerId === undefined || !sameActor()) throw { status: 409, data: null };
      try {
        const response = await getPublicProfilePostsPage({
          profileId: profileId as number, endCursorPostId: pageParam, pageSize: PROFILE_POSTS_PAGE_SIZE,
        }, signal, viewerId);
        if (!sameActor()) throw { status: 409, data: null };
        return response;
      } catch (error) {
        if (sameActor() && isApiError(error) && (error.status === 401 || error.status === 409)) {
          queryClient.setQueryData<InfiniteData<ProfilePostsPage>>(['profile-posts', profileId, viewerId], { pages: [], pageParams: [] });
          void queryClient.resetQueries({ queryKey: ['me'], exact: true });
        }
        throw error;
      }
    },
    initialPageParam: null as number | null,
    ...(initialPage
      ? {
          initialData: {
            pages: [initialPage],
            pageParams: [null],
          },
        }
      : {}),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((acc, page) => acc + page.items.length, 0);
      if (loaded >= lastPage.totalCount) return undefined;
      if (lastPage.items.length === 0) return undefined;
      return lastPage.nextCursorPostId;
    },
    enabled: enabled && viewerId !== undefined && Number.isFinite(profileId),
    staleTime: 30 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
  });
};
