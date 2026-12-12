'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMessageLinkPreview } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';

export function useMessageLinkPreview(actor: string, conversation: string, message: string, version: number, enabled: boolean) {
  const access = useMessagingAccess(actor);
  const [token] = useState(() => crypto.randomUUID());
  const query = useQuery({
    queryKey:['messaging',actor,'link-preview',conversation,message,version],
    queryFn:async ({signal}) => ({value:await access.request(() => getMessageLinkPreview(actor,conversation,message,signal)),token}),
    enabled, retry:false,gcTime:0,staleTime:600000,
    refetchOnWindowFocus:false,refetchOnReconnect:false,
  });
  return !query.isError && !query.isRefetching && query.data?.token === token && query.data.value?.version === version ? query.data.value : null;
}
