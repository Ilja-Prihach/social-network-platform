'use client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { searchDiscovery, type SearchKind } from '@/entities/post';
import { useDiscoveryRequest } from './useDiscoveryRequest';
export function useSearchResults<K extends SearchKind>(q: string, kind: K, viewer: string | null | undefined, enabled: boolean) {
  const checked = useDiscoveryRequest(viewer);
  return useInfiniteQuery({
    queryKey: ['discovery-search', kind, viewer, q],
    queryFn: ({ pageParam, signal }) => checked(() => searchDiscovery(q, kind, pageParam, viewer ?? null, signal)),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: enabled && viewer !== undefined && Array.from(q.trim()).length >= 2 && Array.from(q.trim()).length <= 100,
    retry: false,
  });
}
