'use client';
import { useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getPinnedMessages, setMessagePin } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
export function useMessagePins(actor: string, conversation: string) {
  const { client, current, request } = useMessagingAccess(actor);
  const locked = useRef(false),
    [pendingId, setPendingId] = useState<string | null>(null),
    [error, setError] = useState<unknown>(null);
  const query = useInfiniteQuery({
    queryKey: ['messaging', actor, 'pins', conversation],
    queryFn: ({ pageParam, signal }) =>
      request(() => getPinnedMessages(actor, conversation, pageParam, signal)),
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
            query.data?.pages
              .flatMap((page) => page.items)
              .map((message) => [message.id, message]) ?? [],
          ).values(),
        ],
    pendingId,
    actionError: error,
    set: async (message: string, pinned: boolean) => {
      if (locked.current) return false;
      locked.current = true;
      setPendingId(message);
      setError(null);
      try {
        await request(() => setMessagePin(actor, conversation, message, pinned));
        if (current() !== actor) return false;
        await client.invalidateQueries({ queryKey: ['messaging', actor] });
        return current() === actor;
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
