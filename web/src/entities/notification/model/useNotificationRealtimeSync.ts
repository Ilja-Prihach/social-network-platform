'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { notificationsQueryKey } from './useNotificationsInfiniteQuery';
import { startNotificationRealtime } from '../realtime/createNotificationRealtime';

type UseNotificationRealtimeSyncParams = {
  enabled: boolean;
  userId: string | null;
};

export const useNotificationRealtimeSync = ({
  enabled,
  userId,
}: UseNotificationRealtimeSyncParams) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !userId) return;
    const queryKey = notificationsQueryKey(userId);
    let stopped = false;
    let pending = false;
    let syncing = false;
    const sameAccount = () => {
      const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
      return !stopped && (current === undefined || current?.userId === userId);
    };
    const refresh = () => {
      if (!sameAccount()) return;
      pending = true;
      if (syncing) return;
      syncing = true;
      void (async () => {
        try {
          while (pending && sameAccount()) {
            pending = false;
            await queryClient.cancelQueries({ queryKey, exact: true });
            if (sameAccount()) await queryClient.invalidateQueries({ queryKey, exact: true });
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
  }, [enabled, queryClient, userId]);
};
