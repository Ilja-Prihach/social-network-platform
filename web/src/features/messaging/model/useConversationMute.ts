'use client';
import { useEffect, useState } from 'react';
import type { ConversationSettings } from '@/entities/message';
import { isConversationMuted } from './conversationPreferencesState';
export function useConversationMute(settings: ConversationSettings) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const deadline = settings.muteUntil ? Date.parse(settings.muteUntil) : 0;
    const timer =
      deadline > now
        ? setTimeout(refresh, Math.min(2147483647, Math.max(1, deadline - Date.now())))
        : undefined;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [settings.muteUntil, now]);
  return isConversationMuted(settings, now);
}
