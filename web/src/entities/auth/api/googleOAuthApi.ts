import { baseApi } from '@/shared/api/baseApi';

const headers = { 'X-CSRF-Protection': '1' };
const outcomes = ['success', 'link', 'cancelled', 'expired', 'failed'] as const;
export type GoogleOutcome = (typeof outcomes)[number];

export function parseGoogleOutcome(value: string | null): GoogleOutcome {
  return outcomes.find((outcome) => outcome === value) ?? 'failed';
}

export async function startGoogleSignIn(locale: string): Promise<{ authorizationUrl: string }> {
  const result = await baseApi<{ authorizationUrl: string }>('/api/v1/auth/google/start', {
    method: 'POST',
    headers,
    body: { locale },
  });
  const url = new URL(result?.authorizationUrl);
  if (
    url.origin !== 'https://accounts.google.com' ||
    url.pathname !== '/o/oauth2/v2/auth' ||
    url.username || url.password || url.hash
  ) throw new Error('Invalid Google authorization response');
  return { authorizationUrl: url.href };
}

export async function getPendingGoogleLink(): Promise<{ email: string }> {
  const result = await baseApi<{ email: string }>('/api/v1/auth/google/link');
  if (typeof result?.email !== 'string' || !result.email || result.email.length > 254) {
    throw new Error('Invalid Google link response');
  }
  return { email: result.email };
}

export function linkGoogleAccount(password: string): Promise<void> {
  return baseApi<void>('/api/v1/auth/google/link', {
    method: 'POST',
    headers,
    body: { password },
  });
}
