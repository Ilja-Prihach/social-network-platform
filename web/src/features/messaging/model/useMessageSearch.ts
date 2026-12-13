'use client';
import { useEffect, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { searchMessages } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { searchText, visibleSearchItems } from './searchState';

export function useMessageSearch(actor: string, raw: string, conversationId?: string) {
  const q = searchText(raw);
  const [delayed, setDelayed] = useState<string | null>(null);
  const [token] = useState(() => crypto.randomUUID());
  const access = useMessagingAccess(actor);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(q), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const active = q !== null && q === delayed;
  const query = useInfiniteQuery({
    queryKey: ['messaging', actor, 'search', conversationId ?? null, delayed],
    enabled: active,
    queryFn: async ({ pageParam, signal }) => ({
      ...(await access.request(() => searchMessages(actor, delayed!, conversationId, pageParam, signal))), token,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: page => page.nextCursor,
    retry: false, gcTime: 0, staleTime: 0,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const items = visibleSearchItems(query.data, token, active && !query.isRefetching, query.isError);
  return { ...query, items, valid: q !== null, waiting: q !== null && (!active || query.isFetching) };
}
