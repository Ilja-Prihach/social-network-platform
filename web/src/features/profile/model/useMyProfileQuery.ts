'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMyProfile, type MyProfile } from '@/entities/profile';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError, type ApiError } from '@/shared/api/types';

export const myProfileQueryKey = (userId: string) => ['my-profile-settings', userId] as const;

export function useMyProfileQuery(user: Pick<MeResponse, 'userId' | 'profileId'>) {
  const queryClient = useQueryClient();
  const sameAccount = () =>
    queryClient.getQueryData<MeResponse | null>(['me'])?.userId === user.userId;

  return useQuery<MyProfile, ApiError>({
    queryKey: myProfileQueryKey(user.userId),
    queryFn: async () => {
      try {
        const profile = await getMyProfile();
        if (profile.id !== user.profileId) {
          if (sameAccount()) void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
          throw { status: 409, data: null };
        }
        return profile;
      } catch (error) {
        if (isApiError(error) && error.status === 401 && sameAccount()) {
          queryClient.setQueryData(['me'], null);
        }
        throw error;
      }
    },
    retry: false,
  });
}
