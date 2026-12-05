'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPublicProfile } from '../api/profileApi.client';
import type { PublicProfile } from './types';
import { isApiError, type ApiError } from '@/shared/api/types';

export const usePublicProfileQuery = (
  profileId: number | null,
  viewerId: string,
  initialData?: PublicProfile,
  options: { staleTime?: number } = {},
) => {
  const queryClient = useQueryClient();
  const sameAccount = () => {
    const current = queryClient.getQueryData<{ userId: string } | null>(['me']);
    return current === undefined || current?.userId === viewerId;
  };
  return useQuery<PublicProfile, ApiError>({
    queryKey: ['public-profile', profileId, viewerId],
    queryFn: async ({ signal }) => {
      if (profileId === null || !sameAccount()) throw { status: 409, data: null };
      try {
        const profile = await getPublicProfile(profileId, signal);
        if (!sameAccount()) throw { status: 409, data: null };
        return profile;
      } catch (error) {
        if (isApiError(error) && error.status === 401 && sameAccount()) {
          void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        }
        throw error;
      }
    },
    enabled: Number.isFinite(profileId) && sameAccount(),
    initialData: initialData?.id === profileId ? initialData : undefined,
    staleTime: options.staleTime ?? 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
  });
};
