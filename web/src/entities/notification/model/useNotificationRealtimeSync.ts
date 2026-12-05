'use client';

import { useEffect } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { notificationsQueryKey } from './useNotificationsInfiniteQuery';
import { startNotificationRealtime } from '../realtime/createNotificationRealtime';
import type { NotificationItem, NotificationPage } from './types';

type UseNotificationRealtimeSyncParams = {
  enabled: boolean;
  userId: string | null;
  onNewNotification?: (item: NotificationItem) => void;
};

export const useNotificationRealtimeSync = ({
  enabled,
  userId,
  onNewNotification,
}: UseNotificationRealtimeSyncParams) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !userId) return;
    const queryKey = notificationsQueryKey(userId);
    let stopped = false;
    let pending = false;
    let syncing = false;
    const pendingIds = new Set<number>();
    const shownIds = new Set<number>();
    const sameAccount = () => {
      const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
      return !stopped && (current === undefined || current?.userId === userId);
    };
    const refresh = (_event: 'ready' | 'changed', notificationId?: number) => {
      if (!sameAccount()) return;
      if (notificationId !== undefined && !shownIds.has(notificationId)) {
        pendingIds.add(notificationId);
      }
      pending = true;
      if (syncing) return;
      syncing = true;
      void (async () => {
        try {
          while (pending && sameAccount()) {
            pending = false;
            await queryClient.cancelQueries({ queryKey, exact: true });
            if (sameAccount()) await queryClient.invalidateQueries({ queryKey, exact: true });
            if (!sameAccount()) return;
            const query = queryClient.getQueryState(queryKey);
            if (query?.status !== 'success' || query.isInvalidated) continue;
            const items =
              queryClient.getQueryData<InfiniteData<NotificationPage>>(queryKey)?.pages[0]?.items ??
              [];
            for (const item of [...items].reverse()) {
              if (pendingIds.delete(item.id)) {
                shownIds.add(item.id);
                onNewNotification?.(item);
              }
            }
          }
        } finally {
          syncing = false;
        }
      })();
    };
    const stop = startNotificationRealtime({
      onInvalidate: refresh,
      onError: () => {
        if (sameAccount()) void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
      },
    });
    return () => {
      stopped = true;
      stop();
    };
  }, [enabled, onNewNotification, queryClient, userId]);
};
