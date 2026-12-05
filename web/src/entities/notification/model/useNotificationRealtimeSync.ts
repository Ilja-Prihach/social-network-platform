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
    let notifyPending = false;
    let knownIds: Set<number> | null = null;
    const sameAccount = () => {
      const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
      return !stopped && (current === undefined || current?.userId === userId);
    };
    const refresh = (event: 'ready' | 'changed') => {
      if (!sameAccount()) return;
      if (event === 'ready') knownIds = null;
      notifyPending ||= event === 'changed';
      pending = true;
      if (syncing) return;
      syncing = true;
      void (async () => {
        try {
          while (pending && sameAccount()) {
            pending = false;
            const notify = notifyPending;
            notifyPending = false;
            await queryClient.cancelQueries({ queryKey, exact: true });
            if (sameAccount()) await queryClient.invalidateQueries({ queryKey, exact: true });
            if (!sameAccount()) return;
            const query = queryClient.getQueryState(queryKey);
            if (query?.status !== 'success' || query.isInvalidated) continue;
            const items =
              queryClient.getQueryData<InfiniteData<NotificationPage>>(queryKey)?.pages[0]?.items ??
              [];
            const previousIds = knownIds;
            knownIds = new Set(items.map((item) => item.id));
            if (notify && previousIds !== null) {
              for (const item of [...items].reverse()) {
                if (!previousIds.has(item.id) && !item.isRead) onNewNotification?.(item);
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
