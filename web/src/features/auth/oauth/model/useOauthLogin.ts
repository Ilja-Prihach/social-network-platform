'use client';

import { useDictionary, useLocale } from 'next-intlayer';
import { useEffect, useRef, useState } from 'react';
import { startGoogleSignIn } from '@/entities/auth/api/googleOAuthApi';
import { showAlert } from '@/shared/ui/Alert';
import oauthContent from '../oauth.content';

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

  return { startGoogleLogin, googlePending };
};
