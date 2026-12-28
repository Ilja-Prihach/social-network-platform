'use client';

import { useDictionary } from 'next-intlayer';
import { useGoogleCallback } from '@/features/auth/oauth/model/useGoogleCallback';
import googleOAuthContent from '../google-oauth.content';
import { GoogleCallbackView } from './GoogleCallbackView';

export function OAuthGooglePage() {
  const content = useDictionary(googleOAuthContent);
  const callback = useGoogleCallback();
  return (
    <GoogleCallbackView
      {...callback}
      labels={{
        title: content.title.value,
        pending: content.pending.value,
        link: content.link.value,
        password: content.password.value,
        submit: content.submit.value,
        cancelled: content.cancelled.value,
        expired: content.expired.value,
        failed: content.failed.value,
        retryMe: content.retryMe.value,
        retryLink: content.retryLink.value,
        retry: content.retry.value,
        restart: content.restart.value,
        signIn: content.signIn.value,
        forgotPassword: content.forgotPassword.value,
        wrongPassword: content.wrongPassword.value,
        rateLimited: content.rateLimited.value,
        unavailable: content.unavailable.value,
      }}
    />
  );
}
