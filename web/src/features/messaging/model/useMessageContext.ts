'use client';
import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getMessageContext } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { mergeMessages } from './messageState';
import { isApiError } from '@/shared/api/types';
import { visibleContextData } from './contextState';
type Cursor = { direction: 'older' | 'newer'; cursor: string } | undefined;
export function useMessageContext(actor: string, conversation: string, previewId?: string) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const access = useMessagingAccess(actor);
  const common = {
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  } as const;
  const query = useInfiniteQuery({
    ...common,
    queryKey: ['messaging', actor, 'context', conversation, anchor],
    enabled: !!anchor,
    queryFn: ({ pageParam, signal }) =>
      access.request(() => getMessageContext(actor, conversation, anchor!, pageParam, signal)),
    initialPageParam: undefined as Cursor,
    getNextPageParam: (page) =>
      page.olderCursor ? { direction: 'older' as const, cursor: page.olderCursor } : undefined,
    getPreviousPageParam: (page) =>
      page.newerCursor ? { direction: 'newer' as const, cursor: page.newerCursor } : undefined,
  });
  const preview = useQuery({
    ...common,
    queryKey: ['messaging', actor, 'reply-preview', conversation, previewId],
    enabled: !!previewId,
    queryFn: ({ signal }) =>
      access.request(() => getMessageContext(actor, conversation, previewId!, undefined, signal)),
  });
  const data = visibleContextData(
    query.data,
    isApiError(query.error) ? query.error.status : undefined,
  );
  return {
    ...query,
    data,
    anchor,
    open: setAnchor,
    close: () => setAnchor(null),
    items: anchor ? mergeMessages(data?.pages.map((page) => page.items) ?? []) : [],
    preview,
    replySource: preview.isError
      ? undefined
      : preview.data?.items.find((message) => message.id === previewId),
  };
}
