'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { renewSession } from '@/entities/auth/api/authApi';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError } from '@/shared/api/types';

export function useSessionActivity(me: MeResponse | null | undefined) {
  const queryClient = useQueryClient();
  const userId = me?.userId;
  const attempt = useRef({ userId: '', nextAt: 0 });
  useEffect(() => {
    if (!userId) return;
    if (attempt.current.userId !== userId) {
      attempt.current = { userId: userId, nextAt: 0 };
    }
    let active = true;
    let pending = false;
    const renew = async (event?: Event) => {
      if ((event && !event.isTrusted) || document.visibilityState !== 'visible') return;
      if (pending || Date.now() < attempt.current.nextAt) return;
      pending = true;
      const requestedAt = Date.now();
      attempt.current.nextAt = requestedAt + 60_000;
      try {
        const { renewAfterSeconds } = await renewSession();
        if (active) attempt.current.nextAt = requestedAt + renewAfterSeconds * 1000;
      } catch (error) {
        if (active && isApiError(error) && error.status === 401) {
          queryClient.setQueryData(['me'], null);
        }
      } finally {
        pending = false;
      }
    };
    void renew();
    window.addEventListener('focus', renew);
    window.addEventListener('pointerdown', renew, { passive: true });
    window.addEventListener('keydown', renew);
    return () => {
      active = false;
      window.removeEventListener('focus', renew);
      window.removeEventListener('pointerdown', renew);
      window.removeEventListener('keydown', renew);
    };
  }, [userId, queryClient]);
}
