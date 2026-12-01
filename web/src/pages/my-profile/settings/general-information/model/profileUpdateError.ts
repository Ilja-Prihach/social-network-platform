import type { ApiError } from '@/shared/api/types';
import type { UpdateProfileRequest } from '@/entities/profile';

export type ProfileUpdateErrorResponse = {
  messages?: string | { message: string; field: string }[];
  error?: { code?: string; fields?: Partial<Record<keyof UpdateProfileRequest, string>> };
};

export const getProfileFieldErrors = (
  error: ApiError<ProfileUpdateErrorResponse> | null,
  invalidMessage: string,
  usernameUnavailable: string,
): Partial<Record<keyof UpdateProfileRequest, string>> => {
  const errors: Partial<Record<keyof UpdateProfileRequest, string>> = {};
  for (const field of Object.keys(error?.data?.error?.fields ?? {}) as Array<
    keyof UpdateProfileRequest
  >)
    errors[field] =
      field === 'userName' && error?.status === 409 ? usernameUnavailable : invalidMessage;
  return errors;
};

export const getProfileUpdateError = (
  error: ApiError<ProfileUpdateErrorResponse>,
  fallbackMessage = 'Error! Server is not available!',
) => {
  const messages = error.data?.messages;

  if (typeof messages === 'string') return messages;
  if (Array.isArray(messages) && messages.length && messages[0]?.message) {
    return messages[0].message;
  }

  return fallbackMessage;
};
