'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthorStatistics } from '@/entities/statistics';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError } from '@/shared/api/types';

export function useAuthorStatistics(viewerId: string) {
  const client = useQueryClient();
  const sameViewer = () => client.getQueryData<MeResponse | null>(['me'])?.userId === viewerId;
  useEffect(() => {
    const filter = { queryKey: ['author-statistics', viewerId], exact: true };
    return () => {
      void client.cancelQueries(filter);
      if (client.getQueryData<MeResponse | null>(['me'])?.userId !== viewerId)
        client.removeQueries(filter);
    };
  }, [client, viewerId]);

  return useQuery({
    queryKey: ['author-statistics', viewerId],
    queryFn: async ({ signal }) => {
      if (!sameViewer()) throw new Error('Statistics viewer changed');
      try {
        const data = await getAuthorStatistics(viewerId, signal);
        if (signal.aborted || !sameViewer()) throw new Error('Statistics viewer changed');
        return data;
      } catch (error) {
        if (sameViewer() && isApiError(error) && [401, 409].includes(error.status))
          void client.invalidateQueries({ queryKey: ['me'], exact: true });
        throw error;
      }
    },
    enabled: sameViewer(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
