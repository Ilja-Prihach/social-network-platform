import 'server-only';

import { cache } from 'react';
import { serverApi } from '@/shared/api/server/serverApi';
import { isApiError } from '@/shared/api/types';
import type { MeResponse } from './me';

export const getMeServerSafe = cache(async (): Promise<MeResponse | null> => {
  try {
    return await serverApi<MeResponse>('/api/v1/auth/me', { session: true });
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error;
  }
});
