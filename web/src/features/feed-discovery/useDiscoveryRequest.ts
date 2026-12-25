'use client';
import { useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError } from '@/shared/api/types';

export function useDiscoveryRequest(viewer: string | null | undefined) {
  const client = useQueryClient();
  return async function checked<T>(read: () => Promise<T>): Promise<T> {
    const same = () => {
      const current = client.getQueryData<MeResponse | null>(['me']);
      return current !== undefined && (current?.userId ?? null) === viewer;
    };
    if (viewer === undefined || !same()) throw { status: 409, data: null };
    try {
      const result = await read();
      if (!same()) throw { status: 409, data: null };
      return result;
    } catch (error) {
      if (same() && isApiError(error) && (error.status === 401 || error.status === 409))
        void client.resetQueries({ queryKey: ['me'], exact: true });
      throw error;
    }
  };
}
