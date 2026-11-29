import { isApiError } from '@/shared/api/types';

type RegistrationField = 'email' | 'password' | 'userName';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function getRegistrationError(error: unknown, fallback: string) {
  const fields: Partial<Record<RegistrationField, string>> = {};
  if (!isApiError(error) || !isRecord(error.data)) {
    return { message: fallback, fields };
  }
  const detail = error.data.error;
  if (!isRecord(detail)) return { message: fallback, fields };
  if (isRecord(detail.fields)) {
    for (const field of ['email', 'password', 'userName'] as const) {
      const message = detail.fields[field];
      if (typeof message === 'string' && message) fields[field] = message;
    }
  }
  return {
    message: typeof detail.message === 'string' && detail.message ? detail.message : fallback,
    fields,
  };
}
