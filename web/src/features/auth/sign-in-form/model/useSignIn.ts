'use client';

import { useSignIn as useSignInCore } from '@auth-core/useSignIn';
import { useQueryClient } from '@tanstack/react-query';
import { showAlert } from '@/shared/ui/Alert';
import { login } from '@/entities/auth/api/authApi';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/features/auth/model/store';
import { useMe } from '@/features/auth/model/useMe';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import signInFormContent from '../sign-in-form.content';

export const useSignIn = () => {
  const router = useRouter();
  const { locale } = useLocale();
  const setAuth = useAuthStore((s) => s.setAuth);
  const { refetch: refetchMe } = useMe();
  const content = useDictionary(signInFormContent);
  const queryClient = useQueryClient();

  return useSignInCore({
    login,
    onAuthSuccess: async () => {
      const result = await refetchMe({ throwOnError: true });
      if (!result.data?.userId) throw new Error('Session could not be verified');
      setAuth(true);
      router.refresh();
    },
    onInvalidate: () =>
      queryClient.invalidateQueries({
        queryKey: ['home-posts'],
        refetchType: 'active',
      }),
    onSuccessRedirect: () => router.replace(getLocalizedUrl('/', locale)),
    showAlert,
    messages: {
      loginSuccess: content.loginSuccess.value,
      profileLoadError: content.profileLoadError.value,
      invalidCredentials: content.invalidCredentials.value,
      tooManyRequests: content.tooManyRequests.value,
      unknownError: content.unknownError.value,
    },
  });
};
