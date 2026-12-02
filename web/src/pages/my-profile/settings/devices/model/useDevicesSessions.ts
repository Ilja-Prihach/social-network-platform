'use client';

import {
  getSessions,
  type SessionsResponse,
  terminateAllSessions,
  terminateSessionByDeviceId,
} from '@/entities/auth/api/authApi';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError, type ApiError } from '@/shared/api/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export const useDevicesSessions = (userId: string) => {
  const queryClient = useQueryClient();
  const queryKey = ['auth-sessions', userId];
  const sameAccount = () => queryClient.getQueryData<MeResponse | null>(['me'])?.userId === userId;
  const onError = (error: ApiError) => {
    if (error.status === 401 && sameAccount()) queryClient.setQueryData(['me'], null);
    if (error.status === 409 && sameAccount())
      void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
  };
  const sessionsQuery = useQuery<SessionsResponse, ApiError>({
    queryKey,
    queryFn: async () => {
      try {
        return await getSessions();
      } catch (error) {
        if (isApiError(error)) onError(error);
        throw error;
      }
    },
    staleTime: 30 * 1000,
    retry: false,
  });
  const refresh = async () => {
    if (sameAccount())
      await queryClient.invalidateQueries({ queryKey, exact: true }, { throwOnError: true });
  };
  const terminateAllMutation = useMutation<void, ApiError, string>({
    mutationFn: terminateAllSessions,
    onSuccess: refresh,
    onError,
  });
  const terminateOneMutation = useMutation<
    void,
    ApiError,
    { deviceId: string; currentSessionId: string }
  >({
    mutationFn: ({ deviceId, currentSessionId }) =>
      terminateSessionByDeviceId(deviceId, currentSessionId),
    onSuccess: refresh,
    onError,
  });
  return {
    currentSession: sessionsQuery.data?.current,
    otherSessions: sessionsQuery.data?.others ?? [],
    isLoading: sessionsQuery.isPending,
    isError:
      sessionsQuery.isError ||
      terminateOneMutation.error?.status === 409 ||
      terminateAllMutation.error?.status === 409,
    mutationError: terminateOneMutation.isError || terminateAllMutation.isError,
    terminateAllOtherSessions: () => {
      if (sameAccount() && sessionsQuery.data) {
        terminateOneMutation.reset();
        terminateAllMutation.mutate(sessionsQuery.data.current.deviceId);
      }
    },
    terminateSession: (deviceId: string) => {
      if (sameAccount() && sessionsQuery.data) {
        terminateAllMutation.reset();
        terminateOneMutation.mutate({
          deviceId,
          currentSessionId: sessionsQuery.data.current.deviceId,
        });
      }
    },
    isTerminatingAll: terminateAllMutation.isPending,
    isTerminatingOne: terminateOneMutation.isPending,
  };
};
