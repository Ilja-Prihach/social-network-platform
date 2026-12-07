'use client';

import { useState } from 'react';
import type { MeResponse } from '@/entities/user/api/me';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { getPersonalPostsPage, getPublicPostsPage } from '@/entities/post';
import {
  normalizeCursorPageItems,
  resolveNextCursor,
} from '@/entities/post/api/publicPosts.shared';
import type { ApiError } from '@/shared/api/types';
import { isApiError } from '@/shared/api/types';
import { mapPublicPostsToPostCardVM } from '@/widgets/post-card';
import type { PostCardVM } from '@/widgets/post-card';
import { HOME_FEED_INITIAL_PAGE_SIZE, HOME_FEED_NEXT_PAGE_SIZE } from '@/shared/config/pagination';

type HomePostsPage = {
  items: PostCardVM[];
  nextCursorPostId: number | null;
  validationToken?: symbol;
};

export function useHomePosts(
  initialPosts: PostCardVM[] = [],
  initialNextCursorPostId: number | null = null,
  options?: {
    enabled?: boolean;
    mode?: 'preview' | 'feed';
    viewerId?: string | null;
    pauseRefresh?: boolean;
    initialDataAvailable?: boolean;
  },
) {
  const queryClient = useQueryClient();
  const mode = options?.mode ?? 'feed';
  const [validationToken] = useState(() => Symbol('feed request'));

  const query = useInfiniteQuery<
    HomePostsPage,
    ApiError,
    InfiniteData<HomePostsPage>,
    [string, 'preview' | 'feed', string | null | undefined],
    number | null
  >({
    queryKey: [
      'home-posts',
      mode,
      options?.viewerId === undefined ? 'unresolved' : options.viewerId,
    ],
    queryFn: async ({ pageParam, signal }) => {
      const assertViewer = () => {
        const current = queryClient.getQueryData<MeResponse | null>(['me']);
        if (current === undefined || (current?.userId ?? null) !== options?.viewerId)
          throw { status: 409, data: null };
      };
      assertViewer();
      const isInitialPage = pageParam === 0;
      const targetPageSize = isInitialPage ? HOME_FEED_INITIAL_PAGE_SIZE : HOME_FEED_NEXT_PAGE_SIZE;
      const readPage =
        mode === 'feed' && options?.viewerId !== null ? getPersonalPostsPage : getPublicPostsPage;
      const response = await readPage(
        {
          pageSize: targetPageSize,
          endCursorPostId: pageParam ?? 0,
        },
        signal,
        options?.viewerId,
      ).catch((error: unknown) => {
        const current = queryClient.getQueryData<MeResponse | null>(['me']);
        if (
          isApiError(error) &&
          (error.status === 401 || error.status === 409) &&
          current !== undefined &&
          (current?.userId ?? null) === options?.viewerId
        ) {
          queryClient.setQueriesData<InfiniteData<HomePostsPage>>(
            { queryKey: ['home-posts', 'feed', options?.viewerId], exact: true },
            (cached) => cached && { pages: [], pageParams: [] },
          );
          void queryClient.resetQueries({ queryKey: ['me'], exact: true });
        }
        throw error;
      });
      assertViewer();
      const normalizedItems = normalizeCursorPageItems(response.items, pageParam, targetPageSize);
      const items = mapPublicPostsToPostCardVM(normalizedItems);

      return {
        items,
        validationToken,
        nextCursorPostId:
          response.nextCursor === null
            ? null
            : resolveNextCursor(normalizedItems, response.nextCursor, targetPageSize, pageParam),
      };
    },
    initialPageParam: 0 as number | null,
    ...(options?.initialDataAvailable && (options?.enabled ?? true)
      ? {
          initialData: {
            pages: [
              {
                items: initialPosts,
                nextCursorPostId: initialNextCursorPostId,
              },
            ],
            pageParams: [0],
          },
        }
      : {}),
    getNextPageParam: (lastPage) => {
      if (lastPage.items.length === 0) return undefined;

      return typeof lastPage.nextCursorPostId === 'number' ? lastPage.nextCursorPostId : undefined;
    },
    enabled: (options?.enabled ?? true) && options?.viewerId !== undefined,
    retry: false,
    staleTime: 60 * 1000,
    refetchOnMount: options?.enabled === false ? false : 'always',
    refetchInterval: (current) =>
      options?.enabled && !options.pauseRefresh && current.state.status !== 'error'
        ? 60 * 1000
        : false,
    refetchOnWindowFocus: (current) => !options?.pauseRefresh && current.state.status !== 'error',
    refetchOnReconnect: (current) => !options?.pauseRefresh && current.state.status !== 'error',
    refetchIntervalInBackground: options?.enabled ?? true,
  });
  return {
    ...query,
    isViewerValidated: query.data?.pages[0]?.validationToken === validationToken,
    restart: async () => {
      const sameViewer = () => {
        const current = queryClient.getQueryData<MeResponse | null>(['me']);
        return current !== undefined && (current?.userId ?? null) === options?.viewerId;
      };
      if (!(options?.enabled ?? true) || options?.viewerId === undefined || !sameViewer()) return;
      const queryKey = ['home-posts', mode, options.viewerId] as const;
      await queryClient.cancelQueries({ queryKey, exact: true });
      if (!sameViewer()) return;
      queryClient.setQueryData<InfiniteData<HomePostsPage>>(queryKey, {
        pages: [],
        pageParams: [],
      });
      await queryClient.invalidateQueries({ queryKey, exact: true });
    },
  };
}
