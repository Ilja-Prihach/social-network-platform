'use client';

import { useDictionary, useLocale } from 'next-intlayer';
import { useEffect, useRef, useState } from 'react';
import { startGoogleSignIn } from '@/entities/auth/api/googleOAuthApi';
import { showAlert } from '@/shared/ui/Alert';
import oauthContent from '../oauth.content';
const buildRedirectUrl = (origin: string, locale: string, provider: 'github' | 'google') =>
  `${origin}/${locale}/oauth/${provider}`;

export const useOauthLogin = () => {
  const { locale } = useLocale();
  const text = useDictionary(oauthContent);
  const [googlePending, setGooglePending] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const startGithubLogin = () => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    const redirectUrl = buildRedirectUrl(origin, locale, 'github');
    const url = new URL('/api/auth/github/login', origin);
    url.searchParams.set('redirect_url', redirectUrl);
    // OAuth is a full-document redirect through the API to the provider.
    window.location.assign(url.href);
  };

  const startGoogleLogin = async () => {
    if (typeof window === 'undefined' || pending.current || !mounted.current) return;
    pending.current = true;
    setGooglePending(true);
    try {
      const { authorizationUrl } = await startGoogleSignIn(locale);
      if (mounted.current) window.location.assign(authorizationUrl);
    } catch {
      if (mounted.current) showAlert(text.failed.value, 'error');
    } finally {
      pending.current = false;
      if (mounted.current) setGooglePending(false);
    }
  };

  return { startGithubLogin, startGoogleLogin, googlePending };
};
