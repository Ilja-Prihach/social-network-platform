import { baseApi } from '@/shared/api/baseApi';
import { isApiError } from '@/shared/api/types';

export type MeResponse = {
  userId: string;
  profileId: number;
  userName: string;
  email: string;
  isBlocked: false;
  usernameSetupRequired: boolean;
};

export async function getMe(): Promise<MeResponse | null> {
  try {
    return await baseApi<MeResponse>('/api/v1/auth/me');
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error;
  }
}
