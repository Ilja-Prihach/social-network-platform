import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intlayer';
import { getMe, type MeResponse } from '@/entities/user/api/me';
import { saveUsername } from '@/entities/user/api/usernameSetup';

type SetupError = 'invalid' | 'occupied' | 'unavailable' | 'changed';
export function useUsernameSetup(viewer: MeResponse) {
  const client = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const [userName, setUserName] = useState('');
  const [busy, setBusy] = useState(false);
  const [retryMe, setRetryMe] = useState(false);
  const [error, setError] = useState<SetupError>();
  const [ready, setReady] = useState(() => client.getQueryData<MeResponse>(['me'])?.userId === viewer.userId);
  const scope = useRef({ active: false, confirmed: ready });
  const running = useRef(false);
  useEffect(() => {
    const owner = { active: true, confirmed: client.getQueryData<MeResponse>(['me'])?.userId === viewer.userId };
    scope.current = owner;
    let subscribed = true;
    let queued = false;
    const updateUi = () => {
      if (queued) return;
      queued = true;
      // Cache/observer notifications can run inside another component's render.
      Promise.resolve().then(() => {
        queued = false;
        if (!subscribed || scope.current !== owner) return;
        setReady(owner.active && owner.confirmed);
        if (!owner.active) setError('changed');
      });
    };
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.query.queryKey.length !== 1 || event.query.queryKey[0] !== 'me') return;
      if (!owner.active) return;
      const cached = client.getQueryData<MeResponse | null>(['me']);
      if (cached?.userId === viewer.userId) {
        if (!owner.confirmed) {
          owner.confirmed = true;
          updateUi();
        }
      } else if (owner.confirmed || cached !== undefined) {
        // Invalidate immediately: deferring this proof would miss A→B→A transitions.
        owner.active = false;
        updateUi();
      }
    });
    updateUi();
    return () => { subscribed = false; owner.active = false; unsubscribe(); };
  }, [client, viewer.userId]);

  const run = async (verifyOnly: boolean) => {
    const owner = scope.current;
    const confirming = verifyOnly && !owner.confirmed && client.getQueryData(['me']) === undefined;
    const current = () => owner.active && scope.current === owner &&
      (client.getQueryData<MeResponse | null>(['me'])?.userId === viewer.userId ||
        (confirming && client.getQueryData(['me']) === undefined));
    if (running.current || !current()) return;
    if (!verifyOnly && !/^[a-zA-Z0-9_]{3,30}$/.test(userName.trim())) { setError('invalid'); return; }
    running.current = true;
    setBusy(true);
    setError(undefined);
    let saved = verifyOnly;
    try {
      if (!verifyOnly) {
        if (!client.getQueryData<MeResponse>(['me'])?.usernameSetupRequired) return;
        await saveUsername(userName, viewer.userId);
        saved = true;
        if (!current()) return;
        setRetryMe(true);
      }
      await client.cancelQueries({ queryKey: ['me'], exact: true });
      if (!current()) return;
      const me = await getMe();
      if (!current()) return;
      if (!me || me.userId !== viewer.userId) { setError('changed'); return; }
      if (me.usernameSetupRequired) {
        if (confirming) {
          setRetryMe(false);
          client.setQueryData(['me'], me);
        }
        else setError('unavailable');
        return;
      }
      client.setQueryData(['me'], me);
      router.replace(`/${locale}/profile/${me.profileId}`);
    } catch (failure) {
      if (!current()) return;
      const response = failure as { data?: { error?: { code?: string } } };
      const code = response?.data?.error?.code;
      if (saved && !confirming) setRetryMe(true);
      setError(code === 'USERNAME_UNAVAILABLE' ? 'occupied' : code === 'VALIDATION_ERROR' ? 'invalid' :
        code === 'VIEWER_CHANGED' || code === 'USERNAME_SETUP_COMPLETED' ? 'changed' : 'unavailable');
    } finally {
      if (current()) setBusy(false);
      running.current = false;
    }
  };
  return { userName, setUserName, busy, ready, error, retryMe,
    submit: () => { if (!retryMe) void run(false); }, retry: () => { void run(true); } };
}
