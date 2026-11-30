import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { logout } from '@/entities/auth/api/authApi';
import { useDictionary, useLocale } from 'next-intlayer';
import { showAlert } from '@/shared/ui/Alert';
import { useAuthStore } from '@/features/auth/model/store';
import content from '../sign-out.content';
import { useQueryClient } from '@tanstack/react-query';
import { showModal } from '@/shared/ui/ModalWindow/ModalWindow';

type SignOutConfirmTexts = {
  title: string;
  description: string;
  confirmText: string;
  cancelText: string;
};

export const useSignOut = () => {
  const router = useRouter();
  const text = useDictionary(content);
  const setAuth = useAuthStore((state) => state.setAuth);
  const { locale } = useLocale();
  const [isLoading, setIsLoading] = useState(false);
  const queryClient = useQueryClient();

  const signOut = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      await logout();
      await queryClient.cancelQueries();
      queryClient.setQueryData(['me'], null);
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      setAuth(false);
      router.replace(`/${locale}/`);
      router.refresh();
    } catch {
      showAlert(text.failed.value, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const confirmSignOut = ({ title, description, confirmText, cancelText }: SignOutConfirmTexts) => {
    if (isLoading) return;

    showModal({
      title,
      description,
      confirmText,
      cancelText,
      confirmVariant: 'outline',
      cancelVariant: 'primary',
      onConfirm: signOut,
    });
  };

  return { signOut, confirmSignOut, isLoading };
};
