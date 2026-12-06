'use client';

import { useLocale } from 'next-intlayer';
import { showAlert } from '@/shared/ui/Alert';

const GOOGLE_SCOPE = 'openid email profile';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const buildRedirectUrl = (origin: string, locale: string, provider: 'github' | 'google') =>
  `${origin}/${locale}/oauth/${provider}`;

export const useOauthLogin = () => {
  const { locale } = useLocale();

  const startGithubLogin = () => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    const redirectUrl = buildRedirectUrl(origin, locale, 'github');
    const url = new URL('/api/auth/github/login', origin);
    url.searchParams.set('redirect_url', redirectUrl);
    // OAuth is a full-document redirect through the API to the provider.
    window.location.assign(url.href);
  };

  const startGoogleLogin = () => {
    if (typeof window === 'undefined') return;
    if (!GOOGLE_CLIENT_ID) {
      showAlert('Google OAuth client ID is not configured.', 'error');
      return;
    }

    const origin = window.location.origin;
    const redirectUrl = buildRedirectUrl(origin, locale, 'google');
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: redirectUrl,
      response_type: 'code',
      scope: GOOGLE_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
    });

    const url = new URL(GOOGLE_AUTH_URL);
    url.search = params.toString();
    window.location.assign(url.href);
  };

  return { startGithubLogin, startGoogleLogin };
};
