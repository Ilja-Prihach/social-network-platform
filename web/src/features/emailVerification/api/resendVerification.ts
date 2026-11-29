import { baseApi } from '@/shared/api/baseApi';

export const resendVerification = async (email: string): Promise<void> => {
  await baseApi<{ ok: true }>('/api/auth/registration-email-resending', {
    method: 'POST',
    body: { email },
  });
};
