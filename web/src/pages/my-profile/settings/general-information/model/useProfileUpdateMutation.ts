import { useMutation } from '@tanstack/react-query';

import { updateProfile } from '@/entities/profile';
import type { UpdateProfileRequest } from '@/entities/profile';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import { getProfileUpdateError, type ProfileUpdateErrorResponse } from './profileUpdateError';

type UseProfileUpdateMutationParams = {
  onSaved: () => Promise<boolean>;
  onUnauthorized: () => void;
  isCurrentAccount: () => boolean;
  successMessage: string;
  errorMessage: string;
  invalidMessage: string;
  usernameUnavailable: string;
  refreshError: string;
};

export const useProfileUpdateMutation = ({
  onSaved,
  onUnauthorized,
  isCurrentAccount,
  successMessage,
  errorMessage,
  invalidMessage,
  usernameUnavailable,
  refreshError,
}: UseProfileUpdateMutationParams) => {
  return useMutation<void, ApiError<ProfileUpdateErrorResponse>, UpdateProfileRequest>({
    mutationFn: updateProfile,
    onSuccess: async () => {
      try {
        if (await onSaved()) showAlert(successMessage, 'success');
      } catch {
        if (isCurrentAccount()) showAlert(refreshError, 'error');
      }
    },
    onError: (error) => {
      if (!isCurrentAccount()) return;
      if (error.status === 401) return onUnauthorized();
      const message =
        error.status === 409
          ? usernameUnavailable
          : error.status === 400
            ? invalidMessage
            : getProfileUpdateError(error, errorMessage);
      showAlert(message, 'error');
    },
  });
};
