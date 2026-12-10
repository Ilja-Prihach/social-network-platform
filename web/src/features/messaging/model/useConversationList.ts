'use client';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getConversations } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';

export function useConversationList(actor: string, folder: 'main' | 'hidden' = 'main') {
  const access = useMessagingAccess(actor);
  const [token] = useState(() => crypto.randomUUID());
  const query = useInfiniteQuery({
    queryKey:
      folder === 'main' ? ['messaging', actor, 'list'] : ['messaging', actor, 'list', 'hidden'],
    queryFn: async ({ pageParam, signal }) => ({
      ...(await access.request(() => getConversations(actor, pageParam, signal, folder))),
      token,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const validated = query.data?.pages.some((page) => page.token === token) ?? false;
  const items = validated
    ? [
        ...new Map(
          query.data!.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
        ).values(),
      ]
    : [];
  return { ...query, items, validated };
}
