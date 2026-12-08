'use client';
import { useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getMessageReactors, setMessageReaction } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { useMessagingRealtime } from '../realtime/MessagingRealtimeProvider';
import { applyMessageReaction } from './applyMessageChange';
export function useMessageReactions(actor: string, conversation: string) {
  const { client, current, request } = useMessagingAccess(actor),
    realtime = useMessagingRealtime();
  const [pendingId, setPendingId] = useState<string | null>(null),
    [error, setError] = useState<unknown>(null),
    locked = useRef(false);
  return {
    pendingId,
    error,
    clearError: () => setError(null),
    set: async (messageId: string, emoji?: string) => {
      if (locked.current) return false;
      locked.current = true;
      setPendingId(messageId);
      setError(null);
      try {
        const result = await request(() =>
          setMessageReaction(actor, conversation, messageId, emoji),
        );
        if (current() !== actor) return false;
        if (result.messageId !== messageId) throw new Error('Unexpected reaction message');
        await applyMessageReaction(
          client,
          ['messaging', actor, 'history', conversation],
          result,
          () => current() === actor,
        );
        if (current() !== actor) return false;
        realtime.retry();
        if (realtime.state !== 'connected')
          void client.invalidateQueries({ queryKey: ['messaging', actor] });
        return true;
      } catch (cause) {
        if (current() === actor) setError(cause);
        return false;
      } finally {
        locked.current = false;
        setPendingId(null);
      }
    },
  };
}
export function useMessageReactors(
  actor: string,
  conversation: string,
  message: string,
  emoji?: string,
) {
  const access = useMessagingAccess(actor);
  const query = useInfiniteQuery({
    queryKey: ['messaging', actor, 'reactors', conversation, message, emoji],
    queryFn: ({ pageParam, signal }) =>
      access.request(() =>
        getMessageReactors(actor, conversation, message, emoji, pageParam ?? undefined, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return {
    ...query,
    items: query.isError
      ? []
      : [
          ...new Map(
            query.data?.pages.flatMap((page) => page.items).map((item) => [item.profileId, item]) ??
              [],
          ).values(),
        ],
  };
}
