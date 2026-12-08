'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';

import {
  getNotificationsPage,
  NOTIFICATIONS_DEFAULT_PAGE_SIZE,
} from '../api/notificationApi.client';
import type { NotificationPage } from './types';
import type { ApiError } from '@/shared/api/types';

export const notificationsQueryKey = (userId: string | null) => ['notifications', userId] as const;

export const useNotificationsInfiniteQuery = (userId: string | null, enabled: boolean = true) => {
  const queryClient = useQueryClient();
  const sameAccount = () => {
    const user = queryClient.getQueryData<{ userId: string } | null>(['me']);
    return !!userId && user?.userId === userId;
  };
  return useInfiniteQuery<
    NotificationPage,
    ApiError,
    InfiniteData<NotificationPage>,
    ReturnType<typeof notificationsQueryKey>,
    number | null
  >({
    queryKey: notificationsQueryKey(userId),
    queryFn: async ({ pageParam, signal }) => {
      if (!sameAccount()) throw { status: 409, data: null };
      const page = await getNotificationsPage(
        {
          cursor: pageParam,
          pageSize: NOTIFICATIONS_DEFAULT_PAGE_SIZE,
        },
        signal,
        userId ?? undefined,
      );
      if (!sameAccount()) throw { status: 409, data: null };
      return page;
    },
    initialPageParam: null,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((acc, page) => acc + page.items.length, 0);
      if (loaded >= lastPage.totalCount) return undefined;
      if (lastPage.items.length === 0) return undefined;
      return lastPage.nextCursor ?? undefined;
    },
    enabled: enabled && Boolean(userId) && sameAccount(),
    staleTime: 30 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: true,
  });
};
