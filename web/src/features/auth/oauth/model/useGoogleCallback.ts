'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intlayer';
import { useQueryClient } from '@tanstack/react-query';
import { getPendingGoogleLink, linkGoogleAccount, parseGoogleOutcome, type GoogleOutcome } from '@/entities/auth/api/googleOAuthApi';
import { getMe, type MeResponse } from '@/entities/user/api/me';
import { useAuthStore } from '@/features/auth/model/store';
import { isApiError } from '@/shared/api/types';
import { useOauthLogin } from './useOauthLogin';

type Screen = Exclude<GoogleOutcome, 'success'> | 'pending' | 'retryMe' | 'retryLink';
type Feedback = 'wrongPassword' | 'rateLimited' | 'unavailable';
type Scope = { active: boolean; actor?: string; initialized?: boolean; writing?: boolean };

export function useGoogleCallback() {
  const client = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const search = useSearchParams()?.toString() ?? '';
  const setAuth = useAuthStore((state) => state.setAuth);
  const { startGoogleLogin, googlePending } = useOauthLogin();
  const [screen, setScreen] = useState<Screen>('pending');
  const [feedback, setFeedback] = useState<Feedback>();
  const [email, setEmail] = useState<string>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const scopeRef = useRef<Scope>({ active: false });
  const running = useRef(false);

  const run = useCallback(async (action: 'me' | 'link' | 'submit', submittedPassword?: string) => {
    const scope = scopeRef.current;
    const current = () => scope.active && scopeRef.current === scope &&
      client.getQueryData<MeResponse | null>(['me'])?.userId === scope.actor;
    if (running.current || !current()) return;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    let stage = action;
    try {
      if (stage === 'link') {
        const pending = await getPendingGoogleLink();
        if (current()) { setEmail(pending.email); setScreen('link'); }
        return;
      }
      if (stage === 'submit') {
        if (!submittedPassword) return;
        await linkGoogleAccount(submittedPassword);
        if (!current()) return;
        setPassword('');
        stage = 'me';
      }
      await client.cancelQueries();
      if (!current()) return;
      const me = await getMe();
      if (!current()) return;
      if (!me) { setScreen('expired'); return; }
      if (me.userId !== scope.actor) {
        await client.cancelQueries();
        if (!current()) return;
        client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      }
      scope.writing = true;
      client.setQueryData(['me'], me);
      setAuth(true);
      router.replace(`/${locale}/`);
      scope.active = false;
    } catch (error) {
      if (!current()) return;
      const status = isApiError(error) ? error.status : 0;
      const code = isApiError<{ error?: { code?: string } } | null>(error) ? error.data?.error?.code : undefined;
      if (stage === 'me') setScreen('retryMe');
      else if (code === 'GOOGLE_FLOW_INVALID' || status === 401 || status === 410) {
        setScreen('expired');
      } else if (stage === 'link') setScreen('retryLink');
      else if (code === 'GOOGLE_LINK_PASSWORD_INVALID') setFeedback('wrongPassword');
      else if (status === 429) setFeedback('rateLimited');
      else setFeedback('unavailable');
    } finally {
      if (scopeRef.current === scope) {
        running.current = false;
        if (scope.active || scope.writing) {
          setBusy(false);
          if (action === 'submit') setPassword('');
        }
      }
    }
  }, [client, locale, router, setAuth]);

  useEffect(() => {
    const initialMe = client.getQueryData<MeResponse | null>(['me']);
    const scope: Scope = { active: true, actor: initialMe?.userId, initialized: initialMe !== undefined };
    scopeRef.current = scope;
    running.current = false;
    const unsubscribe = client.getQueryCache().subscribe(() => {
      if (scope.writing || !scope.active) return;
      const me = client.getQueryData<MeResponse | null>(['me']);
      // A fresh document has no actor yet. The first resolved /me is bootstrap,
      // including a confirmed guest; every subsequent actor change invalidates this scope.
      if (!scope.initialized && me !== undefined) {
        scope.actor = me?.userId;
        scope.initialized = true;
        return;
      }
      if (me?.userId !== scope.actor) {
        scope.active = false;
        setPassword('');
        setBusy(false);
        setScreen('failed');
      }
    });
    const params = new URLSearchParams(search);
    const entries = [...params];
    const outcome = entries.length === 1 && entries[0][0] === 'result'
      ? parseGoogleOutcome(entries[0][1]) : 'failed';
    void Promise.resolve().then(() => {
      if (!scope.active) return;
      setPassword('');
      setEmail(undefined);
      setFeedback(undefined);
      setScreen(outcome === 'success' || outcome === 'link' ? 'pending' : outcome);
      if (outcome === 'success' || outcome === 'link') void run(outcome === 'success' ? 'me' : 'link');
    });
    return () => { scope.active = false; unsubscribe(); };
  }, [client, run, search]);

  return {
    screen, feedback, email, password, busy: busy || googlePending,
    onPasswordChange: setPassword,
    onSubmit: () => { if (screen === 'link') void run('submit', password); },
    onRetry: () => { if (screen === 'retryLink' || screen === 'retryMe') void run(screen === 'retryLink' ? 'link' : 'me'); },
    onRestart: startGoogleLogin,
  };
}
