'use client';

import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { markNotificationsRead } from '../api/notificationApi.client';
import { notificationsQueryKey } from './useNotificationsInfiniteQuery';
import type { NotificationPage } from './types';
import type { ApiError } from '@/shared/api/types';

export const useMarkNotificationsReadMutation = (userId: string | null) => {
  const queryClient = useQueryClient();
  const queryKey = notificationsQueryKey(userId);

  const sameAccount = () => {
    const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
    return Boolean(userId) && (current === undefined || current?.userId === userId);
  };

  return useMutation<void, ApiError, number[]>({
    mutationFn: (ids) => {
      if (!sameAccount()) return Promise.reject({ status: 409, data: null });
      return markNotificationsRead(ids, userId ?? undefined);
    },
    onSuccess: async (_, ids) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      if (!sameAccount()) return;
      queryClient.setQueryData<InfiniteData<NotificationPage>>(
        queryKey,
        (data) => data && markIdsAsRead(data, ids),
      );
    },
    onSettled: () => {
      if (sameAccount()) void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });
};

const markIdsAsRead = (
  data: InfiniteData<NotificationPage>,
  ids: number[],
): InfiniteData<NotificationPage> => {
  const idSet = new Set(ids);
  let updatedCount = 0;

  const pages = data.pages.map((page) => {
    const items = page.items.map((item) => {
      if (item.isRead || !idSet.has(item.id)) {
        return item;
      }

      updatedCount += 1;
      return { ...item, isRead: true };
    });

    return {
      ...page,
      items,
    };
  });

  if (updatedCount === 0) {
    return data;
  }

  const baseNotReadCount = data.pages[0]?.notReadCount ?? 0;
  const nextNotReadCount = Math.max(0, baseNotReadCount - updatedCount);

  return {
    ...data,
    pages: pages.map((page) => ({
      ...page,
      notReadCount: nextNotReadCount,
    })),
  };
};
